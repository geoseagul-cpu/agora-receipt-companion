import { Link } from "@tanstack/react-router";
import {
  CreditCard,
  Delete,
  History,
  Minus,
  NotebookPen,
  Pencil,
  PauseCircle,
  Plus,
  ScanBarcode,
  Settings,
  UserPlus,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  PAYMENT_LABEL,
  SHOP_NAME,
  addQtyToCart,
  addToQuickGroup,
  createQuickProduct,
  calcChange,
  cartTotal,
  changeQty,
  completeSale,
  findByBarcode,
  formatMoney,
  formatTime,
  lineTotal,
  normalizeText,
  parkCart,
  parseTypedAmount,
  parseTypedQty,
  productBarcodes,
  recallParked,
  removeFromQuickGroup,
  removeLine,
  stockWarning,
  type SaleInput,
} from "@/lib/pos/logic";
import { getPos, newId, stamp, updatePos, usePos } from "@/lib/pos/store";
import type { CartLine, Product, QuickGroup } from "@/lib/pos/types";
import { parsePrice } from "@/lib/pos/import";
import { Btn, Field, Modal, NumPad, TILE_EDGE, inputClass } from "./ui";

type ModalKind = null | "cash" | "credit" | "parked" | "button";

/** Thousands of tiles at once make a tablet stutter; the rest are found by search. */
const MAX_TILES = 150;

const KEYS = ["7", "8", "9", "4", "5", "6", "1", "2", "3", "0", ","] as const;

const barButton =
  "relative inline-flex size-12 shrink-0 items-center justify-center rounded-xl bg-card text-primary shadow-soft transition hover:bg-accent active:scale-95 disabled:pointer-events-none disabled:opacity-40";

/** Tells the cashier when the receipt holds more of a product than the shop has; never blocks. */
function warnIfShort(productId: string) {
  const { products, cart } = getPos();
  const product = products.find((p) => p.id === productId);
  const qty = cart.find((l) => l.productId === productId)?.qty ?? 0;
  const warning = product ? stockWarning(product, qty) : null;
  if (warning) toast.warning(warning, { id: `stock-${productId}` });
}

/** Date and time in the top bar; empty until the page is live so server and tablet agree. */
function Clock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), 20_000);
    return () => window.clearInterval(timer);
  }, []);
  if (!now) return null;
  return (
    <span className="hidden text-xs font-medium tabular-nums text-muted-foreground lg:block">
      {now.toLocaleDateString("el-GR", { day: "2-digit", month: "2-digit" })} |{" "}
      {formatTime(now.toISOString())}
    </span>
  );
}

function BrandMark({ large = false }: { large?: boolean }) {
  return (
    <span
      className={cn(
        "shrink-0 items-center rounded-full bg-highlight text-center font-extrabold tracking-wide text-highlight-foreground",
        large
          ? "inline-flex px-6 py-3 text-lg md:px-8 md:py-5 md:text-2xl"
          : "hidden h-12 px-4 text-sm sm:inline-flex",
      )}
    >
      {SHOP_NAME}
    </span>
  );
}

export function SaleScreen() {
  const state = usePos();
  const isMobile = useIsMobile();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalKind>(null);
  /** What was typed on the keypad: a quantity for the next product, or the cash received. */
  const [entry, setEntry] = useState("");
  const entryRef = useRef(entry);
  entryRef.current = entry;
  const listEnd = useRef<HTMLDivElement>(null);

  const total = cartTotal(state.cart);
  const itemCount = state.cart.reduce((n, l) => n + l.qty, 0);
  const last = state.receipts.at(-1);

  /** While on, tapping a product takes it off the open button instead of selling it. */
  const [removing, setRemoving] = useState(false);
  const categories = state.quickGroups;

  const picking = query !== "" || category !== null;
  const visible = useMemo(() => {
    const q = normalizeText(query);
    if (q) {
      return state.products.filter(
        (p) =>
          normalizeText(p.name).includes(q) || productBarcodes(p).some((code) => code.includes(q)),
      );
    }
    const group = state.quickGroups.find((g) => g.id === category);
    if (!group) return [];
    const byId = new Map(state.products.map((p) => [p.id, p]));
    return group.productIds.flatMap((id) => byId.get(id) ?? []);
  }, [state.products, state.quickGroups, query, category]);

  const add = useCallback((product: Product) => {
    let qty = 1;
    const typed = entryRef.current;
    if (typed) {
      const wanted = parseTypedQty(typed);
      if (wanted === null) {
        toast.error("Για ποσότητα πληκτρολογήστε ακέραιο αριθμό από 1 έως 999.");
        return;
      }
      qty = wanted;
      setEntry("");
    }
    updatePos((s) => ({ ...s, cart: addQtyToCart(s.cart, product, qty) }));
    warnIfShort(product.id);
    requestAnimationFrame(() => listEnd.current?.scrollIntoView({ block: "nearest" }));
  }, []);

  /** Enter from the scanner or keyboard: exact barcode first, then a single name match. */
  const submitSearch = useCallback(
    (raw: string) => {
      const text = raw.trim();
      if (!text) return;
      const products = getPos().products;
      const byCode = findByBarcode(products, text);
      const q = normalizeText(text);
      const byName = products.filter((p) => normalizeText(p.name).includes(q));
      const match = byCode ?? (byName.length === 1 ? byName[0] : undefined);
      if (match) {
        add(match);
        setQuery("");
      } else if (byName.length === 0) {
        toast.error(`Δεν βρέθηκε προϊόν: ${text}`);
        setQuery("");
      }
    },
    [add],
  );

  // A barcode scanner types like a keyboard. Catch its keys even when the search
  // box is not focused, so the tablet keyboard does not have to be open.
  const queryRef = useRef(query);
  queryRef.current = query;
  useEffect(() => {
    if (modal) return;
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (
        el instanceof HTMLInputElement ||
        el instanceof HTMLTextAreaElement ||
        el instanceof HTMLSelectElement
      )
        return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Enter") {
        if (queryRef.current) {
          e.preventDefault();
          submitSearch(queryRef.current);
        }
      } else if (e.key === "Backspace") {
        setQuery((q) => q.slice(0, -1));
      } else if (e.key.length === 1) {
        setQuery((q) => q + e.key);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modal, submitSearch]);

  const finish = (input: SaleInput) => {
    try {
      const before = getPos();
      const number = before.nextNumber;
      const sum = cartTotal(before.cart);
      updatePos((s) => completeSale(s, input, stamp()));
      setModal(null);
      setEntry("");
      const change =
        input.payment === "cash" && input.cashGiven !== undefined
          ? ` · Ρέστα ${formatMoney(calcChange(sum, input.cashGiven))}`
          : "";
      toast.success(`Απόδειξη #${number} · ${formatMoney(sum)}${change}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Η πώληση δεν ολοκληρώθηκε.");
    }
  };

  /** Cash: an amount typed on the keypad is what the customer gave; otherwise ask. */
  const charge = () => {
    if (!entry) return setModal("cash");
    const given = parseTypedAmount(entry);
    if (given === null || given < total) {
      toast.error("Το ποσό που πληκτρολογήσατε είναι μικρότερο από το σύνολο.");
      return;
    }
    finish({ payment: "cash", cashGiven: given });
  };

  const pressKey = (key: string) =>
    setEntry((t) => {
      if (key === ",") return t.includes(",") ? t : (t || "0") + ",";
      const [, decimals] = t.split(",");
      if (decimals !== undefined && decimals.length >= 2) return t;
      return t.length >= 8 ? t : t + key;
    });

  const park = () => {
    updatePos((s) => parkCart(s, stamp()));
    toast("Η απόδειξη μπήκε σε αναμονή");
  };

  const empty = state.cart.length === 0;
  const compact = picking || isMobile;
  const openCategory = query ? undefined : categories.find((c) => c.id === category);
  const takingOff = removing && openCategory !== undefined;

  return (
    <div className="flex min-h-dvh flex-col bg-background md:h-dvh md:overflow-hidden">
      <header className="flex flex-wrap items-center gap-2 px-3 py-2">
        <BrandMark />
        <button
          type="button"
          aria-label="Αναμονή απόδειξης"
          title="Αναμονή"
          className={barButton}
          disabled={empty}
          onClick={park}
        >
          <PauseCircle className="size-6" />
        </button>
        <button
          type="button"
          aria-label={`Ανάκληση απόδειξης (${state.parked.length} σε αναμονή)`}
          title="Ανάκληση"
          className={barButton}
          disabled={state.parked.length === 0}
          onClick={() => setModal("parked")}
        >
          <History className="size-6" />
          {state.parked.length > 0 && (
            <span className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-charge text-xs font-bold text-charge-foreground">
              {state.parked.length}
            </span>
          )}
        </button>
        <div className="relative order-last min-w-0 basis-full md:order-none md:basis-0 md:flex-1">
          <ScanBarcode className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submitSearch(query);
            }}
            placeholder="Barcode ή όνομα προϊόντος"
            aria-label="Αναζήτηση προϊόντος ή barcode"
            enterKeyHint="search"
            autoComplete="off"
            className={cn(inputClass, "border-transparent pl-12 pr-12 shadow-soft")}
          />
          {query && (
            <button
              type="button"
              aria-label="Καθαρισμός αναζήτησης"
              onClick={() => setQuery("")}
              className="absolute right-1 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent"
            >
              <X className="size-5" />
            </button>
          )}
        </div>
        <div className="ml-auto flex items-center gap-3">
          <Clock />
          <Link
            to="/admin"
            aria-label="Διαχείριση"
            className="inline-flex h-12 shrink-0 items-center gap-2 rounded-xl bg-card px-4 font-bold text-primary shadow-soft hover:bg-accent"
          >
            <Settings className="size-5" />
            <span className="hidden sm:inline">Διαχείριση</span>
          </Link>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-3 px-3 pb-3 md:flex-row">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
          <div className="flex min-h-0 flex-1 flex-col gap-3 md:flex-row">
            {/* Receipt */}
            <section
              aria-label="Απόδειξη"
              className={cn(
                "flex min-h-[38dvh] min-w-0 flex-col overflow-hidden rounded-2xl bg-card shadow-soft md:min-h-0",
                picking ? "md:w-[40%] md:shrink-0" : "flex-1",
              )}
            >
              {!compact && (
                <div className="grid grid-cols-[1fr_6rem_10rem_7rem_3rem] gap-2 border-b border-border px-4 py-3 text-xs font-semibold tracking-wider text-muted-foreground">
                  <span>ΤΙΤΛΟΣ</span>
                  <span className="text-right">ΤΙΜΗ €</span>
                  <span className="text-center">ΠΟΣΟΤΗΤΑ</span>
                  <span className="text-right">ΣΥΝΟΛΟ €</span>
                  <span />
                </div>
              )}
              <div className="min-h-0 flex-1 overflow-y-auto">
                {empty ? (
                  <div className="flex h-full min-h-40 flex-col items-center justify-center gap-4 px-6 text-center text-muted-foreground">
                    <BrandMark large />
                    <p className="text-sm">
                      Σκανάρετε ένα προϊόν ή διαλέξτε κατηγορία από κάτω για να ξεκινήσετε.
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-border">
                    {state.cart.map((line) => (
                      <CartRow key={line.productId} line={line} compact={compact} />
                    ))}
                  </ul>
                )}
                <div ref={listEnd} />
              </div>
              <p className="border-t border-border px-4 py-2 text-center text-xs font-bold tracking-wider text-primary">
                ΑΠΟΔΕΙΞΗ ΛΙΑΝΙΚΗΣ ΠΩΛΗΣΗΣ #{state.nextNumber} · {itemCount}{" "}
                {itemCount === 1 ? "είδος" : "είδη"}
              </p>
            </section>

            {/* Products of the chosen category or search */}
            {picking && (
              <section
                aria-label="Προϊόντα"
                className="flex max-h-[60dvh] min-w-0 flex-1 flex-col md:max-h-none md:min-h-0"
              >
                <div className="flex items-center justify-between gap-2 pb-2">
                  <p className="min-w-0 truncate text-sm font-bold text-primary">
                    {query ? `Αναζήτηση «${query}»` : openCategory?.name} · {visible.length}
                  </p>
                  {openCategory && (
                    <>
                      <button
                        type="button"
                        aria-label="Αφαίρεση προϊόντων από το κουμπί"
                        aria-pressed={takingOff}
                        onClick={() => setRemoving((v) => !v)}
                        className={cn(
                          "ml-auto flex size-10 shrink-0 items-center justify-center rounded-lg shadow-soft",
                          takingOff
                            ? "bg-destructive text-destructive-foreground"
                            : "bg-card text-primary hover:bg-accent",
                        )}
                      >
                        <Pencil className="size-5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Προσθήκη προϊόντος στο ${openCategory.name}`}
                        onClick={() => setModal("button")}
                        className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-card text-primary shadow-soft hover:bg-accent"
                      >
                        <Plus className="size-5" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    aria-label="Κλείσιμο προϊόντων"
                    onClick={() => {
                      setQuery("");
                      setCategory(null);
                      setRemoving(false);
                    }}
                    className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-card text-primary shadow-soft hover:bg-accent"
                  >
                    <X className="size-5" />
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto pb-1">
                  {visible.length === 0 ? (
                    <p className="py-16 text-center text-muted-foreground">
                      {openCategory
                        ? "Το κουμπί είναι κενό. Πατήστε + για να βάλετε προϊόντα."
                        : "Δεν βρέθηκαν προϊόντα."}
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 lg:grid-cols-3 xl:grid-cols-4">
                      {visible.slice(0, MAX_TILES).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          aria-label={takingOff ? `Αφαίρεση ${p.name} από το κουμπί` : undefined}
                          onClick={() =>
                            takingOff && openCategory
                              ? updatePos((s) => removeFromQuickGroup(s, openCategory.id, p.id))
                              : add(p)
                          }
                          className={cn(
                            "relative flex min-h-20 flex-col justify-between rounded-xl border-b-4 bg-card p-2.5 text-left shadow-soft transition active:translate-y-0.5 active:bg-accent",
                            TILE_EDGE[p.color],
                          )}
                        >
                          {takingOff && (
                            <span className="absolute -right-1 -top-1 flex size-7 items-center justify-center rounded-full bg-destructive text-destructive-foreground">
                              <X className="size-4" />
                            </span>
                          )}
                          <span className="line-clamp-2 text-sm font-bold leading-tight">
                            {p.name}
                          </span>
                          <span className="self-end text-base font-extrabold tabular-nums text-primary">
                            {formatMoney(p.price)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                  {visible.length > MAX_TILES && (
                    <p className="py-4 text-center text-sm text-muted-foreground">
                      Εμφανίζονται τα πρώτα {MAX_TILES} από {visible.length}. Γράψτε όνομα ή
                      σκανάρετε για τα υπόλοιπα.
                    </p>
                  )}
                </div>
              </section>
            )}
          </div>

          {/* Categories */}
          <nav
            aria-label="Κατηγορίες"
            className="flex shrink-0 gap-2 overflow-x-auto pb-1 [scrollbar-width:none]"
          >
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={category === c.id && !query}
                onClick={() => {
                  setCategory(category === c.id && !query ? null : c.id);
                  setQuery("");
                  setRemoving(false);
                }}
                className={cn(
                  "flex h-14 min-w-24 flex-1 items-center justify-center rounded-xl border-b-4 px-2 text-center text-[13px] font-semibold leading-tight shadow-soft transition",
                  TILE_EDGE[c.color],
                  category === c.id && !query
                    ? "bg-accent text-primary"
                    : "bg-card hover:bg-accent",
                )}
              >
                <span className="line-clamp-2 [overflow-wrap:anywhere]">{c.name}</span>
              </button>
            ))}
            <button
              type="button"
              aria-label="Προσθήκη προϊόντος σε κουμπί"
              onClick={() => setModal("button")}
              className="flex h-14 w-20 shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-border text-primary hover:bg-accent"
            >
              <Plus className="size-7" />
            </button>
          </nav>
        </div>

        {/* Keypad and payment */}
        <aside className="flex shrink-0 flex-col gap-2 md:w-72 lg:w-80">
          <div className="flex min-h-64 flex-1 flex-col overflow-hidden rounded-2xl bg-card shadow-soft">
            <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border px-4">
              <span className="text-[11px] font-semibold leading-tight tracking-wider text-muted-foreground">
                ΠΟΣΟΤΗΤΑ Ή ΕΛΑΒΑ
              </span>
              <span
                className={cn(
                  "text-2xl font-extrabold tabular-nums",
                  entry ? "text-primary" : "text-border",
                )}
              >
                {entry || "0"}
              </span>
            </div>
            <div className="grid min-h-0 flex-1 grid-cols-3 grid-rows-4 gap-px bg-border">
              {KEYS.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => pressKey(k)}
                  className="bg-card text-2xl font-bold text-primary transition active:bg-accent"
                >
                  {k}
                </button>
              ))}
              <button
                type="button"
                aria-label="Διαγραφή ψηφίου"
                onClick={() => setEntry((t) => t.slice(0, -1))}
                className="flex items-center justify-center bg-card text-primary transition active:bg-accent"
              >
                <Delete className="size-7" />
              </button>
            </div>
          </div>

          <div className="rounded-2xl bg-card px-4 py-2 shadow-soft">
            <div className="flex items-end justify-between gap-3">
              <span className="pb-1 text-xs font-bold tracking-[0.2em] text-muted-foreground">
                ΣΥΝΟΛΟ
              </span>
              <span className="text-4xl font-extrabold tabular-nums text-primary">
                {formatMoney(total)}
              </span>
            </div>
            {last && (
              <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-3 border-t border-border pt-1 text-right text-xs font-semibold tabular-nums text-muted-foreground">
                <dt>ΠΡΟΗΓΟΥΜΕΝΗ ΣΥΝ/ΓΗ ({PAYMENT_LABEL[last.payment]})</dt>
                <dd>{formatMoney(last.total)}</dd>
                <dt>ΕΛΑΒΑ</dt>
                <dd>{formatMoney(last.cashGiven ?? last.total)}</dd>
                <dt>ΡΕΣΤΑ</dt>
                <dd>{formatMoney(last.change ?? 0)}</dd>
              </dl>
            )}
          </div>

          <div className="flex gap-2">
            <Btn
              variant="outline"
              className="h-16 w-16 border-transparent px-0 text-pay-card shadow-soft"
              aria-label="Πληρωμή με κάρτα"
              title="Κάρτα"
              disabled={empty}
              onClick={() => finish({ payment: "card" })}
            >
              <CreditCard className="size-7" />
            </Btn>
            <Btn
              variant="outline"
              className="h-16 w-16 border-transparent px-0 text-pay-credit shadow-soft"
              aria-label="Πίστωση / Βερεσέ"
              title="Πίστωση / Βερεσέ"
              disabled={empty}
              onClick={() => setModal("credit")}
            >
              <NotebookPen className="size-7" />
            </Btn>
            <Btn
              variant="charge"
              className="h-16 flex-1 text-xl font-extrabold"
              disabled={empty}
              onClick={charge}
            >
              Χρέωση
            </Btn>
          </div>
        </aside>
      </div>

      {modal === "cash" && (
        <CashModal
          total={total}
          onClose={() => setModal(null)}
          onPay={(cashGiven) => finish({ payment: "cash", cashGiven })}
        />
      )}
      {modal === "credit" && (
        <CreditModal
          total={total}
          onClose={() => setModal(null)}
          onPick={(customerId) => finish({ payment: "credit", customerId })}
        />
      )}
      {modal === "button" && (
        <AddToButtonModal
          groups={categories}
          initial={openCategory?.id ?? categories[0]?.id ?? ""}
          onClose={() => setModal(null)}
          onPicked={(id) => {
            setQuery("");
            setCategory(id);
          }}
        />
      )}
      {modal === "parked" && (
        <Modal title="Αποδείξεις σε αναμονή" onClose={() => setModal(null)}>
          <ul className="space-y-2">
            {state.parked.map((p) => (
              <li
                key={p.id}
                className="flex items-center gap-3 rounded-xl border border-border p-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-bold tabular-nums">{formatMoney(cartTotal(p.lines))}</p>
                  <p className="truncate text-sm text-muted-foreground">
                    {formatTime(p.createdAt)} ·{" "}
                    {p.lines.map((l) => `${l.qty}× ${l.name}`).join(", ")}
                  </p>
                </div>
                <Btn
                  onClick={() => {
                    updatePos((s) => recallParked(s, p.id, stamp()));
                    setModal(null);
                  }}
                >
                  Ανάκληση
                </Btn>
                <Btn
                  variant="outline"
                  size="icon"
                  className="size-12"
                  aria-label="Διαγραφή απόδειξης σε αναμονή"
                  onClick={() => {
                    updatePos((s) => ({ ...s, parked: s.parked.filter((x) => x.id !== p.id) }));
                    if (getPos().parked.length === 0) setModal(null);
                  }}
                >
                  <X className="size-5" />
                </Btn>
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </div>
  );
}

const qtyButton =
  "flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-primary active:scale-95";

/** One receipt line: table columns on a wide receipt, two rows on a narrow one. */
function CartRow({ line, compact }: { line: CartLine; compact: boolean }) {
  const qty = (
    <div className="flex items-center justify-center gap-1.5">
      <button
        type="button"
        aria-label="Μείωση ποσότητας"
        onClick={() => updatePos((s) => ({ ...s, cart: changeQty(s.cart, line.productId, -1) }))}
        className={qtyButton}
      >
        <Minus className="size-5" />
      </button>
      <span className="w-10 text-center text-lg font-bold tabular-nums">{line.qty}</span>
      <button
        type="button"
        aria-label="Αύξηση ποσότητας"
        onClick={() => {
          updatePos((s) => ({ ...s, cart: changeQty(s.cart, line.productId, 1) }));
          warnIfShort(line.productId);
        }}
        className={qtyButton}
      >
        <Plus className="size-5" />
      </button>
    </div>
  );
  const remove = (
    <button
      type="button"
      aria-label={`Διαγραφή ${line.name}`}
      onClick={() => updatePos((s) => ({ ...s, cart: removeLine(s.cart, line.productId) }))}
      className="flex size-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive hover:text-destructive-foreground"
    >
      <X className="size-5" />
    </button>
  );

  if (compact) {
    return (
      <li className="px-3 py-2">
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 flex-1 pt-1.5 text-[15px] font-semibold leading-tight">
            {line.name}
          </p>
          {remove}
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {qty}
            <span className="text-sm tabular-nums text-muted-foreground">
              × {formatMoney(line.price)}
            </span>
          </div>
          <span className="text-lg font-bold tabular-nums">{formatMoney(lineTotal(line))}</span>
        </div>
      </li>
    );
  }
  return (
    <li className="grid grid-cols-[1fr_6rem_10rem_7rem_3rem] items-center gap-2 px-4 py-2">
      <p className="min-w-0 text-base font-semibold leading-tight">{line.name}</p>
      <span className="text-right tabular-nums text-muted-foreground">
        {formatMoney(line.price)}
      </span>
      {qty}
      <span className="text-right text-lg font-bold tabular-nums">
        {formatMoney(lineTotal(line))}
      </span>
      {remove}
    </li>
  );
}

function CashModal({
  total,
  onClose,
  onPay,
}: {
  total: number;
  onClose: () => void;
  onPay: (given: number) => void;
}) {
  const [text, setText] = useState("");
  const given = text ? Number(text.replace(",", ".")) : total;
  const change = calcChange(total, given);
  const enough = change >= 0;

  const press = (key: string) =>
    setText((t) => {
      if (key === "," && (t.includes(",") || t === "")) return t === "" ? "0," : t;
      const [, decimals] = t.split(",");
      if (decimals !== undefined && decimals.length >= 2) return t;
      return t.length >= 8 ? t : t + key;
    });

  const quick = [5, 10, 20, 50].filter((n) => n >= total);

  return (
    <Modal title="Πληρωμή με μετρητά" onClose={onClose}>
      <div className="grid grid-cols-2 gap-3 text-center">
        <div className="rounded-xl bg-muted p-3">
          <p className="text-xs font-semibold tracking-widest text-muted-foreground">ΣΥΝΟΛΟ</p>
          <p className="text-2xl font-extrabold tabular-nums">{formatMoney(total)}</p>
        </div>
        <div className="rounded-xl border-2 border-ring bg-card p-3">
          <p className="text-xs font-semibold tracking-widest text-muted-foreground">ΕΔΩΣΕ</p>
          <p className="text-2xl font-extrabold tabular-nums">
            {text ? `${text} €` : formatMoney(total)}
          </p>
        </div>
      </div>
      <div
        className={cn(
          "mt-3 flex items-center justify-between rounded-xl px-4 py-3",
          enough ? "bg-pay-cash text-pay-foreground" : "bg-destructive text-destructive-foreground",
        )}
      >
        <span className="font-bold tracking-widest">{enough ? "ΡΕΣΤΑ" : "ΥΠΟΛΕΙΠΟΝΤΑΙ"}</span>
        <span className="text-3xl font-extrabold tabular-nums">
          {formatMoney(Math.abs(change))}
        </span>
      </div>
      <div className="mt-3 flex gap-2">
        <Btn variant="outline" className="flex-1" onClick={() => setText("")}>
          Ακριβώς
        </Btn>
        {quick.map((n) => (
          <Btn key={n} variant="outline" className="flex-1" onClick={() => setText(String(n))}>
            {n} €
          </Btn>
        ))}
      </div>
      <div className="mt-3">
        <NumPad onKey={press} onBackspace={() => setText((t) => t.slice(0, -1))} />
      </div>
      <Btn
        variant="cash"
        size="lg"
        className="mt-3 w-full"
        disabled={!enough}
        onClick={() => onPay(given)}
      >
        Ολοκλήρωση πληρωμής
      </Btn>
    </Modal>
  );
}

function CreditModal({
  total,
  onClose,
  onPick,
}: {
  total: number;
  onClose: () => void;
  onPick: (customerId: string) => void;
}) {
  const { customers } = usePos();
  const [search, setSearch] = useState("");
  const q = normalizeText(search);
  const list = customers.filter((c) => normalizeText(c.name).includes(q));
  const canCreate = search.trim() !== "" && !customers.some((c) => normalizeText(c.name) === q);

  return (
    <Modal title={`Πίστωση ${formatMoney(total)} — επιλογή πελάτη`} onClose={onClose}>
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Αναζήτηση ή όνομα νέου πελάτη"
        aria-label="Αναζήτηση πελάτη"
        className={inputClass}
      />
      <ul className="mt-3 space-y-2">
        {list.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => onPick(c.id)}
              className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border border-border px-4 py-2 text-left hover:bg-accent"
            >
              <span className="font-semibold">{c.name}</span>
              <span className="text-sm tabular-nums text-muted-foreground">
                Οφείλει {formatMoney(c.balance)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {list.length === 0 && !canCreate && (
        <p className="py-6 text-center text-muted-foreground">
          Δεν υπάρχουν πελάτες. Γράψτε ένα όνομα για να προσθέσετε.
        </p>
      )}
      {canCreate && (
        <Btn
          variant="credit"
          size="lg"
          className="mt-3 w-full"
          onClick={() => {
            const id = newId();
            updatePos((s) => ({
              ...s,
              customers: [...s.customers, { id, name: search.trim(), phone: "", balance: 0 }],
            }));
            onPick(id);
          }}
        >
          <UserPlus className="size-5" /> Νέος πελάτης «{search.trim()}» και χρέωση
        </Btn>
      )}
    </Modal>
  );
}

/** Fills a bottom-row button: pick a product of the shop's list or make one without barcode. */
function AddToButtonModal({
  groups,
  initial,
  onClose,
  onPicked,
}: {
  groups: QuickGroup[];
  initial: string;
  onClose: () => void;
  onPicked: (groupId: string) => void;
}) {
  const { products } = usePos();
  const [groupId, setGroupId] = useState(initial);
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const group = groups.find((g) => g.id === groupId);
  const q = normalizeText(search);
  const found = useMemo(
    () =>
      q.length < 2
        ? []
        : products
            .filter(
              (p) =>
                normalizeText(p.name).includes(q) ||
                productBarcodes(p).some((code) => code.includes(q)),
            )
            .slice(0, 30),
    [products, q],
  );

  const choose = (id: string) => {
    setGroupId(id);
    onPicked(id);
  };

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parsePrice({ text: price, value: price });
    if (amount === null) {
      toast.error("Η τιμή δεν είναι έγκυρη.");
      return;
    }
    try {
      updatePos((s) => createQuickProduct(s, groupId, { name, price: amount }, newId));
      onPicked(groupId);
      toast.success(`Το «${name.trim()}» μπήκε στο ${group?.name ?? "κουμπί"}.`);
      setName("");
      setPrice("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Το προϊόν δεν προστέθηκε.");
    }
  };

  return (
    <Modal title="Προσθήκη προϊόντος σε κουμπί" onClose={onClose} wide>
      <div className="flex flex-wrap gap-2">
        {groups.map((g) => (
          <button
            key={g.id}
            type="button"
            aria-pressed={g.id === groupId}
            onClick={() => choose(g.id)}
            className={cn(
              "h-11 rounded-xl border-b-4 px-3 text-sm font-semibold shadow-soft",
              TILE_EDGE[g.color],
              g.id === groupId ? "bg-primary text-primary-foreground" : "bg-muted",
            )}
          >
            {g.name}
          </button>
        ))}
      </div>

      <form onSubmit={create} className="mt-4 rounded-xl border border-border p-3">
        <p className="mb-2 text-sm font-bold text-primary">Νέο προϊόν χωρίς barcode</p>
        <div className="grid grid-cols-[1fr_7rem_auto] items-end gap-2">
          <Field label="Όνομα">
            <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Τιμή (€)">
            <input
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              inputMode="decimal"
              placeholder="0,00"
              className={inputClass}
            />
          </Field>
          <Btn type="submit" disabled={!group}>
            <Plus className="size-5" /> Προσθήκη
          </Btn>
        </div>
      </form>

      <div className="mt-4">
        <Field label="Ή διαλέξτε προϊόν που υπάρχει ήδη">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Όνομα ή barcode"
            className={inputClass}
          />
        </Field>
        <ul className="mt-2 space-y-1.5">
          {found.map((p) => {
            const inside = group?.productIds.includes(p.id) ?? false;
            return (
              <li key={p.id}>
                <button
                  type="button"
                  disabled={inside || !group}
                  onClick={() => {
                    updatePos((s) => addToQuickGroup(s, groupId, p.id));
                    onPicked(groupId);
                  }}
                  className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-border px-3 py-1.5 text-left hover:bg-accent disabled:opacity-50"
                >
                  <span className="min-w-0 truncate font-semibold">{p.name}</span>
                  <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                    {inside ? "Υπάρχει ήδη" : formatMoney(p.price)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {q.length >= 2 && found.length === 0 && (
          <p className="py-4 text-center text-muted-foreground">Δεν βρέθηκαν προϊόντα.</p>
        )}
      </div>
    </Modal>
  );
}

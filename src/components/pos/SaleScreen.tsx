import {
  ArrowUpDown,
  ChevronUp,
  CreditCard,
  Delete,
  History,
  Menu,
  Minus,
  Pencil,
  PauseCircle,
  Plus,
  ScanBarcode,
  Search,
  Truck,
  Wallet,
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
  completeWaste,
  lineText,
  lastReceipt,
  toggleRefund,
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
import { DeliveryModal, FindProductModal, SideDrawer, StockTakeModal } from "./QuickTools";
import { QuickGroupsModal } from "./QuickGroupsModal";
import { TillModal } from "./TillModal";
import { PastTransactionsModal } from "./PastTransactions";
import { CloseShiftModal, StartShiftGate } from "./Shift";

type ModalKind =
  | null
  | "cash"
  | "parked"
  | "button"
  | "till"
  | "z"
  | "menu"
  | "find"
  | "delivery"
  | "count"
  | "groups"
  | "past";

/** Thousands of tiles at once make a tablet stutter; the rest are found by search. */
const MAX_TILES = 150;

const KEYS = ["7", "8", "9", "4", "5", "6", "1", "2", "3", "0", ","] as const;

const barButton =
  "relative inline-flex size-12 shrink-0 items-center justify-center rounded-xl bg-card text-primary shadow-soft transition hover:bg-accent active:scale-95 disabled:pointer-events-none disabled:opacity-40";

/** Tells the cashier when the receipt holds more of a product than the shop has; never blocks. */
function warnIfShort(productId: string) {
  const { products, cart } = getPos();
  const product = products.find((p) => p.id === productId);
  const line = cart.find((l) => l.productId === productId);
  const warning = product && !line?.refund ? stockWarning(product, line?.qty ?? 0) : null;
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

function BrandMark() {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full bg-highlight px-6 py-3 text-center text-lg font-extrabold tracking-wide text-highlight-foreground md:px-8 md:py-5 md:text-2xl">
      {SHOP_NAME}
    </span>
  );
}

const labelledBarButton =
  "inline-flex h-12 shrink-0 items-center gap-2 rounded-xl bg-card px-3 font-bold text-primary shadow-soft hover:bg-accent active:scale-95 lg:px-4";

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

  /** On for one receipt only: goods the shop uses up itself, at zero value. */
  const [waste, setWaste] = useState(false);
  const [kindMenu, setKindMenu] = useState(false);
  const total = waste ? 0 : cartTotal(state.cart);
  const last = lastReceipt(state);
  /** The stored shift is known only on the tablet, so the opening form waits for it. */
  const [live, setLive] = useState(false);
  useEffect(() => setLive(true), []);

  /** While on, tapping a product takes it off the open button instead of selling it. */
  const [removing, setRemoving] = useState(false);
  const categories = state.quickGroups;

  const parsedGiven = useMemo(() => {
    if (total <= 0 || !entry) return null;
    return parseTypedAmount(entry);
  }, [total, entry]);

  const isLiveTender = parsedGiven !== null;
  const liveChange = isLiveTender ? calcChange(total, parsedGiven) : 0;
  const hasEnoughTender = isLiveTender && parsedGiven >= total;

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
      toast.success(
        sum < 0
          ? `Απόδειξη #${number} · Επιστροφή ${formatMoney(-sum)} (${PAYMENT_LABEL[input.payment]})`
          : `Απόδειξη #${number} · ${PAYMENT_LABEL[input.payment]} ${formatMoney(sum)}${change}`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Η πώληση δεν ολοκληρώθηκε.");
    }
  };

  /** Cash: an amount typed on the keypad is what the customer gave; otherwise ask. */
  const charge = () => {
    if (waste) {
      try {
        const number = getPos().nextNumber;
        updatePos((s) => completeWaste(s, stamp()));
        toast.success(`Απόδειξη καταστροφής #${number} · το απόθεμα ενημερώθηκε`);
        setWaste(false);
        setEntry("");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Η απόδειξη δεν ολοκληρώθηκε.");
      }
      return;
    }
    // Returns only, or returns equal to the sales: nothing to receive from the customer.
    if (total <= 0) return finish({ payment: "cash" });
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
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setModal("menu")}
          className="inline-flex h-12 min-w-0 shrink items-center gap-2 rounded-full bg-highlight px-4 text-sm font-extrabold tracking-wide text-highlight-foreground transition hover:brightness-105 active:scale-95"
        >
          <Menu className="size-5 shrink-0" />
          <span className="truncate">{SHOP_NAME}</span>
        </button>
        <button
          type="button"
          aria-label="Εύρεση προϊόντος"
          className={labelledBarButton}
          onClick={() => setModal("find")}
        >
          <Search className="size-5" />
          <span className="hidden lg:inline">Εύρεση</span>
        </button>
        <button
          type="button"
          aria-label="Γρήγορη παραλαβή παραγγελίας"
          className={labelledBarButton}
          onClick={() => setModal("delivery")}
        >
          <Truck className="size-5" />
          <span className="hidden lg:inline">Παραλαβή</span>
        </button>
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
          <button
            type="button"
            onClick={() => setModal("till")}
            className="inline-flex h-12 shrink-0 items-center gap-2 rounded-xl bg-card px-4 font-bold text-primary shadow-soft hover:bg-accent"
          >
            <Wallet className="size-5" />
            Ταμείο
          </button>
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
                    <BrandMark />
                    <p className="text-sm">
                      Σκανάρετε ένα προϊόν ή διαλέξτε κατηγορία από κάτω για να ξεκινήσετε.
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-border">
                    {state.cart.map((line) => (
                      <CartRow key={line.productId} line={line} compact={compact} waste={waste} />
                    ))}
                  </ul>
                )}
                <div ref={listEnd} />
              </div>
              <div className="relative border-t border-border">
                {kindMenu && (
                  <div
                    role="menu"
                    className="absolute inset-x-2 bottom-full mb-1 overflow-hidden rounded-xl border border-border bg-card shadow-tile"
                  >
                    {[
                      { on: false, label: "Απόδειξη λιανικής πώλησης", hint: "Κανονική πώληση" },
                      {
                        on: true,
                        label: "Απόδειξη καταστροφής",
                        hint: "Κατανάλωση καταστήματος: μηδενική αξία, αφαιρείται από το απόθεμα",
                      },
                    ].map((o) => (
                      <button
                        key={o.label}
                        type="button"
                        role="menuitemradio"
                        aria-checked={waste === o.on}
                        onClick={() => {
                          setWaste(o.on);
                          setKindMenu(false);
                        }}
                        className={cn(
                          "flex min-h-14 w-full flex-col justify-center px-4 py-2 text-left hover:bg-accent",
                          waste === o.on && "bg-accent",
                        )}
                      >
                        <span className="font-bold text-primary">{o.label}</span>
                        <span className="text-xs text-muted-foreground">{o.hint}</span>
                      </button>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={kindMenu}
                  onClick={() => setKindMenu((v) => !v)}
                  className={cn(
                    "flex h-11 w-full items-center justify-center gap-2 text-xs font-bold tracking-wider transition active:bg-accent",
                    waste
                      ? "bg-destructive text-destructive-foreground"
                      : "text-primary hover:bg-accent",
                  )}
                >
                  {waste ? "ΑΠΟΔΕΙΞΗ ΚΑΤΑΣΤΡΟΦΗΣ" : "ΑΠΟΔΕΙΞΗ ΛΙΑΝΙΚΗΣ ΠΩΛΗΣΗΣ"}
                  <ChevronUp className={cn("size-4 transition", kindMenu && "rotate-180")} />
                </button>
              </div>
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
                          onClick={() => {
                            if (takingOff && openCategory) {
                              updatePos((s) => removeFromQuickGroup(s, openCategory.id, p.id));
                              return;
                            }
                            add(p);
                            // Found by typing: the suggestions go away once one is chosen.
                            if (query) setQuery("");
                          }}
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
                {total > 0 && entry ? "ΕΛΑΒΑ (€)" : "ΠΟΣΟΤΗΤΑ Ή ΕΛΑΒΑ"}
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
            <button
              type="button"
              onClick={() => setModal("past")}
              className="mt-1 flex h-11 w-full items-center justify-between gap-2 rounded-lg border-t border-border px-1 text-xs font-bold tracking-wide text-primary hover:bg-accent active:bg-accent"
            >
              <span className="flex items-center gap-1.5">
                <ArrowUpDown className="size-4" /> ΠΡΟΗΓΟΥΜΕΝΕΣ ΣΥΝ/ΓΕΣ
              </span>
              <span className="tabular-nums">{formatMoney(last?.total ?? 0)}</span>
            </button>
            {isLiveTender ? (
              <dl className="grid grid-cols-[1fr_auto] gap-x-3 text-right text-xs font-semibold tabular-nums text-muted-foreground">
                <dt>ΕΛΑΒΑ</dt>
                <dd className="text-primary">{formatMoney(parsedGiven)}</dd>
                <dt>ΡΕΣΤΑ</dt>
                <dd
                  className={cn(
                    hasEnoughTender
                      ? "font-extrabold text-emerald-600 dark:text-emerald-400"
                      : "text-muted-foreground",
                  )}
                >
                  {hasEnoughTender ? formatMoney(liveChange) : "0,00 €"}
                </dd>
              </dl>
            ) : (
              last && (
                <dl className="grid grid-cols-[1fr_auto] gap-x-3 text-right text-xs font-semibold tabular-nums text-muted-foreground">
                  <dt>ΕΛΑΒΑ</dt>
                  <dd>{formatMoney(last.cashGiven ?? last.total)}</dd>
                  <dt>ΡΕΣΤΑ</dt>
                  <dd>{formatMoney(last.change ?? 0)}</dd>
                </dl>
              )
            )}
          </div>

          <div className="flex gap-2">
            <Btn
              variant="outline"
              className="h-16 w-16 border-transparent px-0 text-pay-card shadow-soft"
              aria-label="Πληρωμή με κάρτα"
              title="Κάρτα"
              disabled={empty || waste}
              onClick={() => finish({ payment: "card" })}
            >
              <CreditCard className="size-7" />
            </Btn>
            <Btn
              variant={waste ? "danger" : "charge"}
              className="h-16 flex-1 text-xl font-extrabold"
              disabled={empty}
              onClick={charge}
            >
              {waste ? "Καταστροφή" : total < 0 ? "Επιστροφή" : "Χρέωση"}
            </Btn>
          </div>
        </aside>
      </div>

      {modal === "till" && (
        <TillModal onClose={() => setModal(null)} onCloseShift={() => setModal("z")} />
      )}
      {modal === "z" && <CloseShiftModal onClose={() => setModal(null)} />}
      {modal === "past" && <PastTransactionsModal onClose={() => setModal(null)} />}
      {live && !state.shift && modal !== "z" && <StartShiftGate />}
      {modal === "menu" && (
        <SideDrawer
          onClose={() => setModal(null)}
          onCount={() => setModal("count")}
          onGroups={() => setModal("groups")}
        />
      )}
      {modal === "find" && <FindProductModal onClose={() => setModal(null)} onPick={add} />}
      {modal === "delivery" && <DeliveryModal onClose={() => setModal(null)} />}
      {modal === "count" && <StockTakeModal onClose={() => setModal(null)} />}
      {modal === "groups" && <QuickGroupsModal onClose={() => setModal(null)} />}
      {modal === "cash" && (
        <CashModal
          total={total}
          onClose={() => setModal(null)}
          onPay={(cashGiven) => finish({ payment: "cash", cashGiven })}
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
                    {formatTime(p.createdAt)} · {p.lines.map(lineText).join(", ")}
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

/** How far a receipt line must be dragged to become a return. */
const SWIPE_DISTANCE = 70;

const qtyButton =
  "flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-primary active:scale-95";

/** One receipt line: table columns on a wide receipt, two rows on a narrow one. */
function CartRow({ line, compact, waste }: { line: CartLine; compact: boolean; waste: boolean }) {
  // Dragging the line sideways turns it into a return of the product, and back.
  const [dx, setDx] = useState(0);
  const dragFrom = useRef<number | null>(null);
  const refund = line.refund === true && !waste;
  const price = waste ? 0 : line.price;
  const sum = waste ? 0 : lineTotal(line);
  const swipe = waste
    ? {}
    : {
        onPointerDown: (e: React.PointerEvent<HTMLLIElement>) => {
          if ((e.target as Element).closest("button")) return;
          dragFrom.current = e.clientX;
          e.currentTarget.setPointerCapture(e.pointerId);
        },
        onPointerMove: (e: React.PointerEvent<HTMLLIElement>) => {
          if (dragFrom.current === null) return;
          setDx(Math.max(-140, Math.min(140, e.clientX - dragFrom.current)));
        },
        onPointerUp: (e: React.PointerEvent<HTMLLIElement>) => {
          if (dragFrom.current === null) return;
          const moved = e.clientX - dragFrom.current;
          dragFrom.current = null;
          setDx(0);
          if (Math.abs(moved) < SWIPE_DISTANCE) return;
          updatePos((s) => ({ ...s, cart: toggleRefund(s.cart, line.productId) }));
          toast(refund ? `Πώληση: ${line.name}` : `Επιστροφή: ${line.name}`, {
            id: `refund-${line.productId}`,
          });
        },
        onPointerCancel: () => {
          dragFrom.current = null;
          setDx(0);
        },
        style: { transform: dx ? `translateX(${dx}px)` : undefined, touchAction: "pan-y" },
      };
  const rowClass = cn(
    "select-none",
    dx === 0 && "transition-transform",
    Math.abs(dx) >= SWIPE_DISTANCE && "bg-accent",
    refund && "bg-destructive/10 text-destructive",
  );
  const title = (
    <>
      {refund && (
        <span className="mr-2 rounded-md bg-destructive px-1.5 py-0.5 text-[11px] font-bold tracking-wider text-destructive-foreground">
          ΕΠΙΣΤΡΟΦΗ
        </span>
      )}
      {line.name}
    </>
  );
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
      <li className={cn("px-3 py-2", rowClass)} {...swipe}>
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 flex-1 pt-1.5 text-[15px] font-semibold leading-tight">{title}</p>
          {remove}
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {qty}
            <span className="text-sm tabular-nums text-muted-foreground">
              × {formatMoney(price)}
            </span>
          </div>
          <span className="text-lg font-bold tabular-nums">{formatMoney(sum)}</span>
        </div>
      </li>
    );
  }
  return (
    <li
      className={cn(
        "grid grid-cols-[1fr_6rem_10rem_7rem_3rem] items-center gap-2 px-4 py-2",
        rowClass,
      )}
      {...swipe}
    >
      <p className="min-w-0 text-base font-semibold leading-tight">{title}</p>
      <span className="text-right tabular-nums text-muted-foreground">{formatMoney(price)}</span>
      {qty}
      <span className="text-right text-lg font-bold tabular-nums">{formatMoney(sum)}</span>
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
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const group = groups.find((g) => g.id === groupId);
  /** What is typed as the name also looks up the shop's list, so a few letters are enough. */
  const q = normalizeText(name);
  const found = useMemo(
    () =>
      q === ""
        ? []
        : products
            .filter(
              (p) =>
                normalizeText(p.name).includes(q) ||
                productBarcodes(p).some((code) => code.includes(q)),
            )
            .sort(
              (a, b) =>
                Number(normalizeText(b.name).startsWith(q)) -
                Number(normalizeText(a.name).startsWith(q)),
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

      <form onSubmit={create} className="mt-4">
        <div className="grid grid-cols-[1fr_6rem_auto] items-end gap-2">
          <Field label="Όνομα ή barcode προϊόντος">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Γράψτε τα πρώτα γράμματα"
              autoComplete="off"
              autoFocus
              className={inputClass}
            />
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
          <Btn type="submit" disabled={!group || !name.trim()}>
            <Plus className="size-5" /> Νέο
          </Btn>
        </div>
      </form>

      <div className="mt-3">
        <p className="text-sm font-semibold text-muted-foreground">
          {q === ""
            ? "Γράψτε μερικά γράμματα και διαλέξτε το προϊόν από τις προτάσεις."
            : found.length > 0
              ? "Προτάσεις από τον κατάλογο — πατήστε το σωστό προϊόν:"
              : "Δεν υπάρχει στον κατάλογο. Βάλτε τιμή και πατήστε «Νέο» για να το φτιάξετε."}
        </p>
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
                    toast.success(`Το «${p.name}» μπήκε στο ${group?.name ?? "κουμπί"}.`);
                    setName("");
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

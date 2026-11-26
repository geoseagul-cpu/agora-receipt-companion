import { Link } from "@tanstack/react-router";
import {
  Banknote,
  CreditCard,
  Minus,
  NotebookPen,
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
import {
  SHOP_NAME,
  addToCart,
  calcChange,
  cartTotal,
  changeQty,
  completeSale,
  findByBarcode,
  stockWarning,
  formatMoney,
  formatTime,
  lineTotal,
  normalizeText,
  productBarcodes,
  parkCart,
  recallParked,
  removeLine,
  type SaleInput,
} from "@/lib/pos/logic";
import { getPos, newId, stamp, updatePos, usePos } from "@/lib/pos/store";
import type { Product } from "@/lib/pos/types";
import { Btn, Modal, NumPad, TILE_CLASS, inputClass } from "./ui";

type ModalKind = null | "cash" | "credit" | "parked";

/** Thousands of tiles at once make a tablet stutter; the rest are found by search. */
const MAX_TILES = 150;

/** Tells the cashier when the receipt holds more of a product than the shop has; never blocks. */
function warnIfShort(productId: string) {
  const { products, cart } = getPos();
  const product = products.find((p) => p.id === productId);
  const qty = cart.find((l) => l.productId === productId)?.qty ?? 0;
  const warning = product ? stockWarning(product, qty) : null;
  if (warning) toast.warning(warning, { id: `stock-${productId}` });
}

export function SaleScreen() {
  const state = usePos();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [modal, setModal] = useState<ModalKind>(null);
  const listEnd = useRef<HTMLDivElement>(null);

  const total = cartTotal(state.cart);
  const itemCount = state.cart.reduce((n, l) => n + l.qty, 0);

  const categories = useMemo(
    () => state.categories.filter((c) => state.products.some((p) => p.categoryId === c.id)),
    [state.categories, state.products],
  );

  const visible = useMemo(() => {
    const q = normalizeText(query);
    return state.products.filter((p) => {
      if (q) {
        return (
          normalizeText(p.name).includes(q) || productBarcodes(p).some((code) => code.includes(q))
        );
      }
      return category === "all" || p.categoryId === category;
    });
  }, [state.products, query, category]);

  const add = useCallback((product: Product) => {
    updatePos((s) => ({ ...s, cart: addToCart(s.cart, product) }));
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
      const change =
        input.payment === "cash" && input.cashGiven !== undefined
          ? ` · Ρέστα ${formatMoney(calcChange(sum, input.cashGiven))}`
          : "";
      toast.success(`Απόδειξη #${number} · ${formatMoney(sum)}${change}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Η πώληση δεν ολοκληρώθηκε.");
    }
  };

  const park = () => {
    updatePos((s) => parkCart(s, stamp()));
    toast("Η απόδειξη μπήκε σε αναμονή");
  };

  const empty = state.cart.length === 0;

  return (
    <div className="flex min-h-dvh flex-col bg-background md:h-dvh md:flex-row md:overflow-hidden">
      {/* Receipt */}
      <section className="order-2 flex min-h-[45dvh] flex-col bg-panel text-panel-foreground md:order-1 md:min-h-0 md:w-[35%] md:shrink-0">
        <header className="flex items-center justify-between gap-3 border-b border-panel-border px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-base font-extrabold tracking-wide">{SHOP_NAME}</p>
            <p className="text-xs text-panel-muted">Απόδειξη #{state.nextNumber}</p>
          </div>
          <span className="shrink-0 rounded-full bg-panel-raised px-3 py-1 text-xs font-semibold text-panel-muted">
            {itemCount} {itemCount === 1 ? "είδος" : "είδη"}
          </span>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
          {empty ? (
            <div className="flex h-full min-h-32 flex-col items-center justify-center gap-2 px-6 text-center text-panel-muted">
              <ScanBarcode className="size-10 opacity-60" />
              <p className="text-sm">Σκανάρετε ή πατήστε ένα προϊόν για να ξεκινήσετε.</p>
            </div>
          ) : (
            <ul className="space-y-1.5">
              {state.cart.map((line) => (
                <li key={line.productId} className="rounded-xl bg-panel-raised px-3 py-2">
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 flex-1 text-[15px] font-semibold leading-tight">
                      {line.name}
                    </p>
                    <button
                      type="button"
                      aria-label={`Διαγραφή ${line.name}`}
                      onClick={() =>
                        updatePos((s) => ({ ...s, cart: removeLine(s.cart, line.productId) }))
                      }
                      className="-mr-1 -mt-1 flex size-9 shrink-0 items-center justify-center rounded-lg text-panel-muted hover:bg-destructive hover:text-destructive-foreground"
                    >
                      <X className="size-5" />
                    </button>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label="Μείωση ποσότητας"
                        onClick={() =>
                          updatePos((s) => ({ ...s, cart: changeQty(s.cart, line.productId, -1) }))
                        }
                        className="flex size-10 items-center justify-center rounded-lg border border-panel-border bg-panel active:scale-95"
                      >
                        <Minus className="size-5" />
                      </button>
                      <span className="w-9 text-center text-lg font-bold tabular-nums">
                        {line.qty}
                      </span>
                      <button
                        type="button"
                        aria-label="Αύξηση ποσότητας"
                        onClick={() => {
                          updatePos((s) => ({ ...s, cart: changeQty(s.cart, line.productId, 1) }));
                          warnIfShort(line.productId);
                        }}
                        className="flex size-10 items-center justify-center rounded-lg border border-panel-border bg-panel active:scale-95"
                      >
                        <Plus className="size-5" />
                      </button>
                      <span className="ml-1 text-sm tabular-nums text-panel-muted">
                        × {formatMoney(line.price)}
                      </span>
                    </div>
                    <span className="text-lg font-bold tabular-nums">
                      {formatMoney(lineTotal(line))}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div ref={listEnd} />
        </div>

        <footer className="space-y-2.5 border-t border-panel-border p-3">
          <div className="flex items-end justify-between gap-3">
            <span className="pb-1 text-sm font-bold tracking-[0.2em] text-panel-muted">ΣΥΝΟΛΟ</span>
            <span className="text-4xl font-extrabold tabular-nums text-highlight lg:text-5xl">
              {formatMoney(total)}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Btn variant="panel" onClick={park} disabled={empty}>
              <PauseCircle className="size-5" /> Αναμονή
            </Btn>
            <Btn
              variant="panel"
              onClick={() => setModal("parked")}
              disabled={state.parked.length === 0}
            >
              Ανάκληση
              <span className="rounded-full bg-highlight px-2 text-sm text-highlight-foreground">
                {state.parked.length}
              </span>
            </Btn>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Btn variant="cash" size="pay" disabled={empty} onClick={() => setModal("cash")}>
              <Banknote className="size-6" /> Μετρητά
            </Btn>
            <Btn
              variant="card"
              size="pay"
              disabled={empty}
              onClick={() => finish({ payment: "card" })}
            >
              <CreditCard className="size-6" /> Κάρτα
            </Btn>
            <Btn variant="credit" size="pay" disabled={empty} onClick={() => setModal("credit")}>
              <NotebookPen className="size-6" />{" "}
              <span className="leading-none">Πίστωση / Βερεσέ</span>
            </Btn>
          </div>
        </footer>
      </section>

      {/* Products */}
      <section className="order-1 flex max-h-[55dvh] min-w-0 flex-1 flex-col md:order-2 md:max-h-none md:min-h-0">
        <div className="flex items-center gap-2 p-3 pb-2">
          <div className="relative min-w-0 flex-1">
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
              className={cn(inputClass, "h-14 pl-12 pr-12 text-lg")}
            />
            {query && (
              <button
                type="button"
                aria-label="Καθαρισμός αναζήτησης"
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent"
              >
                <X className="size-5" />
              </button>
            )}
          </div>
          <Link
            to="/admin"
            aria-label="Διαχείριση"
            className="inline-flex h-14 shrink-0 items-center gap-2 rounded-xl bg-primary px-4 font-semibold text-primary-foreground hover:bg-primary/90"
          >
            <Settings className="size-5" />
            <span className="hidden sm:inline">Διαχείριση</span>
          </Link>
        </div>

        <div className="flex gap-2 overflow-x-auto px-3 pb-2 [scrollbar-width:none]">
          {[{ id: "all", name: "Όλα" }, ...categories].map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setCategory(c.id);
                setQuery("");
              }}
              className={cn(
                "h-12 shrink-0 rounded-xl border px-5 text-base font-semibold transition",
                category === c.id && !query
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-foreground hover:bg-accent",
              )}
            >
              {c.name}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          {visible.length === 0 ? (
            <p className="py-16 text-center text-muted-foreground">Δεν βρέθηκαν προϊόντα.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {visible.slice(0, MAX_TILES).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => add(p)}
                  className={cn(
                    "flex min-h-24 flex-col justify-between rounded-2xl p-3 text-left text-tile-foreground shadow-tile transition active:translate-y-0.5 active:brightness-90 lg:min-h-28",
                    TILE_CLASS[p.color],
                  )}
                >
                  <span className="line-clamp-2 text-base font-bold leading-tight lg:text-lg">
                    {p.name}
                  </span>
                  <span className="self-end rounded-lg bg-foreground/25 px-2 py-0.5 text-base font-bold tabular-nums">
                    {formatMoney(p.price)}
                  </span>
                </button>
              ))}
            </div>
          )}
          {visible.length > MAX_TILES && (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Εμφανίζονται τα πρώτα {MAX_TILES} από {visible.length}. Γράψτε όνομα ή σκανάρετε για
              τα υπόλοιπα.
            </p>
          )}
        </div>
      </section>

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

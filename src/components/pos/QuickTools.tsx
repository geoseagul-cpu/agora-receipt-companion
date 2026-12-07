import { Link } from "@tanstack/react-router";
import { ClipboardList, Layers, Warehouse, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  SHOP_NAME,
  countStock,
  findByBarcode,
  formatDate,
  formatMoney,
  formatTime,
  normalizeText,
  parseAmountText,
  parseCount,
  partyOptions,
  receiveDelivery,
  searchProducts,
  stockOf,
  suggestParties,
  type FindMode,
} from "@/lib/pos/logic";
import { applyScannerStocktake } from "@/lib/pos/scannerSync";
import { ScannerTransferTools } from "./scanner/ScannerTransferTools";
import { newId, stamp, updatePos, usePos } from "@/lib/pos/store";
import type { Product } from "@/lib/pos/types";
import { Btn, Field, Modal, NumPad, inputClass } from "./ui";

/** A name field that lists the known names under it while typing; made for touch screens. */
export function PartyInput({
  label,
  value,
  onChange,
  options,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const found = suggestParties(options, value);
  const chosen = found.length === 1 && normalizeText(found[0] ?? "") === normalizeText(value);
  return (
    <div>
      <Field label={label}>
        <input
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          placeholder={placeholder}
          autoComplete="off"
          className={inputClass}
        />
      </Field>
      {open && found.length > 0 && !chosen && (
        <ul
          role="listbox"
          aria-label={`Λίστα: ${label}`}
          className="mt-1 max-h-48 divide-y divide-border overflow-y-auto rounded-xl border border-border bg-card shadow-soft"
        >
          {found.map((name) => (
            <li key={name}>
              <button
                type="button"
                role="option"
                aria-selected={false}
                // Keeps the field focused, so the tap is not lost when the list closes.
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(name);
                  setOpen(false);
                }}
                className="flex min-h-12 w-full items-center px-4 text-left font-semibold hover:bg-accent active:bg-accent"
              >
                {name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const drawerItem =
  "flex h-16 w-full items-center gap-3 rounded-xl px-4 text-left text-lg font-bold transition hover:bg-primary-foreground/15 active:bg-primary-foreground/15";

/** The menu behind the shop's name: stock take, the way to the back office and the shortcuts. */
export function SideDrawer({
  onClose,
  onCount,
  onGroups,
}: {
  onClose: () => void;
  onCount: () => void;
  onGroups: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 bg-foreground/55" onClick={onClose}>
      <nav
        role="dialog"
        aria-modal="true"
        aria-label="Μενού καταστήματος"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-72 max-w-[85vw] flex-col gap-1 bg-primary p-3 text-primary-foreground shadow-2xl"
      >
        <div className="mb-2 flex items-center justify-between gap-2 border-b border-primary-foreground/20 pb-3 pl-2">
          <p className="min-w-0 truncate font-extrabold tracking-wide">{SHOP_NAME}</p>
          <button
            type="button"
            aria-label="Κλείσιμο μενού"
            onClick={onClose}
            className="flex size-11 shrink-0 items-center justify-center rounded-lg hover:bg-primary-foreground/15"
          >
            <X className="size-5" />
          </button>
        </div>
        <button type="button" className={drawerItem} onClick={onCount}>
          <ClipboardList className="size-6" /> Απογραφή
        </button>
        <Link to="/admin" className={drawerItem}>
          <Warehouse className="size-6" /> Back Office
        </Link>
        <button type="button" className={drawerItem} onClick={onGroups}>
          <Layers className="size-6" /> Διαχείριση συντομεύσεων
        </button>
      </nav>
    </div>
  );
}

const MODES: { id: FindMode; label: string }[] = [
  { id: "name", label: "Με Όνομα" },
  { id: "barcode", label: "Με Barcode" },
];

/** Finds a product by name or barcode and hands it to the open receipt. */
export function FindProductModal({
  onClose,
  onPick,
}: {
  onClose: () => void;
  onPick: (product: Product) => void;
}) {
  const { products } = usePos();
  const [mode, setMode] = useState<FindMode>("name");
  const [text, setText] = useState("");
  const found = useMemo(() => searchProducts(products, text, mode), [products, text, mode]);

  const pick = (product: Product) => {
    onPick(product);
    onClose();
  };

  const submit = () => {
    const exact = mode === "barcode" ? findByBarcode(products, text) : undefined;
    const only = exact ?? (found.length === 1 ? found[0] : undefined);
    if (only) pick(only);
    else if (text.trim() && found.length === 0) toast.error(`Δεν βρέθηκε προϊόν: ${text.trim()}`);
  };

  return (
    <Modal title="Εύρεση προϊόντος" onClose={onClose} wide>
      <div className="grid grid-cols-2 gap-2">
        {MODES.map((m) => (
          <Btn
            key={m.id}
            variant={m.id === mode ? "primary" : "outline"}
            size="lg"
            aria-pressed={m.id === mode}
            onClick={() => {
              setMode(m.id);
              setText("");
            }}
          >
            {m.label}
          </Btn>
        ))}
      </div>
      <input
        key={mode}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") submit();
        }}
        inputMode={mode === "barcode" ? "numeric" : "text"}
        enterKeyHint="search"
        placeholder={
          mode === "name" ? "Γράψτε το όνομα του προϊόντος" : "Γράψτε ή σκανάρετε το barcode"
        }
        aria-label={mode === "name" ? "Όνομα προϊόντος" : "Barcode προϊόντος"}
        autoComplete="off"
        autoFocus
        className={cn(inputClass, "mt-3 h-14 text-lg")}
      />
      <ul className="mt-3 space-y-1.5">
        {found.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => pick(p)}
              className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border border-border px-4 py-1.5 text-left hover:bg-accent active:bg-accent"
            >
              <span className="min-w-0">
                <span className="block truncate font-semibold">{p.name}</span>
                {mode === "barcode" && (
                  <span className="block text-xs tabular-nums text-muted-foreground">
                    {p.barcode}
                  </span>
                )}
              </span>
              <span className="shrink-0 font-bold tabular-nums text-primary">
                {formatMoney(p.price)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {text.trim() !== "" && found.length === 0 && (
        <p className="py-6 text-center text-muted-foreground">Δεν βρέθηκαν προϊόντα.</p>
      )}
    </Modal>
  );
}

/** Notes a delivery from a supplier and what was paid for it from the drawer. */
export function DeliveryModal({ onClose }: { onClose: () => void }) {
  const state = usePos();
  const [supplier, setSupplier] = useState("");
  const [docNumber, setDocNumber] = useState("");
  const [note, setNote] = useState("");
  const [paid, setPaid] = useState("");
  /** The delivery carries the time the form was opened. */
  const [opened] = useState(() => new Date().toISOString());

  const save = () => {
    try {
      const amount = paid.trim() === "" ? 0 : parseAmountText(paid);
      if (amount === null) throw new Error("Γράψτε το ποσό πληρωμής, π.χ. 45,80.");
      updatePos((s) =>
        receiveDelivery(
          s,
          { supplier, docNumber, note, paid: amount },
          { ...stamp(), now: opened },
        ),
      );
      toast.success(
        amount > 0
          ? `Παραλαβή από ${supplier.trim()} · πληρωμή ${formatMoney(amount)}`
          : `Παραλαβή από ${supplier.trim()} · χωρίς πληρωμή`,
      );
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Η παραλαβή δεν καταχωρήθηκε.");
    }
  };

  return (
    <Modal title="Γρήγορη παραλαβή παραγγελίας" onClose={onClose} wide>
      <div className="space-y-3">
        <PartyInput
          label="Προμηθευτής"
          value={supplier}
          onChange={setSupplier}
          options={partyOptions(state)}
          placeholder="Πατήστε για τη λίστα ή γράψτε όνομα"
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Αριθμός παραστατικού">
            <input
              value={docNumber}
              onChange={(e) => setDocNumber(e.target.value)}
              autoComplete="off"
              className={inputClass}
            />
          </Field>
          <div>
            <span className="mb-1.5 block text-sm font-medium text-muted-foreground">
              Ημερομηνία και ώρα
            </span>
            <p className="flex h-12 items-center rounded-xl bg-muted px-4 font-semibold tabular-nums">
              {formatDate(opened)} · {formatTime(opened)}
            </p>
          </div>
        </div>
        <Field label="Σημειώσεις">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            autoComplete="off"
            className={inputClass}
          />
        </Field>
        <Field label="Πληρωμή προς τον προμηθευτή για αυτή την παραλαβή (€)">
          <input
            value={paid}
            onChange={(e) => setPaid(e.target.value)}
            inputMode="decimal"
            placeholder="0,00"
            autoComplete="off"
            className={cn(inputClass, "h-14 text-right text-xl font-bold tabular-nums")}
          />
        </Field>
        <p className="text-sm text-muted-foreground">
          Το ποσό βγαίνει από τα μετρητά του συρταριού και φαίνεται στο Ζ ως πληρωμή. Αφήστε το κενό
          αν δεν πληρώσατε τώρα.
        </p>
        <Btn variant="charge" size="lg" className="w-full" onClick={save}>
          Παραλαβή παραγγελίας
        </Btn>
      </div>
    </Modal>
  );
}

/** Stock take at the till: find a product, type what is on the shelf, and the stock follows. */
export function StockTakeModal({ onClose }: { onClose: () => void }) {
  const state = usePos();
  const [sessionId] = useState(newId);
  const [text, setText] = useState("");
  const [productId, setProductId] = useState<string | null>(null);
  const [counted, setCounted] = useState("");
  const searchBox = useRef<HTMLInputElement>(null);

  const product = state.products.find((p) => p.id === productId);
  const found = useMemo(() => {
    const byName = searchProducts(state.products, text, "name", 20);
    const seen = new Set(byName.map((p) => p.id));
    const byCode = searchProducts(state.products, text, "barcode", 20).filter(
      (p) => !seen.has(p.id),
    );
    return [...byName, ...byCode].slice(0, 20);
  }, [state.products, text]);
  const lines = state.stockTakes.find((t) => t.id === sessionId)?.lines ?? [];

  const choose = (p: Product) => {
    setProductId(p.id);
    setCounted("");
    setText("");
  };

  const submitSearch = () => {
    const only = findByBarcode(state.products, text) ?? (found.length === 1 ? found[0] : undefined);
    if (only) choose(only);
    else if (text.trim() && found.length === 0) toast.error(`Δεν βρέθηκε προϊόν: ${text.trim()}`);
  };

  const save = () => {
    if (!product) return;
    try {
      const value = parseCount(counted);
      if (value === null) throw new Error("Γράψτε πόσα τεμάχια μετρήσατε.");
      updatePos((s) =>
        countStock(
          s,
          { sessionId, productId: product.id, counted: value },
          new Date().toISOString(),
        ),
      );
      toast.success(`${product.name}: απόθεμα ${value}`);
      setProductId(null);
      setCounted("");
      searchBox.current?.focus();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Το απόθεμα δεν ενημερώθηκε.");
    }
  };

  return (
    <Modal title="Απογραφή" onClose={onClose} wide>
      <div className="mb-3 flex flex-wrap gap-2">
        <ScannerTransferTools
          mode="stocktake"
          onApply={(payload) => {
            updatePos((s) =>
              applyScannerStocktake(s, payload, sessionId, new Date().toISOString()),
            );
            toast.success("Η απογραφή καταχωρήθηκε.");
          }}
        />
      </div>
      <input
        ref={searchBox}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") submitSearch();
        }}
        enterKeyHint="search"
        placeholder="Σκανάρετε barcode ή γράψτε όνομα προϊόντος"
        aria-label="Προϊόν για απογραφή"
        autoComplete="off"
        autoFocus
        className={cn(inputClass, "h-14 text-lg")}
      />
      {found.length > 0 && (
        <ul className="mt-2 max-h-56 space-y-1.5 overflow-y-auto">
          {found.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => choose(p)}
                className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-border px-4 py-1.5 text-left hover:bg-accent active:bg-accent"
              >
                <span className="min-w-0 truncate font-semibold">{p.name}</span>
                <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                  Στοκ {stockOf(p)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {product && (
        <div className="mt-3 grid gap-4 rounded-2xl border border-border p-4 sm:grid-cols-2">
          <div className="min-w-0">
            <p className="text-xl font-extrabold leading-tight">{product.name}</p>
            <p className="text-sm text-muted-foreground">
              {state.categories.find((c) => c.id === product.categoryId)?.name ?? "—"}
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-center">
              <div className="rounded-xl bg-muted p-3">
                <dt className="text-xs font-semibold tracking-widest text-muted-foreground">
                  ΣΤΟΚ ΣΥΣΤΗΜΑΤΟΣ
                </dt>
                <dd className="text-3xl font-extrabold tabular-nums" data-testid="system-stock">
                  {stockOf(product)}
                </dd>
              </div>
              <div className="rounded-xl border-2 border-ring p-3">
                <dt className="text-xs font-semibold tracking-widest text-muted-foreground">
                  ΜΕΤΡΗΣΑ
                </dt>
                <dd className="text-3xl font-extrabold tabular-nums" data-testid="counted-stock">
                  {counted || "—"}
                </dd>
              </div>
            </dl>
            <Btn
              variant="charge"
              size="lg"
              className="mt-3 w-full"
              disabled={counted === ""}
              onClick={save}
            >
              Ενημέρωση Αποθέματος
            </Btn>
          </div>
          <NumPad
            decimal={false}
            onKey={(k) => setCounted((t) => (t.length >= 5 ? t : t + k))}
            onBackspace={() => setCounted((t) => t.slice(0, -1))}
          />
        </div>
      )}

      {!product && text === "" && lines.length === 0 && (
        <p className="py-8 text-center text-muted-foreground">
          Βρείτε ένα προϊόν, γράψτε πόσα τεμάχια έχει το ράφι και πατήστε «Ενημέρωση Αποθέματος».
        </p>
      )}

      {lines.length > 0 && (
        <section aria-label="Προϊόντα αυτής της απογραφής" className="mt-4">
          <p className="text-sm font-bold text-muted-foreground">
            Μετρήθηκαν σε αυτή την απογραφή: {lines.length}
          </p>
          <ul className="mt-2 divide-y divide-border rounded-xl border border-border text-sm">
            {[...lines].reverse().map((l) => (
              <li key={l.productId} className="flex items-center gap-3 px-3 py-2">
                <span className="min-w-0 flex-1 truncate font-semibold">{l.name}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {l.before} → <span className="font-bold text-foreground">{l.after}</span>
                </span>
                <span
                  className={cn(
                    "w-12 shrink-0 text-right font-bold tabular-nums",
                    l.after < l.before && "text-destructive",
                  )}
                >
                  {l.after - l.before > 0 ? "+" : ""}
                  {l.after - l.before}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Modal>
  );
}

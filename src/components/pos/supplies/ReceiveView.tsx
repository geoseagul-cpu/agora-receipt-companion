import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  Banknote,
  Download,
  FileUp,
  Info,
  Minus,
  PackageCheck,
  Plus,
  Save,
  Search,
  Trash2,
} from "lucide-react";
import {
  deleteSupplyDraft,
  docTotals,
  lineMargin,
  lineNet,
  quickPaymentFor,
  saveSupplyDoc,
  supplyDocsToCsv,
  supplyLineFor,
  type SupplyDocInput,
} from "@/lib/pos/supply";
import {
  formatDate,
  formatMoney,
  supplierOptions,
  hasBarcode,
  productBarcodes,
  stockOf,
} from "@/lib/pos/logic";
import { parseScannerJson } from "@/lib/pos/scannerTransfer";
import { usePos, updatePos } from "@/lib/pos/store";
import type { Product, SupplyDoc, SupplyDocType, SupplyLine } from "@/lib/pos/types";
import { Btn, Field, Modal, downloadCsv, inputClass } from "../ui";
import type { SuppliesViewProps } from "./shared";

/* ------------------------------------------------------------------ */
/* Adapters — adjust here if your project types differ                 */
/* ------------------------------------------------------------------ */

/** Receiving document types. Extend this list if SupplyDocType gains more values. */
const DOC_TYPE_OPTIONS: { value: SupplyDocType; label: string }[] = [
  { value: "invoice", label: "Τιμολόγιο" },
  { value: "note", label: "Δελτίο Αποστολής" },
];

const VAT_RATES = [24, 13, 6, 0];

function productBarcode(p: Product): string {
  return productBarcodes(p).join(" · ");
}

function productStock(p: Product | undefined): number | null {
  return p ? stockOf(p) : null;
}

type DeliveryView = {
  operator?: string;
  amount?: number;
  paid?: number;
  total?: number;
  createdAt?: string;
  at?: string;
  date?: string;
};

function describeQuickPayment(d: unknown): {
  operator: string;
  amount: number | null;
  when: string;
} {
  const v = d as DeliveryView;
  const amount = v.amount ?? v.paid ?? v.total;
  const when = v.createdAt ?? v.at ?? v.date;
  return {
    operator: v.operator ?? "—",
    amount: typeof amount === "number" ? amount : null,
    when: when ? formatDate(when) : "—",
  };
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function todayIso(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ς/g, "σ")
    .toLowerCase();
}

function safeFilePart(s: string): string {
  return s.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") || "paralavi";
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function grossOf(l: SupplyLine): number {
  return round2(lineNet(l) * (1 + l.vat / 100));
}

/* ------------------------------------------------------------------ */
/* Entry                                                               */
/* ------------------------------------------------------------------ */

export function ReceiveView({ intent, onNavigate }: SuppliesViewProps) {
  const state = usePos();

  const existing = intent.docId ? state.supplyDocs.find((d) => d.id === intent.docId) : undefined;
  const order = intent.fromOrderId
    ? state.orders.find((o) => o.id === intent.fromOrderId)
    : undefined;

  const problem =
    intent.docId && !existing
      ? "Το παραστατικό δεν βρέθηκε. Ίσως έχει διαγραφεί."
      : existing && existing.kind !== "receipt"
        ? "Αυτό το παραστατικό δεν είναι παραλαβή. Ανοίξτε το από τα Πιστωτικά."
        : intent.fromOrderId && !order
          ? "Η παραγγελία δεν βρέθηκε. Ίσως έχει διαγραφεί."
          : null;

  if (problem) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-start gap-4 p-6">
        <p className="text-lg">{problem}</p>
        <Btn
          variant="outline"
          className="min-h-[44px] gap-2"
          onClick={() => onNavigate({ section: "overview" })}
        >
          <ArrowLeft className="h-5 w-5" aria-hidden /> Επιστροφή
        </Btn>
      </div>
    );
  }

  return (
    <ReceiveEditor
      existing={existing}
      orderId={existing?.orderId ?? order?.id}
      initial={{
        supplier: existing?.supplier ?? order?.supplier ?? intent.supplier ?? "",
        lines: existing?.lines ?? null,
        orderLines: order?.lines ?? null,
      }}
      lockSupplier={Boolean(existing || order)}
      onNavigate={onNavigate}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Editor                                                              */
/* ------------------------------------------------------------------ */

function ReceiveEditor({
  existing,
  orderId,
  initial,
  lockSupplier,
  onNavigate,
}: {
  existing: SupplyDoc | undefined;
  orderId: string | undefined;
  initial: {
    supplier: string;
    lines: SupplyLine[] | null;
    orderLines: { productId: string; name: string; cost: number; qty: number }[] | null;
  };
  lockSupplier: boolean;
  onNavigate: SuppliesViewProps["onNavigate"];
}) {
  const state = usePos();
  const scannerFileRef = useRef<HTMLInputElement>(null);

  const productById = useMemo(() => {
    const m = new Map<string, Product>();
    for (const p of state.products) m.set(p.id, p);
    return m;
  }, [state.products]);

  const [supplier, setSupplier] = useState(initial.supplier);
  const [date, setDate] = useState(existing?.date ?? todayIso());
  const [docType, setDocType] = useState<SupplyDocType>(
    existing && existing.docType !== "credit" ? existing.docType : "invoice",
  );
  const [docNumber, setDocNumber] = useState(existing?.docNumber ?? "");
  const [updateCosts, setUpdateCosts] = useState(true);
  const [overallDiscount, setOverallDiscount] = useState(existing?.discount ?? 0);
  const [note, setNote] = useState(existing?.note ?? "");
  const [query, setQuery] = useState("");
  const [dirty, setDirty] = useState(false);
  const [confirmBack, setConfirmBack] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [lines, setLines] = useState<SupplyLine[]>(() => {
    if (initial.lines) return initial.lines;
    if (initial.orderLines) {
      return initial.orderLines.map((ol) => {
        const p = productById.get(ol.productId);
        if (p) return { ...supplyLineFor(state, initial.supplier, p), qty: ol.qty };
        return {
          productId: ol.productId,
          name: ol.name,
          cost: ol.cost,
          qty: ol.qty,
          discount: 0,
          vat: 24,
          price: 0,
        };
      });
    }
    return [];
  });

  const readOnly = Boolean(existing && existing.status === "done");
  const suppliers = useMemo(() => {
    const opts = supplierOptions(state);
    return supplier && !opts.includes(supplier) ? [supplier, ...opts] : opts;
  }, [state, supplier]);

  const totals = useMemo(() => docTotals(lines, overallDiscount), [lines, overallDiscount]);

  const quickPayment = useMemo(() => {
    if (!supplier || !docNumber.trim()) return undefined;
    return quickPaymentFor(state, supplier, docNumber.trim());
  }, [state, supplier, docNumber]);

  const results = useMemo(() => {
    const q = norm(query.trim());
    if (!q) return [];
    const raw = query.trim();
    return state.products
      .filter(
        (p) => norm(p.name).includes(q) || productBarcodes(p).some((code) => code.includes(raw)),
      )
      .sort((a, b) => {
        const ea = hasBarcode(a, raw) ? 0 : 1;
        const eb = hasBarcode(b, raw) ? 0 : 1;
        return ea - eb || a.name.localeCompare(b.name, "el");
      })
      .slice(0, 8);
  }, [query, state.products]);

  const touch = () => setDirty(true);

  const patchLine = (productId: string, patch: Partial<SupplyLine>) => {
    setLines((prev) => prev.map((l) => (l.productId === productId ? { ...l, ...patch } : l)));
    touch();
  };

  const removeLine = (productId: string) => {
    setLines((prev) => prev.filter((l) => l.productId !== productId));
    touch();
  };

  const addProduct = (p: Product) => {
    if (!supplier) {
      toast.error("Επιλέξτε πρώτα προμηθευτή");
      return;
    }
    setLines((prev) => {
      const i = prev.findIndex((l) => l.productId === p.id);
      if (i >= 0) return prev.map((l, j) => (j === i ? { ...l, qty: l.qty + 1 } : l));
      return [...prev, { ...supplyLineFor(state, supplier, p), qty: 1 }];
    });
    setQuery("");
    touch();
  };

  const handleScannerImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!supplier) {
      toast.error("Επιλέξτε πρώτα προμηθευτή πριν την εισαγωγή από Scanner.");
      return;
    }

    try {
      const raw = await file.text();
      const payload = parseScannerJson(raw);
      if (payload.type !== "receiving") {
        toast.error("Το αρχείο δεν είναι παραλαβή (receiving).");
        return;
      }

      const matchedQty = new Map<string, number>();
      let unmatched = 0;

      for (const item of payload.items) {
        const p =
          (item.productId ? productById.get(item.productId) : undefined) ??
          state.products.find((prod) => hasBarcode(prod, item.barcode));
        if (p) {
          matchedQty.set(p.id, (matchedQty.get(p.id) ?? 0) + item.qty);
        } else {
          unmatched++;
        }
      }

      if (matchedQty.size === 0) {
        toast.error("Δεν βρέθηκαν αντιστοιχισμένα προϊόντα στο αρχείο.");
        return;
      }

      setLines((prev) => {
        const next = [...prev];
        for (const [pid, qty] of matchedQty.entries()) {
          const idx = next.findIndex((l) => l.productId === pid);
          if (idx >= 0) {
            next[idx] = { ...next[idx], qty: next[idx].qty + qty };
          } else {
            const p = productById.get(pid);
            if (p) {
              next.push({ ...supplyLineFor(state, supplier, p), qty });
            }
          }
        }
        return next;
      });

      touch();
      toast.success(
        `Προστέθηκαν ${matchedQty.size} είδη από το Scanner.` +
          (unmatched > 0 ? ` (${unmatched} άγνωστα barcodes αγνοήθηκαν)` : ""),
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Σφάλμα ανάγνωσης αρχείου Scanner.");
    }
  };

  const buildInput = (): SupplyDocInput => ({
    ...(existing ? { id: existing.id } : {}),
    kind: "receipt",
    supplier,
    date,
    docType,
    docNumber: docNumber.trim(),
    lines: lines.filter((l) => l.qty > 0),
    discount: overallDiscount,
    ...(note.trim() ? { note: note.trim() } : {}),
    changeStock: true,
    updateCosts,
    ...(orderId ? { orderId } : {}),
  });

  const validate = (mode: "draft" | "done" | "paid"): boolean => {
    if (!supplier) {
      toast.error("Επιλέξτε προμηθευτή");
      return false;
    }
    if (!date) {
      toast.error("Συμπληρώστε ημερομηνία");
      return false;
    }
    if (lines.filter((l) => l.qty > 0).length === 0) {
      toast.error("Προσθέστε τουλάχιστον ένα είδος");
      return false;
    }
    if (mode !== "draft") {
      if (!docNumber.trim()) {
        toast.error("Συμπληρώστε τον αριθμό παραστατικού");
        return false;
      }
      const duplicate = state.supplyDocs.some(
        (d) =>
          d.kind === "receipt" &&
          d.status === "done" &&
          !d.voidedAt &&
          d.supplier === supplier &&
          d.docNumber === docNumber.trim() &&
          d.id !== existing?.id,
      );
      if (duplicate) {
        toast.error("Υπάρχει ήδη παραλαβή με αυτόν τον αριθμό για τον προμηθευτή");
        return false;
      }
    }
    if (mode === "paid") {
      if (!state.shift) {
        toast.error("Δεν υπάρχει ανοιχτή βάρδια για πληρωμή από το ταμείο");
        return false;
      }
      if (totals.total <= 0) {
        toast.error("Το πληρωτέο ποσό πρέπει να είναι μεγαλύτερο από μηδέν");
        return false;
      }
    }
    return true;
  };

  const commit = (mode: "draft" | "done" | "paid") => {
    const input = buildInput();
    const meta = { id: crypto.randomUUID(), now: new Date().toISOString() };
    try {
      updatePos((prev) => saveSupplyDoc(prev, input, meta, mode));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Η αποθήκευση απέτυχε");
      return;
    }
    toast.success(
      mode === "draft"
        ? "Το προσχέδιο αποθηκεύτηκε"
        : mode === "done"
          ? "Η παραλαβή ολοκληρώθηκε"
          : "Η παραλαβή ολοκληρώθηκε και πληρώθηκε από το ταμείο",
    );
    onNavigate({ section: "overview" });
  };

  const save = (mode: "draft" | "done" | "paid") => {
    if (!validate(mode)) return;
    if (mode === "paid" && quickPayment) {
      toast.error("Έχει ήδη πληρωθεί από το ταμείο. Επιλέξτε παραλαβή χωρίς πληρωμή.");
      return;
    }
    commit(mode);
  };

  const exportCsv = () => {
    if (lines.length === 0) {
      toast.error("Δεν υπάρχουν γραμμές για εξαγωγή");
      return;
    }
    const doc: SupplyDoc = {
      id: existing?.id ?? "preview",
      kind: "receipt",
      status: existing?.status ?? "draft",
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      date,
      supplier,
      docType,
      docNumber: docNumber.trim(),
      lines,
      net: totals.net,
      lineDiscount: totals.lineDiscount,
      discount: totals.discount,
      vat: totals.vat,
      total: totals.total,
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(existing?.operator ? { operator: existing.operator } : {}),
      ...(orderId ? { orderId } : {}),
    };
    downloadCsv(
      `paralavi-${safeFilePart(supplier)}-${docNumber.trim() ? safeFilePart(docNumber) : date}.csv`,
      supplyDocsToCsv([doc]),
    );
  };

  const removeDraft = () => {
    if (!existing) return;
    const id = existing.id;
    updatePos((prev) => deleteSupplyDraft(prev, id));
    toast.success("Το προσχέδιο διαγράφηκε");
    onNavigate({ section: "overview" });
  };

  const goBack = () => {
    if (dirty && !readOnly) setConfirmBack(true);
    else onNavigate({ section: "overview" });
  };

  const qp = quickPayment ? describeQuickPayment(quickPayment) : null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Header */}
      <div className="shrink-0 border-b border-border bg-card p-3">
        <div className="grid grid-cols-2 lg:grid-cols-[2fr_1fr_1.2fr_1.2fr] gap-3">
          <Field label="Προμηθευτής">
            <select
              className={`${inputClass} h-11`}
              value={supplier}
              disabled={readOnly || lockSupplier}
              onChange={(e) => {
                setSupplier(e.target.value);
                touch();
              }}
            >
              <option value="">— Επιλογή προμηθευτή —</option>
              {suppliers.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Ημερομηνία">
            <input
              type="date"
              className={`${inputClass} h-11`}
              value={date}
              disabled={readOnly}
              onChange={(e) => {
                setDate(e.target.value);
                touch();
              }}
            />
          </Field>
          <Field label="Τύπος παραστατικού">
            <select
              className={`${inputClass} h-11`}
              value={docType}
              disabled={readOnly}
              onChange={(e) => {
                setDocType(e.target.value as SupplyDocType);
                touch();
              }}
            >
              {DOC_TYPE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Αρ. Παραστατικού">
            <input
              className={`${inputClass} h-11`}
              value={docNumber}
              disabled={readOnly}
              onChange={(e) => {
                setDocNumber(e.target.value);
                touch();
              }}
            />
          </Field>
        </div>
        <label className="mt-3 flex min-h-[44px] cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            className="h-6 w-6"
            checked={updateCosts}
            disabled={readOnly}
            onChange={(e) => {
              setUpdateCosts(e.target.checked);
              touch();
            }}
          />
          <span>Ενημέρωση τιμών κόστους αποθήκης</span>
        </label>
      </div>

      {readOnly && (
        <div className="shrink-0 border-b border-border bg-muted px-4 py-2 text-sm text-muted-foreground">
          Η παραλαβή έχει ολοκληρωθεί{existing?.voidedAt ? " και έχει ακυρωθεί" : ""} και δεν μπορεί
          να τροποποιηθεί.
        </div>
      )}

      {/* Quick Receive banner */}
      {qp && (
        <div
          role="status"
          className="flex shrink-0 items-start gap-3 border-b border-l-8 border-border border-l-primary bg-card px-4 py-3"
        >
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
          <p>
            Η παραλαβή συνδέθηκε με προπληρωμή από το ταμείο (Βάρδια: {qp.operator}
            {qp.amount !== null ? `, Ποσό: ${formatMoney(qp.amount)}` : ""}, Ημερομηνία: {qp.when}).
            Δεν θα υπάρξει διπλή χρέωση.
          </p>
        </div>
      )}

      {/* Search + Scanner Import */}
      {!readOnly && (
        <div className="relative shrink-0 border-b border-border bg-card p-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <input
                className={`${inputClass} h-11 w-full pl-10`}
                placeholder="Αναζήτηση προϊόντος (όνομα ή barcode)"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && results[0]) {
                    e.preventDefault();
                    addProduct(results[0]);
                  }
                }}
              />
            </div>
            <input
              ref={scannerFileRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleScannerImport}
            />
            <Btn
              type="button"
              variant="outline"
              className="h-11 shrink-0 gap-2 px-4"
              onClick={() => scannerFileRef.current?.click()}
            >
              <FileUp className="h-5 w-5" aria-hidden /> Εισαγωγή Scanner
            </Btn>
          </div>
          {query.trim() && (
            <div className="absolute left-3 right-3 top-full z-20 mt-1 max-h-80 overflow-auto rounded-lg border border-border bg-card shadow-lg">
              {results.length === 0 ? (
                <div className="px-4 py-3 text-muted-foreground">Δεν βρέθηκαν προϊόντα.</div>
              ) : (
                results.map((p) => {
                  const stock = productStock(p);
                  return (
                    <Btn
                      key={p.id}
                      type="button"
                      className="flex min-h-[48px] w-full items-center justify-between gap-3 border-b border-border px-4 py-2 text-left last:border-b-0 hover:bg-muted"
                      onClick={() => addProduct(p)}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{p.name}</span>
                        <span className="block text-sm text-muted-foreground tabular-nums">
                          {productBarcode(p) || "χωρίς barcode"}
                        </span>
                      </span>
                      <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                        {stock === null ? "" : `Απόθεμα: ${stock}`}
                      </span>
                    </Btn>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      {/* Lines */}
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full min-w-[1150px] border-collapse text-left">
          <thead className="sticky top-0 z-10 bg-muted text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-3">Barcode / Περιγραφή</th>
              <th className="px-3 py-3 text-right">Απόθεμα</th>
              <th className="px-3 py-3 text-center">Ποσότητα</th>
              <th className="px-3 py-3 text-right">Κόστος (χωρίς ΦΠΑ)</th>
              <th className="px-3 py-3 text-right">Έκπτωση %</th>
              <th className="px-3 py-3 text-right">ΦΠΑ %</th>
              <th className="px-3 py-3 text-right">Λιανική</th>
              <th className="px-3 py-3 text-right">Σύνολο</th>
              <th className="px-3 py-3 text-right" />
            </tr>
          </thead>
          <tbody>
            {lines.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-10 text-center text-muted-foreground">
                  Δεν υπάρχουν είδη. Αναζητήστε προϊόν, σκανάρετε barcode ή εισάγετε αρχείο Scanner.
                </td>
              </tr>
            ) : (
              lines.map((l) => {
                const p = productById.get(l.productId);
                const stock = productStock(p);
                const vatOptions = VAT_RATES.includes(l.vat) ? VAT_RATES : [l.vat, ...VAT_RATES];
                return (
                  <tr key={l.productId} className="border-b border-border bg-card">
                    <td className="px-3 py-2">
                      <div className="font-semibold">{l.name}</div>
                      <div className="text-sm text-muted-foreground tabular-nums">
                        {p ? productBarcode(p) || "χωρίς barcode" : "—"}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {stock === null ? "—" : stock}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-center gap-1">
                        <Btn
                          variant="outline"
                          size="icon"
                          className="min-h-[44px] min-w-[44px]"
                          aria-label="Μείωση ποσότητας"
                          disabled={readOnly || l.qty <= 1}
                          onClick={() => patchLine(l.productId, { qty: l.qty - 1 })}
                        >
                          <Minus className="h-5 w-5" aria-hidden />
                        </Btn>
                        <NumInput
                          label="Ποσότητα"
                          value={l.qty}
                          positive
                          disabled={readOnly}
                          className="w-20"
                          onCommit={(n) => patchLine(l.productId, { qty: n })}
                        />
                        <Btn
                          variant="outline"
                          size="icon"
                          className="min-h-[44px] min-w-[44px]"
                          aria-label="Αύξηση ποσότητας"
                          disabled={readOnly}
                          onClick={() => patchLine(l.productId, { qty: l.qty + 1 })}
                        >
                          <Plus className="h-5 w-5" aria-hidden />
                        </Btn>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <NumInput
                        label="Κόστος"
                        value={l.cost}
                        disabled={readOnly}
                        className="ml-auto w-28"
                        onCommit={(n) => patchLine(l.productId, { cost: n })}
                      />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <NumInput
                        label="Έκπτωση"
                        value={l.discount}
                        max={100}
                        disabled={readOnly}
                        className="ml-auto w-20"
                        onCommit={(n) => patchLine(l.productId, { discount: n })}
                      />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <select
                        aria-label="ΦΠΑ"
                        className={`${inputClass} h-11 min-w-24 w-24 px-2`}
                        value={l.vat}
                        disabled={readOnly}
                        onChange={(e) => patchLine(l.productId, { vat: Number(e.target.value) })}
                      >
                        {vatOptions.map((v) => (
                          <option key={v} value={v}>
                            {v}%
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <NumInput
                        label="Λιανική τιμή"
                        value={l.price}
                        disabled={readOnly}
                        className="ml-auto w-28"
                        onCommit={(n) => patchLine(l.productId, { price: n })}
                      />
                      <div className="mt-1 text-xs text-muted-foreground tabular-nums">
                        Περιθώριο{" "}
                        {lineMargin(l).toLocaleString("el-GR", { maximumFractionDigits: 1 })}%
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <div className="font-semibold tabular-nums">{formatMoney(grossOf(l))}</div>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        Καθαρή {formatMoney(round2(lineNet(l)))}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Btn
                        variant="ghost"
                        size="icon"
                        className="min-h-[44px] min-w-[44px]"
                        aria-label={`Διαγραφή ${l.name}`}
                        disabled={readOnly}
                        onClick={() => removeLine(l.productId)}
                      >
                        <Trash2 className="h-5 w-5" aria-hidden />
                      </Btn>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Summary + actions */}
      <div className="shrink-0 border-t border-border bg-card p-3">
        <div className="mb-3 grid grid-cols-1 xl:grid-cols-[1fr_auto] items-start gap-4">
          <div className="grid grid-cols-1 md:grid-cols-[1fr_180px] gap-3">
            <Field label="Σημείωση">
              <textarea
                className={`${inputClass} min-h-[44px] w-full resize-none`}
                rows={2}
                value={note}
                disabled={readOnly}
                placeholder="Προαιρετικά σχόλια"
                onChange={(e) => {
                  setNote(e.target.value);
                  touch();
                }}
              />
            </Field>
            <Field label="Έκπτωση εγγράφου (€)">
              <NumInput
                label="Έκπτωση εγγράφου"
                value={overallDiscount}
                disabled={readOnly}
                className="w-full"
                onCommit={(n) => {
                  setOverallDiscount(n);
                  touch();
                }}
              />
            </Field>
          </div>
          <div className="flex flex-wrap gap-5 text-right">
            <Stat label="Είδη" value={String(totals.items)} />
            <Stat label="Τεμάχια" value={String(totals.pieces)} />
            <Stat label="Καθαρή αξία" value={formatMoney(totals.net)} />
            <Stat label="ΦΠΑ" value={formatMoney(totals.vat)} />
            <Stat label="Σύνολο" value={formatMoney(totals.total)} large />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Btn variant="outline" className="min-h-[48px] gap-2" onClick={goBack}>
            <ArrowLeft className="h-5 w-5" aria-hidden /> Επιστροφή
          </Btn>
          {existing && existing.status === "draft" && (
            <Btn
              variant="danger"
              className="min-h-[48px] gap-2"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 className="h-5 w-5" aria-hidden /> Διαγραφή Προσχεδίου
            </Btn>
          )}
          <div className="flex-1" />
          <Btn variant="outline" className="min-h-[48px] gap-2" onClick={exportCsv}>
            <Download className="h-5 w-5" aria-hidden /> Εξαγωγή σε CSV
          </Btn>
          {!readOnly && (
            <>
              <Btn variant="outline" className="min-h-[48px] gap-2" onClick={() => save("draft")}>
                <Save className="h-5 w-5" aria-hidden /> Αποθήκευση ως Προσχέδιο
              </Btn>
              <Btn variant="primary" className="min-h-[48px] gap-2" onClick={() => save("done")}>
                <PackageCheck className="h-5 w-5" aria-hidden /> Παραλαβή χωρίς πληρωμή
              </Btn>
              <Btn
                variant="primary"
                className="min-h-[48px] gap-2"
                disabled={Boolean(quickPayment)}
                onClick={() => save("paid")}
              >
                <Banknote className="h-5 w-5" aria-hidden /> Παραλαβή με πληρωμή
              </Btn>
            </>
          )}
        </div>
      </div>

      {confirmBack && (
        <ConfirmModal
          title="Μη αποθηκευμένες αλλαγές"
          message="Υπάρχουν αλλαγές που δεν έχουν αποθηκευτεί. Να γίνει απόρριψή τους;"
          confirmLabel="Απόρριψη"
          onConfirm={() => onNavigate({ section: "overview" })}
          onClose={() => setConfirmBack(false)}
        />
      )}
      {confirmDelete && (
        <ConfirmModal
          title="Διαγραφή προσχεδίου"
          message="Το προσχέδιο παραλαβής θα διαγραφεί οριστικά. Να συνεχίσω;"
          confirmLabel="Διαγραφή"
          onConfirm={removeDraft}
          onClose={() => setConfirmDelete(false)}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Small components                                                    */
/* ------------------------------------------------------------------ */

function parseNum(t: string): number {
  return Number(t.replace(",", "."));
}

function fmtNum(n: number): string {
  return String(n).replace(".", ",");
}

function NumInput({
  value,
  onCommit,
  label,
  positive,
  max,
  disabled,
  className = "",
}: {
  value: number;
  onCommit: (n: number) => void;
  label: string;
  positive?: boolean;
  max?: number;
  disabled?: boolean;
  className?: string;
}) {
  const [text, setText] = useState(fmtNum(value));

  useEffect(() => {
    const parsed = parseNum(text);
    if (!(parsed === value)) setText(fmtNum(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <input
      inputMode="decimal"
      aria-label={label}
      className={`${inputClass} h-11 text-right tabular-nums ${className}`}
      value={text}
      disabled={disabled}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const t = e.target.value.replace(/[^\d.,]/g, "");
        setText(t);
        const n = parseNum(t);
        if (
          t !== "" &&
          Number.isFinite(n) &&
          (positive ? n > 0 : n >= 0) &&
          (max === undefined || n <= max)
        ) {
          onCommit(n);
        }
      }}
      onBlur={() => setText(fmtNum(value))}
    />
  );
}

function Stat({ label, value, large }: { label: string; value: string; large?: boolean }) {
  return (
    <div>
      <div className="text-xs uppercase text-muted-foreground">{label}</div>
      <div className={`font-bold tabular-nums ${large ? "text-2xl" : "text-xl"}`}>{value}</div>
    </div>
  );
}

function ConfirmModal({
  title,
  message,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <p>{message}</p>
        <div className="flex justify-end gap-2">
          <Btn variant="outline" className="min-h-[44px]" onClick={onClose}>
            Άκυρο
          </Btn>
          <Btn variant="danger" className="min-h-[44px]" onClick={onConfirm}>
            {confirmLabel}
          </Btn>
        </div>
      </div>
    </Modal>
  );
}

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  Download,
  FileCheck,
  Info,
  Minus,
  Plus,
  Save,
  Search,
  Trash2,
} from "lucide-react";
import {
  deleteSupplyDraft,
  docTotals,
  lineNet,
  saveSupplyDoc,
  supplyDocsToCsv,
  supplyLineFor,
  type SupplyDocInput,
} from "@/lib/pos/supply";
import {
  formatMoney,
  supplierOptions,
  hasBarcode,
  productBarcodes,
  stockOf,
} from "@/lib/pos/logic";
import { usePos, updatePos } from "@/lib/pos/store";
import type { Product, SupplyDoc, SupplyLine } from "@/lib/pos/types";
import { Btn, Field, Modal, downloadCsv, inputClass } from "../ui";
import type { SuppliesViewProps } from "./shared";

/* ------------------------------------------------------------------ */
/* Adapters — adjust here if your project types differ                 */
/* ------------------------------------------------------------------ */

const VAT_RATES = [24, 13, 6, 0];

type ProductView = Product & { barcode?: string; stock?: number };

function productBarcode(p: Product): string {
  return productBarcodes(p).join(" · ");
}

function productStock(p: Product | undefined): number | null {
  return p ? stockOf(p) : null;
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
  return s.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") || "pistotiko";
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

export function CreditView({ intent, onNavigate }: SuppliesViewProps) {
  const state = usePos();
  const existing = intent.docId ? state.supplyDocs.find((d) => d.id === intent.docId) : undefined;

  const problem =
    intent.docId && !existing
      ? "Το πιστωτικό δεν βρέθηκε. Ίσως έχει διαγραφεί."
      : existing && existing.kind !== "credit"
        ? "Αυτό το παραστατικό δεν είναι πιστωτικό. Ανοίξτε το από την Παραλαβή."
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
    <CreditEditor
      existing={existing}
      initialSupplier={existing?.supplier ?? intent.supplier ?? ""}
      onNavigate={onNavigate}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Editor                                                              */
/* ------------------------------------------------------------------ */

function CreditEditor({
  existing,
  initialSupplier,
  onNavigate,
}: {
  existing: SupplyDoc | undefined;
  initialSupplier: string;
  onNavigate: SuppliesViewProps["onNavigate"];
}) {
  const state = usePos();

  const productById = useMemo(() => {
    const m = new Map<string, Product>();
    for (const p of state.products) m.set(p.id, p);
    return m;
  }, [state.products]);

  const [supplier, setSupplier] = useState(initialSupplier);
  const [date, setDate] = useState(existing?.date ?? todayIso());
  const [docNumber, setDocNumber] = useState(existing?.docNumber ?? "");
  const [changeStock, setChangeStock] = useState(existing?.changeStock ?? false);
  const [overallDiscount, setOverallDiscount] = useState(existing?.discount ?? 0);
  const [note, setNote] = useState(existing?.note ?? "");
  const [lines, setLines] = useState<SupplyLine[]>(existing?.lines ?? []);
  const [query, setQuery] = useState("");
  const [dirty, setDirty] = useState(false);
  const [confirmBack, setConfirmBack] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmDone, setConfirmDone] = useState(false);

  const readOnly = Boolean(existing && existing.status === "done");
  const lockSupplier = Boolean(existing);

  const suppliers = useMemo(() => {
    const opts = supplierOptions(state);
    return supplier && !opts.includes(supplier) ? [supplier, ...opts] : opts;
  }, [state, supplier]);

  const totals = useMemo(() => docTotals(lines, overallDiscount), [lines, overallDiscount]);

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

  const buildInput = (): SupplyDocInput => ({
    ...(existing ? { id: existing.id } : {}),
    kind: "credit",
    supplier,
    date,
    docType: "credit",
    docNumber: docNumber.trim(),
    lines: lines.filter((l) => l.qty > 0),
    discount: overallDiscount,
    ...(note.trim() ? { note: note.trim() } : {}),
    changeStock,
    updateCosts: false,
  });

  const validate = (mode: "draft" | "done"): boolean => {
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
    if (mode === "done") {
      if (!docNumber.trim()) {
        toast.error("Συμπληρώστε τον αριθμό πιστωτικού");
        return false;
      }
      if (totals.total <= 0) {
        toast.error("Η συνολική πίστωση πρέπει να είναι μεγαλύτερη από μηδέν");
        return false;
      }
      const duplicate = state.supplyDocs.some(
        (d) =>
          d.kind === "credit" &&
          d.status === "done" &&
          !d.voidedAt &&
          d.supplier === supplier &&
          d.docNumber === docNumber.trim() &&
          d.id !== existing?.id,
      );
      if (duplicate) {
        toast.error("Υπάρχει ήδη πιστωτικό με αυτόν τον αριθμό για τον προμηθευτή");
        return false;
      }
    }
    return true;
  };

  const commit = (mode: "draft" | "done") => {
    const input = buildInput();
    const meta = { id: crypto.randomUUID(), now: new Date().toISOString() };
    try {
      updatePos((prev) => saveSupplyDoc(prev, input, meta, mode));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Η αποθήκευση απέτυχε");
      return;
    }
    toast.success(mode === "draft" ? "Το προσχέδιο αποθηκεύτηκε" : "Το πιστωτικό καταχωρήθηκε");
    onNavigate({ section: "overview" });
  };

  const save = (mode: "draft" | "done") => {
    if (!validate(mode)) return;
    if (mode === "done") setConfirmDone(true);
    else commit("draft");
  };

  const exportCsv = () => {
    if (lines.length === 0) {
      toast.error("Δεν υπάρχουν γραμμές για εξαγωγή");
      return;
    }
    const doc: SupplyDoc = {
      id: existing?.id ?? "preview",
      kind: "credit",
      status: existing?.status ?? "draft",
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      date,
      supplier,
      docType: "credit",
      docNumber: docNumber.trim(),
      lines,
      net: totals.net,
      lineDiscount: totals.lineDiscount,
      discount: totals.discount,
      vat: totals.vat,
      total: totals.total,
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(existing?.operator ? { operator: existing.operator } : {}),
      changeStock,
    };
    downloadCsv(
      `pistotiko-${safeFilePart(supplier)}-${docNumber.trim() ? safeFilePart(docNumber) : date}.csv`,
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

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Header */}
      <div className="shrink-0 border-b border-border bg-card p-3">
        <div className="grid grid-cols-1 md:grid-cols-[2fr_1fr_1.2fr] gap-3">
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
          <Field label="Αρ. Πιστωτικού">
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
            checked={changeStock}
            disabled={readOnly}
            onChange={(e) => {
              setChangeStock(e.target.checked);
              touch();
            }}
          />
          <span>Μείωση αποθέματος στην αποθήκη</span>
        </label>
      </div>

      {readOnly ? (
        <div className="shrink-0 border-b border-border bg-muted px-4 py-2 text-sm text-muted-foreground">
          Το πιστωτικό έχει καταχωρηθεί{existing?.voidedAt ? " και έχει ακυρωθεί" : ""} και δεν
          μπορεί να τροποποιηθεί.
        </div>
      ) : (
        <div className="flex shrink-0 items-start gap-3 border-b border-l-8 border-border border-l-primary bg-card px-4 py-3">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
          <p className="text-sm">
            Η καταχώρηση πιστώνει την καρτέλα του προμηθευτή. Δεν γίνεται πληρωμή. Η πίστωση
            συμψηφίζεται αργότερα, στην επόμενη παραλαβή ή στον διακανονισμό.
          </p>
        </div>
      )}

      {/* Search */}
      {!readOnly && (
        <div className="relative shrink-0 border-b border-border bg-card p-3">
          <div className="relative">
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
        <table className="w-full min-w-[1000px] border-collapse text-left">
          <thead className="sticky top-0 z-10 bg-muted text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-3">Barcode / Περιγραφή</th>
              <th className="px-3 py-3 text-right">Απόθεμα</th>
              <th className="px-3 py-3 text-center">Ποσότητα</th>
              <th className="px-3 py-3 text-right">Αξία πίστωσης (χωρίς ΦΠΑ)</th>
              <th className="px-3 py-3 text-right">Έκπτωση %</th>
              <th className="px-3 py-3 text-right">ΦΠΑ %</th>
              <th className="px-3 py-3 text-right">Σύνολο</th>
              <th className="px-3 py-3 text-right" />
            </tr>
          </thead>
          <tbody>
            {lines.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">
                  Δεν υπάρχουν είδη. Αναζητήστε προϊόν ή σκανάρετε barcode.
                </td>
              </tr>
            ) : (
              lines.map((l) => {
                const p = productById.get(l.productId);
                const stock = productStock(p);
                const short = changeStock && stock !== null && l.qty > stock;
                const vatOptions = VAT_RATES.includes(l.vat) ? VAT_RATES : [l.vat, ...VAT_RATES];
                return (
                  <tr key={l.productId} className="border-b border-border bg-card">
                    <td className="px-3 py-2">
                      <div className="font-semibold">{l.name}</div>
                      <div className="text-sm text-muted-foreground tabular-nums">
                        {p ? productBarcode(p) || "χωρίς barcode" : "—"}
                      </div>
                    </td>
                    <td
                      className={`px-3 py-2 text-right tabular-nums ${short ? "text-destructive" : ""}`}
                    >
                      {stock === null ? "—" : stock}
                      {short && <div className="text-xs">Μεγαλύτερη από το απόθεμα</div>}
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
                        label="Αξία πίστωσης"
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
            <Field label="Σημείωση / Αιτιολογία">
              <textarea
                className={`${inputClass} min-h-[44px] w-full resize-none`}
                rows={2}
                value={note}
                disabled={readOnly}
                placeholder="π.χ. επιστροφή ληγμένων, διαφορά τιμής"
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
            <Stat label="Καθαρή πίστωση" value={formatMoney(totals.net)} />
            <Stat label="ΦΠΑ" value={formatMoney(totals.vat)} />
            <Stat label="Σύνολο πίστωσης" value={formatMoney(totals.total)} large />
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
                <FileCheck className="h-5 w-5" aria-hidden /> Καταχώρηση Πιστωτικού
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
          danger
          onConfirm={() => onNavigate({ section: "overview" })}
          onClose={() => setConfirmBack(false)}
        />
      )}
      {confirmDelete && (
        <ConfirmModal
          title="Διαγραφή προσχεδίου"
          message="Το προσχέδιο πιστωτικού θα διαγραφεί οριστικά. Να συνεχίσω;"
          confirmLabel="Διαγραφή"
          danger
          onConfirm={removeDraft}
          onClose={() => setConfirmDelete(false)}
        />
      )}
      {confirmDone && (
        <ConfirmModal
          title="Καταχώρηση πιστωτικού"
          message={`Θα πιστωθεί η καρτέλα του προμηθευτή «${supplier}» με ${formatMoney(totals.total)}${
            changeStock ? " και θα μειωθεί το απόθεμα των ειδών" : ""
          }. Να συνεχίσω;`}
          confirmLabel="Καταχώρηση"
          onConfirm={() => {
            setConfirmDone(false);
            commit("done");
          }}
          onClose={() => setConfirmDone(false)}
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
  /** when true the value must be greater than zero, otherwise zero is allowed */
  positive?: boolean;
  max?: number;
  disabled?: boolean;
  className?: string;
}) {
  const [text, setText] = useState(fmtNum(value));

  useEffect(() => {
    if (parseNum(text) !== value) setText(fmtNum(value));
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
  danger,
  onConfirm,
  onClose,
}: {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  danger?: boolean;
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
          <Btn variant={danger ? "danger" : "primary"} className="min-h-[44px]" onClick={onConfirm}>
            {confirmLabel}
          </Btn>
        </div>
      </div>
    </Modal>
  );
}

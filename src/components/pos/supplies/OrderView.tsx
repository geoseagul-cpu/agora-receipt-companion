import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  Download,
  ListPlus,
  Minus,
  Plus,
  Save,
  Search,
  Send,
  Trash2,
} from "lucide-react";
import {
  buyCost,
  deleteOrder,
  orderLinesFrom,
  orderToCsv,
  orderTotals,
  saveOrder,
  type OrderSource,
} from "@/lib/pos/supply";
import {
  formatDate,
  formatMoney,
  supplierOptions,
  hasBarcode,
  productBarcodes,
  stockOf,
} from "@/lib/pos/logic";
import { usePos, updatePos } from "@/lib/pos/store";
import type { OrderLine, Product, PurchaseOrder } from "@/lib/pos/types";
import { Btn, Field, Modal, downloadCsv, inputClass } from "../ui";
import type { SuppliesViewProps } from "./shared";

/* ------------------------------------------------------------------ */
/* Product field adapters — adjust these if your Product type differs  */
/* ------------------------------------------------------------------ */

type ProductView = Product & {
  barcode?: string;
  stock?: number;
  categoryId?: string;
  category?: string;
};

type CategoryView = { id?: string; name?: string };

function productBarcode(p: Product): string {
  return productBarcodes(p).join(" · ");
}

function productStock(p: Product | undefined): number | null {
  return p ? stockOf(p) : null;
}

function productCategoryName(categories: unknown[], p: Product | undefined): string {
  if (!p) return "—";
  const v = p as ProductView;
  const ref = v.categoryId ?? v.category;
  if (!ref) return "—";
  const found = (categories as CategoryView[]).find((c) => c.id === ref);
  return found?.name ?? ref;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const STATUS_LABEL = {
  draft: "Προσχέδιο",
  executed: "Εκτελεσμένη",
  received: "Παραληφθείσα",
} as const;

const STATUS_CLASS = {
  draft: "border-accent text-foreground",
  executed: "border-primary text-primary",
  received: "border-border text-muted-foreground",
} as const;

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
  return s.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") || "paraggelia";
}

/* ------------------------------------------------------------------ */
/* Entry                                                               */
/* ------------------------------------------------------------------ */

export function OrderView({ intent, onNavigate }: SuppliesViewProps) {
  const state = usePos();
  const existing = intent.orderId ? state.orders.find((o) => o.id === intent.orderId) : undefined;

  if (intent.orderId && !existing) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-start gap-4 p-6">
        <p className="text-lg">Η παραγγελία δεν βρέθηκε. Ίσως έχει διαγραφεί.</p>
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
    <OrderEditor existing={existing} initialSupplier={intent.supplier} onNavigate={onNavigate} />
  );
}

/* ------------------------------------------------------------------ */
/* Editor                                                              */
/* ------------------------------------------------------------------ */

function OrderEditor({
  existing,
  initialSupplier,
  onNavigate,
}: {
  existing: PurchaseOrder | undefined;
  initialSupplier: string | undefined;
  onNavigate: SuppliesViewProps["onNavigate"];
}) {
  const state = usePos();

  const [supplier, setSupplier] = useState(existing?.supplier ?? initialSupplier ?? "");
  const [date, setDate] = useState(existing?.date ?? todayIso());
  const [lines, setLines] = useState<OrderLine[]>(existing?.lines ?? []);
  const [note, setNote] = useState(existing?.note ?? "");
  const [query, setQuery] = useState("");
  const [dirty, setDirty] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [confirmBack, setConfirmBack] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [templateCategory, setTemplateCategory] = useState("");

  const readOnly = existing?.status === "received";
  const statusKey = existing?.status ?? "draft";

  const productById = useMemo(() => {
    const m = new Map<string, Product>();
    for (const p of state.products) m.set(p.id, p);
    return m;
  }, [state.products]);

  const suppliers = useMemo(() => {
    const opts = supplierOptions(state);
    return supplier && !opts.includes(supplier) ? [supplier, ...opts] : opts;
  }, [state, supplier]);

  const categories = state.categories as unknown as CategoryView[];

  const totals = useMemo(() => orderTotals(lines), [lines]);

  const results = useMemo(() => {
    const q = norm(query.trim());
    if (!q) return [];
    return state.products
      .filter(
        (p) =>
          norm(p.name).includes(q) ||
          productBarcodes(p).some((code) => code.includes(query.trim())),
      )
      .sort((a, b) => {
        const ea = hasBarcode(a, query.trim()) ? 0 : 1;
        const eb = hasBarcode(b, query.trim()) ? 0 : 1;
        return ea - eb || a.name.localeCompare(b.name, "el");
      })
      .slice(0, 8);
  }, [query, state.products]);

  const touch = () => setDirty(true);

  const changeSupplier = (next: string) => {
    setSupplier(next);
    if (next) {
      setLines((prev) =>
        prev.map((l) => {
          const p = productById.get(l.productId);
          return p ? { ...l, cost: buyCost(state, next, p) } : l;
        }),
      );
    }
    touch();
  };

  const setQty = (productId: string, qty: number) => {
    setLines((prev) => prev.map((l) => (l.productId === productId ? { ...l, qty } : l)));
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
      return [
        ...prev,
        { productId: p.id, name: p.name, cost: buyCost(state, supplier, p), qty: 1 },
      ];
    });
    setQuery("");
    touch();
  };

  const loadTemplate = (source: OrderSource) => {
    if (!supplier) {
      toast.error("Επιλέξτε πρώτα προμηθευτή");
      return;
    }
    const incoming = orderLinesFrom(state, supplier, source);
    const have = new Set(lines.map((l) => l.productId));
    const fresh = incoming.filter((l) => !have.has(l.productId));
    if (fresh.length === 0) {
      toast.error(
        incoming.length === 0
          ? "Δεν βρέθηκαν είδη για φόρτωση"
          : "Όλα τα είδη υπάρχουν ήδη στην παραγγελία",
      );
      return;
    }
    setLines((prev) => [...prev, ...fresh]);
    setShowTemplates(false);
    touch();
    toast.success(`Προστέθηκαν ${fresh.length} είδη`);
  };

  const save = (status: "draft" | "executed") => {
    if (!supplier) {
      toast.error("Επιλέξτε προμηθευτή");
      return;
    }
    const clean = lines.filter((l) => l.qty > 0);
    if (clean.length === 0) {
      toast.error("Προσθέστε τουλάχιστον ένα είδος");
      return;
    }
    const now = new Date().toISOString();
    const trimmed = note.trim();
    try {
      updatePos((prev) =>
        saveOrder(
          prev,
          {
            ...(existing ? { id: existing.id } : {}),
            supplier,
            date,
            lines: clean,
            ...(trimmed ? { note: trimmed } : {}),
          },
          { id: crypto.randomUUID(), now },
          status,
        ),
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Η αποθήκευση απέτυχε");
      return;
    }
    toast.success(status === "draft" ? "Το προσχέδιο αποθηκεύτηκε" : "Η παραγγελία εκτελέστηκε");
    onNavigate({ section: "overview" });
  };

  const exportCsv = () => {
    if (!supplier || lines.length === 0) {
      toast.error("Δεν υπάρχουν γραμμές για εξαγωγή");
      return;
    }
    downloadCsv(
      `paraggelia-${safeFilePart(supplier)}-${date}.csv`,
      orderToCsv({ supplier, date, lines }, state.products),
    );
  };

  const remove = () => {
    if (!existing) return;
    const id = existing.id;
    updatePos((prev) => deleteOrder(prev, id));
    toast.success("Η παραγγελία διαγράφηκε");
    onNavigate({ section: "overview" });
  };

  const goBack = () => {
    if (dirty && !readOnly) setConfirmBack(true);
    else onNavigate({ section: "overview" });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Header */}
      <div className="grid shrink-0 grid-cols-1 md:grid-cols-[2fr_1fr_auto] items-end gap-3 border-b border-border bg-card p-3">
        <Field label="Προμηθευτής">
          <select
            className={`${inputClass} h-11`}
            value={supplier}
            disabled={readOnly}
            onChange={(e) => changeSupplier(e.target.value)}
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
        <div className="flex h-11 items-center">
          <span
            className={`rounded-full border-2 px-4 py-2 text-sm font-bold uppercase ${STATUS_CLASS[statusKey]}`}
          >
            {existing ? STATUS_LABEL[statusKey] : "Νέα"}
          </span>
        </div>
      </div>

      {readOnly && (
        <div className="shrink-0 border-b border-border bg-muted px-4 py-2 text-sm text-muted-foreground">
          Η παραγγελία έχει παραληφθεί και δεν μπορεί να τροποποιηθεί
          {existing ? ` (${formatDate(existing.date)})` : ""}.
        </div>
      )}

      {/* Toolbar: search + templates */}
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
            <Btn
              variant="outline"
              className="min-h-[44px] shrink-0 gap-2"
              onClick={() => {
                if (!supplier) {
                  toast.error("Επιλέξτε πρώτα προμηθευτή");
                  return;
                }
                setShowTemplates(true);
              }}
            >
              <ListPlus className="h-5 w-5" aria-hidden /> Από Προσχέδια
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

      {/* Lines table */}
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse text-left">
          <thead className="sticky top-0 z-10 bg-muted text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-3">Barcode / Περιγραφή</th>
              <th className="px-3 py-3">Κατηγορία</th>
              <th className="px-3 py-3 text-right">Απόθεμα</th>
              <th className="px-3 py-3 text-center">Ποσότητα</th>
              <th className="px-3 py-3 text-right">Τιμή Χονδρικής</th>
              <th className="px-3 py-3 text-right">Σύνολο Γραμμής</th>
              <th className="px-3 py-3 text-right">Ενέργεια</th>
            </tr>
          </thead>
          <tbody>
            {lines.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                  Η παραγγελία δεν έχει είδη. Αναζητήστε προϊόν ή φορτώστε από προσχέδια.
                </td>
              </tr>
            ) : (
              lines.map((l) => {
                const p = productById.get(l.productId);
                const stock = productStock(p);
                return (
                  <tr key={l.productId} className="border-b border-border bg-card">
                    <td className="px-3 py-2">
                      <div className="font-semibold">{l.name}</div>
                      <div className="text-sm text-muted-foreground tabular-nums">
                        {p ? productBarcode(p) || "χωρίς barcode" : "—"}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-sm">{productCategoryName(categories, p)}</td>
                    <td
                      className={`px-3 py-2 text-right tabular-nums ${
                        stock !== null && stock <= 0 ? "text-destructive" : ""
                      }`}
                    >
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
                          onClick={() => setQty(l.productId, l.qty - 1)}
                        >
                          <Minus className="h-5 w-5" aria-hidden />
                        </Btn>
                        <QtyInput
                          value={l.qty}
                          disabled={readOnly}
                          onCommit={(n) => setQty(l.productId, n)}
                        />
                        <Btn
                          variant="outline"
                          size="icon"
                          className="min-h-[44px] min-w-[44px]"
                          aria-label="Αύξηση ποσότητας"
                          disabled={readOnly}
                          onClick={() => setQty(l.productId, l.qty + 1)}
                        >
                          <Plus className="h-5 w-5" aria-hidden />
                        </Btn>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatMoney(l.cost)}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">
                      {formatMoney(Math.round(l.cost * l.qty * 100) / 100)}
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
          <Field label="Σημείωση">
            <textarea
              className={`${inputClass} min-h-[44px] w-full resize-none`}
              rows={2}
              value={note}
              disabled={readOnly}
              placeholder="Προαιρετικά σχόλια για την παραγγελία"
              onChange={(e) => {
                setNote(e.target.value);
                touch();
              }}
            />
          </Field>
          <div className="flex gap-6 text-right">
            <Stat label="Είδη" value={String(totals.items)} />
            <Stat label="Τεμάχια" value={String(totals.pieces)} />
            <Stat label="Σύνολο αξίας" value={formatMoney(totals.total)} large />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Btn variant="outline" className="min-h-[48px] gap-2" onClick={goBack}>
            <ArrowLeft className="h-5 w-5" aria-hidden /> Επιστροφή
          </Btn>
          {existing && !readOnly && (
            <Btn
              variant="danger"
              className="min-h-[48px] gap-2"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 className="h-5 w-5" aria-hidden /> Διαγραφή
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
              <Btn
                variant="primary"
                className="min-h-[48px] gap-2"
                onClick={() => save("executed")}
              >
                <Send className="h-5 w-5" aria-hidden /> Εκτέλεση Παραγγελίας
              </Btn>
            </>
          )}
        </div>
      </div>

      {/* Templates modal */}
      {showTemplates && (
        <Modal title="Από Προσχέδια" onClose={() => setShowTemplates(false)} wide>
          <div className="flex flex-col gap-5">
            <p className="text-sm text-muted-foreground">
              Τα είδη που υπάρχουν ήδη στην παραγγελία δεν αλλάζουν. Προστίθενται μόνο τα νέα.
            </p>

            <TemplateBlock title="Πάγια προσχέδια παραγγελιών">
              {state.orders.filter((o) => o.status === "draft" && o.id !== existing?.id).length ===
              0 ? (
                <p className="text-muted-foreground">Δεν υπάρχουν αποθηκευμένα προσχέδια.</p>
              ) : (
                state.orders
                  .filter((o) => o.status === "draft" && o.id !== existing?.id)
                  .map((o) => {
                    const t = orderTotals(o.lines);
                    return (
                      <Btn
                        key={o.id}
                        variant="outline"
                        className="min-h-[48px] justify-between gap-3"
                        onClick={() => loadTemplate({ kind: "draft", orderId: o.id })}
                      >
                        <span className="truncate">
                          {o.supplier || "—"} · {formatDate(o.date)}
                        </span>
                        <span className="tabular-nums">
                          {t.items} είδη · {t.pieces} τεμ.
                        </span>
                      </Btn>
                    );
                  })
              )}
            </TemplateBlock>

            <TemplateBlock title="Όλα τα είδη του προμηθευτή">
              <Btn
                variant="outline"
                className="min-h-[48px]"
                onClick={() => loadTemplate({ kind: "supplier" })}
              >
                Φόρτωση ειδών του «{supplier}»
              </Btn>
            </TemplateBlock>

            <TemplateBlock title="Χαμηλό απόθεμα">
              <Btn
                variant="outline"
                className="min-h-[48px]"
                onClick={() => loadTemplate({ kind: "low" })}
              >
                Φόρτωση ειδών με χαμηλό απόθεμα
              </Btn>
            </TemplateBlock>

            <TemplateBlock title="Ανά κατηγορία">
              <div className="flex gap-2">
                <select
                  className={`${inputClass} h-11 flex-1`}
                  value={templateCategory}
                  onChange={(e) => setTemplateCategory(e.target.value)}
                >
                  <option value="">— Επιλογή κατηγορίας —</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <Btn
                  variant="outline"
                  className="min-h-[44px]"
                  disabled={!templateCategory}
                  onClick={() => loadTemplate({ kind: "category", categoryId: templateCategory })}
                >
                  Φόρτωση
                </Btn>
              </div>
            </TemplateBlock>
          </div>
        </Modal>
      )}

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
          title="Διαγραφή παραγγελίας"
          message="Η παραγγελία θα διαγραφεί οριστικά. Να συνεχίσω;"
          confirmLabel="Διαγραφή"
          onConfirm={remove}
          onClose={() => setConfirmDelete(false)}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Small components                                                    */
/* ------------------------------------------------------------------ */

function QtyInput({
  value,
  disabled,
  onCommit,
}: {
  value: number;
  disabled?: boolean;
  onCommit: (n: number) => void;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <input
      inputMode="numeric"
      pattern="[0-9]*"
      aria-label="Ποσότητα"
      className={`${inputClass} h-11 w-20 text-center tabular-nums`}
      value={text}
      disabled={disabled}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const t = e.target.value.replace(/\D/g, "");
        setText(t);
        const n = parseInt(t, 10);
        if (n >= 1) onCommit(n);
      }}
      onBlur={() => setText(String(value))}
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

function TemplateBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-bold uppercase text-muted-foreground">{title}</h3>
      {children}
    </section>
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
  message: string;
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

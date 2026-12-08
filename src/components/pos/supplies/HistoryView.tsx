import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  ClipboardList,
  Download,
  Eye,
  PackageCheck,
  Pencil,
  Search,
  Trash2,
  Ban,
} from "lucide-react";
import {
  deleteOrder,
  filterDocs,
  filterOrders,
  lineNet,
  orderToCsv,
  orderTotals,
  ordersToCsv,
  quickPaymentFor,
  supplyDocsToCsv,
  voidSupplyDoc,
} from "@/lib/pos/supply";
import { formatDate, formatMoney, formatTime, supplierOptions } from "@/lib/pos/logic";
import { usePos, updatePos } from "@/lib/pos/store";
import type { PurchaseOrder, SupplyDoc, SupplyDocType } from "@/lib/pos/types";
import { Btn, Field, Modal, downloadCsv, inputClass } from "../ui";
import { SupplyDocEditModal } from "./SupplyDocEditModal";
import type { SuppliesViewProps } from "./shared";

/* ------------------------------------------------------------------ */
/* Labels & helpers                                                    */
/* ------------------------------------------------------------------ */

type SubTab = "orders" | "docs";
type OrderStatusFilter = "all" | "executed" | "draft";
type DocTypeFilter = "all" | SupplyDocType;

const ORDER_STATUS = {
  draft: { label: "Προσχέδιο", cls: "border-accent text-foreground" },
  executed: { label: "Εκτελέστηκε", cls: "border-primary text-primary" },
  received: { label: "Παρελήφθη", cls: "border-border text-muted-foreground" },
} as const;

const DOC_TYPE_BADGE: Record<SupplyDocType, { label: string; cls: string }> = {
  invoice: { label: "Τιμολόγιο", cls: "border-primary text-primary" },
  note: { label: "Δελτίο", cls: "border-border text-foreground" },
  credit: { label: "Πιστωτικό", cls: "border-accent text-foreground" },
};

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function isoOf(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ς/g, "σ")
    .toLowerCase();
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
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

function describeQuickPayment(d: unknown): string {
  const v = d as DeliveryView;
  const amount = v.amount ?? v.paid ?? v.total;
  const when = v.createdAt ?? v.at ?? v.date;
  const parts: string[] = [];
  if (v.operator) parts.push(`Βάρδια: ${v.operator}`);
  if (typeof amount === "number") parts.push(`Ποσό: ${formatMoney(amount)}`);
  if (when) parts.push(`Ημερομηνία: ${formatDate(when)}`);
  return parts.join(", ");
}

function Badge({ cls, children }: { cls: string; children: ReactNode }) {
  return (
    <span
      className={`inline-block rounded-full border px-3 py-1 text-xs font-bold uppercase ${cls}`}
    >
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Main view                                                           */
/* ------------------------------------------------------------------ */

export function HistoryView({ onNavigate }: SuppliesViewProps) {
  const state = usePos();

  const [tab, setTab] = useState<SubTab>("orders");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [supplier, setSupplier] = useState("");
  const [query, setQuery] = useState("");
  const [orderStatus, setOrderStatus] = useState<OrderStatusFilter>("all");
  const [docType, setDocType] = useState<DocTypeFilter>("all");

  const [viewOrder, setViewOrder] = useState<PurchaseOrder | null>(null);
  const [viewDoc, setViewDoc] = useState<SupplyDoc | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PurchaseOrder | null>(null);
  const [voidTarget, setVoidTarget] = useState<SupplyDoc | null>(null);
  const [editDoc, setEditDoc] = useState<SupplyDoc | null>(null);

  const supplierChoices = useMemo(() => {
    const set = new Set<string>(supplierOptions(state));
    for (const o of state.orders) if (o.supplier) set.add(o.supplier);
    for (const d of state.supplyDocs) if (d.supplier) set.add(d.supplier);
    return [...set].sort((a, b) => a.localeCompare(b, "el"));
  }, [state]);

  const orders = useMemo(() => {
    const q = norm(query.trim());
    return filterOrders(state.orders, {
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
      ...(supplier ? { supplier } : {}),
      ...(orderStatus !== "all" ? { status: orderStatus } : {}),
    })
      .filter((o) => !q || norm(`${o.supplier} ${o.note ?? ""}`).includes(q))
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [state.orders, from, to, supplier, orderStatus, query]);

  const docs = useMemo(() => {
    const q = norm(query.trim());
    return filterDocs(
      state.supplyDocs.filter((d) => d.status === "done"),
      {
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
        ...(supplier ? { supplier } : {}),
        ...(docType !== "all" ? { type: docType } : {}),
      },
    )
      .filter((d) => !q || norm(`${d.supplier} ${d.docNumber} ${d.note ?? ""}`).includes(q))
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [state.supplyDocs, from, to, supplier, docType, query]);

  const orderKpi = useMemo(() => {
    let executed = 0;
    let drafts = 0;
    let volume = 0;
    for (const o of orders) {
      if (o.status === "draft") drafts += 1;
      else {
        executed += 1;
        volume += o.total;
      }
    }
    return { executed, drafts, volume: round2(volume) };
  }, [orders]);

  const docKpi = useMemo(() => {
    let net = 0;
    let vat = 0;
    let total = 0;
    for (const d of docs) {
      if (d.voidedAt) continue;
      const sign = d.kind === "credit" ? -1 : 1;
      net += sign * d.net;
      vat += sign * d.vat;
      total += sign * d.total;
    }
    return { count: docs.length, net: round2(net), vat: round2(vat), total: round2(total) };
  }, [docs]);

  /* Date quick pills */
  const now = new Date();
  const today = isoOf(now);
  const weekStart = isoOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
  const monthStart = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
  const pills: { label: string; from: string; to: string }[] = [
    { label: "Σήμερα", from: today, to: today },
    { label: "Εβδομάδα", from: weekStart, to: today },
    { label: "Μήνας", from: monthStart, to: today },
    { label: "Όλα", from: "", to: "" },
  ];

  const exportCsv = () => {
    const stamp = today;
    if (tab === "orders") {
      if (orders.length === 0) {
        toast.error("Δεν υπάρχουν παραγγελίες για εξαγωγή");
        return;
      }
      downloadCsv(`paraggelies-${stamp}.csv`, ordersToCsv(orders));
    } else {
      if (docs.length === 0) {
        toast.error("Δεν υπάρχουν παραστατικά για εξαγωγή");
        return;
      }
      downloadCsv(`paralaves-pistotika-${stamp}.csv`, supplyDocsToCsv(docs));
    }
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    updatePos((prev) => deleteOrder(prev, id));
    setDeleteTarget(null);
    toast.success("Η παραγγελία διαγράφηκε");
  };

  const confirmVoid = () => {
    if (!voidTarget) return;
    const id = voidTarget.id;
    const stamp = new Date().toISOString();
    updatePos((prev) => voidSupplyDoc(prev, id, stamp));
    setVoidTarget(null);
    setViewDoc(null);
    toast.success("Το παραστατικό ακυρώθηκε");
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Sub-tab switcher */}
      <div className="flex shrink-0 gap-2 border-b border-border bg-card p-2">
        <Btn
          variant={tab === "orders" ? "primary" : "outline"}
          className="min-h-[48px] gap-2"
          onClick={() => setTab("orders")}
        >
          <ClipboardList className="h-5 w-5" aria-hidden /> Παραγγελίες
          <span className="rounded-full border border-current px-2 text-sm tabular-nums">
            {orders.length}
          </span>
        </Btn>
        <Btn
          variant={tab === "docs" ? "primary" : "outline"}
          className="min-h-[48px] gap-2"
          onClick={() => setTab("docs")}
        >
          <PackageCheck className="h-5 w-5" aria-hidden /> Παραλαβές &amp; Πιστωτικά
          <span className="rounded-full border border-current px-2 text-sm tabular-nums">
            {docs.length}
          </span>
        </Btn>
      </div>

      {/* Filters */}
      <div className="shrink-0 border-b border-border bg-card p-3">
        <div className="grid grid-cols-2 lg:grid-cols-[1fr_1fr_1.4fr_1.2fr] gap-3">
          <Field label="Από">
            <input
              type="date"
              className={`${inputClass} h-11 w-full`}
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </Field>
          <Field label="Έως">
            <input
              type="date"
              className={`${inputClass} h-11 w-full`}
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </Field>
          <Field label="Προμηθευτής">
            <select
              className={`${inputClass} h-11 w-full`}
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
            >
              <option value="">Όλοι οι προμηθευτές</option>
              {supplierChoices.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
          {tab === "orders" ? (
            <Field label="Κατάσταση">
              <select
                className={`${inputClass} h-11 w-full`}
                value={orderStatus}
                onChange={(e) => setOrderStatus(e.target.value as OrderStatusFilter)}
              >
                <option value="all">Όλες</option>
                <option value="executed">Εκτελεσμένες</option>
                <option value="draft">Προσχέδια</option>
              </select>
            </Field>
          ) : (
            <Field label="Τύπος">
              <select
                className={`${inputClass} h-11 w-full`}
                value={docType}
                onChange={(e) => setDocType(e.target.value as DocTypeFilter)}
              >
                <option value="all">Όλα</option>
                <option value="invoice">Τιμολόγια</option>
                <option value="note">Δελτία Αποστολής</option>
                <option value="credit">Πιστωτικά</option>
              </select>
            </Field>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {pills.map((p) => (
            <Btn
              key={p.label}
              variant={from === p.from && to === p.to ? "primary" : "outline"}
              className="min-h-[44px]"
              onClick={() => {
                setFrom(p.from);
                setTo(p.to);
              }}
            >
              {p.label}
            </Btn>
          ))}
          <div className="relative min-w-[220px] flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              className={`${inputClass} h-11 w-full pl-10`}
              placeholder={
                tab === "orders"
                  ? "Αναζήτηση (προμηθευτής, σημείωση)"
                  : "Αναζήτηση (αριθμός, προμηθευτής, σημείωση)"
              }
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <Btn variant="outline" className="min-h-[44px] gap-2" onClick={exportCsv}>
            <Download className="h-5 w-5" aria-hidden /> Εξαγωγή σε CSV
          </Btn>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid shrink-0 grid-cols-4 gap-3 border-b border-border bg-muted p-3">
        {tab === "orders" ? (
          <>
            <Kpi label="Εκτελεσμένες" value={String(orderKpi.executed)} />
            <Kpi label="Προσχέδια" value={String(orderKpi.drafts)} />
            <Kpi
              label="Αξία παραγγελιών (χωρίς προσχέδια)"
              value={formatMoney(orderKpi.volume)}
              wide
            />
          </>
        ) : (
          <>
            <Kpi label="Παραστατικά" value={String(docKpi.count)} />
            <Kpi label="Καθαρή αξία" value={formatMoney(docKpi.net)} />
            <Kpi label="ΦΠΑ" value={formatMoney(docKpi.vat)} />
            <Kpi label="Σύνολο πληρωτέο" value={formatMoney(docKpi.total)} />
          </>
        )}
      </div>
      {tab === "docs" && (
        <div className="shrink-0 border-b border-border bg-muted px-4 pb-2 text-xs text-muted-foreground">
          Στα σύνολα αφαιρούνται τα πιστωτικά και δεν υπολογίζονται τα ακυρωμένα παραστατικά.
        </div>
      )}

      {/* Tables */}
      <div className="min-h-0 flex-1 overflow-auto">
        {tab === "orders" ? (
          <table className="w-full min-w-[900px] border-collapse text-left">
            <thead className="sticky top-0 z-10 bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-3">Ημερομηνία</th>
                <th className="px-3 py-3">Προμηθευτής</th>
                <th className="px-3 py-3 text-right">Είδη</th>
                <th className="px-3 py-3 text-right">Αξία</th>
                <th className="px-3 py-3">Κατάσταση</th>
                <th className="px-3 py-3 text-right">Ενέργειες</th>
              </tr>
            </thead>
            <tbody>
              {orders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                    Δεν βρέθηκαν παραγγελίες.
                  </td>
                </tr>
              ) : (
                orders.map((o) => {
                  const st = ORDER_STATUS[o.status];
                  return (
                    <tr key={o.id} className="border-b border-border bg-card">
                      <td className="px-3 py-2 tabular-nums">{formatDate(o.date)}</td>
                      <td className="px-3 py-2 font-semibold">{o.supplier || "—"}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {orderTotals(o.lines).items}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">
                        {formatMoney(o.total)}
                      </td>
                      <td className="px-3 py-2">
                        <Badge cls={st.cls}>{st.label}</Badge>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex justify-end gap-2">
                          {o.status === "draft" && (
                            <Btn
                              variant="outline"
                              className="min-h-[44px] gap-2"
                              onClick={() =>
                                onNavigate({
                                  section: "order",
                                  orderId: o.id,
                                  supplier: o.supplier,
                                })
                              }
                            >
                              <Pencil className="h-5 w-5" aria-hidden /> Επεξεργασία
                            </Btn>
                          )}
                          {o.status === "executed" && (
                            <Btn
                              variant="primary"
                              className="min-h-[44px] gap-2"
                              onClick={() =>
                                onNavigate({
                                  section: "receive",
                                  fromOrderId: o.id,
                                  supplier: o.supplier,
                                })
                              }
                            >
                              <PackageCheck className="h-5 w-5" aria-hidden /> Παραλαβή
                            </Btn>
                          )}
                          <Btn
                            variant="outline"
                            className="min-h-[44px] gap-2"
                            onClick={() => setViewOrder(o)}
                          >
                            <Eye className="h-5 w-5" aria-hidden /> Προβολή
                          </Btn>
                          {o.status === "draft" && (
                            <Btn
                              variant="ghost"
                              size="icon"
                              className="min-h-[44px] min-w-[44px]"
                              aria-label="Διαγραφή προσχεδίου"
                              onClick={() => setDeleteTarget(o)}
                            >
                              <Trash2 className="h-5 w-5" aria-hidden />
                            </Btn>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        ) : (
          <table className="w-full min-w-[1100px] border-collapse text-left">
            <thead className="sticky top-0 z-10 bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-3">Ημερομηνία</th>
                <th className="px-3 py-3">Αριθμός</th>
                <th className="px-3 py-3">Τύπος</th>
                <th className="px-3 py-3">Προμηθευτής</th>
                <th className="px-3 py-3 text-right">Καθαρή αξία</th>
                <th className="px-3 py-3 text-right">ΦΠΑ</th>
                <th className="px-3 py-3 text-right">Σύνολο</th>
                <th className="px-3 py-3">Κατάσταση</th>
                <th className="px-3 py-3 text-right">Ενέργειες</th>
              </tr>
            </thead>
            <tbody>
              {docs.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-muted-foreground">
                    Δεν βρέθηκαν παραστατικά.
                  </td>
                </tr>
              ) : (
                docs.map((d) => {
                  const voided = Boolean(d.voidedAt);
                  const tb = DOC_TYPE_BADGE[d.docType] ?? DOC_TYPE_BADGE.invoice;
                  const strike = voided ? "line-through text-muted-foreground" : "";
                  return (
                    <tr key={d.id} className="border-b border-border bg-card">
                      <td className={`px-3 py-2 tabular-nums ${strike}`}>{formatDate(d.date)}</td>
                      <td className={`px-3 py-2 tabular-nums ${strike}`}>{d.docNumber || "—"}</td>
                      <td className="px-3 py-2">
                        <Badge cls={tb.cls}>{tb.label}</Badge>
                      </td>
                      <td className={`px-3 py-2 font-semibold ${strike}`}>{d.supplier}</td>
                      <td className={`px-3 py-2 text-right tabular-nums ${strike}`}>
                        {formatMoney(d.net)}
                      </td>
                      <td className={`px-3 py-2 text-right tabular-nums ${strike}`}>
                        {formatMoney(d.vat)}
                      </td>
                      <td className={`px-3 py-2 text-right font-semibold tabular-nums ${strike}`}>
                        {formatMoney(d.total)}
                      </td>
                      <td className="px-3 py-2">
                        {voided ? (
                          <Badge cls="border-destructive text-destructive">Ακυρώθηκε</Badge>
                        ) : (
                          <Badge cls="border-primary text-primary">Ολοκληρώθηκε</Badge>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex justify-end gap-2">
                          <Btn
                            variant="outline"
                            className="min-h-[44px] gap-2"
                            onClick={() => setViewDoc(d)}
                          >
                            <Eye className="h-5 w-5" aria-hidden /> Προβολή
                          </Btn>
                          {!voided && (
                            <Btn
                              variant="outline"
                              className="min-h-[44px] gap-2"
                              onClick={() => setEditDoc(d)}
                            >
                              <Pencil className="h-5 w-5" aria-hidden /> Διόρθωση
                            </Btn>
                          )}
                          {!voided && (
                            <Btn
                              variant="danger"
                              className="min-h-[44px] gap-2"
                              onClick={() => setVoidTarget(d)}
                            >
                              <Ban className="h-5 w-5" aria-hidden /> Ακύρωση
                            </Btn>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}
      </div>

      {viewOrder && <OrderModal order={viewOrder} onClose={() => setViewOrder(null)} />}
      {viewDoc && (
        <DocModal
          doc={viewDoc}
          onClose={() => setViewDoc(null)}
          onVoid={() => setVoidTarget(viewDoc)}
          onEdit={() => {
            setEditDoc(viewDoc);
            setViewDoc(null);
          }}
        />
      )}
      {editDoc && <SupplyDocEditModal doc={editDoc} onClose={() => setEditDoc(null)} />}

      {deleteTarget && (
        <ConfirmModal
          title="Διαγραφή προσχεδίου"
          message={`Να διαγραφεί το προσχέδιο παραγγελίας προς ${deleteTarget.supplier || "—"} (${formatDate(deleteTarget.date)});`}
          confirmLabel="Διαγραφή"
          onConfirm={confirmDelete}
          onClose={() => setDeleteTarget(null)}
        />
      )}
      {voidTarget && (
        <ConfirmModal
          title="Ακύρωση παραστατικού"
          message={`Το παραστατικό ${voidTarget.docNumber || ""} του προμηθευτή «${voidTarget.supplier}» (${formatMoney(
            voidTarget.total,
          )}) θα ακυρωθεί. Οι κινήσεις αποθέματος που έγιναν από αυτό θα αναιρεθούν και η καρτέλα του προμηθευτή θα διορθωθεί. Η ενέργεια δεν αναιρείται. Να συνεχίσω;`}
          confirmLabel="Ακύρωση παραστατικού"
          onConfirm={confirmVoid}
          onClose={() => setVoidTarget(null)}
        />
      )}
    </div>
  );
}

export default HistoryView;

/* ------------------------------------------------------------------ */
/* Modals                                                              */
/* ------------------------------------------------------------------ */

function OrderModal({ order, onClose }: { order: PurchaseOrder; onClose: () => void }) {
  const state = usePos();
  const totals = orderTotals(order.lines);
  const st = ORDER_STATUS[order.status];

  return (
    <Modal
      title={`Παραγγελία: ${order.supplier || "—"} · ${formatDate(order.date)}`}
      onClose={onClose}
      wide
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <Badge cls={st.cls}>{st.label}</Badge>
          {order.operator && (
            <span className="text-sm text-muted-foreground">Χειριστής: {order.operator}</span>
          )}
          <span className="text-sm text-muted-foreground tabular-nums">
            Καταχωρήθηκε {formatDate(order.createdAt)} {formatTime(order.createdAt)}
          </span>
        </div>

        <div className="max-h-[45vh] overflow-auto rounded-lg border border-border">
          <table className="w-full min-w-[600px] border-collapse text-left">
            <thead className="sticky top-0 bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-3">Προϊόν</th>
                <th className="px-3 py-3 text-right">Ποσότητα</th>
                <th className="px-3 py-3 text-right">Τιμή χονδρικής</th>
                <th className="px-3 py-3 text-right">Σύνολο γραμμής</th>
              </tr>
            </thead>
            <tbody>
              {order.lines.map((l) => (
                <tr key={l.productId} className="border-b border-border bg-card">
                  <td className="px-3 py-2">{l.name}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{l.qty}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatMoney(l.cost)}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">
                    {formatMoney(round2(l.cost * l.qty))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {order.note && (
          <p className="rounded-lg border border-border bg-muted p-3 text-sm">
            <b>Σημείωση:</b> {order.note}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-6">
            <Stat label="Είδη" value={String(totals.items)} />
            <Stat label="Τεμάχια" value={String(totals.pieces)} />
            <Stat label="Σύνολο αξίας" value={formatMoney(order.total)} large />
          </div>
          <div className="flex gap-2">
            <Btn
              variant="outline"
              className="min-h-[48px] gap-2"
              onClick={() =>
                downloadCsv(`paraggelia-${order.date}.csv`, orderToCsv(order, state.products))
              }
            >
              <Download className="h-5 w-5" aria-hidden /> Εξαγωγή CSV
            </Btn>
            <Btn variant="outline" className="min-h-[48px]" onClick={onClose}>
              Κλείσιμο
            </Btn>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function DocModal({
  doc,
  onClose,
  onVoid,
  onEdit,
}: {
  doc: SupplyDoc;
  onClose: () => void;
  onVoid: () => void;
  onEdit: () => void;
}) {
  const state = usePos();
  const voided = Boolean(doc.voidedAt);
  const tb = DOC_TYPE_BADGE[doc.docType] ?? DOC_TYPE_BADGE.invoice;

  const quick = useMemo(
    () =>
      doc.kind === "receipt" && doc.docNumber
        ? quickPaymentFor(state, doc.supplier, doc.docNumber)
        : undefined,
    [state, doc],
  );

  let payment: string;
  if (doc.kind === "credit")
    payment = "Το πιστωτικό δεν περιλαμβάνει πληρωμή. Πιστώνει την καρτέλα του προμηθευτή.";
  else if (doc.paid && doc.paid > 0) payment = `Πληρώθηκε από το ταμείο: ${formatMoney(doc.paid)}.`;
  else if (quick)
    payment = `Πληρώθηκε με προπληρωμή από το ταμείο (Quick Receive). ${describeQuickPayment(quick)}.`;
  else payment = "Δεν έχει πληρωθεί. Το ποσό βρίσκεται στην καρτέλα του προμηθευτή.";

  return (
    <Modal title={`${tb.label} ${doc.docNumber || ""} · ${doc.supplier}`} onClose={onClose} wide>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <Badge cls={tb.cls}>{tb.label}</Badge>
          {voided ? (
            <Badge cls="border-destructive text-destructive">Ακυρώθηκε</Badge>
          ) : (
            <Badge cls="border-primary text-primary">Ολοκληρώθηκε</Badge>
          )}
          <span className="text-sm text-muted-foreground tabular-nums">
            Ημερομηνία: {formatDate(doc.date)}
          </span>
          {doc.operator && (
            <span className="text-sm text-muted-foreground">Χειριστής: {doc.operator}</span>
          )}
          {doc.changeStock !== undefined && (
            <span className="text-sm text-muted-foreground">
              Απόθεμα: {doc.changeStock ? "ενημερώθηκε" : "δεν μεταβλήθηκε"}
            </span>
          )}
        </div>

        {voided && doc.voidedAt && (
          <p className="rounded-lg border border-destructive p-3 text-sm text-destructive">
            Ακυρώθηκε στις {formatDate(doc.voidedAt)} {formatTime(doc.voidedAt)}.
          </p>
        )}

        <div className="max-h-[40vh] overflow-auto rounded-lg border border-border">
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead className="sticky top-0 bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-3">Προϊόν</th>
                <th className="px-3 py-3 text-right">Ποσότητα</th>
                <th className="px-3 py-3 text-right">Κόστος</th>
                <th className="px-3 py-3 text-right">Έκπτωση %</th>
                <th className="px-3 py-3 text-right">Καθαρή αξία</th>
                <th className="px-3 py-3 text-right">ΦΠΑ %</th>
              </tr>
            </thead>
            <tbody>
              {doc.lines.map((l) => (
                <tr key={l.productId} className="border-b border-border bg-card">
                  <td className="px-3 py-2">{l.name}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{l.qty}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatMoney(l.cost)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{l.discount}%</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">
                    {formatMoney(round2(lineNet(l)))}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{l.vat}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap justify-end gap-6">
          <Stat label="Καθαρή αξία" value={formatMoney(doc.net)} />
          <Stat label="Έκπτωση" value={formatMoney(round2(doc.lineDiscount + doc.discount))} />
          <Stat label="ΦΠΑ" value={formatMoney(doc.vat)} />
          <Stat label="Σύνολο" value={formatMoney(doc.total)} large />
        </div>

        <p className="rounded-lg border border-border bg-muted p-3 text-sm">{payment}</p>
        {doc.note && (
          <p className="rounded-lg border border-border bg-muted p-3 text-sm">
            <b>Σχόλια:</b> {doc.note}
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <Btn
            variant="outline"
            className="min-h-[48px] gap-2"
            onClick={() =>
              downloadCsv(`parastatiko-${doc.docNumber || doc.date}.csv`, supplyDocsToCsv([doc]))
            }
          >
            <Download className="h-5 w-5" aria-hidden /> Εξαγωγή CSV
          </Btn>
          {!voided && (
            <Btn variant="outline" className="min-h-[48px] gap-2" onClick={onEdit}>
              <Pencil className="h-5 w-5" aria-hidden /> Διόρθωση
            </Btn>
          )}
          {!voided && (
            <Btn variant="danger" className="min-h-[48px] gap-2" onClick={onVoid}>
              <Ban className="h-5 w-5" aria-hidden /> Ακύρωση
            </Btn>
          )}
          <Btn variant="outline" className="min-h-[48px]" onClick={onClose}>
            Κλείσιμο
          </Btn>
        </div>
      </div>
    </Modal>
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

/* ------------------------------------------------------------------ */
/* Small components                                                    */
/* ------------------------------------------------------------------ */

function Kpi({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={`rounded-lg border border-border bg-card p-3 ${wide ? "sm:col-span-2" : ""}`}>
      <div className="text-xs uppercase text-muted-foreground">{label}</div>
      <div className="text-2xl font-bold tabular-nums">{value}</div>
    </div>
  );
}

function Stat({ label, value, large }: { label: string; value: string; large?: boolean }) {
  return (
    <div className="text-right">
      <div className="text-xs uppercase text-muted-foreground">{label}</div>
      <div className={`font-bold tabular-nums ${large ? "text-2xl" : "text-xl"}`}>{value}</div>
    </div>
  );
}

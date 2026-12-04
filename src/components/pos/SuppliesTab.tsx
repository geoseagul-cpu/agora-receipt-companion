import { useCallback, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  ArrowRight,
  ClipboardList,
  FileText,
  History,
  LayoutDashboard,
  PackageCheck,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { deleteOrder, orderTotals, supplierList } from "@/lib/pos/supply";
import { formatDate, formatMoney } from "@/lib/pos/logic";
import { usePos, updatePos } from "@/lib/pos/store";
import type { PurchaseOrder, SupplyDoc } from "@/lib/pos/types";
import { Btn, Modal } from "./ui";
import {
  SECTION_LABELS,
  type SuppliesIntent,
  type SuppliesNavigate,
  type SuppliesSection,
} from "./supplies/shared";
import { OrderView } from "./supplies/OrderView";
import { ReceiveView } from "./supplies/ReceiveView";
import { CreditView } from "./supplies/CreditView";
import { SuppliersView } from "./supplies/SuppliersView";
import { HistoryView } from "./supplies/HistoryView";

/**
 * Sign convention of supplierBalance(): set to true if a POSITIVE balance
 * means "we owe the supplier" (shown red), false if positive means "supplier owes us".
 */
const POSITIVE_BALANCE_MEANS_WE_OWE = true;

const NAV: { section: SuppliesSection; Icon: typeof LayoutDashboard }[] = [
  { section: "overview", Icon: LayoutDashboard },
  { section: "order", Icon: ClipboardList },
  { section: "receive", Icon: PackageCheck },
  { section: "credit", Icon: FileText },
  { section: "suppliers", Icon: Users },
  { section: "history", Icon: History },
];

/* ------------------------------------------------------------------ */
/* Shell                                                               */
/* ------------------------------------------------------------------ */

export function SuppliesTab() {
  const [intent, setIntent] = useState<SuppliesIntent>({ section: "overview", nonce: 0 });

  const onNavigate = useCallback<SuppliesNavigate>((next) => {
    setIntent((prev) => ({ ...next, nonce: prev.nonce + 1 }));
  }, []);

  const viewProps = { intent, onNavigate };

  return (
    <div className="flex h-full min-h-0 flex-col bg-muted text-foreground">
      <nav
        className="flex shrink-0 gap-2 overflow-x-auto border-b border-border bg-card p-2"
        aria-label="Προμήθειες"
      >
        {NAV.map(({ section, Icon }) => {
          const active = intent.section === section;
          return (
            <Btn
              key={section}
              variant={active ? "primary" : "outline"}
              className="min-h-[44px] shrink-0 gap-2 px-4"
              aria-current={active ? "page" : undefined}
              onClick={() => {
                if (!active) onNavigate({ section });
              }}
            >
              <Icon className="h-5 w-5" aria-hidden />
              {SECTION_LABELS[section]}
            </Btn>
          );
        })}
      </nav>

      <div key={intent.nonce} className="min-h-0 flex-1 overflow-auto">
        {intent.section === "overview" && <DashboardView onNavigate={onNavigate} />}
        {intent.section === "order" && <OrderView {...viewProps} />}
        {intent.section === "receive" && <ReceiveView {...viewProps} />}
        {intent.section === "credit" && <CreditView {...viewProps} />}
        {intent.section === "suppliers" && <SuppliersView {...viewProps} />}
        {intent.section === "history" && <HistoryView {...viewProps} />}
      </div>
    </div>
  );
}

export default SuppliesTab;

/* ------------------------------------------------------------------ */
/* Dashboard ("Επισκόπηση")                                            */
/* ------------------------------------------------------------------ */

function byDateAsc(a: { date: string }, b: { date: string }) {
  return a.date.localeCompare(b.date);
}

function byDateDesc(a: { date: string }, b: { date: string }) {
  return b.date.localeCompare(a.date);
}

function DashboardView({ onNavigate }: { onNavigate: SuppliesNavigate }) {
  const state = usePos();
  const [pendingDelete, setPendingDelete] = useState<PurchaseOrder | null>(null);

  const executed = useMemo(
    () => state.orders.filter((o) => o.status === "executed").sort(byDateAsc),
    [state.orders],
  );
  const drafts = useMemo(
    () => state.orders.filter((o) => o.status === "draft").sort(byDateDesc),
    [state.orders],
  );
  const credits = useMemo(
    () =>
      state.supplyDocs
        .filter((d) => d.kind === "credit" && !d.voidedAt)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    [state.supplyDocs],
  );
  const creditsTotal = useMemo(
    () => credits.filter((d) => d.status === "done").reduce((sum, d) => sum + d.total, 0),
    [credits],
  );
  const balances = useMemo(
    () =>
      supplierList(state)
        .filter((r) => Math.abs(r.balance) >= 0.005)
        .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance)),
    [state],
  );

  const confirmDelete = () => {
    if (!pendingDelete) return;
    const id = pendingDelete.id;
    updatePos((prev) => deleteOrder(prev, id));
    setPendingDelete(null);
    toast.success("Το προσχέδιο παραγγελίας διαγράφηκε");
  };

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4 p-4">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Btn
          variant="primary"
          className="min-h-[48px] gap-2"
          onClick={() => onNavigate({ section: "order" })}
        >
          <Plus className="h-5 w-5" aria-hidden /> Νέα Παραγγελία
        </Btn>
        <Btn
          variant="primary"
          className="min-h-[48px] gap-2"
          onClick={() => onNavigate({ section: "receive" })}
        >
          <Plus className="h-5 w-5" aria-hidden /> Νέα Παραλαβή
        </Btn>
        <Btn
          variant="outline"
          className="min-h-[48px] gap-2"
          onClick={() => onNavigate({ section: "credit" })}
        >
          <Plus className="h-5 w-5" aria-hidden /> Πιστωτικό Τιμολόγιο
        </Btn>
        <Btn
          variant="outline"
          className="min-h-[48px] gap-2"
          onClick={() => onNavigate({ section: "suppliers", newSupplier: true })}
        >
          <Plus className="h-5 w-5" aria-hidden /> Νέος Προμηθευτής
        </Btn>
      </div>

      <OverviewCard
        tone="primary"
        title="Εκτελεσμένες Παραγγελίες προς Παραλαβή"
        count={executed.length}
        empty="Δεν υπάρχουν παραγγελίες που περιμένουν παραλαβή."
      >
        {executed.map((o) => {
          const t = orderTotals(o.lines);
          return (
            <Row key={o.id}>
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{o.supplier}</div>
                <div className="text-sm text-muted-foreground tabular-nums">
                  {formatDate(o.date)} · {t.items} είδη · {t.pieces} τεμ.
                </div>
              </div>
              <div className="font-semibold tabular-nums">{formatMoney(o.total)}</div>
              <Btn
                variant="primary"
                className="min-h-[44px] gap-2"
                onClick={() =>
                  onNavigate({ section: "receive", fromOrderId: o.id, supplier: o.supplier })
                }
              >
                Παραλαβή <ArrowRight className="h-4 w-4" aria-hidden />
              </Btn>
            </Row>
          );
        })}
      </OverviewCard>

      <OverviewCard
        tone="accent"
        title="Προσχέδια Παραγγελιών"
        count={drafts.length}
        empty="Δεν υπάρχουν προσχέδια παραγγελιών."
      >
        {drafts.map((o) => {
          const t = orderTotals(o.lines);
          return (
            <Row key={o.id}>
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{o.supplier || "—"}</div>
                <div className="text-sm text-muted-foreground tabular-nums">
                  {formatDate(o.date)} · {t.items} είδη · {t.pieces} τεμ.
                </div>
              </div>
              <div className="font-semibold tabular-nums">{formatMoney(o.total)}</div>
              <Btn
                variant="outline"
                className="min-h-[44px]"
                onClick={() =>
                  onNavigate({ section: "order", orderId: o.id, supplier: o.supplier })
                }
              >
                Άνοιγμα
              </Btn>
              <Btn
                variant="ghost"
                size="icon"
                className="min-h-[44px] min-w-[44px]"
                aria-label="Διαγραφή προσχεδίου"
                onClick={() => setPendingDelete(o)}
              >
                <Trash2 className="h-5 w-5" aria-hidden />
              </Btn>
            </Row>
          );
        })}
      </OverviewCard>

      <OverviewCard
        tone="accent"
        title="Προσχέδια Παραλαβών"
        count={state.supplyDocs.filter((d) => d.kind === "receipt" && d.status === "draft").length}
        empty="Δεν υπάρχουν προσχέδια παραλαβών."
      >
        {state.supplyDocs
          .filter((d) => d.kind === "receipt" && d.status === "draft")
          .map((d) => (
            <Row key={d.id}>
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{d.supplier}</div>
                <div className="text-sm text-muted-foreground">
                  {formatDate(d.date)} · {d.docNumber || "χωρίς αριθμό"}
                </div>
              </div>
              <div className="font-semibold tabular-nums">{formatMoney(d.total)}</div>
              <Btn
                variant="outline"
                onClick={() => onNavigate({ section: "receive", docId: d.id })}
              >
                Άνοιγμα παραλαβής
              </Btn>
            </Row>
          ))}
      </OverviewCard>

      <OverviewCard
        tone="muted"
        title="Πιστωτικά Τιμολόγια"
        count={credits.length}
        summary={credits.length > 0 ? `Σύνολο: ${formatMoney(creditsTotal)}` : undefined}
        empty="Δεν υπάρχουν πιστωτικά τιμολόγια."
      >
        {credits.slice(0, 5).map((d: SupplyDoc) => (
          <Row key={d.id}>
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{d.supplier}</div>
              <div className="text-sm text-muted-foreground tabular-nums">
                {formatDate(d.date)} · {d.docNumber || "χωρίς αριθμό"}
                {d.status === "draft" ? " · Προσχέδιο" : ""}
              </div>
            </div>
            <div className="font-semibold tabular-nums">{formatMoney(d.total)}</div>
            <Btn
              variant="outline"
              className="min-h-[44px]"
              onClick={() => onNavigate({ section: "credit", docId: d.id, supplier: d.supplier })}
            >
              Άνοιγμα
            </Btn>
          </Row>
        ))}
        {credits.length > 5 && (
          <Btn
            type="button"
            className="min-h-[44px] w-full px-4 text-left text-sm text-muted-foreground underline"
            onClick={() => onNavigate({ section: "history" })}
          >
            Και άλλα {credits.length - 5} στο Ιστορικό
          </Btn>
        )}
      </OverviewCard>

      <OverviewCard
        tone="primary"
        title="Υπόλοιπα Προμηθευτών"
        count={balances.length}
        empty="Δεν υπάρχουν εκκρεμή υπόλοιπα."
      >
        {balances.slice(0, 6).map(({ supplier, balance }) => {
          const weOwe = POSITIVE_BALANCE_MEANS_WE_OWE ? balance > 0 : balance < 0;
          return (
            <Row key={supplier.id}>
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{supplier.name}</div>
                <div className="text-sm text-muted-foreground">
                  {weOwe ? "Οφείλουμε" : "Μας οφείλει"}
                </div>
              </div>
              <div
                className={`font-semibold tabular-nums ${weOwe ? "text-destructive" : "text-tile-green"}`}
              >
                {formatMoney(Math.abs(balance))}
              </div>
              <Btn
                variant="outline"
                className="min-h-[44px]"
                onClick={() => onNavigate({ section: "suppliers", ledgerSupplier: supplier.name })}
              >
                Καρτέλα
              </Btn>
            </Row>
          );
        })}
        {balances.length > 6 && (
          <Btn
            type="button"
            className="min-h-[44px] w-full px-4 text-left text-sm text-muted-foreground underline"
            onClick={() => onNavigate({ section: "suppliers" })}
          >
            Όλοι οι προμηθευτές ({balances.length})
          </Btn>
        )}
      </OverviewCard>

      {pendingDelete && (
        <Modal title="Διαγραφή προσχεδίου" onClose={() => setPendingDelete(null)}>
          <div className="flex flex-col gap-4">
            <p>
              Να διαγραφεί το προσχέδιο παραγγελίας
              {pendingDelete.supplier ? ` προς ${pendingDelete.supplier}` : ""} (
              {formatDate(pendingDelete.date)});
            </p>
            <div className="flex justify-end gap-2">
              <Btn
                variant="outline"
                className="min-h-[44px]"
                onClick={() => setPendingDelete(null)}
              >
                Άκυρο
              </Btn>
              <Btn variant="danger" className="min-h-[44px]" onClick={confirmDelete}>
                Διαγραφή
              </Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Small presentational helpers                                        */
/* ------------------------------------------------------------------ */

/** Literal class strings so Tailwind can detect them. Remap tones here if needed. */
const TONES = {
  primary: "border-l-primary",
  accent: "border-l-accent",
  muted: "border-l-muted-foreground",
} as const;

function OverviewCard({
  tone,
  title,
  count,
  summary,
  empty,
  children,
}: {
  tone: keyof typeof TONES;
  title: string;
  count: number;
  summary?: string | undefined;
  empty: string;
  children?: ReactNode;
}) {
  return (
    <section className={`rounded-lg border border-l-8 border-border bg-card ${TONES[tone]}`}>
      <header className="flex min-h-[48px] items-center justify-between gap-3 border-b border-border px-4 py-2">
        <h2 className="text-base font-bold uppercase">{title}</h2>
        <div className="flex items-center gap-3">
          {summary && <span className="text-sm text-muted-foreground tabular-nums">{summary}</span>}
          <span className="rounded-full border border-border px-3 py-1 text-sm font-semibold tabular-nums">
            {count}
          </span>
        </div>
      </header>
      {count === 0 ? (
        <p className="px-4 py-4 text-muted-foreground">{empty}</p>
      ) : (
        <div className="divide-y divide-border">{children}</div>
      )}
    </section>
  );
}

function Row({ children }: { children: ReactNode }) {
  return <div className="flex min-h-[56px] flex-wrap items-center gap-3 px-4 py-2">{children}</div>;
}

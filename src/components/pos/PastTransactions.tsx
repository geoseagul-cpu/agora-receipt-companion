import { RotateCcw, Search, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  LEDGER_FILTER_LABEL,
  LEDGER_KINDS,
  LEDGER_LABEL,
  PAYMENT_LABEL,
  dayKey,
  formatMoney,
  formatTimeSec,
  ledgerOfDay,
  refundToCart,
  voidMovement,
  voidReceipt,
  type LedgerEntry,
  type LedgerKind,
} from "@/lib/pos/logic";
import { updatePos, usePos } from "@/lib/pos/store";
import { Btn, Modal, inputClass } from "./ui";

const chip = "h-10 shrink-0 rounded-full px-4 text-sm font-semibold transition";

/** The chips bar: every kind of movement, plus two shortcuts that look across kinds. */
type LedgerFilter = LedgerKind | "refunds" | "cancelled" | null;

const isLedgerKind = (f: LedgerFilter): f is LedgerKind =>
  f !== null && f !== "refunds" && f !== "cancelled";

/** Order: Όλα, Πώληση, Επιστροφές, Ακυρώσεις, then the remaining kinds. */
const FILTERS: LedgerFilter[] = [
  null,
  "sale",
  "refunds",
  "cancelled",
  ...LEDGER_KINDS.filter((k) => k !== "sale"),
];

const filterLabel = (f: LedgerFilter): string =>
  f === null
    ? "Όλα"
    : f === "refunds"
      ? "Επιστροφές"
      : f === "cancelled"
        ? "Ακυρώσεις"
        : LEDGER_FILTER_LABEL[f];

/** A refund is a receipt with a returned line or a negative total. */
const isRefund = (e: LedgerEntry) =>
  e.source === "receipt" && (e.amount < 0 || e.lines.some((l) => l.refund));

/** Every receipt and cash movement of one day, with return and cancel on each. */
export function PastTransactionsModal({ onClose }: { onClose: () => void }) {
  const state = usePos();
  const [day, setDay] = useState(() => dayKey(new Date().toISOString()));
  const [kind, setKind] = useState<LedgerFilter>(null);
  const [text, setText] = useState("");
  /** The entry whose cancel button was tapped once and waits for the second tap. */
  const [confirming, setConfirming] = useState<string | null>(null);
  const byDay = ledgerOfDay(state, { day, text, ...(isLedgerKind(kind) ? { kind } : {}) });
  const list =
    kind === "refunds"
      ? byDay.filter(isRefund)
      : kind === "cancelled"
        ? byDay.filter((e) => e.voided === true)
        : byDay;

  const guard = (action: () => void) => {
    try {
      action();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Η ενέργεια δεν ολοκληρώθηκε.");
    }
  };

  const refund = (e: LedgerEntry) =>
    guard(() => {
      updatePos((s) => refundToCart(s, e.id));
      toast("Αφαιρέστε όσα είδη δεν επιστρέφονται και πατήστε «Επιστροφή».");
      onClose();
    });

  const cancel = (e: LedgerEntry) => {
    if (confirming !== e.id) return setConfirming(e.id);
    setConfirming(null);
    guard(() => {
      const now = new Date().toISOString();
      updatePos((s) =>
        e.source === "receipt" ? voidReceipt(s, e.id, now) : voidMovement(s, e.id, now),
      );
      toast.success("Η συναλλαγή ακυρώθηκε.");
    });
  };

  return (
    <Modal
      title="Προηγούμενες Συναλλαγές"
      onClose={onClose}
      wide
      maxWidthClass="sm:max-w-[920px]"
    >
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="date"
          value={day}
          onChange={(e) => e.target.value && setDay(e.target.value)}
          aria-label="Ημερομηνία"
          className={cn(inputClass, "w-44")}
        />
        <span className="relative min-w-40 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Αρ. απόδειξης ή προϊόν"
            aria-label="Αναζήτηση συναλλαγής"
            autoComplete="off"
            className={cn(inputClass, "pl-10")}
          />
        </span>
        <span
          data-testid="ledger-count"
          className="shrink-0 rounded-full bg-muted px-3 py-1.5 text-sm font-bold tabular-nums"
        >
          {list.length} {list.length === 1 ? "κίνηση" : "κινήσεις"}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {FILTERS.map((k) => (
          <button
            key={k ?? "all"}
            type="button"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
            className={cn(
              chip,
              kind === k ? "bg-primary text-primary-foreground" : "bg-muted hover:bg-accent",
            )}
          >
            {filterLabel(k)}
          </button>
        ))}
      </div>

      <ul className="mt-3 space-y-2">
        {list.map((e) => (
          <li
            key={e.id}
            data-testid="ledger-entry"
            className={cn(
              "rounded-xl border border-border px-3 py-2",
              e.voided && "bg-muted opacity-70",
            )}
          >
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                  <span className="rounded-md bg-accent px-2 py-0.5 font-bold text-primary">
                    {LEDGER_LABEL[e.kind]}
                  </span>
                  {e.number !== undefined && (
                    <span className="font-bold tabular-nums">#{e.number}</span>
                  )}
                  <span className="tabular-nums text-muted-foreground">{formatTimeSec(e.at)}</span>
                  {e.kind !== "waste" && (
                    <span className="rounded-md border border-border px-2 py-0.5 text-xs font-semibold">
                      {PAYMENT_LABEL[e.payment]}
                    </span>
                  )}
                  {e.voided && (
                    <span className="rounded-md bg-destructive px-2 py-0.5 text-xs font-bold text-destructive-foreground">
                      ΑΚΥΡΩΘΗΚΕ
                    </span>
                  )}
                </p>
                {e.source === "movement" ? (
                  <p className="mt-1 text-sm text-muted-foreground">{e.reason}</p>
                ) : (
                  <ul className="mt-1.5 space-y-0.5 text-base leading-snug font-medium text-foreground">
                    {e.lines.map((l) => (
                      <li key={`${l.productId}-${l.refund ? "r" : "s"}`} className="break-words">
                        • {l.refund && "Επιστροφή "}
                        {l.name} × {l.qty} ({formatMoney(l.price)})
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1.5">
                <span
                  className={cn(
                    "text-xl font-extrabold tabular-nums",
                    e.voided && "line-through",
                    e.amount > 0 && "text-pay-cash",
                    e.amount < 0 && "text-destructive",
                  )}
                >
                  {formatMoney(e.amount)}
                </span>
                {!e.voided && (
                  <div className="flex gap-1.5">
                    {e.kind === "sale" && (
                      <Btn variant="outline" size="sm" onClick={() => refund(e)}>
                        <RotateCcw className="size-4" /> Επιστροφή
                      </Btn>
                    )}
                    <Btn
                      variant={confirming === e.id ? "danger" : "outline"}
                      size="sm"
                      disabled={e.locked}
                      title={e.locked ? "Η βάρδια έχει κλείσει" : undefined}
                      onClick={() => cancel(e)}
                    >
                      <X className="size-4" /> {confirming === e.id ? "Σίγουρα;" : "Ακύρωση"}
                    </Btn>
                  </div>
                )}
              </div>
            </div>
          </li>
        ))}
        {list.length === 0 && (
          <li className="py-10 text-center text-muted-foreground">
            Δεν υπάρχουν κινήσεις για αυτή την ημέρα.
          </li>
        )}
      </ul>
    </Modal>
  );
}

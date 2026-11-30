import { ChevronRight, ReceiptText } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import {
  PAYMENT_LABEL,
  formatDate,
  filterShifts,
  formatMoney,
  formatSigned,
  formatTime,
  parseAmountText,
  setVarianceLimit,
  varianceLimitOf,
  openReceipts,
  lineText,
  receiptLabel,
  receiptsOfZ,
  shiftSummary,
  zReportList,
} from "@/lib/pos/logic";
import { updatePos, usePos } from "@/lib/pos/store";
import { Btn, Field, inputClass } from "./ui";
import { CloseShiftModal } from "./Shift";
import { ZReportModal } from "./ZReport";

const PAY_DOT = { cash: "bg-pay-cash", card: "bg-pay-card", credit: "bg-pay-credit" } as const;

export function DayTab() {
  const state = usePos();
  const { receipts } = state;
  const open = openReceipts(receipts);
  const summary = shiftSummary(open);
  const archive = zReportList(state);
  const [closing, setClosing] = useState(false);
  const [viewId, setViewId] = useState<string | null>(null);
  const viewed = archive.find((z) => z.id === viewId);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [operator, setOperator] = useState("");
  const [withVariance, setWithVariance] = useState(false);
  const shown = filterShifts(archive, { from, to, operator, withVariance });
  const limit = varianceLimitOf(state);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="col-span-2 rounded-2xl border border-panel-border bg-panel p-4 text-panel-foreground lg:col-span-1">
          <p className="text-xs font-bold tracking-[0.2em] text-panel-muted">ΣΥΝΟΛΟ ΠΩΛΗΣΕΩΝ</p>
          <p className="text-3xl font-extrabold tabular-nums text-primary">
            {formatMoney(summary.total)}
          </p>
          <p className="text-sm text-panel-muted">
            {summary.count} αποδείξεις
            {summary.waste > 0 && ` · ${summary.waste} καταστροφής`}
          </p>
        </div>
        {(["cash", "card", "credit"] as const).map((m) => (
          <div
            key={m}
            className={cn(
              "rounded-2xl border border-border bg-card p-4",
              m === "credit" && "col-span-2 lg:col-span-1",
            )}
          >
            <p className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <span className={cn("size-3 rounded-full", PAY_DOT[m])} /> {PAYMENT_LABEL[m]}
            </p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums">{formatMoney(summary[m])}</p>
          </div>
        ))}
      </div>

      <Btn variant="highlight" size="lg" className="w-full" onClick={() => setClosing(true)}>
        <ReceiptText className="size-5" /> Κλείσιμο Βάρδιας
      </Btn>

      <h2 className="pt-2 text-lg font-bold">Αποδείξεις βάρδιας</h2>
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        {[...open].reverse().map((r) => (
          <li key={r.id} className="flex items-center gap-3 px-3 py-2.5">
            <span className="w-12 shrink-0 font-bold tabular-nums text-muted-foreground">
              #{r.number}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">{r.lines.map(lineText).join(", ")}</p>
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                {formatTime(r.createdAt)}
                {r.kind !== "waste" && (
                  <span className={cn("size-2.5 rounded-full", PAY_DOT[r.payment])} />
                )}
                {receiptLabel(r)}
                {r.customerName && ` · ${r.customerName}`}
              </p>
            </div>
            <span className="shrink-0 text-lg font-bold tabular-nums">{formatMoney(r.total)}</span>
          </li>
        ))}
        {open.length === 0 && (
          <li className="p-8 text-center text-muted-foreground">
            Δεν υπάρχουν αποδείξεις σε αυτή τη βάρδια.
          </li>
        )}
      </ul>

      <h2 className="pt-2 text-lg font-bold">Ιστορικό Βαρδιών</h2>
      <div className="grid grid-cols-2 items-end gap-2 rounded-2xl border border-border bg-card p-3 lg:grid-cols-5">
        <Field label="Από">
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Έως">
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Χειριστής">
          <input
            value={operator}
            onChange={(e) => setOperator(e.target.value)}
            autoComplete="off"
            className={inputClass}
          />
        </Field>
        <label className="flex h-12 items-center gap-2 font-semibold">
          <input
            type="checkbox"
            checked={withVariance}
            onChange={(e) => setWithVariance(e.target.checked)}
            className="size-5"
          />
          Με διαφορά
        </label>
        <Field label="Όριο ειδοποίησης απόκλισης (€)">
          <input
            key={limit}
            defaultValue={String(limit).replace(".", ",")}
            inputMode="decimal"
            onBlur={(e) => {
              const value = parseAmountText(e.target.value);
              if (value !== null) updatePos((s) => setVarianceLimit(s, value));
              else e.target.value = String(limit).replace(".", ",");
            }}
            className={inputClass}
          />
        </Field>
      </div>
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        {[...shown].reverse().map((z) => (
          <li key={z.id}>
            <button
              type="button"
              onClick={() => setViewId(z.id)}
              className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-accent"
            >
              <span className="w-14 shrink-0 font-bold tabular-nums text-muted-foreground">
                #{z.number}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">
                  {formatDate(z.closedAt)} · {formatTime(z.closedAt)}
                  {z.operator && ` · ${z.operator}`}
                </span>
                <span className="block text-sm text-muted-foreground">
                  {z.count} αποδείξεις · Μετρητά {formatMoney(z.cash)} · Κάρτα {formatMoney(z.card)}
                </span>
              </span>
              {z.variance !== undefined && (
                <span
                  className={cn(
                    "shrink-0 rounded-md px-2 py-1 text-sm font-bold tabular-nums",
                    z.variance === 0
                      ? "bg-muted text-muted-foreground"
                      : "bg-destructive/10 text-destructive",
                  )}
                >
                  Διαφορά {formatSigned(z.variance)}
                </span>
              )}
              <span className="shrink-0 text-lg font-bold tabular-nums">
                {formatMoney(z.total)}
              </span>
              <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
            </button>
          </li>
        ))}
        {shown.length === 0 && (
          <li className="p-8 text-center text-muted-foreground">
            {archive.length === 0
              ? "Δεν έχει κλείσει ακόμη καμία βάρδια."
              : "Καμία βάρδια δεν ταιριάζει με τα φίλτρα."}
          </li>
        )}
      </ul>

      {closing && <CloseShiftModal onClose={() => setClosing(false)} />}
      {viewed && (
        <ZReportModal
          title={`Κλείσιμο Βάρδιας #${viewed.number}`}
          report={viewed}
          receipts={receiptsOfZ(receipts, viewed)}
          onClose={() => setViewId(null)}
        />
      )}
    </div>
  );
}

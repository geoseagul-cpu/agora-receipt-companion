import { Download } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  PAYMENT_LABEL,
  closeShift,
  formatMoney,
  formatTime,
  openReceipts,
  lineText,
  receiptLabel,
  receiptsToCsv,
  shiftSummary,
} from "@/lib/pos/logic";
import { stamp, updatePos, usePos } from "@/lib/pos/store";
import { Btn } from "./ui";

const PAY_DOT = { cash: "bg-pay-cash", card: "bg-pay-card", credit: "bg-pay-credit" } as const;

export function DayTab() {
  const { receipts, closures } = usePos();
  const open = openReceipts(receipts);
  const summary = shiftSummary(open);
  const last = closures.at(-1);

  const close = () => {
    if (!window.confirm("Κλείσιμο βάρδιας; Θα κατέβει το αρχείο και το ταμείο θα μηδενίσει."))
      return;
    const date = new Date().toISOString().slice(0, 16).replace(/[T:]/g, "-");
    const blob = new Blob([receiptsToCsv(open)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tameio-Z-${date}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    updatePos((s) => closeShift(s, stamp()));
    toast.success("Η βάρδια έκλεισε και το αρχείο κατέβηκε.");
  };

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

      <Btn
        variant="highlight"
        size="lg"
        className="w-full"
        disabled={open.length === 0}
        onClick={close}
      >
        <Download className="size-5" /> Κλείσιμο Βάρδιας / Εξαγωγή σε Excel (CSV)
      </Btn>
      {last && (
        <p className="text-center text-sm text-muted-foreground">
          Τελευταίο κλείσιμο:{" "}
          {new Date(last.closedAt).toLocaleString("el-GR", {
            dateStyle: "short",
            timeStyle: "short",
          })}{" "}
          · {formatMoney(last.total)} σε {last.count} αποδείξεις
        </p>
      )}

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
    </div>
  );
}

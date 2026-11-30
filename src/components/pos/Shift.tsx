import { Link } from "@tanstack/react-router";
import { Eye, EyeOff, LockKeyhole, PlayCircle } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  SHOP_NAME,
  cashVariance,
  checkPin,
  closeShift,
  draftZReport,
  formatMoney,
  formatSigned,
  hasOpenShift,
  lastOperator,
  openShift,
  overVarianceLimit,
  parseAmountText,
  receiptsOfZ,
  varianceLimitOf,
} from "@/lib/pos/logic";
import { getPos, stamp, updatePos, usePos } from "@/lib/pos/store";
import type { ZReport } from "@/lib/pos/types";
import { ZReportModal } from "./ZReport";
import { Btn, Field, Modal, inputClass } from "./ui";

function PinField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [shown, setShown] = useState(false);
  return (
    <Field label="Κωδικός Χρήστη">
      <span className="relative block">
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          type={shown ? "text" : "password"}
          inputMode="numeric"
          autoComplete="off"
          className={cn(inputClass, "pr-14 tracking-widest")}
        />
        <button
          type="button"
          aria-label={shown ? "Απόκρυψη κωδικού" : "Εμφάνιση κωδικού"}
          onClick={() => setShown((v) => !v)}
          className="absolute right-1 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent"
        >
          {shown ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
        </button>
      </span>
    </Field>
  );
}

function AmountField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <Field label={label}>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode="decimal"
        placeholder="0,00"
        autoComplete="off"
        className={cn(inputClass, "text-right text-xl font-bold tabular-nums")}
      />
    </Field>
  );
}

const Status = ({ children }: { children: ReactNode }) => (
  <p className="mt-4 border-t border-border pt-3 text-center text-xs font-semibold text-muted-foreground">
    {SHOP_NAME} · POS 1 · {children}
  </p>
);

/** Shown over the sale screen while no shift is open: nothing is sold before the float is typed. */
export function StartShiftGate() {
  const state = usePos();
  const [operator, setOperator] = useState(() => lastOperator(state));
  const [pin, setPin] = useState("");
  const [float, setFloat] = useState("");

  const start = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (!checkPin(pin)) throw new Error("Λάθος κωδικός χρήστη.");
      const amount = parseAmountText(float);
      if (amount === null) throw new Error("Γράψτε το ποσό έναρξης, π.χ. 50 ή 50,00.");
      updatePos((s) => openShift(s, { operator, float: amount }, stamp()));
      toast.success(`Η βάρδια ξεκίνησε με μαγιά ${formatMoney(amount)}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Η βάρδια δεν ξεκίνησε.");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-foreground/55 p-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Έναρξη Βάρδιας"
        onSubmit={start}
        className="w-full max-w-md rounded-2xl bg-card p-5 text-card-foreground shadow-2xl"
      >
        <h2 className="flex items-center justify-center gap-2 text-xl font-extrabold text-primary">
          <PlayCircle className="size-6" /> Έναρξη Βάρδιας
        </h2>
        <div className="mt-4 space-y-3">
          <Field label="Χειριστής">
            <input
              value={operator}
              onChange={(e) => setOperator(e.target.value)}
              autoComplete="off"
              className={inputClass}
            />
          </Field>
          <PinField value={pin} onChange={setPin} />
          <AmountField
            label="€ Ποσό έναρξης Βάρδιας (Αρχική Μαγιά)"
            value={float}
            onChange={setFloat}
          />
          <Btn type="submit" variant="charge" size="lg" className="w-full font-extrabold">
            ΕΝΑΡΞΗ ΒΑΡΔΙΑΣ
          </Btn>
          <Link
            to="/admin"
            className="flex h-12 items-center justify-center rounded-xl font-semibold text-primary hover:bg-accent"
          >
            Back Office
          </Link>
        </div>
        <Status>Βάρδια κλειστή</Status>
      </form>
    </div>
  );
}

/**
 * Closing: the operator types the cash counted in the drawer. A difference over the
 * limit is shown first and has to be confirmed.
 */
export function CloseShiftModal({ onClose }: { onClose: () => void }) {
  const state = usePos();
  const [pin, setPin] = useState("");
  const [counted, setCounted] = useState("");
  /** Set while a difference over the limit waits for the operator's decision. */
  const [alert, setAlert] = useState<{ amount: number; showReport: boolean } | null>(null);
  const [saved, setSaved] = useState<ZReport | null>(null);

  if (saved) {
    return (
      <ZReportModal
        title={`Κλείσιμο Βάρδιας #${saved.shift}`}
        report={saved}
        receipts={receiptsOfZ(state.receipts, saved)}
        onClose={onClose}
      >
        <p className="text-center text-sm font-semibold text-muted-foreground">
          Η βάρδια έκλεισε και φυλάχτηκε στο ιστορικό βαρδιών.
        </p>
      </ZReportModal>
    );
  }

  if (!hasOpenShift(state)) {
    return (
      <Modal title="Κλείσιμο Βάρδιας" onClose={onClose}>
        <p className="py-6 text-center text-muted-foreground">Δεν υπάρχει ανοιχτή βάρδια.</p>
      </Modal>
    );
  }

  const expected = draftZReport(state, { id: "", now: "" }).expectedCash;
  const limit = varianceLimitOf(state);

  const finish = (amount: number, showReport: boolean) => {
    const at = stamp();
    updatePos((s) => closeShift(s, at, amount));
    const filed = getPos().zReports.find((z) => z.id === at.id);
    toast.success("Η βάρδια έκλεισε.");
    if (showReport && filed) setSaved(filed);
    else onClose();
  };

  const submit = (showReport: boolean) => {
    if (!checkPin(pin)) return void toast.error("Λάθος κωδικός χρήστη.");
    const amount = parseAmountText(counted);
    if (amount === null) return void toast.error("Γράψτε το ποσό που μετρήσατε στο συρτάρι.");
    if (overVarianceLimit(cashVariance(amount, expected), limit)) {
      return setAlert({ amount, showReport });
    }
    finish(amount, showReport);
  };

  if (alert) {
    const variance = cashVariance(alert.amount, expected);
    return (
      <Modal title="Απόκλιση ταμείου" onClose={() => setAlert(null)}>
        <div role="alert" className="rounded-xl bg-destructive/10 p-4 text-center">
          <p className="text-sm font-semibold text-destructive">
            Η διαφορά ξεπερνά το όριο των {formatMoney(limit)}
          </p>
          <p className="text-4xl font-extrabold tabular-nums text-destructive">
            {formatSigned(variance)}
          </p>
        </div>
        <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-base tabular-nums">
          <dt>Αναμενόμενα μετρητά</dt>
          <dd className="text-right font-bold">{formatMoney(expected)}</dd>
          <dt>Καταμετρημένα</dt>
          <dd className="text-right font-bold">{formatMoney(alert.amount)}</dd>
        </dl>
        <div className="mt-4 grid gap-2">
          <Btn variant="primary" size="lg" onClick={() => setAlert(null)}>
            Μέτρησα λάθος — διόρθωση ποσού
          </Btn>
          <Btn variant="danger" size="lg" onClick={() => finish(alert.amount, alert.showReport)}>
            Κλείσιμο με διαφορά
          </Btn>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Κλείσιμο Βάρδιας" onClose={onClose}>
      <div className="space-y-3">
        <p className="flex items-center gap-2 rounded-xl bg-muted px-4 py-3 font-semibold">
          <LockKeyhole className="size-5 text-muted-foreground" />
          Χειριστής: {lastOperator(state)}
        </p>
        <PinField value={pin} onChange={setPin} />
        <AmountField label="€ Ποσό κλεισίματος Βάρδιας" value={counted} onChange={setCounted} />
        <Btn
          variant="danger"
          size="lg"
          className="w-full font-extrabold"
          onClick={() => submit(true)}
        >
          ΚΛΕΙΣΙΜΟ ΒΑΡΔΙΑΣ
        </Btn>
        <div className="grid grid-cols-2 gap-2">
          <Btn variant="outline" onClick={() => submit(false)}>
            ΕΝΑΡΞΗ ΝΕΑΣ ΒΑΡΔΙΑΣ
          </Btn>
          <Btn variant="outline" onClick={onClose}>
            ΣΥΝΕΧΙΣΗ ΒΑΡΔΙΑΣ
          </Btn>
        </div>
      </div>
      <Status>Βάρδια ανοιχτή</Status>
    </Modal>
  );
}

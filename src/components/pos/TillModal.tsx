import { ArrowLeft, CreditCard, ReceiptText, Wallet } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  MOVEMENT_LABEL,
  addMovement,
  draftZReport,
  formatMoney,
  formatTime,
  movementNeedsParty,
  openMovements,
  parseAmountText,
  round2,
} from "@/lib/pos/logic";
import { stamp, updatePos, usePos } from "@/lib/pos/store";
import type { MovementKind } from "@/lib/pos/types";
import { Btn, Field, Modal, inputClass } from "./ui";

const KINDS: MovementKind[] = ["payment", "collection", "withdrawal", "deposit"];
const MONEY_IN: Record<MovementKind, boolean> = {
  payment: false,
  collection: true,
  withdrawal: false,
  deposit: true,
};

/** The till at a glance, with the cash movements and the way to close the shift. */
export function TillModal({
  onClose,
  onCloseShift,
}: {
  onClose: () => void;
  onCloseShift: () => void;
}) {
  const state = usePos();
  const [moves, setMoves] = useState(false);
  const now = draftZReport(state, { id: "", now: "" });

  if (moves) return <MovementsView onBack={() => setMoves(false)} onClose={onClose} />;

  return (
    <Modal title="Ταμείο" onClose={onClose}>
      <div className="text-center">
        <p className="text-xs font-bold tracking-[0.2em] text-muted-foreground">ΣΥΝΟΛΟ ΤΑΜΕΙΟΥ</p>
        <p className="text-5xl font-extrabold tabular-nums text-primary" data-testid="till-total">
          {formatMoney(round2(now.expectedCash + now.card))}
        </p>
        <p className="mt-2 flex items-center justify-center gap-2 text-lg font-semibold">
          <CreditCard className="size-5 text-pay-card" /> Κάρτα {formatMoney(now.card)}
        </p>
        <p className="text-sm text-muted-foreground">
          Μετρητά στο συρτάρι {formatMoney(now.expectedCash)}
        </p>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <Btn variant="outline" size="lg" className="h-20 flex-col" onClick={() => setMoves(true)}>
          <Wallet className="size-6" /> Διαχείριση ταμείου
        </Btn>
        <Btn variant="highlight" size="lg" className="h-20 flex-col" onClick={onCloseShift}>
          <ReceiptText className="size-6" /> Κλείσιμο βάρδιας
        </Btn>
      </div>
    </Modal>
  );
}

function MovementsView({ onBack, onClose }: { onBack: () => void; onClose: () => void }) {
  const state = usePos();
  const [kind, setKind] = useState<MovementKind>("payment");
  const [party, setParty] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const withParty = movementNeedsParty(kind);
  const label = MOVEMENT_LABEL[kind];
  const list = openMovements(state.movements);

  const save = () => {
    try {
      const value = parseAmountText(amount);
      if (value === null) throw new Error("Γράψτε το ποσό, π.χ. 12,50.");
      updatePos((s) => addMovement(s, { kind, amount: value, party, note }, stamp()));
      toast.success(`${label} ${formatMoney(value)}`);
      setParty("");
      setAmount("");
      setNote("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Η κίνηση δεν καταχωρήθηκε.");
    }
  };

  const amountField = (
    <Field label="Ποσό (€)">
      <input
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        inputMode="decimal"
        placeholder="0,00"
        autoComplete="off"
        className={cn(inputClass, "text-right text-lg font-bold tabular-nums")}
      />
    </Field>
  );

  return (
    <Modal title="Διαχείριση ταμείου" onClose={onClose} wide>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {KINDS.map((k) => (
          <Btn
            key={k}
            variant={k === kind ? "primary" : "outline"}
            size="lg"
            aria-pressed={k === kind}
            onClick={() => setKind(k)}
          >
            {MOVEMENT_LABEL[k]}
          </Btn>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        {withParty ? (
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
            <Field label="Συναλλασσόμενος">
              <input
                value={party}
                onChange={(e) => setParty(e.target.value)}
                list="till-parties"
                placeholder="Γράψτε ή διαλέξτε προμηθευτή"
                autoComplete="off"
                className={inputClass}
              />
              <datalist id="till-parties">
                {state.parties.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </Field>
            {amountField}
          </div>
        ) : (
          amountField
        )}
        <Field label={withParty ? "Σημειώσεις" : `Λόγος (${label.toLowerCase()})`}>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            autoComplete="off"
            className={inputClass}
          />
        </Field>
        <Btn variant="charge" size="lg" className="w-full" onClick={save}>
          {label}
        </Btn>
      </div>

      {list.length > 0 && (
        <ul className="mt-4 divide-y divide-border rounded-xl border border-border text-sm">
          {[...list].reverse().map((m) => (
            <li key={m.id} className="flex items-center gap-3 px-3 py-2">
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {formatTime(m.createdAt)}
              </span>
              <span className="min-w-0 flex-1 truncate">
                <span className="font-semibold">{MOVEMENT_LABEL[m.kind]}</span>
                {m.party && ` · ${m.party}`}
                {m.note && ` · ${m.note}`}
              </span>
              <span className="shrink-0 font-bold tabular-nums">
                {MONEY_IN[m.kind] ? "+" : "−"}
                {formatMoney(m.amount)}
              </span>
            </li>
          ))}
        </ul>
      )}

      <Btn variant="ghost" className="mt-3" onClick={onBack}>
        <ArrowLeft className="size-5" /> Πίσω στο ταμείο
      </Btn>
    </Modal>
  );
}

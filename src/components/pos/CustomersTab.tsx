import { Trash2, UserPlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { formatMoney, round2, settleCustomer } from "@/lib/pos/logic";
import { parsePrice } from "@/lib/pos/import";
import { newId, updatePos, usePos } from "@/lib/pos/store";
import type { Customer } from "@/lib/pos/types";
import { Btn, Field, Modal, inputClass } from "./ui";

export function CustomersTab() {
  const { customers } = usePos();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [settling, setSettling] = useState<Customer | null>(null);

  const totalDebt = round2(customers.reduce((sum, c) => sum + c.balance, 0));
  const sorted = [...customers].sort(
    (a, b) => b.balance - a.balance || a.name.localeCompare(b.name, "el"),
  );

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Γράψτε το όνομα του πελάτη.");
      return;
    }
    updatePos((s) => ({
      ...s,
      customers: [
        ...s.customers,
        { id: newId(), name: name.trim(), phone: phone.trim(), balance: 0 },
      ],
    }));
    setName("");
    setPhone("");
  };

  const remove = (c: Customer) => {
    if (!window.confirm(`Διαγραφή του πελάτη «${c.name}»;`)) return;
    updatePos((s) => ({ ...s, customers: s.customers.filter((x) => x.id !== c.id) }));
  };

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-panel-border bg-panel p-4 text-panel-foreground">
        <p className="text-xs font-bold tracking-[0.2em] text-panel-muted">ΣΥΝΟΛΙΚΕΣ ΟΦΕΙΛΕΣ</p>
        <p className="text-3xl font-extrabold tabular-nums text-primary">
          {formatMoney(totalDebt)}
        </p>
      </div>

      <form
        onSubmit={add}
        className="flex flex-wrap items-end gap-2 rounded-2xl border border-border bg-card p-3"
      >
        <div className="min-w-40 flex-1">
          <Field label="Όνομα νέου πελάτη">
            <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
          </Field>
        </div>
        <div className="min-w-40 flex-1">
          <Field label="Τηλέφωνο (προαιρετικό)">
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              inputMode="tel"
              className={inputClass}
            />
          </Field>
        </div>
        <Btn type="submit">
          <UserPlus className="size-5" /> Προσθήκη
        </Btn>
      </form>

      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        {sorted.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{c.name}</p>
              {c.phone && <p className="text-sm text-muted-foreground">{c.phone}</p>}
            </div>
            <div className="text-right">
              <p className="text-xs text-muted-foreground">Υπόλοιπο</p>
              <p
                className={
                  "text-lg font-extrabold tabular-nums " + (c.balance > 0 ? "text-destructive" : "")
                }
              >
                {formatMoney(c.balance)}
              </p>
            </div>
            <Btn variant="cash" disabled={c.balance <= 0} onClick={() => setSettling(c)}>
              Εξόφληση
            </Btn>
            <Btn
              variant="outline"
              size="icon"
              className="size-12 text-destructive"
              disabled={c.balance > 0}
              aria-label={`Διαγραφή ${c.name}`}
              onClick={() => remove(c)}
            >
              <Trash2 className="size-5" />
            </Btn>
          </li>
        ))}
        {customers.length === 0 && (
          <li className="p-8 text-center text-muted-foreground">Δεν υπάρχουν πελάτες.</li>
        )}
      </ul>

      {settling && <SettleModal customer={settling} onClose={() => setSettling(null)} />}
    </div>
  );
}

function SettleModal({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const [text, setText] = useState(String(customer.balance.toFixed(2)).replace(".", ","));
  const amount = parsePrice({ text, value: text });
  const ok = amount !== null && amount > 0 && amount <= customer.balance;

  return (
    <Modal title={`Εξόφληση — ${customer.name}`} onClose={onClose}>
      <p className="text-muted-foreground">
        Οφείλει <span className="font-bold text-foreground">{formatMoney(customer.balance)}</span>
      </p>
      <div className="mt-3">
        <Field label="Ποσό που πληρώνει (€)">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            inputMode="decimal"
            className={inputClass}
          />
        </Field>
      </div>
      {amount !== null && amount > customer.balance && (
        <p className="mt-2 text-sm font-semibold text-destructive">
          Το ποσό είναι μεγαλύτερο από την οφειλή.
        </p>
      )}
      <div className="mt-4 flex gap-2">
        <Btn
          variant="outline"
          className="flex-1"
          onClick={() => setText(customer.balance.toFixed(2).replace(".", ","))}
        >
          Όλο το ποσό
        </Btn>
        <Btn
          variant="cash"
          className="flex-1"
          disabled={!ok}
          onClick={() => {
            if (amount === null) return;
            updatePos((s) => settleCustomer(s, customer.id, amount));
            toast.success(`Εξοφλήθηκαν ${formatMoney(amount)} από ${customer.name}.`);
            onClose();
          }}
        >
          Εξόφληση
        </Btn>
      </div>
    </Modal>
  );
}

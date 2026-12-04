import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Banknote, BookOpen, Download, Pencil, Plus, Search } from "lucide-react";
import {
  blankSupplier,
  saveSupplier,
  supplierBalance,
  supplierLedger,
  supplierLedgerToCsv,
  supplierList,
} from "@/lib/pos/supply";
import { addMovement, formatDate, formatMoney, formatTime } from "@/lib/pos/logic";
import { usePos, updatePos } from "@/lib/pos/store";
import type { Supplier } from "@/lib/pos/types";
import { Btn, Field, Modal, downloadCsv, inputClass } from "../ui";
import type { SuppliesViewProps } from "./shared";

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

type ActiveFilter = "all" | "active" | "inactive";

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

function safeFilePart(s: string): string {
  return s.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") || "promitheftis";
}

/** Positive = we owe the supplier (red). Negative = the supplier owes us (green). */
function balanceClass(b: number): string {
  if (b > 0.004) return "text-destructive";
  if (b < -0.004) return "text-tile-green";
  return "text-muted-foreground";
}

function balanceLabel(b: number): string {
  if (b > 0.004) return "Χρωστάμε";
  if (b < -0.004) return "Μας χρωστάει";
  return "Εξοφλημένο";
}

type ProfileTarget = { mode: "new" } | { mode: "edit"; supplier: Supplier };

/* ------------------------------------------------------------------ */
/* Main view                                                           */
/* ------------------------------------------------------------------ */

export function SuppliersView({ intent }: SuppliesViewProps) {
  const state = usePos();

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ActiveFilter>("all");
  const [profile, setProfile] = useState<ProfileTarget | null>(
    intent.newSupplier ? { mode: "new" } : null,
  );
  const [ledgerName, setLedgerName] = useState<string | null>(intent.ledgerSupplier ?? null);
  const [payName, setPayName] = useState<string | null>(null);

  const rows = useMemo(() => {
    const q = norm(query.trim());
    return supplierList(state)
      .filter(({ supplier: s }) => {
        if (filter === "active" && !s.active) return false;
        if (filter === "inactive" && s.active) return false;
        if (!q) return true;
        return (
          norm(s.name).includes(q) ||
          s.afm.includes(query.trim()) ||
          s.phone.includes(query.trim()) ||
          s.mobile.includes(query.trim())
        );
      })
      .sort((a, b) => a.supplier.name.localeCompare(b.supplier.name, "el"));
  }, [state, query, filter]);

  const owed = useMemo(
    () => supplierList(state).reduce((sum, r) => (r.balance > 0 ? sum + r.balance : sum), 0),
    [state],
  );
  const owedToUs = useMemo(
    () => supplierList(state).reduce((sum, r) => (r.balance < 0 ? sum - r.balance : sum), 0),
    [state],
  );

  const openPayment = (name: string) => {
    if (!state.shift) {
      toast.error("Δεν υπάρχει ανοιχτή βάρδια. Ανοίξτε βάρδια για να πληρώσετε από το ταμείο.");
      return;
    }
    setPayName(name);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-card p-3">
        <div className="relative min-w-[240px] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            className={`${inputClass} h-11 w-full pl-10`}
            placeholder="Αναζήτηση (όνομα, ΑΦΜ, τηλέφωνο)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="flex gap-1" role="group" aria-label="Φίλτρο κατάστασης">
          {(
            [
              ["all", "Όλοι"],
              ["active", "Ενεργοί"],
              ["inactive", "Ανενεργοί"],
            ] as const
          ).map(([key, label]) => (
            <Btn
              key={key}
              variant={filter === key ? "primary" : "outline"}
              className="min-h-[44px]"
              onClick={() => setFilter(key)}
            >
              {label}
            </Btn>
          ))}
        </div>
        <Btn
          variant="primary"
          className="min-h-[44px] gap-2"
          onClick={() => setProfile({ mode: "new" })}
        >
          <Plus className="h-5 w-5" aria-hidden /> Νέος Προμηθευτής
        </Btn>
      </div>

      <div className="flex shrink-0 gap-6 border-b border-border bg-muted px-4 py-2 text-sm">
        <span>
          Χρωστάμε: <b className="tabular-nums text-destructive">{formatMoney(owed)}</b>
        </span>
        <span>
          Μας χρωστούν: <b className="tabular-nums text-tile-green">{formatMoney(owedToUs)}</b>
        </span>
      </div>

      {/* List */}
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full min-w-[900px] border-collapse text-left">
          <thead className="sticky top-0 z-10 bg-muted text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-3">Προμηθευτής</th>
              <th className="px-3 py-3">ΑΦΜ</th>
              <th className="px-3 py-3">Τηλέφωνο</th>
              <th className="px-3 py-3">Κατάσταση</th>
              <th className="px-3 py-3 text-right">Υπόλοιπο</th>
              <th className="px-3 py-3 text-right">Ενέργειες</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                  Δεν βρέθηκαν προμηθευτές.
                </td>
              </tr>
            ) : (
              rows.map(({ supplier: s, balance }) => (
                <tr key={s.id} className="border-b border-border bg-card">
                  <td className="px-3 py-2">
                    <div className="font-semibold">{s.name}</div>
                    {s.contact && <div className="text-sm text-muted-foreground">{s.contact}</div>}
                  </td>
                  <td className="px-3 py-2 tabular-nums">{s.afm || "—"}</td>
                  <td className="px-3 py-2 tabular-nums">{s.phone || s.mobile || "—"}</td>
                  <td className="px-3 py-2">
                    <span
                      className={`rounded-full border px-3 py-1 text-xs font-bold uppercase ${
                        s.active
                          ? "border-primary text-primary"
                          : "border-border text-muted-foreground"
                      }`}
                    >
                      {s.active ? "Ενεργός" : "Ανενεργός"}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <div className={`font-semibold tabular-nums ${balanceClass(balance)}`}>
                      {formatMoney(Math.abs(balance))}
                    </div>
                    <div className="text-xs text-muted-foreground">{balanceLabel(balance)}</div>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-2">
                      <Btn
                        variant="outline"
                        className="min-h-[44px] gap-2"
                        onClick={() => setLedgerName(s.name)}
                      >
                        <BookOpen className="h-5 w-5" aria-hidden /> Καρτέλα
                      </Btn>
                      <Btn
                        variant="outline"
                        className="min-h-[44px] gap-2"
                        onClick={() => setProfile({ mode: "edit", supplier: s })}
                      >
                        <Pencil className="h-5 w-5" aria-hidden /> Επεξεργασία
                      </Btn>
                      <Btn
                        variant="primary"
                        className="min-h-[44px] gap-2"
                        onClick={() => openPayment(s.name)}
                      >
                        <Banknote className="h-5 w-5" aria-hidden /> Πληρωμή
                      </Btn>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {profile && <ProfileModal target={profile} onClose={() => setProfile(null)} />}
      {ledgerName && (
        <LedgerModal
          name={ledgerName}
          onClose={() => setLedgerName(null)}
          onPay={() => openPayment(ledgerName)}
        />
      )}
      {payName && <PaymentModal name={payName} onClose={() => setPayName(null)} />}
    </div>
  );
}

export default SuppliersView;

/* ------------------------------------------------------------------ */
/* Profile modal                                                       */
/* ------------------------------------------------------------------ */

function ProfileModal({ target, onClose }: { target: ProfileTarget; onClose: () => void }) {
  const state = usePos();
  const original = target.mode === "edit" ? target.supplier : undefined;
  const [form, setForm] = useState<Supplier>(() => (original ? { ...original } : blankSupplier()));

  const set = <K extends keyof Supplier>(key: K, value: Supplier[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const text = (
    label: string,
    key: keyof Supplier & string,
    opts?: { inputMode?: "numeric" | "tel" | "email" },
  ) => (
    <Field label={label}>
      <input
        className={`${inputClass} h-11 w-full`}
        value={String(form[key] ?? "")}
        inputMode={opts?.inputMode}
        onChange={(e) => set(key, e.target.value as Supplier[typeof key])}
      />
    </Field>
  );

  const submit = () => {
    const name = form.name.trim();
    if (!name) {
      toast.error("Το όνομα του προμηθευτή είναι υποχρεωτικό");
      return;
    }
    const clash = state.suppliers.some(
      (s) => s.id !== original?.id && norm(s.name.trim()) === norm(name),
    );
    if (clash) {
      toast.error("Υπάρχει ήδη προμηθευτής με αυτό το όνομα");
      return;
    }
    const afm = form.afm.trim();
    if (afm && !/^\d{9}$/.test(afm)) {
      toast.error("Το ΑΦΜ πρέπει να έχει 9 ψηφία");
      return;
    }
    const next: Supplier = { ...form, name, afm };
    try {
      updatePos((prev) => saveSupplier(prev, next, () => crypto.randomUUID()));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Η αποθήκευση απέτυχε");
      return;
    }
    toast.success(original ? "Ο προμηθευτής ενημερώθηκε" : "Ο προμηθευτής δημιουργήθηκε");
    onClose();
  };

  return (
    <Modal
      title={original ? `Επεξεργασία: ${original.name}` : "Νέος Προμηθευτής"}
      onClose={onClose}
      wide
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">{text("Επωνυμία *", "name")}</div>
          <label className="mt-6 flex min-h-[44px] cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              className="h-6 w-6"
              checked={form.active}
              onChange={(e) => set("active", e.target.checked)}
            />
            <span>Ενεργός</span>
          </label>
          {text("ΑΦΜ", "afm", { inputMode: "numeric" })}
          {text("ΔΟΥ", "doy")}
          {text("Επάγγελμα", "profession")}
          {text("Τηλέφωνο", "phone", { inputMode: "tel" })}
          {text("Κινητό", "mobile", { inputMode: "tel" })}
          {text("Email", "email", { inputMode: "email" })}
          {text("Υπεύθυνος επικοινωνίας", "contact")}
          {text("Κωδικός", "code")}
          <div />
          <div className="col-span-1">{text("Διεύθυνση", "address")}</div>
          {text("Πόλη", "city")}
          {text("Τ.Κ.", "zip", { inputMode: "numeric" })}
        </div>
        <div className="flex justify-end gap-2">
          <Btn variant="outline" className="min-h-[48px]" onClick={onClose}>
            Άκυρο
          </Btn>
          <Btn variant="primary" className="min-h-[48px]" onClick={submit}>
            Αποθήκευση
          </Btn>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Ledger modal                                                        */
/* ------------------------------------------------------------------ */

function LedgerModal({
  name,
  onClose,
  onPay,
}: {
  name: string;
  onClose: () => void;
  onPay: () => void;
}) {
  const state = usePos();
  const rows = useMemo(() => supplierLedger(state, name), [state, name]);
  const balance = supplierBalance(state, name);

  const exportCsv = () => {
    if (rows.length === 0) {
      toast.error("Η καρτέλα δεν έχει κινήσεις για εξαγωγή");
      return;
    }
    downloadCsv(
      `kartela-${safeFilePart(name)}-${new Date().toISOString().slice(0, 10)}.csv`,
      supplierLedgerToCsv(name, rows),
    );
  };

  return (
    <Modal title={`Καρτέλα Προμηθευτή: ${name}`} onClose={onClose} wide>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted p-4">
          <div>
            <div className="text-xs uppercase text-muted-foreground">Τρέχον υπόλοιπο</div>
            <div className={`text-3xl font-bold tabular-nums ${balanceClass(balance)}`}>
              {formatMoney(Math.abs(balance))}
            </div>
            <div className="text-sm text-muted-foreground">{balanceLabel(balance)}</div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Btn variant="outline" className="min-h-[48px] gap-2" onClick={exportCsv}>
              <Download className="h-5 w-5" aria-hidden /> Εξαγωγή σε CSV
            </Btn>
            <Btn variant="primary" className="min-h-[48px] gap-2" onClick={onPay}>
              <Banknote className="h-5 w-5" aria-hidden /> Πληρωμή από Ταμείο
            </Btn>
            <Btn variant="outline" className="min-h-[48px]" onClick={onClose}>
              Κλείσιμο
            </Btn>
          </div>
        </div>

        <div className="max-h-[50vh] overflow-auto rounded-lg border border-border">
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead className="sticky top-0 z-10 bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-3">Ημερομηνία</th>
                <th className="px-3 py-3">Αριθμός</th>
                <th className="px-3 py-3">Κίνηση</th>
                <th className="px-3 py-3 text-right">Χρέωση</th>
                <th className="px-3 py-3 text-right">Πίστωση</th>
                <th className="px-3 py-3 text-right">Υπόλοιπο</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    Δεν υπάρχουν κινήσεις.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className="border-b border-border bg-card">
                    <td className="px-3 py-2 tabular-nums">
                      {formatDate(r.at)}
                      <span className="ml-2 text-sm text-muted-foreground">{formatTime(r.at)}</span>
                    </td>
                    <td className="px-3 py-2 tabular-nums">{r.number || "—"}</td>
                    <td className="px-3 py-2">{r.type}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {r.debit ? formatMoney(r.debit) : ""}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {r.credit ? formatMoney(r.credit) : ""}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-semibold tabular-nums ${balanceClass(r.balance)}`}
                    >
                      {formatMoney(Math.abs(r.balance))}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Payment modal                                                       */
/* ------------------------------------------------------------------ */

function PaymentModal({ name, onClose }: { name: string; onClose: () => void }) {
  const state = usePos();
  const balance = supplierBalance(state, name);
  const [amount, setAmount] = useState(balance > 0 ? round2(balance) : 0);
  const [note, setNote] = useState(`Πληρωμή προμηθευτή ${name}`);

  const after = round2(balance - amount);

  const confirm = () => {
    if (!state.shift) {
      toast.error("Δεν υπάρχει ανοιχτή βάρδια. Ανοίξτε βάρδια για να πληρώσετε από το ταμείο.");
      return;
    }
    if (!(amount > 0)) {
      toast.error("Συμπληρώστε ποσό μεγαλύτερο από μηδέν");
      return;
    }
    const trimmed = note.trim();
    try {
      updatePos((prev) =>
        addMovement(
          prev,
          {
            kind: "payment",
            amount,
            party: name,
            note: trimmed || "Πληρωμή προμηθευτή",
          },
          { id: crypto.randomUUID(), now: new Date().toISOString() },
        ),
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Η αποθήκευση απέτυχε");
      return;
    }
    toast.success(`Πληρωμή ${formatMoney(amount)} προς ${name} από το ταμείο`);
    onClose();
  };

  return (
    <Modal title={`Πληρωμή Προμηθευτή: ${name}`} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted p-3">
          <div>
            <div className="text-xs uppercase text-muted-foreground">Τρέχον υπόλοιπο</div>
            <div className={`text-xl font-bold tabular-nums ${balanceClass(balance)}`}>
              {formatMoney(Math.abs(balance))}
            </div>
            <div className="text-xs text-muted-foreground">{balanceLabel(balance)}</div>
          </div>
          <div>
            <div className="text-xs uppercase text-muted-foreground">Υπόλοιπο μετά την πληρωμή</div>
            <div className={`text-xl font-bold tabular-nums ${balanceClass(after)}`}>
              {formatMoney(Math.abs(after))}
            </div>
            <div className="text-xs text-muted-foreground">{balanceLabel(after)}</div>
          </div>
        </div>

        {balance <= 0.004 && (
          <p className="text-sm text-muted-foreground">
            Προσοχή: ο προμηθευτής δεν έχει χρέος προς αυτόν. Η πληρωμή θα τον κάνει να μας
            χρωστάει.
          </p>
        )}
        {balance > 0.004 && amount > balance + 0.004 && (
          <p className="text-sm text-muted-foreground">
            Προσοχή: το ποσό είναι μεγαλύτερο από το χρέος. Θα προκύψει πίστωση υπέρ μας.
          </p>
        )}

        <Field label="Ποσό (€)">
          <AmountInput value={amount} onCommit={setAmount} />
        </Field>
        <Field label="Σημείωση / Αιτιολογία">
          <input
            className={`${inputClass} h-11 w-full`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>

        <div className="flex justify-end gap-2">
          <Btn variant="outline" className="min-h-[48px]" onClick={onClose}>
            Άκυρο
          </Btn>
          <Btn variant="primary" className="min-h-[48px] gap-2" onClick={confirm}>
            <Banknote className="h-5 w-5" aria-hidden /> Πληρωμή από Ταμείο
          </Btn>
        </div>
      </div>
    </Modal>
  );
}

function parseNum(t: string): number {
  return Number(t.replace(",", "."));
}

function fmtNum(n: number): string {
  return String(n).replace(".", ",");
}

function AmountInput({ value, onCommit }: { value: number; onCommit: (n: number) => void }) {
  const [text, setText] = useState(fmtNum(value));

  useEffect(() => {
    if (parseNum(text) !== value) setText(fmtNum(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <input
      inputMode="decimal"
      aria-label="Ποσό"
      className={`${inputClass} h-12 w-full text-right text-xl tabular-nums`}
      value={text}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const t = e.target.value.replace(/[^\d.,]/g, "");
        setText(t);
        const n = parseNum(t);
        if (t !== "" && Number.isFinite(n) && n >= 0) onCommit(round2(n));
        else if (t === "") onCommit(0);
      }}
      onBlur={() => setText(fmtNum(value))}
    />
  );
}

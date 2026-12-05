import React, { useMemo, useState } from "react";
import { Btn, Field, Modal, downloadCsv, inputClass } from "../../ui";
import {
  addMovement,
  formatDate,
  formatMoney,
  formatTime,
  normalizeText,
  parseAmountText,
  round2,
} from "@/lib/pos/logic";
import { updatePos, usePos } from "@/lib/pos/store";

export interface ExpenseProvider {
  id: string;
  company: string; // e.g. "Cosmote", "Watt + Volt", "Λογιστής", "Ενοίκιο", "Δήμος"
  name: string; // Contact first name
  surname: string; // Contact surname
  code: string; // Internal code
  active: boolean; // Toggle active/inactive
  email: string;
  phone: string;
  mobile: string;
  note?: string;
  createdAt: string;
}

type ActiveFilter = "all" | "active" | "inactive";

interface ProviderFormState {
  company: string;
  name: string;
  surname: string;
  code: string;
  active: boolean;
  email: string;
  phone: string;
  mobile: string;
  note: string;
}

const EMPTY_FORM: ProviderFormState = {
  company: "",
  name: "",
  surname: "",
  code: "",
  active: true,
  email: "",
  phone: "",
  mobile: "",
  note: "",
};

const INTALE_PROVIDER_INFO =
  "ⓘ Πραγματοποιώντας μία πληρωμή στον πάροχο, δηλώνετε ένα έξοδο το οποίο βοηθά στην εμφάνιση σωστών οικονομικών στατιστικών. Τα έξοδα εμφανίζονται στα οικονομικά στατιστικά στο διάγραμμα ανάλυσης κινήσεων καταστήματος, όπως επίσης και στα σύνολα και τους μέσους όρους εισροών - εκροών. Όλες οι πληρωμές εμφανίζονται στα Λογιστικά > Όλα τα παραστατικά.";

function exportTableCsv(filename: string, headers: string[], rows: string[][]) {
  const csv =
    "\uFEFF" +
    [
      headers.join(";"),
      ...rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(";")),
    ].join("\r\n");
  downloadCsv(filename, csv);
}

export function ProvidersView() {
  const state = usePos();

  // Safely retrieve providers from state under strict index signature rules
  const providers: ExpenseProvider[] = useMemo(() => {
    const raw = (state as unknown as Record<string, unknown>)["providers"];
    return Array.isArray(raw) ? (raw as ExpenseProvider[]) : [];
  }, [state]);

  // Filters & Search state
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>("all");

  // Modals state
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingProvider, setEditingProvider] = useState<ExpenseProvider | null>(null);
  const [form, setForm] = useState<ProviderFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  const [paymentModalProvider, setPaymentModalProvider] = useState<ExpenseProvider | null>(null);
  const [payAmountText, setPayAmountText] = useState("");
  const [payDocNumber, setPayDocNumber] = useState("");
  const [payNote, setPayNote] = useState("");
  const [payError, setPayError] = useState<string | null>(null);

  const [historyModalProvider, setHistoryModalProvider] = useState<ExpenseProvider | null>(null);

  // Toast feedback
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3800);
  };

  // Helper to get cash movements linked to a provider
  const getProviderMovements = (provider: ExpenseProvider) => {
    const companyNorm = normalizeText(provider.company);
    if (!companyNorm) return [];

    return state.movements.filter((m) => {
      if (m.kind !== "payment") return false;
      const partyMatch = m.party ? normalizeText(m.party) === companyNorm : false;
      const noteMatch = m.note ? normalizeText(m.note).includes(companyNorm) : false;
      return partyMatch || noteMatch;
    });
  };

  // Precompute total paid per provider id
  const totalsByProviderId = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of providers) {
      const movs = getProviderMovements(p);
      const sum = round2(movs.reduce((acc, item) => acc + (Number(item.amount) || 0), 0));
      map.set(p.id, sum);
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [providers, state.movements]);

  // Summary KPIs
  const summary = useMemo(() => {
    const activeCount = providers.filter((p) => p.active).length;
    let totalPaid = 0;
    for (const val of totalsByProviderId.values()) {
      totalPaid = round2(totalPaid + val);
    }
    return { activeCount, totalPaid };
  }, [providers, totalsByProviderId]);

  // Filtered list
  const filteredProviders = useMemo(() => {
    const q = normalizeText(searchQuery);
    return providers.filter((p) => {
      if (activeFilter === "active" && !p.active) return false;
      if (activeFilter === "inactive" && p.active) return false;

      if (!q) return true;

      const haystack = normalizeText(
        `${p.company} ${p.name} ${p.surname} ${p.phone} ${p.mobile} ${p.code}`
      );
      return haystack.includes(q);
    });
  }, [providers, searchQuery, activeFilter]);

  // Handlers for Create / Edit Modal
  const openCreateModal = () => {
    setEditingProvider(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setEditModalOpen(true);
  };

  const openEditModal = (provider: ExpenseProvider) => {
    setEditingProvider(provider);
    setForm({
      company: provider.company,
      name: provider.name,
      surname: provider.surname,
      code: provider.code,
      active: provider.active,
      email: provider.email,
      phone: provider.phone,
      mobile: provider.mobile,
      note: provider.note ?? "",
    });
    setFormError(null);
    setEditModalOpen(true);
  };

  const handleSaveProvider = (): ExpenseProvider | null => {
    const trimmedCompany = form.company.trim();
    if (!trimmedCompany) {
      setFormError("Η επωνυμία επιχείρησης / εταιρείας είναι υποχρεωτική.");
      return null;
    }

    const trimmedNote = form.note.trim();

    // Respect exactOptionalPropertyTypes: omit `note` if empty instead of passing undefined
    const baseProvider: ExpenseProvider = {
      id: editingProvider ? editingProvider.id : crypto.randomUUID(),
      company: trimmedCompany,
      name: form.name.trim(),
      surname: form.surname.trim(),
      code: form.code.trim(),
      active: form.active,
      email: form.email.trim(),
      phone: form.phone.trim(),
      mobile: form.mobile.trim(),
      createdAt: editingProvider ? editingProvider.createdAt : new Date().toISOString(),
      ...(trimmedNote ? { note: trimmedNote } : {}),
    };

    const exists = Boolean(editingProvider);

    updatePos((prev) => {
      const currentRaw = (prev as unknown as Record<string, unknown>)["providers"];
      const current = Array.isArray(currentRaw) ? (currentRaw as ExpenseProvider[]) : [];
      const next = exists
        ? current.map((p) => (p.id === baseProvider.id ? baseProvider : p))
        : [baseProvider, ...current];

      return {
        ...prev,
        providers: next,
        parties:
          baseProvider.company && !prev.parties.includes(baseProvider.company)
            ? [...prev.parties, baseProvider.company]
            : prev.parties,
      };
    });

    setEditModalOpen(false);
    setEditingProvider(null);
    showToast(
      exists
        ? `Ο πάροχος "${baseProvider.company}" ενημερώθηκε.`
        : `Ο πάροχος "${baseProvider.company}" δημιουργήθηκε.`
    );
    return baseProvider;
  };

  const handleDeleteProvider = () => {
    if (!editingProvider) return;

    const linkedMovements = getProviderMovements(editingProvider);
    if (linkedMovements.length > 0) {
      setFormError(
        `Δεν επιτρέπεται η διαγραφή: υπάρχουν ${linkedMovements.length} καταχωρημένες πληρωμές για τον πάροχο. Απενεργοποιήστε τον διακόπτη "Ενεργός" αν δεν τον χρησιμοποιείτε πλέον.`
      );
      return;
    }

    const targetId = editingProvider.id;
    const targetName = editingProvider.company;

    updatePos((prev) => {
      const currentRaw = (prev as unknown as Record<string, unknown>)["providers"];
      const current = Array.isArray(currentRaw) ? (currentRaw as ExpenseProvider[]) : [];
      return {
        ...prev,
        providers: current.filter((p) => p.id !== targetId),
      };
    });

    setEditModalOpen(false);
    setEditingProvider(null);
    showToast(`Ο πάροχος "${targetName}" διαγράφηκε.`);
  };

  // Handlers for Cash Drawer Payment Modal
  const openPaymentModal = (provider: ExpenseProvider) => {
    setPaymentModalProvider(provider);
    setPayAmountText("");
    setPayDocNumber("");
    setPayNote("");
    setPayError(null);
  };

  const handlePayFromEditModal = () => {
    const saved = handleSaveProvider();
    if (saved) {
      openPaymentModal(saved);
    }
  };

  const handleConfirmPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalProvider) return;

    if (!state.shift) {
      setPayError("Δεν υπάρχει ανοιχτή βάρδια. Ανοίξτε βάρδια ταμείου για να καταχωρήσετε πληρωμή.");
      return;
    }

    const parsed = parseAmountText(payAmountText);
    const amount = parsed !== null ? round2(parsed) : 0;
    if (!Number.isFinite(amount) || amount <= 0) {
      setPayError("Εισάγετε έγκυρο θετικό ποσό πληρωμής (π.χ. 45,50).");
      return;
    }

    const docNumber = payDocNumber.trim();
    const note = payNote.trim();
    const provider = paymentModalProvider;

    const formattedNote = `Πάροχος ${provider.company}${docNumber ? ` [Αρ. ${docNumber}]` : ""}${
      note ? `: ${note}` : ""
    }`.trim();

    updatePos((prev) =>
      addMovement(
        prev,
        {
          kind: "payment",
          amount,
          party: provider.company,
          note: formattedNote,
        },
        { id: crypto.randomUUID(), now: new Date().toISOString() }
      )
    );

    setPaymentModalProvider(null);
    showToast(`Καταχωρήθηκε πληρωμή ${formatMoney(amount)} προς "${provider.company}".`);
  };

  // Export Master List to CSV
  const handleExportProvidersCsv = () => {
    const headers = [
      "ΕΠΩΝΥΜΙΑ ΕΠΙΧΕΙΡΗΣΗΣ",
      "ΥΠΕΥΘΥΝΟΣ",
      "ΚΩΔΙΚΟΣ",
      "ΤΗΛΕΦΩΝΟ",
      "ΚΙΝΗΤΟ",
      "EMAIL",
      "ΚΑΤΑΣΤΑΣΗ",
      "ΣΥΝΟΛΟ ΠΛΗΡΩΜΩΝ (€)",
      "ΣΗΜΕΙΩΣΕΙΣ",
    ];

    const rows = filteredProviders.map((p) => {
      const fullName = `${p.name} ${p.surname}`.trim();
      const total = totalsByProviderId.get(p.id) ?? 0;
      return [
        p.company,
        fullName,
        p.code,
        p.phone,
        p.mobile,
        p.email,
        p.active ? "Ενεργός" : "Ανενεργός",
        total.toFixed(2).replace(".", ","),
        p.note ?? "",
      ];
    });

    exportTableCsv(`parochoi_exodon_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  // History Modal Data & Export
  const historyMovements = useMemo(() => {
    if (!historyModalProvider) return [];
    return [...getProviderMovements(historyModalProvider)].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyModalProvider, state.movements]);

  const historyTotal = useMemo(
    () => round2(historyMovements.reduce((sum, m) => sum + (Number(m.amount) || 0), 0)),
    [historyMovements]
  );

  const handleExportHistoryCsv = () => {
    if (!historyModalProvider) return;
    const headers = ["ΗΜΕΡΟΜΗΝΙΑ", "ΩΡΑ", "ΠΟΣΟ (€)", "ΑΡΙΘΜΟΣ / ΑΙΤΙΟΛΟΓΙΑ", "ΧΕΙΡΙΣΤΗΣ"];
    const rows = historyMovements.map((m) => {
      const mRecord = m as unknown as Record<string, unknown>;
      const operator =
        typeof mRecord["cashier"] === "string"
          ? (mRecord["cashier"] as string)
          : typeof mRecord["user"] === "string"
            ? (mRecord["user"] as string)
            : "Ταμείο";
      return [
        formatDate(m.createdAt),
        formatTime(m.createdAt),
        (Number(m.amount) || 0).toFixed(2).replace(".", ","),
        m.note ?? "",
        operator,
      ];
    });

    exportTableCsv(
      `kiniseis_${normalizeText(historyModalProvider.company).replace(/\s+/g, "_")}.csv`,
      headers,
      rows
    );
  };

  const clearFilters = () => {
    setSearchQuery("");
    setActiveFilter("all");
  };

  const hasActiveFilters = searchQuery.trim() !== "" || activeFilter !== "all";

  return (
    <div className="flex flex-col gap-4">
      {/* Toast notification */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-xl border border-emerald-500/40 bg-emerald-950/95 px-4 py-3 text-sm font-medium text-emerald-100 shadow-lg"
        >
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-bold tracking-tight text-foreground">Όλοι οι Πάροχοι</h2>
          <span className="inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            Ενεργοί: {summary.activeCount} / {providers.length}
          </span>
          <span className="inline-flex items-center rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
            Σύνολο Πληρωμών: {formatMoney(summary.totalPaid)}
          </span>
        </div>

        <Btn variant="primary" onClick={openCreateModal}>
          + Δημιουργία Νέου Παρόχου
        </Btn>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5 shadow-xs">
        <div className="flex min-w-[240px] flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 max-w-md">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Αναζήτηση επωνυμίας, υπευθύνου ή τηλεφώνου..."
              className={inputClass}
            />
          </div>

          {/* Active toggle pills */}
          <div className="inline-flex rounded-lg border border-border bg-muted/50 p-1">
            {(
              [
                { id: "all", label: "Όλοι" },
                { id: "active", label: "Μόνο Ενεργοί" },
                { id: "inactive", label: "Ανενεργοί" },
              ] as const
            ).map((tab) => {
              const selected = activeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveFilter(tab.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    selected
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {hasActiveFilters && (
            <Btn variant="ghost" onClick={clearFilters}>
              Καθαρισμός φίλτρων
            </Btn>
          )}
        </div>

        <Btn variant="outline" onClick={handleExportProvidersCsv}>
          Εξαγωγή σε Excel
        </Btn>
      </div>

      {/* Providers Master Table */}
      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3">Επωνυμία Επιχείρησης</th>
                <th className="px-4 py-3">Υπεύθυνος</th>
                <th className="px-4 py-3">Τηλέφωνο</th>
                <th className="px-4 py-3">Κατάσταση</th>
                <th className="px-4 py-3 text-right">Σύνολο Πληρωμών (€)</th>
                <th className="px-4 py-3 text-right">Ενέργειες</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredProviders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                    {providers.length === 0
                      ? "Δεν έχουν καταχωρηθεί πάροχοι εξόδων ακόμη. Πατήστε «+ Δημιουργία Νέου Παρόχου» για να ξεκινήσετε."
                      : "Δεν βρέθηκαν πάροχοι με τα επιλεγμένα κριτήρια αναζήτησης."}
                  </td>
                </tr>
              ) : (
                filteredProviders.map((provider) => {
                  const fullName = `${provider.name} ${provider.surname}`.trim();
                  const displayPhone = provider.phone || provider.mobile || "—";
                  const totalPaid = totalsByProviderId.get(provider.id) ?? 0;

                  return (
                    <tr
                      key={provider.id}
                      className="transition-colors hover:bg-muted/30"
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold text-foreground">{provider.company}</div>
                        {provider.code && (
                          <div className="text-xs text-muted-foreground">
                            Κωδ: {provider.code}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-foreground">
                        {fullName || <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-4 py-3 text-foreground">{displayPhone}</td>
                      <td className="px-4 py-3">
                        {provider.active ? (
                          <span className="inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                            Ενεργός
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
                            Ανενεργός
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">
                        {formatMoney(totalPaid)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <Btn
                            variant="primary"
                            onClick={() => openPaymentModal(provider)}
                            disabled={!provider.active}
                          >
                            Πληρωμή
                          </Btn>
                          <Btn
                            variant="outline"
                            onClick={() => openEditModal(provider)}
                          >
                            Επεξεργασία
                          </Btn>
                          <Btn
                            variant="ghost"
                            onClick={() => setHistoryModalProvider(provider)}
                          >
                            Κινήσεις
                          </Btn>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal 1: Create / Edit Provider ("Καρτέλα Παρόχου") */}
      {editModalOpen && (
        <Modal
          onClose={() => setEditModalOpen(false)}
          title={
            editingProvider
              ? `Καρτέλα Παρόχου — ${editingProvider.company}`
              : "Καρτέλα Νέου Παρόχου"
          }
        >
          <div className="flex flex-col gap-4">
            {formError && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm font-medium text-destructive">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Field label="Επωνυμία Επιχείρησης / Εταιρείας *">
                  <input
                    type="text"
                    value={form.company}
                    onChange={(e) => setForm({ ...form, company: e.target.value })}
                    placeholder="π.χ. Cosmote, ΔΕΗ, Ενοίκιο, Λογιστής"
                    className={inputClass}
                    autoFocus
                  />
                </Field>
              </div>

              <Field label="Όνομα Επαφής">
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="π.χ. Γιώργος"
                  className={inputClass}
                />
              </Field>

              <Field label="Επίθετο Επαφής">
                <input
                  type="text"
                  value={form.surname}
                  onChange={(e) => setForm({ ...form, surname: e.target.value })}
                  placeholder="π.χ. Παπαδόπουλος"
                  className={inputClass}
                />
              </Field>

              <Field label="Εσωτερικός Κωδικός">
                <input
                  type="text"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  placeholder="π.χ. PRV-001"
                  className={inputClass}
                />
              </Field>

              <Field label="Κατάσταση">
                <label className="flex h-10 cursor-pointer items-center justify-between rounded-lg border border-border bg-background px-3">
                  <span className="text-sm font-medium text-foreground">
                    {form.active ? "Ενεργός" : "Ανενεργός"}
                  </span>
                  <input
                    type="checkbox"
                    checked={form.active}
                    onChange={(e) => setForm({ ...form, active: e.target.checked })}
                    className="h-5 w-5 accent-primary"
                  />
                </label>
              </Field>

              <Field label="E-mail">
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="info@provider.gr"
                  className={inputClass}
                />
              </Field>

              <Field label="Τηλέφωνο 1">
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="210 0000000"
                  className={inputClass}
                />
              </Field>

              <Field label="Κινητό Τηλέφωνο">
                <input
                  type="tel"
                  value={form.mobile}
                  onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                  placeholder="690 0000000"
                  className={inputClass}
                />
              </Field>

              <div className="sm:col-span-2">
                <Field label="Σημειώσεις">
                  <textarea
                    rows={2}
                    value={form.note}
                    onChange={(e) => setForm({ ...form, note: e.target.value })}
                    placeholder="Προαιρετικές σημειώσεις (π.χ. Αριθμός παροχής, IBAN, ημέρα λήξης)"
                    className={`${inputClass} h-auto py-2`}
                  />
                </Field>
              </div>
            </div>

            {/* Intale Specification Information Banner */}
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3.5 text-xs leading-relaxed text-sky-900 dark:text-sky-200">
              {INTALE_PROVIDER_INFO}
            </div>

            {/* Footer Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
              <div className="flex flex-wrap items-center gap-2">
                {editingProvider && (
                  <Btn variant="danger" onClick={handleDeleteProvider}>
                    Διαγραφή
                  </Btn>
                )}
                <Btn variant="outline" onClick={handlePayFromEditModal}>
                  Πληρωμή Εξόδου
                </Btn>
              </div>

              <div className="flex items-center gap-2">
                <Btn variant="ghost" onClick={() => setEditModalOpen(false)}>
                  Ακύρωση
                </Btn>
                <Btn variant="primary" onClick={() => handleSaveProvider()}>
                  Αποθήκευση
                </Btn>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal 2: Payment from Cash Drawer ("Πληρωμή Παρόχου από το Ταμείο") */}
      {paymentModalProvider && (
        <Modal
          onClose={() => setPaymentModalProvider(null)}
          title="Πληρωμή Παρόχου από το Ταμείο"
        >
          <form onSubmit={handleConfirmPayment} className="flex flex-col gap-4">
            {!state.shift ? (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-900 dark:text-amber-200">
                <p className="font-semibold">Δεν υπάρχει ανοιχτή βάρδια ταμείου!</p>
                <p className="mt-1 text-xs">
                  Για να πραγματοποιήσετε πληρωμή εξόδου από το συρτάρι του ταμείου, πρέπει πρώτα
                  να ανοίξετε βάρδια από την κεντρική οθόνη του ταμείου.
                </p>
                <div className="mt-3 flex justify-end gap-2">
                  <Btn
                    type="button"
                    variant="outline"
                    onClick={() => setPaymentModalProvider(null)}
                  >
                    Κλείσιμο
                  </Btn>
                </div>
              </div>
            ) : (
              <>
                {payError && (
                  <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm font-medium text-destructive">
                    {payError}
                  </div>
                )}

                <Field label="Πάροχος">
                  <input
                    type="text"
                    value={paymentModalProvider.company}
                    disabled
                    className={`${inputClass} bg-muted/60 font-semibold text-foreground`}
                  />
                </Field>

                <Field label="Ποσό Πληρωμής (€) *">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={payAmountText}
                    onChange={(e) => setPayAmountText(e.target.value)}
                    placeholder="0,00"
                    className={`${inputClass} text-lg font-bold`}
                    autoFocus
                  />
                </Field>

                <Field label="Αριθμός Λογαριασμού / Παραστατικού">
                  <input
                    type="text"
                    value={payDocNumber}
                    onChange={(e) => setPayDocNumber(e.target.value)}
                    placeholder="π.χ. A-12845"
                    className={inputClass}
                  />
                </Field>

                <Field label="Σχόλια / Αιτιολογία">
                  <input
                    type="text"
                    value={payNote}
                    onChange={(e) => setPayNote(e.target.value)}
                    placeholder="π.χ. Λογαριασμός Νοεμβρίου"
                    className={inputClass}
                  />
                </Field>

                <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
                  <Btn
                    type="button"
                    variant="ghost"
                    onClick={() => setPaymentModalProvider(null)}
                  >
                    Ακύρωση
                  </Btn>
                  <Btn type="submit" variant="primary">
                    Καταχώρηση Πληρωμής
                  </Btn>
                </div>
              </>
            )}
          </form>
        </Modal>
      )}

      {/* Modal 3: Provider Payment History ("Κινήσεις Παρόχου") */}
      {historyModalProvider && (
        <Modal
          onClose={() => setHistoryModalProvider(null)}
          title={`Κινήσεις Παρόχου — ${historyModalProvider.company}`}
        >
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/40 p-3.5">
              <div>
                <div className="text-xs text-muted-foreground">Σύνολο Πληρωμών Παρόχου</div>
                <div className="text-xl font-bold text-foreground">
                  {formatMoney(historyTotal)}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Btn
                  variant="outline"
                  onClick={handleExportHistoryCsv}
                  disabled={historyMovements.length === 0}
                >
                  Εξαγωγή CSV
                </Btn>
                {historyModalProvider.active && (
                  <Btn
                    variant="primary"
                    onClick={() => {
                      const target = historyModalProvider;
                      setHistoryModalProvider(null);
                      openPaymentModal(target);
                    }}
                  >
                    + Νέα Πληρωμή
                  </Btn>
                )}
              </div>
            </div>

            <div className="max-h-[360px] overflow-auto rounded-lg border border-border">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/50 text-xs font-semibold uppercase text-muted-foreground">
                    <th className="px-3.5 py-2.5">Ημερομηνία / Ώρα</th>
                    <th className="px-3.5 py-2.5 text-right">Ποσό (€)</th>
                    <th className="px-3.5 py-2.5">Αριθμός / Αιτιολογία</th>
                    <th className="px-3.5 py-2.5">Χειριστής</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {historyMovements.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-4 py-8 text-center text-muted-foreground"
                      >
                        Δεν υπάρχουν καταχωρημένες πληρωμές για αυτόν τον πάροχο.
                      </td>
                    </tr>
                  ) : (
                    historyMovements.map((m) => {
                      const mRecord = m as unknown as Record<string, unknown>;
                      const operator =
                        typeof mRecord["cashier"] === "string"
                          ? (mRecord["cashier"] as string)
                          : typeof mRecord["user"] === "string"
                            ? (mRecord["user"] as string)
                            : "Ταμείο";

                      return (
                        <tr key={m.id} className="hover:bg-muted/20">
                          <td className="whitespace-nowrap px-3.5 py-2.5 text-foreground">
                            <span className="font-medium">{formatDate(m.createdAt)}</span>{" "}
                            <span className="text-xs text-muted-foreground">
                              {formatTime(m.createdAt)}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5 text-right font-semibold tabular-nums text-foreground">
                            {formatMoney(m.amount)}
                          </td>
                          <td className="px-3.5 py-2.5 text-foreground">
                            {m.note || "—"}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5 text-muted-foreground">
                            {operator}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end">
              <Btn variant="ghost" onClick={() => setHistoryModalProvider(null)}>
                Κλείσιμο
              </Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

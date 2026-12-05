import React, { useMemo, useState } from "react";
import { Btn, Field, downloadCsv } from "../ui";
import {
  buildGreekCsv,
  getPeriodRange,
  toLocalDateKey,
  type StatsPeriod,
} from "./shared";
import { formatDate, formatMoney, formatTime, normalizeText, round2 } from "@/lib/pos/logic";
import { usePos } from "@/lib/pos/store";

type EnvFilter = "ALL" | "BACK OFFICE" | "POS";
type CategoryFilter =
  | "ALL"
  | "Βάρδια"
  | "Συναλλαγή"
  | "Προμήθειες"
  | "Ταμείο"
  | "Λογιστικά";

interface AuditLogEntry {
  id: string;
  user: string;
  at: string;
  environment: "POS" | "BACK OFFICE";
  category: "Βάρδια" | "Συναλλαγή" | "Προμήθειες" | "Ταμείο" | "Λογιστικά";
  badgeIcon: string;
  badgeClass: string;
  action: string;
  details: string;
}

export function ActivityStatsView() {
  const state = usePos();

  const [period, setPeriod] = useState<StatsPeriod>("month");
  const todayStr = toLocalDateKey(new Date());
  const [customFrom, setCustomFrom] = useState<string>(todayStr);
  const [customTo, setCustomTo] = useState<string>(todayStr);

  const [envFilter, setEnvFilter] = useState<EnvFilter>("ALL");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("ALL");
  const [userFilter, setUserFilter] = useState<string>("ALL");

  const range = useMemo(
    () => getPeriodRange(period, customFrom, customTo),
    [period, customFrom, customTo]
  );

  // Aggregate and normalize all system events chronologically
  const allEntries = useMemo<AuditLogEntry[]>(() => {
    const entries: AuditLogEntry[] = [];
    const stateRec = state as unknown as Record<string, unknown>;

    // 1. Shifts (Opening & Closing)
    const rawShifts: Record<string, unknown>[] = [];
    const historyArr = Array.isArray(stateRec["shifts"])
      ? (stateRec["shifts"] as Record<string, unknown>[])
      : Array.isArray(stateRec["shiftHistory"])
        ? (stateRec["shiftHistory"] as Record<string, unknown>[])
        : [];
    for (const s of historyArr) rawShifts.push(s);

    if (state.shift) {
      const activeRec = state.shift as unknown as Record<string, unknown>;
      const activeId = typeof activeRec["id"] === "string" ? (activeRec["id"] as string) : "active";
      if (!rawShifts.some((item) => item["id"] === activeId)) {
        rawShifts.push(activeRec);
      }
    }

    rawShifts.forEach((s, idx) => {
      const id = typeof s["id"] === "string" ? (s["id"] as string) : `sh-${idx}`;
      const num =
        typeof s["number"] === "string" || typeof s["number"] === "number"
          ? String(s["number"])
          : String(idx + 1);
      const user =
        typeof s["cashier"] === "string" && (s["cashier"] as string).trim()
          ? (s["cashier"] as string)
          : typeof s["operator"] === "string" && (s["operator"] as string).trim()
            ? (s["operator"] as string)
            : "admin";
      const openedAt =
        typeof s["openedAt"] === "string"
          ? (s["openedAt"] as string)
          : typeof s["startedAt"] === "string"
            ? (s["startedAt"] as string)
            : typeof s["createdAt"] === "string"
              ? (s["createdAt"] as string)
              : "";
      const floatAmt = round2(Number(s["openingFloat"] ?? s["float"] ?? 0) || 0);

      if (openedAt) {
        entries.push({
          id: `${id}-open`,
          user,
          at: openedAt,
          environment: "POS",
          category: "Βάρδια",
          badgeIcon: "🟣",
          badgeClass: "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30",
          action: "Έναρξη",
          details: `Βάρδια #${num} — Έναρξη ταμείου ${formatMoney(floatAmt)}`,
        });
      }

      const closedAt = typeof s["closedAt"] === "string" ? (s["closedAt"] as string) : "";
      if (closedAt) {
        const counted = round2(Number(s["countedCash"] ?? s["closingCash"] ?? 0) || 0);
        entries.push({
          id: `${id}-close`,
          user,
          at: closedAt,
          environment: "POS",
          category: "Βάρδια",
          badgeIcon: "🟣",
          badgeClass: "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30",
          action: "Κλείσιμο",
          details: `Βάρδια #${num} — Καταμέτρηση ${formatMoney(counted)}`,
        });
      }
    });

    // 2. Receipts (Sales, Returns, Voids)
    state.receipts.forEach((r, idx) => {
      const rRec = r as unknown as Record<string, unknown>;
      const id = typeof rRec["id"] === "string" ? (rRec["id"] as string) : `rcp-${idx}`;
      const num =
        typeof rRec["number"] === "string" || typeof rRec["number"] === "number"
          ? String(rRec["number"])
          : String(idx + 1);
      const user =
        typeof rRec["cashier"] === "string" && (rRec["cashier"] as string).trim()
          ? (rRec["cashier"] as string)
          : "admin";
      const createdAt =
        typeof rRec["createdAt"] === "string"
          ? (rRec["createdAt"] as string)
          : typeof rRec["at"] === "string"
            ? (rRec["at"] as string)
            : "";
      if (!createdAt) return;

      const total = round2(Number(rRec["total"] ?? 0) || 0);
      const payment = String(rRec["payment"] ?? rRec["paymentMethod"] ?? "cash").toLowerCase();
      const payLabel = payment.includes("card") || payment.includes("καρτ") ? "Κάρτα" : "Μετρητά";
      const isVoided = Boolean(rRec["voided"]);
      const isRefund =
        Boolean(rRec["isRefund"]) || rRec["kind"] === "refund" || rRec["type"] === "refund" || total < 0;

      const actionLabel = isVoided ? "Ακύρωση" : isRefund ? "Επιστροφή" : "Πώληση";

      entries.push({
        id,
        user,
        at: createdAt,
        environment: "POS",
        category: "Συναλλαγή",
        badgeIcon: "🟢",
        badgeClass:
          "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
        action: actionLabel,
        details: `Απόδειξη #${num} - ${formatMoney(Math.abs(total))} (${payLabel})`,
      });
    });

    // 3. Supply Docs & Orders (Προμήθειες)
    const supplyDocs = Array.isArray(stateRec["supplyDocs"])
      ? (stateRec["supplyDocs"] as Record<string, unknown>[])
      : [];
    supplyDocs.forEach((doc, idx) => {
      const id = typeof doc["id"] === "string" ? (doc["id"] as string) : `sup-${idx}`;
      const docNum =
        typeof doc["docNumber"] === "string"
          ? (doc["docNumber"] as string)
          : typeof doc["number"] === "string"
            ? (doc["number"] as string)
            : `ΠΡΜ-${idx + 1}`;
      const supplier =
        typeof doc["supplierName"] === "string"
          ? (doc["supplierName"] as string)
          : typeof doc["supplier"] === "string"
            ? (doc["supplier"] as string)
            : "Προμηθευτής";
      const at =
        typeof doc["createdAt"] === "string"
          ? (doc["createdAt"] as string)
          : typeof doc["date"] === "string"
            ? (doc["date"] as string)
            : "";
      if (!at) return;

      const total = round2(Number(doc["totalGross"] ?? doc["total"] ?? 0) || 0);
      const isCredit = doc["kind"] === "credit" || doc["type"] === "credit";

      entries.push({
        id,
        user: typeof doc["user"] === "string" ? (doc["user"] as string) : "admin",
        at,
        environment: "BACK OFFICE",
        category: "Προμήθειες",
        badgeIcon: "🚚",
        badgeClass: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
        action: isCredit ? "Πιστωτικό" : "Παραλαβή",
        details: `Παραστατικό ${docNum} (${supplier}) - ${formatMoney(total)}`,
      });
    });

    const supplyOrders = Array.isArray(stateRec["supplyOrders"])
      ? (stateRec["supplyOrders"] as Record<string, unknown>[])
      : [];
    supplyOrders.forEach((ord, idx) => {
      const id = typeof ord["id"] === "string" ? (ord["id"] as string) : `ord-${idx}`;
      const supplier =
        typeof ord["supplierName"] === "string"
          ? (ord["supplierName"] as string)
          : typeof ord["supplier"] === "string"
            ? (ord["supplier"] as string)
            : "Προμηθευτής";
      const at =
        typeof ord["createdAt"] === "string" ? (ord["createdAt"] as string) : "";
      if (!at) return;

      const total = round2(Number(ord["totalGross"] ?? ord["total"] ?? 0) || 0);
      const status = String(ord["status"] ?? "draft");

      entries.push({
        id,
        user: typeof ord["user"] === "string" ? (ord["user"] as string) : "admin",
        at,
        environment: "BACK OFFICE",
        category: "Προμήθειες",
        badgeIcon: "🚚",
        badgeClass: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
        action: status === "executed" ? "Εκτέλεση Παραγγελίας" : "Νέα Παραγγελία",
        details: `Παραγγελία σε ${supplier} - ${formatMoney(total)}`,
      });
    });

    // 4. Cash Movements & Expense Providers (Ταμείο / Λογιστικά)
    state.movements.forEach((m, idx) => {
      const mRec = m as unknown as Record<string, unknown>;
      const id = typeof mRec["id"] === "string" ? (mRec["id"] as string) : `mov-${idx}`;
      const at =
        typeof mRec["createdAt"] === "string"
          ? (mRec["createdAt"] as string)
          : typeof mRec["at"] === "string"
            ? (mRec["at"] as string)
            : "";
      if (!at) return;

      const user =
        typeof mRec["cashier"] === "string" && (mRec["cashier"] as string).trim()
          ? (mRec["cashier"] as string)
          : "admin";
      const amount = round2(Number(mRec["amount"] ?? 0) || 0);
      const kind = String(mRec["kind"] ?? "");
      const party = typeof mRec["party"] === "string" ? (mRec["party"] as string).trim() : "";
      const note = typeof mRec["note"] === "string" ? (mRec["note"] as string).trim() : "";

      const isProviderExpense = kind === "payment" && note.startsWith("Πάροχος ");

      if (isProviderExpense) {
        entries.push({
          id,
          user,
          at,
          environment: "BACK OFFICE",
          category: "Λογιστικά",
          badgeIcon: "🔵",
          badgeClass: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30",
          action: "Πληρωμή Παρόχου",
          details: `${note} — ${formatMoney(amount)}`,
        });
      } else {
        const actionMap: Record<string, string> = {
          payment: "Πληρωμή",
          collection: "Είσπραξη",
          deposit: "Κατάθεση",
          withdrawal: "Ανάληψη",
        };
        const actionText = actionMap[kind] ?? "Κίνηση Ταμείου";
        const descParts = [party, note].filter(Boolean).join(" - ");

        entries.push({
          id,
          user,
          at,
          environment: "POS",
          category: "Ταμείο",
          badgeIcon: "🟡",
          badgeClass: "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30",
          action: actionText,
          details: `${descParts ? `${descParts} — ` : ""}${formatMoney(amount)}`,
        });
      }
    });

    return entries.sort((a, b) => b.at.localeCompare(a.at));
  }, [state]);

  const uniqueUsers = useMemo(() => {
    const set = new Set<string>(["admin"]);
    for (const item of allEntries) {
      if (item.user) set.add(item.user);
    }
    return Array.from(set);
  }, [allEntries]);

  const filteredEntries = useMemo(() => {
    return allEntries.filter((entry) => {
      const dayKey = toLocalDateKey(entry.at);
      if (dayKey < range.from || dayKey > range.to) return false;
      if (envFilter !== "ALL" && entry.environment !== envFilter) return false;
      if (categoryFilter !== "ALL" && entry.category !== categoryFilter) return false;
      if (userFilter !== "ALL" && normalizeText(entry.user) !== normalizeText(userFilter)) {
        return false;
      }
      return true;
    });
  }, [allEntries, range, envFilter, categoryFilter, userFilter]);

  const handleExportActivityCsv = () => {
    const headers = [
      "ΧΡΗΣΤΗΣ",
      "ΗΜΕΡΑ/ΩΡΑ",
      "ΠΕΡΙΒΑΛΛΟΝ",
      "ΚΑΤΗΓΟΡΙΑ",
      "ΕΝΕΡΓΕΙΑ",
      "ΧΑΡΑΚΤΗΡΙΣΤΙΚΟ",
    ];

    const rows = filteredEntries.map((item) => [
      item.user,
      `${formatDate(item.at)} ${formatTime(item.at)}`,
      item.environment,
      item.category,
      item.action,
      item.details,
    ]);

    const csv = buildGreekCsv(headers, rows);
    downloadCsv(`drastiriotites_audit_${range.from}_${range.to}.csv`, csv);
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Period & Filter Bar */}
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-border bg-card p-4 shadow-xs">
        <div className="flex flex-wrap items-end gap-3">
          {/* Quick Period Buttons */}
          <div className="inline-flex rounded-lg border border-border bg-muted/50 p-1">
            {(
              [
                { id: "day", label: "ΗΜΕΡΑ" },
                { id: "week", label: "ΕΒΔΟΜΑΔΑ" },
                { id: "month", label: "ΜΗΝΑΣ" },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setPeriod(btn.id)}
                className={`rounded-md px-3.5 py-2 text-xs font-bold tracking-wide transition-colors ${
                  period === btn.id
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          <Field label="Από">
            <input
              type="date"
              value={range.from}
              onChange={(e) => {
                setCustomFrom(e.target.value);
                setPeriod("custom");
              }}
              className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
            />
          </Field>

          <Field label="Έως">
            <input
              type="date"
              value={range.to}
              onChange={(e) => {
                setCustomTo(e.target.value);
                setPeriod("custom");
              }}
              className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
            />
          </Field>

          {/* Environment Tabs */}
          <div className="inline-flex rounded-lg border border-border bg-muted/50 p-1">
            {(["ALL", "BACK OFFICE", "POS"] as const).map((env) => (
              <button
                key={env}
                type="button"
                onClick={() => setEnvFilter(env)}
                className={`rounded-md px-3 py-2 text-xs font-bold transition-colors ${
                  envFilter === env
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {env === "ALL" ? "ΟΛΑ" : env}
              </button>
            ))}
          </div>

          <Field label="Κατηγορία">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as CategoryFilter)}
              className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
            >
              <option value="ALL">ΟΛΕΣ ΟΙ ΚΑΤΗΓΟΡΙΕΣ</option>
              <option value="Βάρδια">🟣 Βάρδια</option>
              <option value="Συναλλαγή">🟢 Συναλλαγή</option>
              <option value="Προμήθειες">🚚 Προμήθειες</option>
              <option value="Ταμείο">🟡 Ταμείο</option>
              <option value="Λογιστικά">🔵 Λογιστικά</option>
            </select>
          </Field>

          <Field label="Χρήστης">
            <select
              value={userFilter}
              onChange={(e) => setUserFilter(e.target.value)}
              className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
            >
              <option value="ALL">ΟΛΟΙ ΟΙ ΧΡΗΣΤΕΣ</option>
              {uniqueUsers.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Btn variant="outline" onClick={handleExportActivityCsv}>
          📥 ΕΞΑΓΩΓΗ ΣΕ EXCEL
        </Btn>
      </div>

      {/* Chronological Audit Log Table */}
      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-teal-700/90 text-xs font-bold uppercase tracking-wider text-white">
                <th className="px-4 py-3">ΧΡΗΣΤΗΣ</th>
                <th className="px-4 py-3">ΗΜΕΡΑ/ΩΡΑ</th>
                <th className="px-4 py-3">ΠΕΡΙΒΑΛΛΟΝ</th>
                <th className="px-4 py-3">ΚΑΤΗΓΟΡΙΑ</th>
                <th className="px-4 py-3">ΕΝΕΡΓΕΙΑ</th>
                <th className="px-4 py-3">ΧΑΡΑΚΤΗΡΙΣΤΙΚΟ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                    Δεν καταγράφηκαν δραστηριότητες για το επιλεγμένο διάστημα και τα φίλτρα.
                  </td>
                </tr>
              ) : (
                filteredEntries.map((item) => (
                  <tr key={item.id} className="transition-colors hover:bg-muted/30">
                    <td className="whitespace-nowrap px-4 py-3 font-semibold text-foreground">
                      {item.user}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-foreground">
                      {formatDate(item.at)} {formatTime(item.at)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="rounded-md border border-border bg-muted/60 px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                        {item.environment}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${item.badgeClass}`}
                      >
                        <span>{item.badgeIcon}</span>
                        <span>{item.category}</span>
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-semibold text-foreground">
                      {item.action}
                    </td>
                    <td className="px-4 py-3 text-foreground">{item.details}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

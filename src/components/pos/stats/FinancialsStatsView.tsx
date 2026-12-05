import React, { useMemo, useState } from "react";
import { Btn, inputClass } from "../ui";
import { formatMoney, round2 } from "@/lib/pos/logic";
import { usePos } from "@/lib/pos/store";
import {
  type StatsPeriod,
  getPeriodRange,
  toLocalDateKey,
} from "./shared";

interface DailyCashflowBucket {
  dateKey: string;
  label: string;
  retailSales: number; // Cyan: ΑΠΟΔΕΙΞΗ ΛΙΑΝΙΚΗΣ ΠΩΛΗΣΗΣ
  deposits: number;    // Grey: ΚΑΤΑΘΕΣΗ
  payments: number;    // Orange: ΓΕΝΙΚΗ ΠΑΡΑΛΑΒΗ / ΠΛΗΡΩΜΗ
  withdrawals: number; // Dark Blue: ΑΝΑΛΗΨΗ
  refunds: number;     // Yellow: ΑΠΟΔΕΙΞΗ ΕΠΙΣΤΡΟΦΗΣ
}

export function FinancialsStatsView() {
  const state = usePos();

  const [period, setPeriod] = useState<StatsPeriod>("month");
  const todayStr = useMemo(() => toLocalDateKey(new Date()), []);
  const [customFrom, setCustomFrom] = useState<string>(todayStr);
  const [customTo, setCustomTo] = useState<string>(todayStr);

  const range = useMemo(
    () => getPeriodRange(period, customFrom, customTo),
    [period, customFrom, customTo]
  );

  const {
    dailyBuckets,
    totalInflows,
    totalOutflows,
    netBalance,
    dailyAvgBalance,
    categoryTotals,
  } = useMemo(() => {
    const map = new Map<string, DailyCashflowBucket>();

    // Populate continuous date range
    const startDt = new Date(`${range.from}T00:00:00`);
    const endDt = new Date(`${range.to}T00:00:00`);
    if (!Number.isNaN(startDt.getTime()) && !Number.isNaN(endDt.getTime())) {
      const cursor = new Date(startDt);
      let guard = 0;
      while (cursor <= endDt && guard < 366) {
        const key = toLocalDateKey(cursor);
        const parts = key.split("-");
        const shortLabel = parts.length === 3 ? `${parts[2]}/${parts[1]}` : key;
        map.set(key, {
          dateKey: key,
          label: shortLabel,
          retailSales: 0,
          deposits: 0,
          payments: 0,
          withdrawals: 0,
          refunds: 0,
        });
        cursor.setDate(cursor.getDate() + 1);
        guard += 1;
      }
    }

    const ensureBucket = (dayKey: string): DailyCashflowBucket => {
      const existing = map.get(dayKey);
      if (existing) return existing;
      const parts = dayKey.split("-");
      const shortLabel = parts.length === 3 ? `${parts[2]}/${parts[1]}` : dayKey;
      const created: DailyCashflowBucket = {
        dateKey: dayKey,
        label: shortLabel,
        retailSales: 0,
        deposits: 0,
        payments: 0,
        withdrawals: 0,
        refunds: 0,
      };
      map.set(dayKey, created);
      return created;
    };

    let sumRetailSales = 0;
    let sumDeposits = 0;
    let sumCollections = 0;
    let sumPayments = 0;
    let sumWithdrawals = 0;
    let sumRefunds = 0;

    // 1. Receipts (Retail Sales & Refunds)
    for (const receipt of state.receipts) {
      const rRec = receipt as unknown as Record<string, unknown>;
      if (Boolean(rRec["voided"])) continue;
      if (Boolean(rRec["isWaste"]) || rRec["kind"] === "waste" || rRec["type"] === "waste") {
        continue;
      }

      const createdAt =
        typeof rRec["createdAt"] === "string"
          ? (rRec["createdAt"] as string)
          : typeof rRec["at"] === "string"
            ? (rRec["at"] as string)
            : "";
      if (!createdAt) continue;

      const dayKey = toLocalDateKey(createdAt);
      if (dayKey < range.from || dayKey > range.to) continue;

      const rawTotal = Number(rRec["total"] ?? 0) || 0;
      const isRefund =
        Boolean(rRec["isRefund"]) ||
        rRec["kind"] === "refund" ||
        rRec["type"] === "refund" ||
        rawTotal < 0;

      const absAmount = round2(Math.abs(rawTotal));
      if (absAmount <= 0) continue;

      const bucket = ensureBucket(dayKey);
      if (isRefund) {
        bucket.refunds = round2(bucket.refunds + absAmount);
        sumRefunds = round2(sumRefunds + absAmount);
      } else {
        bucket.retailSales = round2(bucket.retailSales + absAmount);
        sumRetailSales = round2(sumRetailSales + absAmount);
      }
    }

    // 2. Cash Drawer Movements (Deposits, Collections, Payments, Withdrawals)
    for (const mov of state.movements) {
      const mRec = mov as unknown as Record<string, unknown>;
      const createdAt =
        typeof mRec["createdAt"] === "string"
          ? (mRec["createdAt"] as string)
          : typeof mRec["at"] === "string"
            ? (mRec["at"] as string)
            : "";
      if (!createdAt) continue;

      const dayKey = toLocalDateKey(createdAt);
      if (dayKey < range.from || dayKey > range.to) continue;

      const kind = typeof mRec["kind"] === "string" ? (mRec["kind"] as string) : "";
      const amount = round2(Math.abs(Number(mRec["amount"] ?? 0) || 0));
      if (amount <= 0) continue;

      const bucket = ensureBucket(dayKey);

      if (kind === "deposit" || kind === "in") {
        bucket.deposits = round2(bucket.deposits + amount);
        sumDeposits = round2(sumDeposits + amount);
      } else if (kind === "collection" || kind === "collect") {
        // Collections count in inflows (grouped into deposits bar for display)
        bucket.deposits = round2(bucket.deposits + amount);
        sumCollections = round2(sumCollections + amount);
      } else if (kind === "withdrawal" || kind === "withdraw" || kind === "out") {
        bucket.withdrawals = round2(bucket.withdrawals + amount);
        sumWithdrawals = round2(sumWithdrawals + amount);
      } else if (kind === "refund") {
        bucket.refunds = round2(bucket.refunds + amount);
        sumRefunds = round2(sumRefunds + amount);
      } else {
        // "payment", "delivery", "supply", general payouts
        bucket.payments = round2(bucket.payments + amount);
        sumPayments = round2(sumPayments + amount);
      }
    }

    // 3. Completed SupplyDocs paid directly if not already captured in cash movements
    const rawDocs = (state as unknown as Record<string, unknown>)["supplyDocs"];
    if (Array.isArray(rawDocs)) {
      for (const d of rawDocs as Record<string, unknown>[]) {
        if (d["status"] !== "done" || Boolean(d["voidedAt"])) continue;
        // Only add supply docs explicitly marked as paid outside drawer movements if flagged
        if (d["paidFromDrawer"] === false && typeof d["total"] === "number") {
          const dateRaw =
            typeof d["docDate"] === "string"
              ? (d["docDate"] as string)
              : typeof d["createdAt"] === "string"
                ? (d["createdAt"] as string)
                : "";
          if (!dateRaw) continue;
          const dayKey = toLocalDateKey(dateRaw);
          if (dayKey < range.from || dayKey > range.to) continue;
          const amt = round2(Math.abs(d["total"] as number));
          const bucket = ensureBucket(dayKey);
          bucket.payments = round2(bucket.payments + amt);
          sumPayments = round2(sumPayments + amt);
        }
      }
    }

    const inflows = round2(sumRetailSales + sumDeposits + sumCollections);
    const outflows = round2(sumPayments + sumWithdrawals + sumRefunds);
    const balance = round2(inflows - outflows);
    const avgBalance = round2(balance / range.daysCount);

    const sortedBuckets = Array.from(map.values()).sort((a, b) =>
      a.dateKey.localeCompare(b.dateKey)
    );

    return {
      dailyBuckets: sortedBuckets,
      totalInflows: inflows,
      totalOutflows: outflows,
      netBalance: balance,
      dailyAvgBalance: avgBalance,
      categoryTotals: {
        retailSales: sumRetailSales,
        deposits: round2(sumDeposits + sumCollections),
        payments: sumPayments,
        withdrawals: sumWithdrawals,
        refunds: sumRefunds,
      },
    };
  }, [state, range]);

  const maxBarValue = useMemo(() => {
    let maxVal = 0;
    for (const b of dailyBuckets) {
      maxVal = Math.max(
        maxVal,
        b.retailSales,
        b.deposits,
        b.payments,
        b.withdrawals,
        b.refunds
      );
    }
    return maxVal > 0 ? maxVal : 1;
  }, [dailyBuckets]);

  const isPositive = netBalance >= 0;

  return (
    <div className="flex flex-col gap-4">
      {/* Period & Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: "day", label: "ΗΜΕΡΑ" },
              { id: "week", label: "ΕΒΔΟΜΑΔΑ" },
              { id: "month", label: "ΜΗΝΑΣ" },
            ] as const
          ).map((btn) => {
            const active = period === btn.id;
            return (
              <Btn
                key={btn.id}
                variant={active ? "primary" : "outline"}
                onClick={() => setPeriod(btn.id)}
              >
                {btn.label}
              </Btn>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <span>Από:</span>
            <input
              type="date"
              value={range.from}
              onChange={(e) => {
                setCustomFrom(e.target.value);
                if (!customTo || e.target.value > customTo) {
                  setCustomTo(e.target.value);
                }
                setPeriod("custom");
              }}
              className={`${inputClass} h-9 w-auto text-xs`}
            />
          </label>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <span>Έως:</span>
            <input
              type="date"
              value={range.to}
              onChange={(e) => {
                setCustomTo(e.target.value);
                if (!customFrom || e.target.value < customFrom) {
                  setCustomFrom(e.target.value);
                }
                setPeriod("custom");
              }}
              className={`${inputClass} h-9 w-auto text-xs`}
            />
          </label>
        </div>
      </div>

      {/* Top Section: Chart «Ανάλυση Κινήσεων Καταστήματος» */}
      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-foreground">
              Ανάλυση Κινήσεων Καταστήματος
            </h2>
            <p className="text-xs text-muted-foreground">
              Ομαδοποιημένη ημερήσια απεικόνιση εισροών και εκροών ανά κατηγορία κίνησης
            </p>
          </div>

          {/* 5-Category Color Legend */}
          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
            <span className="flex items-center gap-1.5 text-foreground">
              <span className="inline-block h-3 w-3 rounded-xs bg-cyan-500" />
              ΑΠΟΔΕΙΞΗ ΛΙΑΝΙΚΗΣ ΠΩΛΗΣΗΣ ({formatMoney(categoryTotals.retailSales)})
            </span>
            <span className="flex items-center gap-1.5 text-foreground">
              <span className="inline-block h-3 w-3 rounded-xs bg-slate-400" />
              ΚΑΤΑΘΕΣΗ ({formatMoney(categoryTotals.deposits)})
            </span>
            <span className="flex items-center gap-1.5 text-foreground">
              <span className="inline-block h-3 w-3 rounded-xs bg-orange-500" />
              ΓΕΝΙΚΗ ΠΑΡΑΛΑΒΗ / ΠΛΗΡΩΜΗ ({formatMoney(categoryTotals.payments)})
            </span>
            <span className="flex items-center gap-1.5 text-foreground">
              <span className="inline-block h-3 w-3 rounded-xs bg-blue-800" />
              ΑΝΑΛΗΨΗ ({formatMoney(categoryTotals.withdrawals)})
            </span>
            <span className="flex items-center gap-1.5 text-foreground">
              <span className="inline-block h-3 w-3 rounded-xs bg-yellow-400" />
              ΑΠΟΔΕΙΞΗ ΕΠΙΣΤΡΟΦΗΣ ({formatMoney(categoryTotals.refunds)})
            </span>
          </div>
        </div>

        {/* Grouped Daily Bar Chart */}
        <div className="overflow-x-auto pb-2">
          {dailyBuckets.length === 0 ? (
            <div className="flex h-60 items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted-foreground">
              Δεν υπάρχουν κινήσεις στο επιλεγμένο χρονικό διάστημα.
            </div>
          ) : (
            <div className="flex h-64 min-w-[520px] items-end gap-3 border-b border-border px-2 pt-8">
              {dailyBuckets.map((day) => {
                const bars = [
                  {
                    key: "sales",
                    label: "Λιανική Πώληση",
                    val: day.retailSales,
                    colorClass: "bg-cyan-500",
                  },
                  {
                    key: "deposits",
                    label: "Κατάθεση",
                    val: day.deposits,
                    colorClass: "bg-slate-400",
                  },
                  {
                    key: "payments",
                    label: "Παραλαβή / Πληρωμή",
                    val: day.payments,
                    colorClass: "bg-orange-500",
                  },
                  {
                    key: "withdrawals",
                    label: "Ανάληψη",
                    val: day.withdrawals,
                    colorClass: "bg-blue-800",
                  },
                  {
                    key: "refunds",
                    label: "Επιστροφή",
                    val: day.refunds,
                    colorClass: "bg-yellow-400",
                  },
                ];

                const hasAnyMovement = bars.some((b) => b.val > 0);

                return (
                  <div
                    key={day.dateKey}
                    className="group relative flex h-full min-w-[36px] flex-1 flex-col items-center justify-end"
                  >
                    {/* Hover Tooltip */}
                    {hasAnyMovement && (
                      <div className="pointer-events-none absolute -top-2 z-20 hidden min-w-[175px] rounded-xl border border-border bg-popover p-2.5 text-[11px] shadow-lg group-hover:block">
                        <div className="mb-1 border-b border-border pb-1 font-bold text-foreground">
                          {day.dateKey}
                        </div>
                        {bars.map((b) => (
                          <div
                            key={b.key}
                            className="flex items-center justify-between gap-3 py-0.5"
                          >
                            <span className="flex items-center gap-1.5 text-muted-foreground">
                              <span
                                className={`inline-block h-2 w-2 rounded-full ${b.colorClass}`}
                              />
                              {b.label}:
                            </span>
                            <span className="font-semibold tabular-nums text-foreground">
                              {formatMoney(b.val)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Grouped Bars */}
                    <div className="flex h-full w-full items-end justify-center gap-0.5 px-0.5">
                      {bars.map((b) => {
                        const heightPct =
                          b.val > 0
                            ? Math.max(5, Math.round((b.val / maxBarValue) * 100))
                            : 0;
                        return (
                          <div
                            key={b.key}
                            style={{ height: `${heightPct}%` }}
                            className={`w-1.5 sm:w-2 rounded-t-xs transition-all ${b.colorClass}`}
                          />
                        );
                      })}
                    </div>

                    <span className="mt-1.5 text-[10px] font-medium text-muted-foreground">
                      {day.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Section: Πράσινες Κάρτες Καθαρού Ισοζυγίου */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Card 1 (Left): Συνολικό Ισοζύγιο Εισροών-Εκροών */}
        <div
          className={`flex flex-col justify-between rounded-2xl border p-5 shadow-xs ${
            isPositive
              ? "border-emerald-500/35 bg-gradient-to-br from-emerald-500/15 via-card to-card"
              : "border-rose-500/35 bg-gradient-to-br from-rose-500/15 via-card to-card"
          }`}
        >
          <div>
            <span
              className={`text-xs font-bold uppercase tracking-wider ${
                isPositive
                  ? "text-emerald-700 dark:text-emerald-300"
                  : "text-rose-700 dark:text-rose-300"
              }`}
            >
              Συνολικό Ισοζύγιο Εισροών-Εκροών
            </span>

            <div
              className={`mt-2 text-3xl font-extrabold tabular-nums ${
                isPositive
                  ? "text-emerald-700 dark:text-emerald-300"
                  : "text-rose-600 dark:text-rose-400"
              }`}
            >
              {netBalance >= 0 ? "+" : ""}
              {formatMoney(netBalance)}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border/60 pt-3 text-xs">
            <div>
              <span className="text-muted-foreground">Σύνολο Εισροών: </span>
              <strong className="tabular-nums text-emerald-700 dark:text-emerald-300">
                {formatMoney(totalInflows)}
              </strong>
            </div>
            <div className="text-right">
              <span className="text-muted-foreground">Σύνολο Εκροών: </span>
              <strong className="tabular-nums text-rose-600 dark:text-rose-400">
                {formatMoney(totalOutflows)}
              </strong>
            </div>
          </div>
        </div>

        {/* Card 2 (Right): Μ.Ο. Ισοζυγίου Εισροών-Εκροών ανά Ημέρα */}
        <div
          className={`flex flex-col justify-between rounded-2xl border p-5 shadow-xs ${
            isPositive
              ? "border-emerald-500/35 bg-gradient-to-br from-emerald-500/12 via-card to-card"
              : "border-rose-500/35 bg-gradient-to-br from-rose-500/12 via-card to-card"
          }`}
        >
          <div>
            <span
              className={`text-xs font-bold uppercase tracking-wider ${
                isPositive
                  ? "text-emerald-700 dark:text-emerald-300"
                  : "text-rose-700 dark:text-rose-300"
              }`}
            >
              Μ.Ο. Ισοζυγίου Εισροών-Εκροών ανά Ημέρα
            </span>

            <div
              className={`mt-2 text-3xl font-extrabold tabular-nums ${
                isPositive
                  ? "text-emerald-700 dark:text-emerald-300"
                  : "text-rose-600 dark:text-rose-400"
              }`}
            >
              {dailyAvgBalance >= 0 ? "+" : ""}
              {formatMoney(dailyAvgBalance)}
            </div>
          </div>

          <div className="mt-4 border-t border-border/60 pt-3 text-xs text-muted-foreground">
            Υπολογισμός βάσει{" "}
            <strong className="text-foreground">
              {range.daysCount} {range.daysCount === 1 ? "ημέρας" : "ημερών"}
            </strong>{" "}
            ({range.from} έως {range.to})
          </div>
        </div>
      </div>
    </div>
  );
}

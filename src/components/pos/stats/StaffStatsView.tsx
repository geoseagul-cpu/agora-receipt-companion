import React, { useMemo, useState } from "react";
import { Btn, Field, Modal, downloadCsv } from "../ui";
import {
  buildGreekCsv,
  formatGreekDecimal,
  getPeriodRange,
  toLocalDateKey,
  type StatsPeriod,
} from "./shared";
import { formatDate, formatMoney, formatTime, normalizeText, round2 } from "@/lib/pos/logic";
import { usePos } from "@/lib/pos/store";

export interface StaffStatsViewProps {
  onShowShiftSales?: (shiftId: string) => void;
}

interface NormalizedShiftRow {
  id: string;
  number: string;
  operator: string;
  startedAt: string;
  closedAt: string | null;
  isActive: boolean;
  durationLabel: string;
  startingFloat: number;
  handover: number;
  countedCash: number | null;
  expectedCash: number;
  variance: number | null;
  attempts: number;
  station: string;
  cashSales: number;
  cardSales: number;
  cashRefunds: number;
  cardRefunds: number;
  collections: number;
  deposits: number;
  payments: number;
  withdrawals: number;
  supplierPayouts: { supplier: string; total: number; count: number }[];
  expensePayouts: { label: string; amount: number; at: string }[];
}

function formatDuration(startIso: string, endIso: string | null): string {
  if (!endIso) return "Ενεργή";
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return "00:00";
  const totalMins = Math.floor((end - start) / 60_000);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

export function StaffStatsView({ onShowShiftSales }: StaffStatsViewProps) {
  const state = usePos();

  const [period, setPeriod] = useState<StatsPeriod>("month");
  const todayStr = toLocalDateKey(new Date());
  const [customFrom, setCustomFrom] = useState<string>(todayStr);
  const [customTo, setCustomTo] = useState<string>(todayStr);

  const [userFilter, setUserFilter] = useState<string>("ALL");
  const [stationFilter, setStationFilter] = useState<string>("ALL");
  const [onlyVariance, setOnlyVariance] = useState<boolean>(false);
  const [onlyMultiAttempts, setOnlyMultiAttempts] = useState<boolean>(false);

  const [selectedShiftIds, setSelectedShiftIds] = useState<string[]>([]);
  const [reportModalOpen, setReportModalOpen] = useState<boolean>(false);

  const range = useMemo(
    () => getPeriodRange(period, customFrom, customTo),
    [period, customFrom, customTo]
  );

  // Collect all shifts (historical + active shift if not already in shifts array)
  const allNormalizedShifts = useMemo<NormalizedShiftRow[]>(() => {
    const rawShiftsList: Record<string, unknown>[] = [];
    const stateRec = state as unknown as Record<string, unknown>;

    const historyArr = Array.isArray(stateRec["shifts"])
      ? (stateRec["shifts"] as Record<string, unknown>[])
      : Array.isArray(stateRec["shiftHistory"])
        ? (stateRec["shiftHistory"] as Record<string, unknown>[])
        : [];

    for (const s of historyArr) {
      rawShiftsList.push(s);
    }

    if (state.shift) {
      const activeRec = state.shift as unknown as Record<string, unknown>;
      const activeId = typeof activeRec["id"] === "string" ? (activeRec["id"] as string) : "active-shift";
      const exists = rawShiftsList.some((item) => item["id"] === activeId);
      if (!exists) {
        rawShiftsList.push(activeRec);
      }
    }

    return rawShiftsList.map((s, idx) => {
      const id = typeof s["id"] === "string" ? (s["id"] as string) : `shift-${idx + 1}`;
      const number =
        typeof s["number"] === "string" || typeof s["number"] === "number"
          ? String(s["number"])
          : String(idx + 1);
      const operator =
        typeof s["cashier"] === "string" && (s["cashier"] as string).trim()
          ? (s["cashier"] as string)
          : typeof s["operator"] === "string" && (s["operator"] as string).trim()
            ? (s["operator"] as string)
            : typeof s["user"] === "string" && (s["user"] as string).trim()
              ? (s["user"] as string)
              : "admin";

      const startedAt =
        typeof s["openedAt"] === "string"
          ? (s["openedAt"] as string)
          : typeof s["startedAt"] === "string"
            ? (s["startedAt"] as string)
            : typeof s["createdAt"] === "string"
              ? (s["createdAt"] as string)
              : new Date().toISOString();

      const closedAt =
        typeof s["closedAt"] === "string" && (s["closedAt"] as string)
          ? (s["closedAt"] as string)
          : null;

      const isActive = !closedAt;

      const startingFloat = round2(
        Number(s["openingFloat"] ?? s["float"] ?? s["startingCash"] ?? s["startAmount"] ?? 0) || 0
      );

      // Compute shift receipts & movements
      let cashSales = 0;
      let cardSales = 0;
      let cashRefunds = 0;
      let cardRefunds = 0;

      for (const r of state.receipts) {
        const rRec = r as unknown as Record<string, unknown>;
        if (Boolean(rRec["voided"])) continue;
        const rShiftId = typeof rRec["shiftId"] === "string" ? (rRec["shiftId"] as string) : "";
        const rCreated =
          typeof rRec["createdAt"] === "string"
            ? (rRec["createdAt"] as string)
            : typeof rRec["at"] === "string"
              ? (rRec["at"] as string)
              : "";

        const belongsToShift =
          rShiftId === id ||
          (!rShiftId && rCreated >= startedAt && (!closedAt || rCreated <= closedAt));
        if (!belongsToShift) continue;

        const total = round2(Number(rRec["total"] ?? 0) || 0);
        const payment = String(rRec["payment"] ?? rRec["paymentMethod"] ?? "cash").toLowerCase();
        const isRefund =
          Boolean(rRec["isRefund"]) || rRec["kind"] === "refund" || rRec["type"] === "refund" || total < 0;
        const absTotal = Math.abs(total);

        if (isRefund) {
          if (payment.includes("card") || payment.includes("καρτ")) {
            cardRefunds = round2(cardRefunds + absTotal);
          } else {
            cashRefunds = round2(cashRefunds + absTotal);
          }
        } else {
          if (payment.includes("card") || payment.includes("καρτ")) {
            cardSales = round2(cardSales + absTotal);
          } else {
            cashSales = round2(cashSales + absTotal);
          }
        }
      }

      let collections = 0;
      let deposits = 0;
      let payments = 0;
      let withdrawals = 0;
      const supplierMap = new Map<string, { supplier: string; total: number; count: number }>();
      const expensePayouts: { label: string; amount: number; at: string }[] = [];

      for (const m of state.movements) {
        const mRec = m as unknown as Record<string, unknown>;
        const mShiftId = typeof mRec["shiftId"] === "string" ? (mRec["shiftId"] as string) : "";
        const mCreated =
          typeof mRec["createdAt"] === "string"
            ? (mRec["createdAt"] as string)
            : typeof mRec["at"] === "string"
              ? (mRec["at"] as string)
              : "";

        const belongsToShift =
          mShiftId === id ||
          (!mShiftId && mCreated >= startedAt && (!closedAt || mCreated <= closedAt));
        if (!belongsToShift) continue;

        const amount = round2(Number(mRec["amount"] ?? 0) || 0);
        const kind = String(mRec["kind"] ?? "");
        const party = typeof mRec["party"] === "string" ? (mRec["party"] as string).trim() : "";
        const note = typeof mRec["note"] === "string" ? (mRec["note"] as string).trim() : "";

        if (kind === "collection") {
          collections = round2(collections + amount);
        } else if (kind === "deposit") {
          deposits = round2(deposits + amount);
        } else if (kind === "withdrawal") {
          withdrawals = round2(withdrawals + amount);
        } else if (kind === "payment") {
          payments = round2(payments + amount);
          if (party && !note.startsWith("Πάροχος ")) {
            const existingSup = supplierMap.get(party);
            if (existingSup) {
              existingSup.total = round2(existingSup.total + amount);
              existingSup.count += 1;
            } else {
              supplierMap.set(party, { supplier: party, total: amount, count: 1 });
            }
          } else {
            expensePayouts.push({
              label: note || party || "Πληρωμή Εξόδου",
              amount,
              at: mCreated,
            });
          }
        }
      }

      const expectedCash = round2(
        startingFloat + cashSales + collections + deposits - cashRefunds - payments - withdrawals
      );

      const rawCounted = s["countedCash"] ?? s["closingCash"] ?? s["declaredCash"];
      const countedCash =
        !isActive && rawCounted !== undefined && rawCounted !== null
          ? round2(Number(rawCounted) || 0)
          : null;

      const variance = countedCash !== null ? round2(countedCash - expectedCash) : null;
      const attempts = Math.max(1, Number(s["attempts"] ?? s["countAttempts"] ?? 1) || 1);
      const station =
        typeof s["station"] === "string" && (s["station"] as string).trim()
          ? (s["station"] as string)
          : "DEFAULT POS";

      return {
        id,
        number,
        operator,
        startedAt,
        closedAt,
        isActive,
        durationLabel: formatDuration(startedAt, closedAt),
        startingFloat,
        handover: round2(Number(s["handover"] ?? 0) || 0),
        countedCash,
        expectedCash,
        variance,
        attempts,
        station,
        cashSales,
        cardSales,
        cashRefunds,
        cardRefunds,
        collections,
        deposits,
        payments,
        withdrawals,
        supplierPayouts: Array.from(supplierMap.values()),
        expensePayouts,
      };
    });
  }, [state]);

  const uniqueUsers = useMemo(() => {
    const set = new Set<string>(["admin"]);
    for (const s of allNormalizedShifts) {
      if (s.operator) set.add(s.operator);
    }
    return Array.from(set);
  }, [allNormalizedShifts]);

  const uniqueStations = useMemo(() => {
    const set = new Set<string>(["DEFAULT POS", "INTALE POS"]);
    for (const s of allNormalizedShifts) {
      if (s.station) set.add(s.station);
    }
    return Array.from(set);
  }, [allNormalizedShifts]);

  const filteredShifts = useMemo(() => {
    return allNormalizedShifts
      .filter((s) => {
        const dayKey = toLocalDateKey(s.startedAt);
        if (dayKey < range.from || dayKey > range.to) return false;
        if (userFilter !== "ALL" && normalizeText(s.operator) !== normalizeText(userFilter)) {
          return false;
        }
        if (stationFilter !== "ALL" && normalizeText(s.station) !== normalizeText(stationFilter)) {
          return false;
        }
        if (onlyVariance && (s.variance === null || Math.abs(s.variance) < 0.005)) {
          return false;
        }
        if (onlyMultiAttempts && s.attempts <= 1) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }, [allNormalizedShifts, range, userFilter, stationFilter, onlyVariance, onlyMultiAttempts]);

  const toggleSelectShift = (id: string) => {
    setSelectedShiftIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const allFilteredSelected =
    filteredShifts.length > 0 && filteredShifts.every((s) => selectedShiftIds.includes(s.id));

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      setSelectedShiftIds([]);
    } else {
      setSelectedShiftIds(filteredShifts.map((s) => s.id));
    }
  };

  const resetFilters = () => {
    setPeriod("month");
    setUserFilter("ALL");
    setStationFilter("ALL");
    setOnlyVariance(false);
    setOnlyMultiAttempts(false);
  };

  const selectedShifts = useMemo(
    () => filteredShifts.filter((s) => selectedShiftIds.includes(s.id)),
    [filteredShifts, selectedShiftIds]
  );

  const handleExportShiftsCsv = () => {
    const headers = [
      "ΧΡΗΣΤΗΣ",
      "ΗΜΕΡΟΜΗΝΙΑ ΕΝΑΡΞΗΣ",
      "ΔΙΑΡΚΕΙΑ",
      "ΕΝΑΡΞΗ (€)",
      "ΠΑΡΑΔΟΣΗ (€)",
      "ΚΛ. ΧΡΗΣΤΗ (€)",
      "ΚΛ. ΣΥΣΤΗΜΑΤΟΣ (€)",
      "ΔΙΑΦΟΡΑ (€)",
      "ΠΡΟΣΠΑΘΕΙΕΣ",
      "ΠΕΡΙΒΑΛΛΟΝ",
    ];

    const rows = filteredShifts.map((s) => [
      s.operator,
      `${formatDate(s.startedAt)} ${formatTime(s.startedAt)}`,
      s.durationLabel,
      formatGreekDecimal(s.startingFloat),
      formatGreekDecimal(s.handover),
      s.countedCash !== null ? formatGreekDecimal(s.countedCash) : "-",
      formatGreekDecimal(s.expectedCash),
      s.variance !== null ? formatGreekDecimal(s.variance) : "-",
      String(s.attempts),
      s.station,
    ]);

    const csv = buildGreekCsv(headers, rows);
    downloadCsv(`anafora_vardion_${range.from}_${range.to}.csv`, csv);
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

          <Field label="Σταθμός">
            <select
              value={stationFilter}
              onChange={(e) => setStationFilter(e.target.value)}
              className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
            >
              <option value="ALL">ΟΛΟΙ ΟΙ ΣΤΑΘΜΟΙ</option>
              {uniqueStations.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {/* Quick Toggles & Reset */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOnlyVariance((v) => !v)}
            className={`rounded-lg border px-3 py-2 text-xs font-bold transition-colors ${
              onlyVariance
                ? "border-destructive bg-destructive/15 text-destructive"
                : "border-border bg-background text-muted-foreground hover:text-foreground"
            }`}
          >
            ΜΕ ΔΙΑΦΟΡΑ
          </button>

          <button
            type="button"
            onClick={() => setOnlyMultiAttempts((v) => !v)}
            className={`rounded-lg border px-3 py-2 text-xs font-bold transition-colors ${
              onlyMultiAttempts
                ? "border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                : "border-border bg-background text-muted-foreground hover:text-foreground"
            }`}
          >
            ΜΕ ΠΑΝΩ ΑΠΟ 1 ΠΡΟΣΠΑΘΕΙΑ
          </button>

          <button
            type="button"
            onClick={resetFilters}
            className="px-2 py-2 text-xs font-semibold text-primary underline-offset-4 hover:underline"
          >
            ΕΚΚΑΘΑΡΙΣΗ ΦΙΛΤΡΩΝ
          </button>
        </div>
      </div>

      {/* Shifts Data Table */}
      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-teal-700/90 text-xs font-bold uppercase tracking-wider text-white">
                <th className="w-10 px-3 py-3 text-center">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    onChange={toggleSelectAll}
                    aria-label="Επιλογή όλων"
                    className="h-4 w-4 accent-primary"
                  />
                </th>
                <th className="px-3 py-3">ΧΡΗΣΤΗΣ</th>
                <th className="px-3 py-3">ΗΜΕΡΟΜΗΝΙΑ</th>
                <th className="px-3 py-3">ΔΙΑΡΚΕΙΑ</th>
                <th className="px-3 py-3 text-right">ΕΝΑΡΞΗ</th>
                <th className="px-3 py-3 text-right">ΠΑΡΑΔΟΣΗ</th>
                <th className="px-3 py-3 text-right">ΚΛ. ΧΡΗΣΤΗ</th>
                <th className="px-3 py-3 text-right">ΚΛ. ΣΥΣΤΗΜΑΤΟΣ</th>
                <th className="px-3 py-3 text-right">ΔΙΑΦΟΡΑ</th>
                <th className="px-3 py-3 text-center">ΠΡΟΣΠΑΘΕΙΕΣ</th>
                <th className="px-3 py-3">ΠΕΡΙΒΑΛΛΟΝ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredShifts.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-10 text-center text-muted-foreground">
                    Δεν βρέθηκαν βάρδιες για το επιλεγμένο διάστημα και τα φίλτρα.
                  </td>
                </tr>
              ) : (
                filteredShifts.map((shift) => {
                  const isSelected = selectedShiftIds.includes(shift.id);
                  const hasNegativeVar = shift.variance !== null && shift.variance < -0.005;
                  const hasPositiveVar = shift.variance !== null && shift.variance > 0.005;

                  return (
                    <tr
                      key={shift.id}
                      onClick={() => toggleSelectShift(shift.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? "bg-primary/10" : "hover:bg-muted/30"
                      }`}
                    >
                      <td
                        className="px-3 py-3 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectShift(shift.id)}
                          className="h-4 w-4 accent-primary"
                        />
                      </td>
                      <td className="px-3 py-3 font-semibold text-foreground">{shift.operator}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-foreground">
                        {formatDate(shift.startedAt)} {formatTime(shift.startedAt)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        {shift.isActive ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                            <span>✓</span>
                            <span>Ενεργή</span>
                          </span>
                        ) : (
                          <span className="font-mono text-xs font-medium text-muted-foreground">
                            {shift.durationLabel}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-foreground">
                        {formatMoney(shift.startingFloat)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-muted-foreground">
                        {shift.handover > 0 ? formatMoney(shift.handover) : "-"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-medium tabular-nums text-foreground">
                        {shift.countedCash !== null ? formatMoney(shift.countedCash) : "-"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums text-foreground">
                        {formatMoney(shift.expectedCash)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-bold tabular-nums">
                        {shift.variance === null ? (
                          <span className="text-muted-foreground">-</span>
                        ) : (
                          <span
                            className={
                              hasNegativeVar
                                ? "text-destructive"
                                : hasPositiveVar
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-muted-foreground"
                            }
                          >
                            {formatMoney(shift.variance)}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center font-semibold text-foreground">
                        {shift.attempts}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-xs font-semibold text-muted-foreground">
                        {shift.station}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5 shadow-xs">
        <label className="flex cursor-pointer items-center gap-2.5 text-sm font-bold text-foreground">
          <input
            type="checkbox"
            checked={allFilteredSelected}
            onChange={toggleSelectAll}
            className="h-4 w-4 accent-primary"
          />
          <span>ΕΠΙΛΟΓΗ ΟΛΩΝ ({selectedShifts.length})</span>
        </label>

        <div className="flex flex-wrap items-center gap-2.5">
          <Btn
            variant="outline"
            disabled={selectedShifts.length === 0}
            onClick={() => {
              const first = selectedShifts[0];
              if (first && onShowShiftSales) {
                onShowShiftSales(first.id);
              }
            }}
          >
            ΕΜΦΑΝΙΣΗ ΠΩΛΗΣΕΩΝ
          </Btn>

          <Btn
            variant="primary"
            disabled={selectedShifts.length === 0}
            onClick={() => setReportModalOpen(true)}
          >
            ΕΜΦΑΝΙΣΗ ΑΝΑΦΟΡΑΣ
          </Btn>

          <Btn variant="outline" onClick={handleExportShiftsCsv}>
            ΕΞΑΓΩΓΗ ΣΕ EXCEL
          </Btn>
        </div>
      </div>

      {/* Section 10: Detailed Shift Closing Report Modal */}
      {reportModalOpen && selectedShifts.length > 0 && (
        <Modal
          title="Αναφορά Κλεισίματος Βαρδιών"
          onClose={() => setReportModalOpen(false)}
          wide
        >
          <div className="flex max-h-[78vh] flex-col gap-6 overflow-y-auto pr-1">
            {selectedShifts.map((shift) => {
              const totalSales = round2(shift.cashSales + shift.cardSales);
              const totalRefunds = round2(shift.cashRefunds + shift.cardRefunds);

              return (
                <div
                  key={shift.id}
                  className="flex flex-col gap-4 rounded-xl border border-border bg-background p-4"
                >
                  {/* Shift Header Grid */}
                  <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted/40 p-3.5 sm:grid-cols-4">
                    <div>
                      <div className="text-xs text-muted-foreground">Βάρδια / Χρήστης</div>
                      <div className="font-bold text-foreground">
                        #{shift.number} — {shift.operator}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">Έναρξη - Λήξη</div>
                      <div className="text-xs font-semibold text-foreground">
                        {formatDate(shift.startedAt)} {formatTime(shift.startedAt)}
                        <br />
                        {shift.closedAt
                          ? `${formatDate(shift.closedAt)} ${formatTime(shift.closedAt)}`
                          : "Σε εξέλιξη (Ενεργή)"}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">Έναρξη / Σύστημα</div>
                      <div className="text-xs font-semibold text-foreground">
                        Έναρξη: {formatMoney(shift.startingFloat)}
                        <br />
                        Σύστημα: {formatMoney(shift.expectedCash)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">Καταμέτρηση / Διαφορά</div>
                      <div className="text-xs font-bold">
                        <span className="text-foreground">
                          Χρήστης:{" "}
                          {shift.countedCash !== null ? formatMoney(shift.countedCash) : "—"}
                        </span>
                        <br />
                        <span
                          className={
                            shift.variance !== null && shift.variance < -0.005
                              ? "text-destructive"
                              : "text-emerald-600 dark:text-emerald-400"
                          }
                        >
                          Διαφορά:{" "}
                          {shift.variance !== null ? formatMoney(shift.variance) : "—"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Detailed Breakdown Table */}
                  <table className="w-full border-collapse text-sm">
                    <tbody className="divide-y divide-border">
                      <tr className="bg-muted/50 font-bold">
                        <td className="px-3 py-2 text-foreground">ΣΥΝΟΛΙΚΕΣ ΠΩΛΗΣΕΙΣ</td>
                        <td className="px-3 py-2 text-right tabular-nums text-foreground">
                          {formatMoney(round2(totalSales - totalRefunds))}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-6 py-1.5 text-muted-foreground">
                          ΣΥΝΟΛΟ ΠΩΛΗΣΕΩΝ ΑΝΑ ΤΥΠΟ (ΜΕΤΡΗΤΑ) — ΑΠΟΔΕΙΞΗ ΛΙΑΝΙΚΗΣ ΠΩΛΗΣΗΣ
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums text-foreground">
                          {formatMoney(shift.cashSales)}
                        </td>
                      </tr>
                      {shift.cashRefunds > 0 && (
                        <tr>
                          <td className="px-6 py-1.5 text-destructive">
                            ΣΥΝΟΛΟ ΠΩΛΗΣΕΩΝ ΑΝΑ ΤΥΠΟ (ΜΕΤΡΗΤΑ) — ΑΠΟΔΕΙΞΗ ΕΠΙΣΤΡΟΦΗΣ
                          </td>
                          <td className="px-3 py-1.5 text-right tabular-nums text-destructive">
                            -{formatMoney(shift.cashRefunds)}
                          </td>
                        </tr>
                      )}
                      <tr>
                        <td className="px-6 py-1.5 text-muted-foreground">
                          ΣΥΝΟΛΟ ΠΩΛΗΣΕΩΝ ΑΝΑ ΤΥΠΟ (ΚΑΡΤΑ) — ΑΠΟΔΕΙΞΗ ΛΙΑΝΙΚΗΣ ΠΩΛΗΣΗΣ
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums text-foreground">
                          {formatMoney(shift.cardSales)}
                        </td>
                      </tr>
                      {shift.cardRefunds > 0 && (
                        <tr>
                          <td className="px-6 py-1.5 text-destructive">
                            ΣΥΝΟΛΟ ΠΩΛΗΣΕΩΝ ΑΝΑ ΤΥΠΟ (ΚΑΡΤΑ) — ΑΠΟΔΕΙΞΗ ΕΠΙΣΤΡΟΦΗΣ
                          </td>
                          <td className="px-3 py-1.5 text-right tabular-nums text-destructive">
                            -{formatMoney(shift.cardRefunds)}
                          </td>
                        </tr>
                      )}

                      {/* Supplier Deliveries */}
                      <tr className="bg-muted/50 font-bold">
                        <td className="px-3 py-2 text-foreground">ΠΑΡΑΛΑΒΕΣ ΠΡΟΜΗΘΕΥΤΩΝ</td>
                        <td className="px-3 py-2 text-right tabular-nums text-foreground">
                          {formatMoney(
                            round2(
                              shift.supplierPayouts.reduce((sum, sp) => sum + sp.total, 0)
                            )
                          )}
                        </td>
                      </tr>
                      {shift.supplierPayouts.length === 0 ? (
                        <tr>
                          <td colSpan={2} className="px-6 py-1.5 text-xs text-muted-foreground">
                            Καμία πληρωμή παραλαβής από ταμείο
                          </td>
                        </tr>
                      ) : (
                        shift.supplierPayouts.map((sp) => (
                          <tr key={sp.supplier}>
                            <td className="px-6 py-1.5 text-foreground">
                              {sp.supplier} ({sp.count} κινήσεις)
                            </td>
                            <td className="px-3 py-1.5 text-right tabular-nums text-foreground">
                              {formatMoney(sp.total)}
                            </td>
                          </tr>
                        ))
                      )}

                      {/* Expense Payouts */}
                      <tr className="bg-muted/50 font-bold">
                        <td className="px-3 py-2 text-foreground">ΠΛΗΡΩΜΕΣ / ΕΞΟΔΑ</td>
                        <td className="px-3 py-2 text-right tabular-nums text-foreground">
                          {formatMoney(
                            round2(
                              shift.expensePayouts.reduce((sum, ex) => sum + ex.amount, 0)
                            )
                          )}
                        </td>
                      </tr>
                      {shift.expensePayouts.length === 0 ? (
                        <tr>
                          <td colSpan={2} className="px-6 py-1.5 text-xs text-muted-foreground">
                            Καμία πληρωμή εξόδων
                          </td>
                        </tr>
                      ) : (
                        shift.expensePayouts.map((ex, i) => (
                          <tr key={`${ex.at}-${i}`}>
                            <td className="px-6 py-1.5 text-foreground">{ex.label}</td>
                            <td className="px-3 py-1.5 text-right tabular-nums text-foreground">
                              {formatMoney(ex.amount)}
                            </td>
                          </tr>
                        ))
                      )}

                      {/* Collections & Deposits */}
                      <tr className="bg-muted/50 font-bold">
                        <td className="px-3 py-2 text-foreground">ΕΙΣΠΡΑΞΕΙΣ & ΚΑΤΑΘΕΣΕΙΣ</td>
                        <td className="px-3 py-2 text-right tabular-nums text-foreground">
                          {formatMoney(round2(shift.collections + shift.deposits))}
                        </td>
                      </tr>

                      {/* Withdrawals */}
                      <tr className="bg-muted/50 font-bold">
                        <td className="px-3 py-2 text-foreground">ΑΝΑΛΗΨΕΙΣ</td>
                        <td className="px-3 py-2 text-right tabular-nums text-foreground">
                          {formatMoney(shift.withdrawals)}
                        </td>
                      </tr>
                    </tbody>
                  </table>

                  {/* Summary Footer */}
                  <div className="grid grid-cols-1 gap-2 rounded-lg border border-border bg-muted/60 p-3 text-sm font-bold sm:grid-cols-3">
                    <div>
                      <span className="text-xs font-normal text-muted-foreground">
                        ΓΕΝΙΚΟ ΣΥΝΟΛΟ:{" "}
                      </span>
                      <span className="text-foreground">{formatMoney(shift.expectedCash)}</span>
                    </div>
                    <div>
                      <span className="text-xs font-normal text-muted-foreground">
                        ΓΕΝΙΚΟ ΣΥΝΟΛΟ ΚΑΤΑΜΕΤΡΗΜΕΝΩΝ:{" "}
                      </span>
                      <span className="text-foreground">
                        {shift.countedCash !== null ? formatMoney(shift.countedCash) : "—"}
                      </span>
                    </div>
                    <div>
                      <span className="text-xs font-normal text-muted-foreground">ΔΙΑΦΟΡΑ: </span>
                      <span
                        className={
                          shift.variance !== null && shift.variance < -0.005
                            ? "text-destructive"
                            : "text-emerald-600 dark:text-emerald-400"
                        }
                      >
                        {shift.variance !== null ? formatMoney(shift.variance) : "—"}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}

            <div className="flex justify-end pt-2">
              <Btn variant="outline" onClick={() => setReportModalOpen(false)}>
                Κλείσιμο Αναφοράς
              </Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

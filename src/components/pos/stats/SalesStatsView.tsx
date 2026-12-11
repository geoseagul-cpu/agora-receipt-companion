import { useMemo, useState } from "react";
import { Btn, downloadCsv, inputClass } from "../ui";
import { formatMoney } from "@/lib/pos/logic";
import { usePos } from "@/lib/pos/store";
import {
  type StatsPeriod,
  buildGreekCsv,
  computeFiveMinuteBreakdown,
  computeSalesAnalytics,
  formatGreekDecimal,
  getPeriodRange,
  toLocalDateKey,
} from "./shared";

export interface SalesStatsViewProps {
  shiftIdFilter?: string | null;
  shiftLabel?: string | null;
  onClearShiftFilter?: () => void;
}

export function SalesStatsView({
  shiftIdFilter = null,
  shiftLabel = null,
  onClearShiftFilter,
}: SalesStatsViewProps) {
  const state = usePos();
  const todayStr = useMemo(() => toLocalDateKey(new Date()), []);

  const [period, setPeriod] = useState<StatsPeriod>("day");
  const [customFrom, setCustomFrom] = useState<string>(todayStr);
  const [customTo, setCustomTo] = useState<string>(todayStr);

  const [turnoverExpanded, setTurnoverExpanded] = useState(false);
  const [profitExpanded, setProfitExpanded] = useState(false);
  const [topSortBy, setTopSortBy] = useState<"turnover" | "qty">("turnover");
  const [selectedHour, setSelectedHour] = useState<number | null>(null);

  const range = useMemo(
    () => getPeriodRange(period, customFrom, customTo),
    [period, customFrom, customTo],
  );

  const { totals, topProducts, categories, hourly } = useMemo(
    () => computeSalesAnalytics(state, range, shiftIdFilter),
    [state, range, shiftIdFilter],
  );

  const sortedTopProducts = useMemo(() => {
    const copy = [...topProducts];
    if (topSortBy === "qty") {
      copy.sort((a, b) => b.qty - a.qty);
    } else {
      copy.sort((a, b) => b.grossTurnover - a.grossTurnover);
    }
    return copy.slice(0, 12);
  }, [topProducts, topSortBy]);

  const maxHourlyTurnover = useMemo(() => {
    let max = 0;
    for (const b of hourly) {
      if (b.grossTurnover > max) max = b.grossTurnover;
    }
    return max;
  }, [hourly]);

  const peakHour = useMemo(() => {
    if (maxHourlyTurnover <= 0) return null;
    return hourly.reduce((best, cur) => (cur.grossTurnover > best.grossTurnover ? cur : best));
  }, [hourly, maxHourlyTurnover]);

  const fiveMinuteBuckets = useMemo(() => {
    if (selectedHour === null) return [];
    return computeFiveMinuteBreakdown(state, range, selectedHour, shiftIdFilter);
  }, [state, range, selectedHour, shiftIdFilter]);

  const maxFiveMinuteTurnover = useMemo(() => {
    let max = 0;
    for (const b of fiveMinuteBuckets) {
      if (b.grossTurnover > max) max = b.grossTurnover;
    }
    return max;
  }, [fiveMinuteBuckets]);

  const peakFiveMinute = useMemo(() => {
    if (maxFiveMinuteTurnover <= 0 || fiveMinuteBuckets.length === 0) return null;
    return fiveMinuteBuckets.reduce((best, cur) =>
      cur.grossTurnover > best.grossTurnover ? cur : best,
    );
  }, [fiveMinuteBuckets, maxFiveMinuteTurnover]);

  const selectedHourSummary = useMemo(() => {
    if (selectedHour === null) return null;
    return hourly.find((h) => h.hour === selectedHour) ?? null;
  }, [hourly, selectedHour]);

  // CSV Exports
  const handleExportTurnoverCsv = () => {
    const headers = [
      "Φ.Π.Α. (%)",
      "ΤΖΙΡΟΣ ΜΕ Φ.Π.Α. (€)",
      "Φ.Π.Α. (€)",
      "ΤΖΙΡΟΣ ΧΩΡΙΣ Φ.Π.Α. (€)",
      "Μ.Ο. / ΗΜΕΡΑ (€)",
    ];
    const rows = totals.vatRows.map((r) => [
      `${r.vatRate}%`,
      r.grossTurnover,
      r.vatAmount,
      r.netTurnover,
      r.dailyAverageGross,
    ]);
    rows.push([
      "ΣΥΝΟΛΟ",
      totals.grossTurnover,
      totals.vatAmount,
      totals.netTurnover,
      totals.dailyAverageGross,
    ]);
    downloadCsv(`tziros_fpa_${range.from}_${range.to}.csv`, buildGreekCsv(headers, rows));
  };

  const handleExportProfitCsv = () => {
    const headers = ["Φ.Π.Α. (%)", "ΚΕΡΔΟΣ ΜΕ Φ.Π.Α. (€)", "Φ.Π.Α. (€)", "ΚΕΡΔΟΣ ΧΩΡΙΣ Φ.Π.Α. (€)"];
    const rows = totals.vatRows.map((r) => [
      `${r.vatRate}%`,
      r.profitGross,
      r.profitGross - r.profitNet,
      r.profitNet,
    ]);
    rows.push([
      "ΣΥΝΟΛΟ",
      totals.profitGross,
      totals.profitGross - totals.profitNet,
      totals.profitNet,
    ]);
    downloadCsv(`kerdos_fpa_${range.from}_${range.to}.csv`, buildGreekCsv(headers, rows));
  };

  const handleExportCategoriesCsv = () => {
    const headers = [
      "ΚΑΤΗΓΟΡΙΑ",
      "Φ.Π.Α. (%)",
      "ΚΟΣΤΟΣ ΜΕ Φ.Π.Α. (€)",
      "ΤΕΜΑΧΙΑ",
      "ΤΖΙΡΟΣ (€)",
      "ΚΕΡΔΟΣ ΧΩΡΙΣ Φ.Π.Α. (€)",
      "ΚΕΡΔΟΣ ΜΕ Φ.Π.Α. (€)",
      "% ΚΕΡΔΟΣ",
    ];
    const rows = categories.map((c) => [
      c.category,
      `${c.vatRate}%`,
      c.costGross,
      c.qty,
      c.grossTurnover,
      c.profitNet,
      c.profitGross,
      `${formatGreekDecimal(c.profitPercent)}%`,
    ]);
    downloadCsv(`katigories_proionton_${range.from}_${range.to}.csv`, buildGreekCsv(headers, rows));
  };

  const handleSelectQuickPeriod = (next: StatsPeriod) => {
    setPeriod(next);
    const nextRange = getPeriodRange(next, customFrom, customTo);
    setCustomFrom(nextRange.from);
    setCustomTo(nextRange.to);
  };

  const prevHour = selectedHour !== null ? (selectedHour + 23) % 24 : 0;
  const nextHour = selectedHour !== null ? (selectedHour + 1) % 24 : 0;

  return (
    <div className="flex flex-col gap-5">
      {/* 1. Period & Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-4">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: "day", label: "ΗΜΕΡΑ" },
              { id: "week", label: "ΕΒΔΟΜΑΔΑ" },
              { id: "month", label: "ΜΗΝΑΣ" },
            ] as const
          ).map((btn) => {
            const isActive = period === btn.id;
            return (
              <Btn
                key={btn.id}
                variant={isActive ? "primary" : "outline"}
                onClick={() => handleSelectQuickPeriod(btn.id)}
              >
                {btn.label}
              </Btn>
            );
          })}

          {shiftIdFilter && (
            <div className="ml-1 inline-flex items-center gap-2 rounded-full border border-tile-yellow/40 bg-tile-yellow/15 px-3 py-1.5 text-xs font-semibold text-tile-yellow ">
              <span>Φίλτρο Βάρδιας: {shiftLabel || shiftIdFilter}</span>
              {onClearShiftFilter && (
                <Btn
                  variant="ghost"
                  size="sm"
                  type="button"
                  onClick={onClearShiftFilter}
                  className="rounded-full bg-tile-yellow/20 px-1.5 py-0.5 text-[11px] font-bold hover:bg-tile-yellow/30"
                >
                  ✕
                </Btn>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold text-muted-foreground">Από:</span>
            <input
              type="date"
              aria-label="Από ημερομηνία"
              value={range.from}
              onChange={(e) => {
                setCustomFrom(e.target.value);
                setPeriod("custom");
              }}
              className={`${inputClass} w-auto text-xs font-medium`}
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold text-muted-foreground">Έως:</span>
            <input
              type="date"
              aria-label="Έως ημερομηνία"
              value={range.to}
              onChange={(e) => {
                setCustomTo(e.target.value);
                setPeriod("custom");
              }}
              className={`${inputClass} w-auto text-xs font-medium`}
            />
          </div>

          <span className="rounded-lg border border-border bg-muted/50 px-2.5 py-1.5 text-xs font-semibold text-muted-foreground">
            {range.daysCount} {range.daysCount === 1 ? "ημέρα" : "ημέρες"}
          </span>
        </div>
      </div>

      {/* 2. Top KPI Cards: Τζίρος & Κέρδος */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Card 1: Τζίρος (Amber/Orange accent) */}
        <div className="flex flex-col justify-between rounded-lg border border-tile-yellow/35 bg-card p-5 shadow-xs">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase  text-tile-yellow ">
                Τζίρος (με Φ.Π.Α.)
              </span>
              <span className="rounded-full border border-tile-yellow/30 bg-tile-yellow/15 px-2.5 py-0.5 text-xs font-semibold text-tile-yellow ">
                {totals.transactionsCount} αποδείξεις
              </span>
            </div>

            <div className="mt-2 text-3xl font-extrabold  text-foreground tabular-nums">
              {formatMoney(totals.grossTurnover)}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3 p-3 text-xs">
              <div>
                <div className="text-muted-foreground">Χωρίς Φ.Π.Α.</div>
                <div className="mt-0.5 font-bold text-foreground tabular-nums">
                  {formatMoney(totals.netTurnover)}
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Φ.Π.Α.</div>
                <div className="mt-0.5 font-bold text-foreground tabular-nums">
                  {formatMoney(totals.vatAmount)}
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Μ.Ο. / Ημέρα</div>
                <div className="mt-0.5 font-bold text-foreground tabular-nums">
                  {formatMoney(totals.dailyAverageGross)}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4">
            <Btn
              variant="ghost"
              size="sm"
              type="button"
              onClick={() => setTurnoverExpanded((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-bold uppercase  text-tile-yellow transition-colors text-tile-yellow "
            >
              <span>{turnoverExpanded ? "ΑΠΟΚΡΥΨΗ ΛΕΠΤΟΜΕΡΕΙΩΝ" : "ΛΕΠΤΟΜΕΡΕΙΕΣ ➔"}</span>
            </Btn>

            {turnoverExpanded && (
              <div className="mt-3 overflow-hidden border-t border-border">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-border bg-muted/50 font-semibold text-muted-foreground">
                        <th className="px-3 py-2">ΦΠΑ %</th>
                        <th className="px-3 py-2 text-right">Τζίρος με ΦΠΑ</th>
                        <th className="px-3 py-2 text-right">ΦΠΑ</th>
                        <th className="px-3 py-2 text-right">Τζίρος χωρίς ΦΠΑ</th>
                        <th className="px-3 py-2 text-right">Μ.Ο. / Ημέρα</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border tabular-nums">
                      {totals.vatRows.map((row) => (
                        <tr key={row.vatRate}>
                          <td className="px-3 py-2 font-semibold">{row.vatRate}%</td>
                          <td className="px-3 py-2 text-right">{formatMoney(row.grossTurnover)}</td>
                          <td className="px-3 py-2 text-right">{formatMoney(row.vatAmount)}</td>
                          <td className="px-3 py-2 text-right">{formatMoney(row.netTurnover)}</td>
                          <td className="px-3 py-2 text-right">
                            {formatMoney(row.dailyAverageGross)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex justify-end border-t border-border bg-muted/30 p-2">
                  <Btn variant="outline" onClick={handleExportTurnoverCsv}>
                    ΕΞΑΓΩΓΗ ΣΕ EXCEL
                  </Btn>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Card 2: Κέρδος (Purple accent) */}
        <div className="flex flex-col justify-between rounded-lg border border-credit-note/35 bg-card p-5 shadow-xs">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase  text-credit-note ">
                Κέρδος (με Φ.Π.Α.)
              </span>
              <span className="rounded-full border border-credit-note/30 bg-credit-note/15 px-2.5 py-0.5 text-xs font-semibold text-credit-note ">
                Περιθώριο {formatGreekDecimal(totals.profitMarginPercent)}%
              </span>
            </div>

            <div className="mt-2 text-3xl font-extrabold  text-foreground tabular-nums">
              {formatMoney(totals.profitGross)}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3 p-3 text-xs">
              <div>
                <div className="text-muted-foreground">Χωρίς Φ.Π.Α.</div>
                <div className="mt-0.5 font-bold text-foreground tabular-nums">
                  {formatMoney(totals.profitNet)}
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Κόστος Πωλ.</div>
                <div className="mt-0.5 font-bold text-foreground tabular-nums">
                  {formatMoney(totals.costGross)}
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Κέρδος / Τζίρο</div>
                <div className="mt-0.5 font-bold text-credit-note  tabular-nums">
                  {formatGreekDecimal(totals.profitMarginPercent)}%
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4">
            <Btn
              variant="ghost"
              size="sm"
              type="button"
              onClick={() => setProfitExpanded((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-bold uppercase  text-credit-note transition-colors text-credit-note "
            >
              <span>{profitExpanded ? "ΑΠΟΚΡΥΨΗ ΛΕΠΤΟΜΕΡΕΙΩΝ" : "ΛΕΠΤΟΜΕΡΕΙΕΣ ➔"}</span>
            </Btn>

            {profitExpanded && (
              <div className="mt-3 overflow-hidden border-t border-border">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-border bg-muted/50 font-semibold text-muted-foreground">
                        <th className="px-3 py-2">ΦΠΑ %</th>
                        <th className="px-3 py-2 text-right">Κέρδος με ΦΠΑ</th>
                        <th className="px-3 py-2 text-right">ΦΠΑ</th>
                        <th className="px-3 py-2 text-right">Κέρδος χωρίς ΦΠΑ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border tabular-nums">
                      {totals.vatRows.map((row) => (
                        <tr key={row.vatRate}>
                          <td className="px-3 py-2 font-semibold">{row.vatRate}%</td>
                          <td className="px-3 py-2 text-right">{formatMoney(row.profitGross)}</td>
                          <td className="px-3 py-2 text-right">
                            {formatMoney(row.profitGross - row.profitNet)}
                          </td>
                          <td className="px-3 py-2 text-right">{formatMoney(row.profitNet)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex justify-end border-t border-border bg-muted/30 p-2">
                  <Btn variant="outline" onClick={handleExportProfitCsv}>
                    ΕΞΑΓΩΓΗ ΣΕ EXCEL
                  </Btn>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 3. Middle Section: Κορυφαία Προϊόντα & Λεπτομέρειες Κατηγοριών */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left Panel: Κορυφαία Προϊόντα (5 cols) */}
        <div className="flex flex-col min-w-0 py-4 xl:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <h3 className="text-base font-bold text-foreground">Κορυφαία Προϊόντα</h3>
            <div className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5 text-xs">
              <Btn
                variant="ghost"
                size="sm"
                type="button"
                onClick={() => setTopSortBy("turnover")}
                className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                  topSortBy === "turnover"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Βάσει Τζίρου
              </Btn>
              <Btn
                variant="ghost"
                size="sm"
                type="button"
                onClick={() => setTopSortBy("qty")}
                className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                  topSortBy === "qty"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Βάσει Τεμαχίων
              </Btn>
            </div>
          </div>

          <div className="mt-3 flex-1">
            {sortedTopProducts.length === 0 ? (
              <div className="py-10 text-center text-sm text-muted-foreground">
                Δεν υπάρχουν πωλήσεις προϊόντων στο επιλεγμένο διάστημα.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {sortedTopProducts.map((item, idx) => {
                  const maxVal =
                    topSortBy === "qty"
                      ? sortedTopProducts[0]?.qty || 1
                      : sortedTopProducts[0]?.grossTurnover || 1;
                  const curVal = topSortBy === "qty" ? item.qty : item.grossTurnover;
                  const pct = Math.min(100, Math.round((curVal / maxVal) * 100));

                  return (
                    <div key={item.id} className="py-2.5">
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold text-muted-foreground">
                            {idx + 1}
                          </span>
                          <div className="truncate">
                            <div className="truncate font-semibold text-foreground">
                              {item.name}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {item.category} • {item.qty} τεμ.
                            </div>
                          </div>
                        </div>

                        <div className="shrink-0 text-right tabular-nums">
                          <div className="font-bold text-foreground">
                            {formatMoney(item.grossTurnover)}
                          </div>
                          <div className="text-[11px] text-pay-cash ">
                            Κέρδος: {formatMoney(item.profitGross)}
                          </div>
                        </div>
                      </div>

                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Panel: Λεπτομέρειες Κατηγοριών Προϊόντων (7 cols) */}
        <div className="flex flex-col min-w-0 py-4 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <h3 className="text-base font-bold text-foreground">
              Λεπτομέρειες Κατηγοριών Προϊόντων
            </h3>
            <Btn
              variant="outline"
              onClick={handleExportCategoriesCsv}
              disabled={categories.length === 0}
            >
              ΕΞΑΓΩΓΗ ΣΕ EXCEL
            </Btn>
          </div>

          <div className="mt-3 flex-1 overflow-x-auto">
            {categories.length === 0 ? (
              <div className="py-10 text-center text-sm text-muted-foreground">
                Δεν υπάρχουν δεδομένα κατηγοριών στο επιλεγμένο διάστημα.
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border bg-muted/50 font-semibold text-muted-foreground">
                    <th className="px-3 py-2.5">Κατηγορία</th>
                    <th className="px-3 py-2.5 text-right">ΦΠΑ</th>
                    <th className="px-3 py-2.5 text-right">Κόστος</th>
                    <th className="px-3 py-2.5 text-right">Τεμ.</th>
                    <th className="px-3 py-2.5 text-right">Τζίρος</th>
                    <th className="px-3 py-2.5 text-right">Κέρδος (καθ.)</th>
                    <th className="px-3 py-2.5 text-right">Κέρδος (μεικ.)</th>
                    <th className="px-3 py-2.5 text-right">% Κέρδος</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border tabular-nums">
                  {categories.map((cat) => (
                    <tr key={`${cat.category}-${cat.vatRate}`} className="hover:bg-muted/30">
                      <td className="px-3 py-2.5 font-semibold text-foreground">{cat.category}</td>
                      <td className="px-3 py-2.5 text-right text-muted-foreground">
                        {cat.vatRate}%
                      </td>
                      <td className="px-3 py-2.5 text-right">{formatMoney(cat.costGross)}</td>
                      <td className="px-3 py-2.5 text-right font-semibold">{cat.qty}</td>
                      <td className="px-3 py-2.5 text-right font-bold text-foreground">
                        {formatMoney(cat.grossTurnover)}
                      </td>
                      <td className="px-3 py-2.5 text-right">{formatMoney(cat.profitNet)}</td>
                      <td className="px-3 py-2.5 text-right font-semibold text-pay-cash">
                        {formatMoney(cat.profitGross)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold">
                        {formatGreekDecimal(cat.profitPercent)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {/* 4. Bottom Section: Hourly / 5-Minute Sales Breakdown & Store Metrics */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left Panel: Πωλήσεις ανά Ώρα / 5λεπτο (7 cols) */}
        <div className="flex flex-col justify-between min-w-0 py-4 xl:col-span-7">
          {selectedHour === null ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                <div>
                  <h3 className="text-base font-bold text-foreground">Πωλήσεις ανά Ώρα</h3>
                  <p className="text-xs text-muted-foreground">
                    Ώρες αιχμής καταστήματος (00:00 – 23:00) • Πατήστε σε μια ώρα για ανάλυση ανά
                    5λεπτο
                  </p>
                </div>

                {peakHour && (
                  <span className="rounded-full border border-tile-yellow/35 bg-tile-yellow/15 px-3 py-1 text-xs font-semibold text-tile-yellow">
                    Αιχμή: {peakHour.label} ({formatMoney(peakHour.grossTurnover)})
                  </span>
                )}
              </div>

              <div className="mt-4 overflow-x-auto pb-1">
                <div className="flex h-48 min-w-[540px] items-end gap-1.5 border-b border-border px-1 pt-6">
                  {hourly.map((bucket) => {
                    const heightPct =
                      maxHourlyTurnover > 0
                        ? Math.max(
                            bucket.grossTurnover > 0 ? 6 : 0,
                            Math.round((bucket.grossTurnover / maxHourlyTurnover) * 100),
                          )
                        : 0;
                    const isPeak = peakHour && peakHour.hour === bucket.hour;

                    return (
                      <div
                        key={bucket.hour}
                        onClick={() => setSelectedHour(bucket.hour)}
                        className="group relative flex h-full flex-1 cursor-pointer flex-col items-center justify-end"
                        title={`${bucket.label} — Τζίρος: ${formatMoney(bucket.grossTurnover)} (${bucket.transactionsCount} συναλλαγές)`}
                      >
                        {bucket.grossTurnover > 0 && (
                          <div className="pointer-events-none absolute -top-5 hidden whitespace-nowrap rounded bg-foreground px-1.5 py-0.5 text-[10px] font-bold text-background shadow-xs group-hover:block">
                            {formatMoney(bucket.grossTurnover)}
                          </div>
                        )}

                        <div
                          className={`w-full rounded-t-md transition-all ${
                            isPeak
                              ? "bg-tile-yellow"
                              : bucket.grossTurnover > 0
                                ? "bg-primary/80 group-hover:bg-primary"
                                : "bg-muted/40 group-hover:bg-muted/70"
                          }`}
                          style={{ height: `${heightPct || 2}%` }}
                        />
                      </div>
                    );
                  })}
                </div>

                <div className="mt-1.5 flex min-w-[540px] items-center justify-between px-1 text-[10px] font-medium text-muted-foreground">
                  {hourly.map((bucket) => (
                    <div key={bucket.hour} className="flex-1 text-center">
                      {bucket.hour % 2 === 0 ? String(bucket.hour).padStart(2, "0") : ""}
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-3">
                <div>
                  <h3 className="text-base font-bold text-foreground">
                    Ανάλυση Ώρας: {String(selectedHour).padStart(2, "0")}:00 –{" "}
                    {String((selectedHour + 1) % 24).padStart(2, "0")}:00
                  </h3>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    Σύνολο ώρας:{" "}
                    <span className="font-bold text-foreground">
                      {formatMoney(selectedHourSummary?.grossTurnover ?? 0)}
                    </span>{" "}
                    ({selectedHourSummary?.transactionsCount ?? 0} συναλλαγές)
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {peakFiveMinute && (
                    <span className="rounded-full border border-tile-yellow/35 bg-tile-yellow/15 px-2.5 py-1 text-xs font-semibold text-tile-yellow">
                      Αιχμή: {peakFiveMinute.label} ({formatMoney(peakFiveMinute.grossTurnover)})
                    </span>
                  )}

                  <Btn
                    variant="outline"
                    size="sm"
                    type="button"
                    onClick={() => setSelectedHour(prevHour)}
                  >
                    ← {String(prevHour).padStart(2, "0")}:00
                  </Btn>

                  <Btn
                    variant="outline"
                    size="sm"
                    type="button"
                    onClick={() => setSelectedHour(nextHour)}
                  >
                    {String(nextHour).padStart(2, "0")}:00 →
                  </Btn>

                  <Btn
                    variant="ghost"
                    size="sm"
                    type="button"
                    onClick={() => setSelectedHour(null)}
                    className="font-semibold"
                  >
                    ✕ Όλο το 24ωρο
                  </Btn>
                </div>
              </div>

              <div className="mt-4 overflow-x-auto pb-1">
                <div className="flex h-48 min-w-[540px] items-end gap-2 border-b border-border px-1 pt-6">
                  {fiveMinuteBuckets.map((bucket) => {
                    const heightPct =
                      maxFiveMinuteTurnover > 0
                        ? Math.max(
                            bucket.grossTurnover > 0 ? 6 : 0,
                            Math.round((bucket.grossTurnover / maxFiveMinuteTurnover) * 100),
                          )
                        : 0;
                    const isPeak =
                      peakFiveMinute && peakFiveMinute.minuteStart === bucket.minuteStart;

                    return (
                      <div
                        key={bucket.minuteStart}
                        className="group relative flex h-full flex-1 flex-col items-center justify-end"
                        title={`${bucket.label} — Τζίρος: ${formatMoney(bucket.grossTurnover)} (${bucket.transactionsCount} συναλλαγές)`}
                      >
                        {bucket.grossTurnover > 0 && (
                          <div className="pointer-events-none absolute -top-5 hidden whitespace-nowrap rounded bg-foreground px-1.5 py-0.5 text-[10px] font-bold text-background shadow-xs group-hover:block">
                            {formatMoney(bucket.grossTurnover)}
                          </div>
                        )}

                        <div
                          className={`w-full rounded-t-md transition-all ${
                            isPeak
                              ? "bg-tile-yellow"
                              : bucket.grossTurnover > 0
                                ? "bg-primary/80 group-hover:bg-primary"
                                : "bg-muted/40"
                          }`}
                          style={{ height: `${heightPct || 2}%` }}
                        />
                      </div>
                    );
                  })}
                </div>

                <div className="mt-1.5 flex min-w-[540px] items-center justify-between px-1 text-[10px] font-medium text-muted-foreground tabular-nums">
                  {fiveMinuteBuckets.map((bucket) => (
                    <div key={bucket.minuteStart} className="flex-1 text-center">
                      :{String(bucket.minuteStart).padStart(2, "0")}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Right Panel: Store Metrics (5 cols) */}
        <div className="flex flex-col justify-between min-w-0 py-4 xl:col-span-5">
          <div className="border-b border-border pb-3">
            <h3 className="text-base font-bold text-foreground">Δείκτες Καταστήματος</h3>
            <p className="text-xs text-muted-foreground">
              Μέσοι όροι λειτουργίας για το επιλεγμένο διάστημα
            </p>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="border-b border-border py-3.5">
              <div className="text-xs font-medium text-muted-foreground">Συναλλαγές ανά ημέρα</div>
              <div className="mt-1 text-2xl font-extrabold text-foreground tabular-nums">
                {formatGreekDecimal(totals.avgTransactionsPerDay)}
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                Σύνολο: {totals.transactionsCount} αποδείξεις
              </div>
            </div>

            <div className="border-b border-border py-3.5">
              <div className="text-xs font-medium text-muted-foreground">
                Μέση αξία ανά συναλλαγή
              </div>
              <div className="mt-1 text-2xl font-extrabold text-foreground tabular-nums">
                {formatMoney(totals.avgBasketValue)}
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">Μέσο καλάθι πελάτη</div>
            </div>

            <div className="border-b border-border py-3.5">
              <div className="text-xs font-medium text-muted-foreground">
                Προϊόντα ανά συναλλαγή
              </div>
              <div className="mt-1 text-2xl font-extrabold text-foreground tabular-nums">
                {formatGreekDecimal(totals.avgItemsPerTransaction)}
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                Σύνολο: {totals.itemsCount} τεμάχια
              </div>
            </div>

            <div className="border-b border-border py-3.5">
              <div className="text-xs font-medium text-muted-foreground">Φ.Π.Α. ανά ημέρα</div>
              <div className="mt-1 text-2xl font-extrabold text-foreground tabular-nums">
                {formatMoney(totals.dailyAverageVat)}
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                Σύνολο Φ.Π.Α.: {formatMoney(totals.vatAmount)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

import React, { useMemo, useState } from "react";
import { Btn, Modal, downloadCsv, inputClass } from "../ui";
import { formatMoney, normalizeText, round2 } from "@/lib/pos/logic";
import { usePos } from "@/lib/pos/store";
import {
  type StatsPeriod,
  buildGreekCsv,
  getPeriodRange,
  toLocalDateKey,
} from "./shared";

interface PurchaseVatRow {
  vatRate: number;
  net: number;
  vat: number;
  gross: number;
}

interface TopSupplierRow {
  supplier: string;
  docsCount: number;
  grossTotal: number;
  netTotal: number;
}

interface DailyPurchasePoint {
  dateKey: string;
  label: string;
  net: number;
  vat: number;
  gross: number;
}

const VAT_RATES = [24, 13, 6, 0] as const;

export function PurchasesStatsView() {
  const state = usePos();

  const [period, setPeriod] = useState<StatsPeriod>("month");
  const todayStr = useMemo(() => toLocalDateKey(new Date()), []);
  const [customFrom, setCustomFrom] = useState<string>(todayStr);
  const [customTo, setCustomTo] = useState<string>(todayStr);
  const [selectedSupplier, setSelectedSupplier] = useState<string | null>(null);
  const [vatModalOpen, setVatModalOpen] = useState(false);

  const range = useMemo(
    () => getPeriodRange(period, customFrom, customTo),
    [period, customFrom, customTo]
  );

  // Safely read orders & supplyDocs from state
  const { draftSummary, executedSummary } = useMemo(() => {
    const rawOrders = (state as unknown as Record<string, unknown>)["orders"];
    const ordersList = Array.isArray(rawOrders)
      ? (rawOrders as Record<string, unknown>[])
      : [];

    let draftTotal = 0;
    let draftCount = 0;
    let execTotal = 0;
    let execCount = 0;

    for (const ord of ordersList) {
      const status = typeof ord["status"] === "string" ? (ord["status"] as string) : "";
      if (status !== "draft" && status !== "executed") continue;

      let orderTotal = Number(ord["total"] ?? ord["grossTotal"] ?? 0) || 0;
      if (orderTotal <= 0 && Array.isArray(ord["lines"])) {
        const lines = ord["lines"] as Record<string, unknown>[];
        orderTotal = lines.reduce((sum, line) => {
          const qty = Number(line["qty"] ?? line["quantity"] ?? 0) || 0;
          const cost = Number(line["cost"] ?? line["unitCost"] ?? line["price"] ?? 0) || 0;
          const vat = Number(line["vat"] ?? line["vatRate"] ?? 24) || 0;
          const lineGross =
            typeof line["total"] === "number"
              ? (line["total"] as number)
              : round2(qty * cost * (1 + vat / 100));
          return round2(sum + lineGross);
        }, 0);
      }

      if (status === "draft") {
        draftCount += 1;
        draftTotal = round2(draftTotal + orderTotal);
      } else if (status === "executed") {
        execCount += 1;
        execTotal = round2(execTotal + orderTotal);
      }
    }

    return {
      draftSummary: { total: draftTotal, count: draftCount },
      executedSummary: { total: execTotal, count: execCount },
    };
  }, [state]);

  // Process completed SupplyDocs within period
  const {
    completedCount,
    totalNet,
    totalVat,
    totalGross,
    vatRows,
    topSuppliers,
    dailySeries,
  } = useMemo(() => {
    const rawDocs = (state as unknown as Record<string, unknown>)["supplyDocs"];
    const docsList = Array.isArray(rawDocs)
      ? (rawDocs as Record<string, unknown>[])
      : [];

    const vatMap = new Map<number, { net: number; vat: number; gross: number }>();
    for (const r of VAT_RATES) {
      vatMap.set(r, { net: 0, vat: 0, gross: 0 });
    }

    const supplierMap = new Map<string, TopSupplierRow>();
    const dailyMap = new Map<string, { net: number; vat: number; gross: number }>();

    // Pre-populate all dates in range so chart shows continuous timeline
    const startDt = new Date(`${range.from}T00:00:00`);
    const endDt = new Date(`${range.to}T00:00:00`);
    if (!Number.isNaN(startDt.getTime()) && !Number.isNaN(endDt.getTime())) {
      const cursor = new Date(startDt);
      let guard = 0;
      while (cursor <= endDt && guard < 366) {
        const key = toLocalDateKey(cursor);
        dailyMap.set(key, { net: 0, vat: 0, gross: 0 });
        cursor.setDate(cursor.getDate() + 1);
        guard += 1;
      }
    }

    let docsCount = 0;
    let sumNet = 0;
    let sumVat = 0;
    let sumGross = 0;

    for (const doc of docsList) {
      const status = typeof doc["status"] === "string" ? (doc["status"] as string) : "";
      const voidedAt = doc["voidedAt"];
      if (status !== "done" || Boolean(voidedAt)) continue;

      const dateRaw =
        typeof doc["docDate"] === "string" && (doc["docDate"] as string)
          ? (doc["docDate"] as string)
          : typeof doc["createdAt"] === "string"
            ? (doc["createdAt"] as string)
            : typeof doc["date"] === "string"
              ? (doc["date"] as string)
              : "";

      if (!dateRaw) continue;
      const dayKey = toLocalDateKey(dateRaw);
      if (dayKey < range.from || dayKey > range.to) continue;

      const supplierName =
        typeof doc["supplier"] === "string" && (doc["supplier"] as string).trim()
          ? (doc["supplier"] as string).trim()
          : typeof doc["party"] === "string" && (doc["party"] as string).trim()
            ? (doc["party"] as string).trim()
            : "Λοιποί Προμηθευτές";

      // Extract lines to compute accurate VAT breakdown
      const lines = Array.isArray(doc["lines"])
        ? (doc["lines"] as Record<string, unknown>[])
        : Array.isArray(doc["items"])
          ? (doc["items"] as Record<string, unknown>[])
          : [];

      let docNet = 0;
      let docVat = 0;
      let docGross = 0;
      const docVatBuckets = new Map<number, { net: number; vat: number; gross: number }>();

      if (lines.length > 0) {
        for (const line of lines) {
          const qty = Number(line["qty"] ?? line["quantity"] ?? 1) || 0;
          if (qty <= 0) continue;

          const rawVat = Number(line["vat"] ?? line["vatRate"] ?? 24);
          const vatRate = (VAT_RATES as readonly number[]).includes(rawVat) ? rawVat : 24;

          const unitNet = Number(line["netPrice"] ?? line["cost"] ?? line["unitCost"] ?? 0) || 0;
          const unitGross = Number(line["grossPrice"] ?? line["price"] ?? 0) || 0;

          let lineNet = 0;
          let lineGross = 0;

          if (typeof line["netTotal"] === "number") {
            lineNet = round2(line["netTotal"] as number);
            lineGross =
              typeof line["total"] === "number"
                ? round2(line["total"] as number)
                : round2(lineNet * (1 + vatRate / 100));
          } else if (typeof line["total"] === "number") {
            lineGross = round2(line["total"] as number);
            lineNet = round2(lineGross / (1 + vatRate / 100));
          } else if (unitNet > 0) {
            lineNet = round2(unitNet * qty);
            lineGross = round2(lineNet * (1 + vatRate / 100));
          } else if (unitGross > 0) {
            lineGross = round2(unitGross * qty);
            lineNet = round2(lineGross / (1 + vatRate / 100));
          }

          const lineVat = round2(lineGross - lineNet);

          docNet = round2(docNet + lineNet);
          docVat = round2(docVat + lineVat);
          docGross = round2(docGross + lineGross);

          const prevB = docVatBuckets.get(vatRate) ?? { net: 0, vat: 0, gross: 0 };
          docVatBuckets.set(vatRate, {
            net: round2(prevB.net + lineNet),
            vat: round2(prevB.vat + lineVat),
            gross: round2(prevB.gross + lineGross),
          });
        }
      } else {
        const fallbackGross = Number(doc["total"] ?? doc["grossTotal"] ?? 0) || 0;
        const fallbackNet =
          typeof doc["netTotal"] === "number"
            ? round2(doc["netTotal"] as number)
            : round2(fallbackGross / 1.24);
        const fallbackVat =
          typeof doc["vatTotal"] === "number"
            ? round2(doc["vatTotal"] as number)
            : round2(fallbackGross - fallbackNet);

        docNet = fallbackNet;
        docVat = fallbackVat;
        docGross = round2(fallbackGross || fallbackNet + fallbackVat);
        docVatBuckets.set(24, { net: docNet, vat: docVat, gross: docGross });
      }

      // Update Top Suppliers list (unfiltered by supplier so user can pick any)
      const supEntry = supplierMap.get(supplierName);
      if (supEntry) {
        supEntry.docsCount += 1;
        supEntry.grossTotal = round2(supEntry.grossTotal + docGross);
        supEntry.netTotal = round2(supEntry.netTotal + docNet);
      } else {
        supplierMap.set(supplierName, {
          supplier: supplierName,
          docsCount: 1,
          grossTotal: docGross,
          netTotal: docNet,
        });
      }

      // Apply optional supplier filter for KPI cards, VAT breakdown & daily chart
      if (
        selectedSupplier &&
        normalizeText(supplierName) !== normalizeText(selectedSupplier)
      ) {
        continue;
      }

      docsCount += 1;
      sumNet = round2(sumNet + docNet);
      sumVat = round2(sumVat + docVat);
      sumGross = round2(sumGross + docGross);

      for (const [rate, b] of docVatBuckets.entries()) {
        const target = vatMap.get(rate);
        if (target) {
          target.net = round2(target.net + b.net);
          target.vat = round2(target.vat + b.vat);
          target.gross = round2(target.gross + b.gross);
        }
      }

      const dEntry = dailyMap.get(dayKey) ?? { net: 0, vat: 0, gross: 0 };
      dEntry.net = round2(dEntry.net + docNet);
      dEntry.vat = round2(dEntry.vat + docVat);
      dEntry.gross = round2(dEntry.gross + docGross);
      dailyMap.set(dayKey, dEntry);
    }

    const computedVatRows: PurchaseVatRow[] = VAT_RATES.map((rate) => {
      const entry = vatMap.get(rate) ?? { net: 0, vat: 0, gross: 0 };
      return {
        vatRate: rate,
        net: entry.net,
        vat: entry.vat,
        gross: entry.gross,
      };
    });

    const sortedSuppliers = Array.from(supplierMap.values()).sort(
      (a, b) => b.grossTotal - a.grossTotal
    );

    const series: DailyPurchasePoint[] = Array.from(dailyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dateKey, vals]) => {
        const parts = dateKey.split("-");
        const shortLabel =
          parts.length === 3 ? `${parts[2]}/${parts[1]}` : dateKey;
        return {
          dateKey,
          label: shortLabel,
          net: vals.net,
          vat: vals.vat,
          gross: vals.gross,
        };
      });

    return {
      completedCount: docsCount,
      totalNet: sumNet,
      totalVat: sumVat,
      totalGross: sumGross,
      vatRows: computedVatRows,
      topSuppliers: sortedSuppliers,
      dailySeries: series,
    };
  }, [state, range, selectedSupplier]);

  const maxDailyGross = useMemo(() => {
    let maxVal = 0;
    for (const d of dailySeries) {
      if (d.gross > maxVal) maxVal = d.gross;
    }
    return maxVal > 0 ? maxVal : 1;
  }, [dailySeries]);

  const handleExportVatExcel = () => {
    const headers = [
      "ΣΥΝΤΕΛΕΣΤΗΣ Φ.Π.Α. (%)",
      "ΧΩΡΙΣ Φ.Π.Α. (€)",
      "Φ.Π.Α. (€)",
      "ΜΕ Φ.Π.Α. (€)",
    ];
    const rows: (string | number)[][] = vatRows.map((r) => [
      `${r.vatRate}%`,
      r.net,
      r.vat,
      r.gross,
    ]);
    rows.push(["ΣΥΝΟΛΟ", totalNet, totalVat, totalGross]);

    const csv = buildGreekCsv(headers, rows);
    downloadCsv(`statistika_agoron_fpa_${range.from}_${range.to}.csv`, csv);
  };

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

      {/* Active Supplier Filter Pill */}
      {selectedSupplier && (
        <div className="flex items-center justify-between rounded-xl border border-teal-500/40 bg-teal-500/10 px-4 py-2.5 text-sm">
          <span className="font-medium text-teal-900 dark:text-teal-200">
            Φίλτρο προμηθευτή: <strong>{selectedSupplier}</strong>
          </span>
          <Btn variant="ghost" onClick={() => setSelectedSupplier(null)}>
            ✕ Καθαρισμός φίλτρου
          </Btn>
        </div>
      )}

      {/* Top Summary Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Left Card: Green — Μελλοντικές Δαπάνες Αγορών */}
        <div className="flex flex-col justify-between rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-500/12 via-card to-card p-5 shadow-xs">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                Μελλοντικές Δαπάνες Αγορών
              </span>
              <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                Εκκρεμείς Παραγγελίες
              </span>
            </div>

            <div className="mt-4 flex flex-col divide-y divide-border/70">
              {/* Top Section: Draft / Unexecuted Orders */}
              <div className="flex items-center justify-between pb-3.5">
                <div>
                  <div className="text-sm font-semibold text-foreground">
                    Μη εκτελεσμένες παραγγελίες (Πρόχειρα)
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {draftSummary.count}{" "}
                    {draftSummary.count === 1 ? "παραγγελία" : "παραγγελίες"} σε αναμονή
                  </div>
                </div>
                <div className="text-2xl font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300">
                  {formatMoney(draftSummary.total)}
                </div>
              </div>

              {/* Bottom Section: Executed Pending Delivery */}
              <div className="flex items-center justify-between pt-3.5">
                <div>
                  <div className="text-sm font-semibold text-foreground">
                    Εκτελεσμένες παραγγελίες προς παραλαβή
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {executedSummary.count}{" "}
                    {executedSummary.count === 1 ? "παραγγελία" : "παραγγελίες"} σε εξέλιξη
                  </div>
                </div>
                <div className="text-2xl font-extrabold tabular-nums text-foreground">
                  {formatMoney(executedSummary.total)}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 border-t border-border/60 pt-2.5 text-xs text-muted-foreground">
            Συνολική εκτιμώμενη δέσμευση:{" "}
            <strong className="text-foreground">
              {formatMoney(round2(draftSummary.total + executedSummary.total))}
            </strong>
          </div>
        </div>

        {/* Right Card: Teal — Συνολικές Δαπάνες | [Count] Συναλλαγές */}
        <div className="flex flex-col justify-between rounded-2xl border border-teal-500/35 bg-gradient-to-br from-teal-500/15 via-card to-card p-5 shadow-xs">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                Συνολικές Δαπάνες | {completedCount}{" "}
                {completedCount === 1 ? "Συναλλαγή" : "Συναλλαγές"}
              </span>
              <span className="rounded-full bg-teal-500/15 px-2.5 py-0.5 text-xs font-semibold text-teal-700 dark:text-teal-300">
                Ολοκληρωμένα Παραστατικά
              </span>
            </div>

            <div className="mt-3 flex items-baseline justify-between gap-2">
              <div>
                <div className="text-xs text-muted-foreground">Με Φ.Π.Α. (Σύνολο)</div>
                <div className="text-3xl font-extrabold tabular-nums text-teal-700 dark:text-teal-300">
                  {formatMoney(totalGross)}
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-border/70 bg-background/60 p-3">
              <div>
                <div className="text-xs text-muted-foreground">Χωρίς Φ.Π.Α. (Καθαρή)</div>
                <div className="mt-0.5 text-base font-bold tabular-nums text-foreground">
                  {formatMoney(totalNet)}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Φ.Π.Α. Αγορών</div>
                <div className="mt-0.5 text-base font-bold tabular-nums text-foreground">
                  {formatMoney(totalVat)}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-end border-t border-border/60 pt-3">
            <button
              type="button"
              onClick={() => setVatModalOpen(true)}
              className="text-xs font-bold tracking-wide text-teal-700 transition-colors hover:text-teal-600 dark:text-teal-300 dark:hover:text-teal-200"
            >
              ΛΕΠΤΟΜΕΡΕΙΕΣ Φ.Π.Α. ΑΓΟΡΩΝ ➔
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Section: Top Suppliers & Daily Purchases Bar Chart */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left Panel: Κορυφαίοι Προμηθευτές */}
        <div className="flex flex-col rounded-2xl border border-border bg-card p-5 shadow-xs lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-base font-bold text-foreground">Κορυφαίοι Προμηθευτές</h3>
            <span className="text-xs text-muted-foreground">
              {topSuppliers.length} προμηθευτές
            </span>
          </div>

          {topSuppliers.length === 0 ? (
            <div className="flex flex-1 items-center justify-center py-10 text-center text-sm text-muted-foreground">
              Δεν υπάρχουν καταχωρημένα παραστατικά αγορών στο επιλεγμένο διάστημα.
            </div>
          ) : (
            <div className="flex flex-col divide-y divide-border">
              {topSuppliers.map((sup, idx) => {
                const isSelected =
                  selectedSupplier !== null &&
                  normalizeText(selectedSupplier) === normalizeText(sup.supplier);
                const sharePct =
                  totalGross > 0 && !selectedSupplier
                    ? Math.min(100, Math.round((sup.grossTotal / totalGross) * 100))
                    : 0;

                return (
                  <button
                    key={sup.supplier}
                    type="button"
                    onClick={() =>
                      setSelectedSupplier((prev) =>
                        prev && normalizeText(prev) === normalizeText(sup.supplier)
                          ? null
                          : sup.supplier
                      )
                    }
                    className={`flex flex-col gap-1.5 py-3 text-left transition-colors hover:bg-muted/30 px-2 rounded-lg ${
                      isSelected ? "bg-teal-500/10 ring-1 ring-teal-500/40" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold text-muted-foreground">
                          {idx + 1}
                        </span>
                        <span className="truncate font-semibold text-foreground">
                          {sup.supplier}
                        </span>
                      </div>
                      <span className="shrink-0 font-bold tabular-nums text-foreground">
                        {formatMoney(sup.grossTotal)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between pl-8 text-xs text-muted-foreground">
                      <span>
                        {sup.docsCount}{" "}
                        {sup.docsCount === 1 ? "παραστατικό" : "παραστατικά"} (Καθαρή:{" "}
                        {formatMoney(sup.netTotal)})
                      </span>
                      {!selectedSupplier && <span>{sharePct}%</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Panel: Ραβδόγραμμα Δαπανών Αγορών */}
        <div className="flex flex-col justify-between rounded-2xl border border-border bg-card p-5 shadow-xs lg:col-span-7">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-foreground">
                Ραβδόγραμμα Δαπανών Αγορών
              </h3>

              {/* Color Legend */}
              <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
                <span className="flex items-center gap-1.5 text-foreground">
                  <span className="inline-block h-3 w-3 rounded-xs bg-blue-500" />
                  Χωρίς Φ.Π.Α.
                </span>
                <span className="flex items-center gap-1.5 text-foreground">
                  <span className="inline-block h-3 w-3 rounded-xs bg-rose-500" />
                  Φ.Π.Α.
                </span>
                <span className="flex items-center gap-1.5 text-foreground">
                  <span className="inline-block h-3 w-3 rounded-xs bg-amber-500" />
                  Με Φ.Π.Α. (Σύνολο)
                </span>
              </div>
            </div>

            <p className="mt-1 text-xs text-muted-foreground">
              Ημερήσια κατανομή καθαρής αξίας, Φ.Π.Α. και συνολικού κόστους αγορών
            </p>
          </div>

          <div className="mt-5 overflow-x-auto pb-2">
            {dailySeries.length === 0 || totalGross <= 0 ? (
              <div className="flex h-52 items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted-foreground">
                Δεν υπάρχουν δεδομένα δαπανών για εμφάνιση στο γράφημα.
              </div>
            ) : (
              <div className="flex h-56 min-w-[420px] items-end gap-2 border-b border-border px-2 pt-6">
                {dailySeries.map((day) => {
                  const totalHeightPct = Math.max(
                    day.gross > 0 ? 6 : 0,
                    Math.round((day.gross / maxDailyGross) * 100)
                  );
                  const netSharePct =
                    day.gross > 0 ? Math.round((day.net / day.gross) * 100) : 0;
                  const vatSharePct = day.gross > 0 ? Math.max(0, 100 - netSharePct) : 0;

                  return (
                    <div
                      key={day.dateKey}
                      className="group relative flex h-full flex-1 flex-col items-center justify-end"
                    >
                      {/* Hover / Tap Tooltip */}
                      {day.gross > 0 && (
                        <div className="pointer-events-none absolute -top-2 z-10 hidden whitespace-nowrap rounded-lg border border-border bg-popover px-2.5 py-1.5 text-[11px] shadow-md group-hover:block">
                          <div className="font-bold text-amber-600 dark:text-amber-400">
                            Σύνολο: {formatMoney(day.gross)}
                          </div>
                          <div className="text-blue-600 dark:text-blue-400">
                            Καθαρή: {formatMoney(day.net)}
                          </div>
                          <div className="text-rose-600 dark:text-rose-400">
                            Φ.Π.Α.: {formatMoney(day.vat)}
                          </div>
                        </div>
                      )}

                      {/* Amber total indicator cap + Stacked Bar (VAT top in Red, Net bottom in Blue) */}
                      <div
                        style={{ height: `${totalHeightPct}%` }}
                        className="flex w-full max-w-[34px] flex-col overflow-hidden rounded-t-md border-t-2 border-amber-500 transition-all"
                      >
                        {day.gross > 0 && (
                          <>
                            <div
                              style={{ height: `${vatSharePct}%` }}
                              className="w-full bg-rose-500"
                            />
                            <div
                              style={{ height: `${netSharePct}%` }}
                              className="w-full bg-blue-500"
                            />
                          </>
                        )}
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
      </div>

      {/* Modal: Λεπτομέρειες Φ.Π.Α. Αγορών */}
      {vatModalOpen && (
        <Modal
          title="Λεπτομέρειες Φ.Π.Α. Αγορών"
          onClose={() => setVatModalOpen(false)}
          wide
        >
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                Διάστημα: <strong>{range.from}</strong> έως <strong>{range.to}</strong>
                {selectedSupplier ? ` • Προμηθευτής: ${selectedSupplier}` : ""}
              </span>
              <Btn variant="outline" onClick={handleExportVatExcel}>
                ΕΞΑΓΩΓΗ ΣΕ EXCEL
              </Btn>
            </div>

            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/50 text-xs font-semibold uppercase text-muted-foreground">
                    <th className="px-4 py-3">Συντελεστής Φ.Π.Α.</th>
                    <th className="px-4 py-3 text-right">Χωρίς Φ.Π.Α. (€)</th>
                    <th className="px-4 py-3 text-right">Φ.Π.Α. (€)</th>
                    <th className="px-4 py-3 text-right">Με Φ.Π.Α. (€)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {vatRows.map((row) => (
                    <tr key={row.vatRate} className="hover:bg-muted/20">
                      <td className="px-4 py-3 font-semibold text-foreground">
                        {row.vatRate}%
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-foreground">
                        {formatMoney(row.net)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-foreground">
                        {formatMoney(row.vat)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">
                        {formatMoney(row.gross)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-muted/40 font-bold">
                    <td className="px-4 py-3 text-foreground">ΣΥΝΟΛΟ</td>
                    <td className="px-4 py-3 text-right tabular-nums text-foreground">
                      {formatMoney(totalNet)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-foreground">
                      {formatMoney(totalVat)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-teal-700 dark:text-teal-300">
                      {formatMoney(totalGross)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="flex justify-end">
              <Btn variant="ghost" onClick={() => setVatModalOpen(false)}>
                Κλείσιμο
              </Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

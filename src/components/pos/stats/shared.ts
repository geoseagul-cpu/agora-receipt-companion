import type { PosState } from "@/lib/pos/types";
import { vatOfCategory } from "@/lib/pos/supply";
import { round2 } from "@/lib/pos/logic";

export type StatsPeriod = "day" | "week" | "month" | "custom";

export interface DateRange {
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD
  daysCount: number;
}

export interface VatBreakdownRow {
  vatRate: number;
  grossTurnover: number;
  netTurnover: number;
  vatAmount: number;
  costGross: number;
  costNet: number;
  profitGross: number;
  profitNet: number;
  dailyAverageGross: number;
}

export interface SalesTotals {
  grossTurnover: number;
  netTurnover: number;
  vatAmount: number;
  costGross: number;
  costNet: number;
  profitGross: number;
  profitNet: number;
  profitMarginPercent: number;
  dailyAverageGross: number;
  dailyAverageVat: number;
  transactionsCount: number;
  itemsCount: number;
  avgTransactionsPerDay: number;
  avgBasketValue: number;
  avgItemsPerTransaction: number;
  vatRows: VatBreakdownRow[];
}

export interface TopProductRow {
  id: string;
  name: string;
  category: string;
  qty: number;
  grossTurnover: number;
  profitGross: number;
}

export interface CategoryStatsRow {
  category: string;
  vatRate: number;
  costGross: number;
  qty: number;
  grossTurnover: number;
  profitNet: number;
  profitGross: number;
  profitPercent: number;
}

export interface HourlyBucket {
  hour: number;
  label: string;
  grossTurnover: number;
  transactionsCount: number;
}

export interface FiveMinuteBucket {
  minuteStart: number; // 0, 5, 10 ... 55
  label: string; // e.g. "14:05"
  shortLabel: string; // e.g. ":05"
  grossTurnover: number;
  transactionsCount: number;
}

export function toLocalDateKey(dateInput: Date | string): string {
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getPeriodRange(
  period: StatsPeriod,
  customFrom: string,
  customTo: string,
): DateRange {
  const now = new Date();
  const todayStr = toLocalDateKey(now);

  if (period === "day") {
    return { from: todayStr, to: todayStr, daysCount: 1 };
  }

  if (period === "week") {
    const dayOfWeek = now.getDay(); // 0 = Sun, 1 = Mon
    const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const monday = new Date(now);
    monday.setDate(now.getDate() - diffToMonday);
    const fromStr = toLocalDateKey(monday);
    return {
      from: fromStr,
      to: todayStr,
      daysCount: countDaysInclusive(fromStr, todayStr),
    };
  }

  if (period === "month") {
    const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const fromStr = toLocalDateKey(firstOfMonth);
    return {
      from: fromStr,
      to: todayStr,
      daysCount: countDaysInclusive(fromStr, todayStr),
    };
  }

  const safeFrom = customFrom || todayStr;
  const safeTo = customTo && customTo >= safeFrom ? customTo : safeFrom;
  return {
    from: safeFrom,
    to: safeTo,
    daysCount: countDaysInclusive(safeFrom, safeTo),
  };
}

export function countDaysInclusive(fromYmd: string, toYmd: string): number {
  const start = new Date(`${fromYmd}T00:00:00Z`);
  const end = new Date(`${toYmd}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 1;
  const diffMs = end.getTime() - start.getTime();
  const days = Math.floor(diffMs / 86_400_000) + 1;
  return Math.max(1, days);
}

export function formatGreekDecimal(value: number): string {
  return round2(value).toFixed(2).replace(".", ",");
}

export function buildGreekCsv(headers: string[], rows: (string | number)[][]): string {
  const escapeCell = (val: string | number): string => {
    const str = typeof val === "number" ? formatGreekDecimal(val) : String(val ?? "");
    return `"${str.replace(/"/g, '""')}"`;
  };

  return (
    "\uFEFF" +
    [headers.map(escapeCell).join(";"), ...rows.map((r) => r.map(escapeCell).join(";"))].join(
      "\r\n",
    )
  );
}

type ReceiptLike = PosState["receipts"][number];

function isValidSaleReceipt(r: ReceiptLike): boolean {
  return !r.voidedAt && r.kind !== "waste";
}

export function computeSalesAnalytics(
  state: PosState,
  range: DateRange,
  shiftIdFilter?: string | null,
): {
  totals: SalesTotals;
  topProducts: TopProductRow[];
  categories: CategoryStatsRow[];
  hourly: HourlyBucket[];
} {
  const productById = new Map(state.products.map((p) => [p.id, p]));
  const categoryById = new Map(state.categories.map((c) => [c.id, c.name]));
  const vatRates = [
    ...new Set([24, 13, 6, 0, ...state.categories.map((c) => vatOfCategory(c.name))]),
  ];
  const vatAcc = new Map<
    number,
    { gross: number; net: number; vat: number; costGross: number; costNet: number }
  >();
  for (const rate of vatRates) {
    vatAcc.set(rate, { gross: 0, net: 0, vat: 0, costGross: 0, costNet: 0 });
  }

  const productStatsMap = new Map<string, TopProductRow>();
  const categoryStatsMap = new Map<
    string,
    {
      category: string;
      vatRate: number;
      costGross: number;
      qty: number;
      grossTurnover: number;
      netTurnover: number;
      costNet: number;
    }
  >();

  const hourly: HourlyBucket[] = Array.from({ length: 24 }, (_, h) => ({
    hour: h,
    label: `${String(h).padStart(2, "0")}:00`,
    grossTurnover: 0,
    transactionsCount: 0,
  }));

  let transactionsCount = 0;
  let itemsCount = 0;

  for (const receipt of state.receipts) {
    if (!isValidSaleReceipt(receipt)) continue;

    if (shiftIdFilter) {
      const report = state.zReports?.find((r) => r.id === shiftIdFilter);
      if (!report || receipt.closedAt !== report.closedAt) continue;
    }
    const createdAt = receipt.createdAt;
    if (Number.isNaN(new Date(createdAt).getTime())) continue;
    const dayKey = toLocalDateKey(createdAt);
    if (dayKey < range.from || dayKey > range.to) continue;

    transactionsCount += 1;

    const dt = new Date(createdAt);
    const hourIdx = Number.isNaN(dt.getTime()) ? 0 : dt.getHours();
    const bucket = hourly[hourIdx];
    if (bucket) {
      bucket.transactionsCount += 1;
    }

    let receiptGrossSum = 0;
    for (const line of receipt.lines) {
      const qty = line.refund ? -line.qty : line.qty;
      const prodId = line.productId;
      const catalogProd = productById.get(prodId);
      const name = line.name || catalogProd?.name || "Προϊόν";
      const category = categoryById.get(catalogProd?.categoryId ?? "") ?? "Χωρίς Κατηγορία";
      const vatRate = vatOfCategory(category);
      const lineGross = round2(line.price * qty);
      // Stored average purchase costs are VAT-exclusive, as in procurement.
      const lineCostNet = round2((catalogProd?.cost ?? 0) * qty);
      const divisor = 1 + vatRate / 100;
      const lineCostGross = round2(lineCostNet * divisor);
      const lineNet = round2(lineGross / divisor);
      const lineVat = round2(lineGross - lineNet);

      itemsCount += qty;
      receiptGrossSum = round2(receiptGrossSum + lineGross);

      const vatEntry = vatAcc.get(vatRate);
      if (vatEntry) {
        vatEntry.gross = round2(vatEntry.gross + lineGross);
        vatEntry.net = round2(vatEntry.net + lineNet);
        vatEntry.vat = round2(vatEntry.vat + lineVat);
        vatEntry.costGross = round2(vatEntry.costGross + lineCostGross);
        vatEntry.costNet = round2(vatEntry.costNet + lineCostNet);
      }

      const pKey = prodId || name;
      const existingProd = productStatsMap.get(pKey);
      const lineProfitGross = round2(lineGross - lineCostGross);
      if (existingProd) {
        existingProd.qty = round2(existingProd.qty + qty);
        existingProd.grossTurnover = round2(existingProd.grossTurnover + lineGross);
        existingProd.profitGross = round2(existingProd.profitGross + lineProfitGross);
      } else {
        productStatsMap.set(pKey, {
          id: pKey,
          name,
          category,
          qty,
          grossTurnover: lineGross,
          profitGross: lineProfitGross,
        });
      }

      const catKey = `${category}__${vatRate}`;
      const existingCat = categoryStatsMap.get(catKey);
      if (existingCat) {
        existingCat.costGross = round2(existingCat.costGross + lineCostGross);
        existingCat.costNet = round2(existingCat.costNet + lineCostNet);
        existingCat.qty = round2(existingCat.qty + qty);
        existingCat.grossTurnover = round2(existingCat.grossTurnover + lineGross);
        existingCat.netTurnover = round2(existingCat.netTurnover + lineNet);
      } else {
        categoryStatsMap.set(catKey, {
          category,
          vatRate,
          costGross: lineCostGross,
          costNet: lineCostNet,
          qty,
          grossTurnover: lineGross,
          netTurnover: lineNet,
        });
      }
    }

    if (bucket) {
      bucket.grossTurnover = round2(bucket.grossTurnover + receiptGrossSum);
    }
  }

  let grossTurnover = 0;
  let netTurnover = 0;
  let vatAmount = 0;
  let costGross = 0;
  let costNet = 0;

  const vatRows: VatBreakdownRow[] = vatRates.map((rate) => {
    const entry = vatAcc.get(rate) ?? {
      gross: 0,
      net: 0,
      vat: 0,
      costGross: 0,
      costNet: 0,
    };
    grossTurnover = round2(grossTurnover + entry.gross);
    netTurnover = round2(netTurnover + entry.net);
    vatAmount = round2(vatAmount + entry.vat);
    costGross = round2(costGross + entry.costGross);
    costNet = round2(costNet + entry.costNet);

    return {
      vatRate: rate,
      grossTurnover: entry.gross,
      netTurnover: entry.net,
      vatAmount: entry.vat,
      costGross: entry.costGross,
      costNet: entry.costNet,
      profitGross: round2(entry.gross - entry.costGross),
      profitNet: round2(entry.net - entry.costNet),
      dailyAverageGross: round2(entry.gross / range.daysCount),
    };
  });

  const profitGross = round2(grossTurnover - costGross);
  const profitNet = round2(netTurnover - costNet);
  const profitMarginPercent = grossTurnover > 0 ? round2((profitGross / grossTurnover) * 100) : 0;

  const topProducts = Array.from(productStatsMap.values()).sort(
    (a, b) => b.grossTurnover - a.grossTurnover,
  );

  const categories: CategoryStatsRow[] = Array.from(categoryStatsMap.values())
    .map((c) => {
      const pGross = round2(c.grossTurnover - c.costGross);
      const pNet = round2(c.netTurnover - c.costNet);
      const pPct = c.grossTurnover > 0 ? round2((pGross / c.grossTurnover) * 100) : 0;
      return {
        category: c.category,
        vatRate: c.vatRate,
        costGross: c.costGross,
        qty: c.qty,
        grossTurnover: c.grossTurnover,
        profitNet: pNet,
        profitGross: pGross,
        profitPercent: pPct,
      };
    })
    .sort((a, b) => b.grossTurnover - a.grossTurnover);

  return {
    totals: {
      grossTurnover,
      netTurnover,
      vatAmount,
      costGross,
      costNet,
      profitGross,
      profitNet,
      profitMarginPercent,
      dailyAverageGross: round2(grossTurnover / range.daysCount),
      dailyAverageVat: round2(vatAmount / range.daysCount),
      transactionsCount,
      itemsCount,
      avgTransactionsPerDay: round2(transactionsCount / range.daysCount),
      avgBasketValue: transactionsCount > 0 ? round2(grossTurnover / transactionsCount) : 0,
      avgItemsPerTransaction: transactionsCount > 0 ? round2(itemsCount / transactionsCount) : 0,
      vatRows,
    },
    topProducts,
    categories,
    hourly,
  };
}

/**
 * Splits one hour of the sales chart into twelve 5-minute buckets.
 *
 * It uses the same rules as the hourly chart in computeSalesAnalytics: cancelled
 * and waste receipts are skipped, the shift filter compares closedAt with the
 * selected Z report, dates are compared by local calendar day, and refund lines
 * are subtracted. When the range covers several days, the same hour of every
 * day is added together, exactly like the hourly chart does.
 */
export function computeFiveMinuteBreakdown(
  state: PosState,
  range: DateRange,
  hour: number,
  shiftIdFilter?: string | null,
): FiveMinuteBucket[] {
  const hourLabel = String(hour).padStart(2, "0");
  const buckets: FiveMinuteBucket[] = Array.from({ length: 12 }, (_, slot) => {
    const minuteStart = slot * 5;
    const minuteLabel = String(minuteStart).padStart(2, "0");
    return {
      minuteStart,
      label: `${hourLabel}:${minuteLabel}`,
      shortLabel: `:${minuteLabel}`,
      grossTurnover: 0,
      transactionsCount: 0,
    };
  });

  const shiftReport = shiftIdFilter
    ? state.zReports?.find((r) => r.id === shiftIdFilter)
    : undefined;

  for (const receipt of state.receipts) {
    if (!isValidSaleReceipt(receipt)) continue;

    if (shiftIdFilter) {
      if (!shiftReport || receipt.closedAt !== shiftReport.closedAt) continue;
    }

    const dt = new Date(receipt.createdAt);
    if (Number.isNaN(dt.getTime())) continue;

    const dayKey = toLocalDateKey(dt);
    if (dayKey < range.from || dayKey > range.to) continue;

    if (dt.getHours() !== hour) continue;

    const slotIdx = Math.min(11, Math.floor(dt.getMinutes() / 5));
    const bucket = buckets[slotIdx];
    if (!bucket) continue;

    let receiptGrossSum = 0;
    for (const line of receipt.lines) {
      const qty = line.refund ? -line.qty : line.qty;
      receiptGrossSum = round2(receiptGrossSum + round2(line.price * qty));
    }

    bucket.grossTurnover = round2(bucket.grossTurnover + receiptGrossSum);
    bucket.transactionsCount += 1;
  }

  return buckets;
}

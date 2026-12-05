import type { PosState } from "@/lib/pos/store";
import { round2 } from "@/lib/pos/logic";

export type StatsPeriod = "day" | "week" | "month" | "custom";

export interface DateRange {
  from: string; // YYYY-MM-DD
  to: string;   // YYYY-MM-DD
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
  customTo: string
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
  const start = new Date(`${fromYmd}T00:00:00`);
  const end = new Date(`${toYmd}T00:00:00`);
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
      "\r\n"
    )
  );
}

type ReceiptLike = PosState["receipts"][number];

function isValidSaleReceipt(r: ReceiptLike): boolean {
  const rec = r as unknown as Record<string, unknown>;
  if (Boolean(rec["voided"])) return false;
  if (Boolean(rec["isWaste"]) || rec["kind"] === "waste" || rec["type"] === "waste") {
    return false;
  }
  return true;
}

export function computeSalesAnalytics(
  state: PosState,
  range: DateRange,
  shiftIdFilter?: string | null
): {
  totals: SalesTotals;
  topProducts: TopProductRow[];
  categories: CategoryStatsRow[];
  hourly: HourlyBucket[];
} {
  const productById = new Map<string, Record<string, unknown>>();
  for (const prod of state.products) {
    const pRec = prod as unknown as Record<string, unknown>;
    const id = typeof pRec["id"] === "string" ? (pRec["id"] as string) : "";
    if (id) productById.set(id, pRec);
  }

  const vatRates = [24, 13, 6, 0];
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

    const rRec = receipt as unknown as Record<string, unknown>;
    if (shiftIdFilter) {
      const rShift = typeof rRec["shiftId"] === "string" ? (rRec["shiftId"] as string) : "";
      if (rShift !== shiftIdFilter) continue;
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

    transactionsCount += 1;

    const dt = new Date(createdAt);
    const hourIdx = Number.isNaN(dt.getTime()) ? 0 : dt.getHours();
    const bucket = hourly[hourIdx];
    if (bucket) {
      bucket.transactionsCount += 1;
    }

    const rawLines = Array.isArray(rRec["lines"])
      ? (rRec["lines"] as Record<string, unknown>[])
      : Array.isArray(rRec["items"])
        ? (rRec["items"] as Record<string, unknown>[])
        : [];

    let receiptGrossSum = 0;

    for (const line of rawLines) {
      const qty = Number(line["qty"] ?? line["quantity"] ?? 1) || 0;
      if (qty <= 0) continue;

      const prodId =
        typeof line["productId"] === "string"
          ? (line["productId"] as string)
          : typeof line["id"] === "string"
            ? (line["id"] as string)
            : "";

      const catalogProd = prodId ? productById.get(prodId) : undefined;

      const name =
        typeof line["name"] === "string" && (line["name"] as string).trim()
          ? (line["name"] as string)
          : typeof catalogProd?.["name"] === "string"
            ? (catalogProd["name"] as string)
            : "Προϊόν";

      const category =
        typeof line["category"] === "string" && (line["category"] as string).trim()
          ? (line["category"] as string)
          : typeof catalogProd?.["category"] === "string" &&
              (catalogProd["category"] as string).trim()
            ? (catalogProd["category"] as string)
            : "Χωρίς Κατηγορία";

      const rawVat = Number(line["vat"] ?? line["vatRate"] ?? catalogProd?.["vat"] ?? 24);
      const vatRate = vatRates.includes(rawVat) ? rawVat : 24;

      const unitPrice = Number(line["price"] ?? line["unitPrice"] ?? catalogProd?.["price"] ?? 0);
      const lineGross =
        typeof line["total"] === "number"
          ? (line["total"] as number)
          : round2(unitPrice * qty);

      const unitCost = Number(
        line["cost"] ??
          line["costPrice"] ??
          catalogProd?.["cost"] ??
          catalogProd?.["costPrice"] ??
          0
      );
      const lineCostGross = round2(unitCost * qty);

      const divisor = 1 + vatRate / 100;
      const lineNet = round2(lineGross / divisor);
      const lineVat = round2(lineGross - lineNet);
      const lineCostNet = round2(lineCostGross / divisor);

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

    if (rawLines.length === 0) {
      const rTotal = Number(rRec["total"] ?? 0) || 0;
      receiptGrossSum = round2(rTotal);
      const vatEntry = vatAcc.get(24);
      if (vatEntry && rTotal > 0) {
        const net = round2(rTotal / 1.24);
        vatEntry.gross = round2(vatEntry.gross + rTotal);
        vatEntry.net = round2(vatEntry.net + net);
        vatEntry.vat = round2(vatEntry.vat + (rTotal - net));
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
  const profitMarginPercent =
    grossTurnover > 0 ? round2((profitGross / grossTurnover) * 100) : 0;

  const topProducts = Array.from(productStatsMap.values()).sort(
    (a, b) => b.grossTurnover - a.grossTurnover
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
      avgItemsPerTransaction:
        transactionsCount > 0 ? round2(itemsCount / transactionsCount) : 0,
      vatRows,
    },
    topProducts,
    categories,
    hourly,
  };
}

import { describe, expect, it } from "vitest";
import type { PosState, Receipt } from "@/lib/pos/types";
import {
  computeSalesAnalytics,
  computeFiveMinuteBreakdown,
  countDaysInclusive,
  buildGreekCsv,
} from "./shared";

const range = { from: "2026-03-28", to: "2026-03-30", daysCount: 3 };
const receipt: Receipt = {
  id: "r1",
  number: 1,
  createdAt: "2026-03-28T12:00:00+02:00",
  payment: "cash",
  lines: [{ productId: "p1", name: "Προϊόν", qty: 2, price: 11.3 }],
  total: 22.6,
};
function state(receipts: Receipt[] = [receipt]): PosState {
  return {
    products: [
      {
        id: "p1",
        name: "Προϊόν",
        barcode: "1",
        price: 11.3,
        cost: 6,
        categoryId: "c1",
        color: "red",
      },
    ],
    categories: [{ id: "c1", name: "ΤΡΟΦΙΜΑ 13,0 %" }],
    customers: [],
    cart: [],
    parked: [],
    receipts,
    closures: [],
    movements: [],
    parties: [],
    deliveries: [],
    zReports: [],
    stockTakes: [],
    suppliers: [],
    orders: [],
    supplyDocs: [],
    quickGroups: [],
    nextNumber: 2,
  };
}
describe("sales analytics", () => {
  it("resolves category VAT and treats purchase cost as net", () => {
    const result = computeSalesAnalytics(state(), range);
    expect(result.totals.grossTurnover).toBe(22.6);
    expect(result.totals.netTurnover).toBe(20);
    expect(result.totals.vatAmount).toBe(2.6);
    expect(result.totals.costNet).toBe(12);
    expect(result.totals.costGross).toBe(13.56);
    expect(result.totals.profitNet).toBe(8);
    expect(result.totals.profitGross).toBe(9.04);
    expect(result.categories[0]?.category).toBe("ΤΡΟΦΙΜΑ 13,0 %");
  });
  it("excludes cancelled receipts", () => {
    const result = computeSalesAnalytics(
      state([{ ...receipt, voidedAt: "2026-03-28T13:00:00Z" }]),
      range,
    );
    expect(result.totals.grossTurnover).toBe(0);
    expect(result.totals.transactionsCount).toBe(0);
  });
  it("excludes waste", () => {
    expect(
      computeSalesAnalytics(state([{ ...receipt, kind: "waste" }]), range).totals.transactionsCount,
    ).toBe(0);
  });
  it("subtracts returned goods and their cost", () => {
    const result = computeSalesAnalytics(
      state([
        receipt,
        {
          ...receipt,
          id: "refund",
          total: -11.3,
          lines: [{ productId: "p1", name: "Προϊόν", qty: 1, price: 11.3, refund: true }],
        },
      ]),
      range,
    );
    expect(result.totals.grossTurnover).toBe(11.3);
    expect(result.totals.costNet).toBe(6);
    expect(result.totals.itemsCount).toBe(1);
  });
  it("filters receipt dates", () => {
    expect(
      computeSalesAnalytics(state(), { from: "2026-03-29", to: "2026-03-30", daysCount: 2 }).totals
        .grossTurnover,
    ).toBe(0);
  });
  it("counts calendar days across daylight saving", () => {
    expect(countDaysInclusive("2026-03-28", "2026-03-30")).toBe(3);
  });
  it("retains VAT rates from existing categories", () => {
    const s = state();
    s.categories = [{ id: "c1", name: "ΠΑΛΙΑ 9,0 %" }];
    expect(
      computeSalesAnalytics(s, range).totals.vatRows.find((r) => r.vatRate === 9)?.grossTurnover,
    ).toBe(22.6);
  });
  it("exports Greek Excel decimal values and escaped fields", () => {
    expect(buildGreekCsv(["Ποσό", "Όνομα"], [[22.6, 'A"B']])).toBe(
      '\uFEFF"Ποσό";"Όνομα"\r\n"22,60";"A""B"',
    );
  });
});

describe("five minute breakdown", () => {
  const oneDay = { from: "2026-03-28", to: "2026-03-28", daysCount: 1 };

  // Times without a timezone suffix are read as local time, which is also how
  // the hourly chart reads them, so these tests do not depend on the machine's timezone.
  function sale(id: string, time: string, price: number, extra: Partial<Receipt> = {}): Receipt {
    return {
      ...receipt,
      id,
      createdAt: `2026-03-28T${time}`,
      lines: [{ productId: "p1", name: "Προϊόν", qty: 1, price }],
      total: price,
      ...extra,
    };
  }

  it("returns exactly 12 buckets with labels for the requested hour", () => {
    const buckets = computeFiveMinuteBreakdown(state([]), oneDay, 14);
    expect(buckets).toHaveLength(12);
    expect(buckets.map((b) => b.minuteStart)).toEqual([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]);
    expect(buckets[0]?.label).toBe("14:00");
    expect(buckets[1]?.label).toBe("14:05");
    expect(buckets[11]?.label).toBe("14:55");
    expect(buckets[0]?.shortLabel).toBe(":00");
    expect(buckets[1]?.shortLabel).toBe(":05");
    expect(buckets[11]?.shortLabel).toBe(":55");
    expect(buckets.every((b) => b.grossTurnover === 0 && b.transactionsCount === 0)).toBe(true);
  });

  it("pads single-digit hours in the labels", () => {
    const buckets = computeFiveMinuteBreakdown(state([]), oneDay, 7);
    expect(buckets[0]?.label).toBe("07:00");
    expect(buckets[2]?.label).toBe("07:10");
  });

  it("assigns receipts to the right 5-minute interval and ignores other hours", () => {
    const receipts = [
      sale("a", "14:00:00", 10),
      sale("b", "14:04:59", 20),
      sale("c", "14:05:00", 30),
      sale("d", "14:59:59", 40),
      sale("before", "13:59:59", 50),
      sale("after", "15:00:00", 60),
    ];
    const buckets = computeFiveMinuteBreakdown(state(receipts), oneDay, 14);
    expect(buckets[0]?.grossTurnover).toBe(30);
    expect(buckets[0]?.transactionsCount).toBe(2);
    expect(buckets[1]?.grossTurnover).toBe(30);
    expect(buckets[1]?.transactionsCount).toBe(1);
    expect(buckets[11]?.grossTurnover).toBe(40);
    expect(buckets[11]?.transactionsCount).toBe(1);
    const others = buckets.filter((_, i) => i !== 0 && i !== 1 && i !== 11);
    expect(others.every((b) => b.grossTurnover === 0 && b.transactionsCount === 0)).toBe(true);
    const total = buckets.reduce((sum, b) => sum + b.grossTurnover, 0);
    expect(total).toBe(100);
  });

  it("adds up several lines and several receipts in the same interval", () => {
    const first = sale("m1", "10:12:00", 0, {
      lines: [
        { productId: "p1", name: "Προϊόν", qty: 2, price: 11.3 },
        { productId: "p1", name: "Προϊόν", qty: 1, price: 5 },
      ],
    });
    const second = sale("m2", "10:14:30", 10);
    const buckets = computeFiveMinuteBreakdown(state([first, second]), oneDay, 10);
    expect(buckets[2]?.grossTurnover).toBe(37.6);
    expect(buckets[2]?.transactionsCount).toBe(2);
  });

  it("subtracts returned goods", () => {
    const sold = sale("s", "14:20:00", 22.6);
    const refunded = sale("rf", "14:22:00", 11.3, {
      lines: [{ productId: "p1", name: "Προϊόν", qty: 1, price: 11.3, refund: true }],
    });
    const buckets = computeFiveMinuteBreakdown(state([sold, refunded]), oneDay, 14);
    expect(buckets[4]?.grossTurnover).toBe(11.3);
    expect(buckets[4]?.transactionsCount).toBe(2);
  });

  it("excludes cancelled receipts, waste and other days", () => {
    const receipts = [
      sale("void", "14:10:00", 10, { voidedAt: "2026-03-28T15:00:00" }),
      sale("waste", "14:10:00", 10, { kind: "waste" }),
      { ...sale("other", "14:10:00", 10), createdAt: "2026-03-29T14:10:00" },
    ];
    const buckets = computeFiveMinuteBreakdown(state(receipts), oneDay, 14);
    expect(buckets.every((b) => b.grossTurnover === 0 && b.transactionsCount === 0)).toBe(true);
  });

  it("adds the same hour of every day in a multi-day range", () => {
    const receipts = [
      sale("d1", "14:05:00", 10),
      { ...sale("d2", "14:07:00", 15), createdAt: "2026-03-29T14:07:00" },
    ];
    const buckets = computeFiveMinuteBreakdown(state(receipts), range, 14);
    expect(buckets[1]?.grossTurnover).toBe(25);
    expect(buckets[1]?.transactionsCount).toBe(2);
  });

  it("keeps only the receipts of the selected shift", () => {
    const closedAt = "2026-03-28T20:00:00";
    const s = state([
      sale("in", "14:10:00", 10, { closedAt }),
      sale("out", "14:10:00", 99, { closedAt: "2026-03-27T20:00:00" }),
      sale("open", "14:10:00", 77),
    ]);
    s.zReports = [{ id: "z1", closedAt } as unknown as PosState["zReports"][number]];
    const buckets = computeFiveMinuteBreakdown(s, oneDay, 14, "z1");
    expect(buckets[2]?.grossTurnover).toBe(10);
    expect(buckets[2]?.transactionsCount).toBe(1);
  });

  it("matches the hourly chart totals for the same hour", () => {
    const receipts = [
      sale("h1", "14:01:00", 12.5),
      sale("h2", "14:33:00", 7.3),
      sale("h3", "14:58:00", 3.2),
      sale("h4", "16:20:00", 40),
    ];
    const s = state(receipts);
    const hourBucket = computeSalesAnalytics(s, oneDay).hourly[14];
    const buckets = computeFiveMinuteBreakdown(s, oneDay, 14);
    const sum = Math.round(buckets.reduce((acc, b) => acc + b.grossTurnover, 0) * 100) / 100;
    const count = buckets.reduce((acc, b) => acc + b.transactionsCount, 0);
    expect(sum).toBe(hourBucket?.grossTurnover);
    expect(count).toBe(hourBucket?.transactionsCount);
  });
});

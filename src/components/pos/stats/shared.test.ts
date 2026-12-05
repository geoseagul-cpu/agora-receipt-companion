import { describe, expect, it } from "vitest";
import type { PosState, Receipt } from "@/lib/pos/types";
import { computeSalesAnalytics, countDaysInclusive, buildGreekCsv } from "./shared";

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

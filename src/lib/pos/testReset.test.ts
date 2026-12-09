import { describe, expect, it } from "vitest";
import {
  addToCart,
  completeSale,
  defaultQuickGroups,
  hasOpenShift,
  openShift,
} from "./logic";
import { blankSupplier } from "./supply";
import { resetTestTransactions } from "./testReset";
import type { PosState, Product } from "./types";

const cola: Product = {
  id: "p1",
  name: "Cola",
  barcode: "111",
  price: 1.5,
  stock: 7,
  categoryId: "c",
  color: "red",
};

/** A till that has been used for testing: something in every history field and a shift open. */
const used = (): PosState => ({
  products: [cola],
  categories: [{ id: "c", name: "ΑΝΑΨΥΚΤΙΚΑ 24,0 %" }],
  customers: [{ id: "k1", name: "Νίκος", phone: "", balance: 5 }],
  cart: [{ productId: "p1", name: "Cola", price: 1.5, qty: 1 }],
  parked: [{ id: "h1", createdAt: "2026-12-01T10:00:00.000Z", lines: [] }],
  receipts: [
    {
      id: "r1",
      number: 41,
      createdAt: "2026-12-01T10:00:00.000Z",
      lines: [],
      total: 3,
      payment: "cash",
    },
  ],
  closures: [
    {
      id: "cl1",
      closedAt: "2026-11-20T20:00:00.000Z",
      count: 1,
      total: 3,
      cash: 3,
      card: 0,
      credit: 0,
    },
  ],
  zReports: [
    {
      id: "z1",
      number: 2,
      shift: 2,
      closedAt: "2026-12-01T20:00:00.000Z",
      count: 1,
      total: 3,
      cash: 3,
      card: 0,
      credit: 0,
      waste: 0,
      wasteValue: 0,
      payments: 0,
      collections: 0,
      withdrawals: 0,
      deposits: 0,
      expectedCash: 3,
    },
  ],
  movements: [{ id: "m1", createdAt: "2026-12-01T11:00:00.000Z", kind: "deposit", amount: 20 }],
  parties: ["Καρέλιας"],
  deliveries: [{ id: "d1", createdAt: "2026-12-01T09:00:00.000Z", supplier: "Καρέλιας", paid: 0 }],
  stockTakes: [
    {
      id: "t1",
      startedAt: "2026-12-01T08:00:00.000Z",
      finishedAt: "2026-12-01T08:30:00.000Z",
      lines: [],
    },
  ],
  suppliers: [{ ...blankSupplier("Κύμα"), id: "s1" }],
  orders: [
    {
      id: "o1",
      createdAt: "2026-12-01T09:00:00.000Z",
      date: "2026-12-01",
      supplier: "Κύμα",
      status: "executed",
      lines: [],
      total: 0,
    },
  ],
  supplyDocs: [
    {
      id: "sd1",
      kind: "receipt",
      status: "done",
      createdAt: "2026-12-01T09:00:00.000Z",
      date: "2026-12-01",
      supplier: "Κύμα",
      docType: "invoice",
      docNumber: "Τ-1",
      lines: [],
      net: 0,
      lineDiscount: 0,
      discount: 0,
      vat: 0,
      total: 0,
    },
  ],
  nextNumber: 42,
  shift: {
    id: "sh1",
    number: 3,
    openedAt: "2026-12-01T07:00:00.000Z",
    operator: "Γιώργος",
    float: 50,
  },
  varianceLimit: 15,
  quickGroups: defaultQuickGroups().map((g, i) => (i === 0 ? { ...g, productIds: ["p1"] } : g)),
  catalogVersion: 3,
});

describe("resetTestTransactions", () => {
  it("wipes every part of the test history and starts the receipt counter again", () => {
    const next = resetTestTransactions(used());
    expect(next.cart).toEqual([]);
    expect(next.parked).toEqual([]);
    expect(next.receipts).toEqual([]);
    expect(next.closures).toEqual([]);
    expect(next.zReports).toEqual([]);
    expect(next.movements).toEqual([]);
    expect(next.deliveries).toEqual([]);
    expect(next.stockTakes).toEqual([]);
    expect(next.orders).toEqual([]);
    expect(next.supplyDocs).toEqual([]);
    expect(next.nextNumber).toBe(1);
  });

  it("leaves no shift open", () => {
    const next = resetTestTransactions(used());
    expect(next.shift).toBeUndefined();
    expect("shift" in next).toBe(false);
    expect(hasOpenShift(next)).toBe(false);
  });

  it("keeps products, categories, customers, suppliers, shortcuts and settings as they are", () => {
    const start = used();
    const next = resetTestTransactions(start);
    expect(next.products).toBe(start.products);
    expect(next.categories).toBe(start.categories);
    expect(next.customers).toBe(start.customers);
    expect(next.parties).toBe(start.parties);
    expect(next.suppliers).toBe(start.suppliers);
    expect(next.quickGroups).toBe(start.quickGroups);
    expect(next.catalogVersion).toBe(3);
    expect(next.varianceLimit).toBe(15);
  });

  it("does not change the state it was given", () => {
    const start = used();
    resetTestTransactions(start);
    expect(start.receipts).toHaveLength(1);
    expect(start.nextNumber).toBe(42);
    expect(start.shift?.operator).toBe("Γιώργος");
  });

  it("can be done twice with the same result", () => {
    const once = resetTestTransactions(used());
    expect(resetTestTransactions(once)).toEqual(once);
  });

  it("after the reset the first sale is receipt number 1", () => {
    let s = resetTestTransactions(used());
    s = openShift(s, { operator: "Γιώργος", float: 50 }, { id: "sh2", now: "2026-12-10T07:00:00.000Z" });
    s = { ...s, cart: addToCart(s.cart, cola) };
    s = completeSale(s, { payment: "cash" }, { id: "r-new", now: "2026-12-10T07:05:00.000Z" });
    expect(s.receipts).toHaveLength(1);
    expect(s.receipts[0]?.number).toBe(1);
  });
});

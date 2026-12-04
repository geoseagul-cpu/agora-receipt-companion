import { describe, expect, it } from "vitest";
import { defaultQuickGroups, movementTotals, openMovements, receiveDelivery } from "./logic";
import {
  docTotals,
  mergeLines,
  orderLinesFrom,
  orderTotals,
  ordersSummary,
  quickPaymentFor,
  saveOrder,
  saveSupplier,
  saveSupplyDoc,
  blankSupplier,
  supplierBalance,
  supplierLedger,
  supplyLineFor,
  vatOfCategory,
  voidSupplyDoc,
  type SupplyDocInput,
} from "./supply";
import type { PosState, Product, SupplyLine } from "./types";

const pack: Product = {
  id: "t1",
  name: "Marlboro Gold",
  barcode: "520",
  price: 4.6,
  stock: 5,
  cost: 4,
  categoryId: "cig",
  color: "red",
};
const gum: Product = {
  id: "g1",
  name: "Τσίχλα",
  barcode: "",
  price: 1.2,
  categoryId: "gum",
  color: "green",
};

const base = (): PosState => ({
  products: [pack, gum],
  categories: [
    { id: "cig", name: "ΤΣΙΓΑΡΑ 0,0 %" },
    { id: "gum", name: "ΤΣΙΧΛΕΣ - ΚΑΡΑΜΕΛΕΣ - ΖΕΛΕΔΑΚΙΑ 13,0 %" },
  ],
  customers: [],
  cart: [],
  parked: [],
  receipts: [],
  closures: [],
  zReports: [],
  movements: [],
  parties: [],
  deliveries: [],
  stockTakes: [],
  suppliers: [],
  orders: [],
  supplyDocs: [],
  nextNumber: 1,
  quickGroups: defaultQuickGroups(),
});

const SUP = "ΚΑΡΕΛΙΑ";
const at = (id: string, hour = 10) => ({ id, now: `2026-12-03T${hour}:00:00.000Z` });
const line = (over: Partial<SupplyLine> = {}): SupplyLine => ({
  productId: "t1",
  name: "Marlboro Gold",
  cost: 4,
  qty: 25,
  discount: 0,
  vat: 0,
  price: 4.6,
  ...over,
});
const invoice = (over: Partial<SupplyDocInput> = {}): SupplyDocInput => ({
  kind: "receipt",
  supplier: SUP,
  date: "2026-12-03",
  docType: "invoice",
  docNumber: "A100",
  lines: [line()],
  ...over,
});
const drawerPayments = (s: PosState) => movementTotals(openMovements(s.movements)).payments;

describe("supply documents", () => {
  it("reads the VAT rate from the end of the category name", () => {
    expect(vatOfCategory("ΣΟΚΟΛΑΤΕΣ 13,0 %")).toBe(13);
    expect(vatOfCategory("ΤΣΙΓΑΡΑ 0,0 %")).toBe(0);
    expect(supplyLineFor(base(), SUP, gum).vat).toBe(13);
  });

  it("net value − line discounts − extra discount + VAT = final value", () => {
    const t = docTotals(
      [line({ cost: 10, qty: 10, discount: 10, vat: 24 }), line({ cost: 5, qty: 2, vat: 13 })],
      0,
    );
    expect(t).toMatchObject({ net: 110, lineDiscount: 10, vat: 22.9, total: 122.9, pieces: 12 });
    expect(docTotals([line({ cost: 10, qty: 10, vat: 24 })], 20)).toMatchObject({
      discount: 20,
      vat: 19.2,
      total: 99.2,
    });
  });

  it("received goods enter the stock and the purchase price becomes the weighted average", () => {
    const s = saveSupplyDoc(
      base(),
      invoice({ lines: [line({ cost: 4.3, qty: 10 })] }),
      at("d1"),
      "done",
    );
    const p = s.products.find((x) => x.id === "t1");
    expect(p?.stock).toBe(15);
    expect(p?.cost).toBe(4.2); // (5 × 4,00 + 10 × 4,30) / 15
    expect(p?.suppliers).toEqual([SUP]);
    expect(s.suppliers[0]?.products[0]).toMatchObject({ productId: "t1", cost: 4.3 });
  });

  it("an invoice paid at the till by quick receive leaves no debt and no second payment", () => {
    let s = receiveDelivery(base(), { supplier: SUP, docNumber: "A100", paid: 100 }, at("q1", 9));
    expect(supplierBalance(s, SUP)).toBe(-100);
    expect(quickPaymentFor(s, "καρελια", " a100 ")?.paid).toBe(100);
    s = saveSupplyDoc(s, invoice(), at("d1"), "done");
    expect(supplierBalance(s, SUP)).toBe(0);
    expect(drawerPayments(s)).toBe(100);
  });

  it("a difference between the cash paid and the invoice goes to the supplier's balance", () => {
    let s = receiveDelivery(base(), { supplier: SUP, docNumber: "A100", paid: 100 }, at("q1", 9));
    s = saveSupplyDoc(s, invoice({ total: 104 }), at("d1"), "done");
    expect(supplierBalance(s, SUP)).toBe(4);
  });

  it("never charges a Quick Receive invoice twice, even with differently cased supplier and invoice", () => {
    const s = receiveDelivery(base(), { supplier: SUP, docNumber: "A100", paid: 100 }, at("q1", 9));
    expect(() =>
      saveSupplyDoc(s, invoice({ supplier: "καρελια", docNumber: " a100 " }), at("d1"), "paid"),
    ).toThrow("ήδη πληρωθεί");
    expect(drawerPayments(s)).toBe(100);
    const done = saveSupplyDoc(s, invoice(), at("d1"), "done");
    expect(drawerPayments(done)).toBe(100);
    expect(supplierBalance(done, SUP)).toBe(0);
  });

  it("a credit invoice entered first is taken off what is paid at the till", () => {
    let s = saveSupplyDoc(
      base(),
      invoice({ kind: "credit", docNumber: "P7", lines: [line({ qty: 1 })], changeStock: false }),
      at("c1", 8),
      "done",
    );
    expect(supplierBalance(s, SUP)).toBe(-4);
    expect(s.products.find((x) => x.id === "t1")?.stock).toBe(5);
    s = receiveDelivery(s, { supplier: SUP, docNumber: "A100", paid: 96 }, at("q1", 9));
    s = saveSupplyDoc(s, invoice(), at("d1"), "done");
    expect(supplierBalance(s, SUP)).toBe(0);
    expect(drawerPayments(s)).toBe(96);
  });

  it("a credit invoice lowers the stock only when asked to", () => {
    const credit = invoice({ kind: "credit", docNumber: "P7", lines: [line({ qty: 2 })] });
    const yes = saveSupplyDoc(base(), { ...credit, changeStock: true }, at("c1"), "done");
    expect(yes.products.find((x) => x.id === "t1")?.stock).toBe(3);
  });

  it("receiving with payment takes the final value out of the drawer once", () => {
    const s = saveSupplyDoc(base(), invoice(), at("d1"), "paid");
    expect(drawerPayments(s)).toBe(100);
    expect(supplierBalance(s, SUP)).toBe(0);
    expect(supplierLedger(s, SUP).map((r) => r.type)).toEqual([
      "Τιμολόγιο παραλαβής",
      "Πληρωμή τιμολογίου",
    ]);
  });

  it("the same invoice number is not entered twice for a supplier, and a draft changes nothing", () => {
    const draft = saveSupplyDoc(base(), invoice(), at("d0"), "draft");
    expect(draft.products).toEqual(base().products);
    expect(supplierBalance(draft, SUP)).toBe(0);
    const done = saveSupplyDoc(draft, { ...invoice(), id: "d0" }, at("d1"), "done");
    expect(done.supplyDocs).toHaveLength(1);
    expect(() => saveSupplyDoc(done, invoice(), at("d2"), "done")).toThrow();
  });

  it("cancelling received goods takes them back off the stock and the balance", () => {
    const s = voidSupplyDoc(saveSupplyDoc(base(), invoice(), at("d1"), "done"), "d1", "x");
    expect(s.products.find((x) => x.id === "t1")?.stock).toBe(5);
    expect(supplierBalance(s, SUP)).toBe(0);
  });

  it("a corrected supplier name keeps the history", () => {
    let s = saveSupplyDoc(base(), invoice(), at("d1"), "done");
    const card = s.suppliers[0] ?? blankSupplier();
    s = saveSupplier(s, { ...card, name: "ΚΑΡΕΛΙΑ ΑΕ" }, () => "x");
    expect(supplierBalance(s, "ΚΑΡΕΛΙΑ ΑΕ")).toBe(100);
    expect(s.products.find((x) => x.id === "t1")?.suppliers).toEqual(["ΚΑΡΕΛΙΑ ΑΕ"]);
  });
});

describe("orders", () => {
  const lines = [
    { productId: "t1", name: "Marlboro Gold", cost: 4, qty: 10 },
    { productId: "g1", name: "Τσίχλα", cost: 0.5, qty: 5 },
  ];
  const input = { supplier: SUP, date: "2026-12-03", lines };

  it("totals what the order will cost", () => {
    expect(orderTotals(lines)).toEqual({ items: 2, pieces: 15, total: 42.5 });
  });

  it("executing an order made from a draft keeps the draft as the standing list", () => {
    let s = saveOrder(base(), input, at("o1"), "draft");
    const fromDraft = orderLinesFrom(s, SUP, { kind: "draft", orderId: "o1" });
    expect(fromDraft.map((l) => l.qty)).toEqual([10, 5]);
    const changed = fromDraft.slice(0, 1).map((l) => ({ ...l, qty: 20 }));
    s = saveOrder(s, { ...input, id: "o1", lines: changed }, at("o2"), "executed");
    expect(s.orders.map((o) => [o.id, o.status, o.total])).toEqual([
      ["o1", "draft", 42.5],
      ["o2", "executed", 80],
    ]);
    expect(ordersSummary(s.orders)).toEqual({
      executed: { count: 1, total: 80 },
      drafts: { count: 1, total: 42.5 },
    });
  });

  it("entering the goods of an executed order marks it received", () => {
    let s = saveOrder(base(), input, at("o2"), "executed");
    s = saveSupplyDoc(s, invoice({ orderId: "o2" }), at("d1"), "done");
    expect(s.orders[0]?.status).toBe("received");
  });

  it("the same product is one line with a larger quantity when lines are merged", () => {
    const [a] = lines;
    if (!a) throw new Error("no line");
    expect(mergeLines([a], a, true)).toEqual([{ ...a, qty: 20 }]);
    expect(mergeLines([a], a, false)).toHaveLength(2);
  });
});

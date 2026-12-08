import { describe, expect, it } from "vitest";
import { defaultQuickGroups, movementTotals, openMovements, receiveDelivery } from "./logic";
import {
  quickPaymentFor,
  saveSupplyDoc,
  supplierBalance,
  voidSupplyDoc,
  type SupplyDocInput,
} from "./supply";
import { updateSupplyDocHeader } from "./supplyEdit";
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

const base = (): PosState => ({
  products: [pack],
  categories: [{ id: "cig", name: "ΤΣΙΓΑΡΑ 0,0 %" }],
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
const NEW = "ΝΕΟΣ";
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

type Header = Parameters<typeof updateSupplyDocHeader>[2];
const header = (over: Partial<Header> = {}): Header => ({
  supplier: NEW,
  docNumber: "B200",
  date: "2026-12-05",
  docType: "note",
  ...over,
});
const drawerPayments = (s: PosState) => movementTotals(openMovements(s.movements)).payments;

describe("correcting the header of a supply document", () => {
  it("changes supplier, number, date, type and note, and the debt follows the new supplier", () => {
    const s = saveSupplyDoc(base(), invoice(), at("d1"), "done");
    const next = updateSupplyDocHeader(s, "d1", header({ note: "  διόρθωση  " }));
    expect(next.supplyDocs[0]).toMatchObject({
      supplier: NEW,
      docNumber: "B200",
      date: "2026-12-05",
      docType: "note",
      note: "διόρθωση",
      total: 100,
    });
    expect(next.products).toEqual(s.products);
    expect(supplierBalance(next, NEW)).toBe(100);
    expect(supplierBalance(next, SUP)).toBe(0);
  });

  it("removes the note when it is emptied", () => {
    const s = saveSupplyDoc(base(), invoice({ note: "παλιό" }), at("d1"), "done");
    const next = updateSupplyDocHeader(s, "d1", header({ note: " " }));
    expect(next.supplyDocs[0]?.note).toBeUndefined();
  });

  it("adds a new supplier name once, ignoring the case", () => {
    const s = saveSupplyDoc(base(), invoice(), at("d1"), "done");
    const first = updateSupplyDocHeader(s, "d1", header());
    expect(first.parties).toEqual([NEW]);
    const again = updateSupplyDocHeader(first, "d1", header({ supplier: "νεος" }));
    expect(again.parties).toEqual([NEW]);
  });

  it("the payment made by the document itself follows the new supplier and number", () => {
    const s = saveSupplyDoc(base(), invoice(), at("d1"), "paid");
    const next = updateSupplyDocHeader(s, "d1", header());
    const pay = next.movements.find((m) => m.id === "d1-pay");
    expect(pay).toMatchObject({ party: NEW, note: "Τιμολόγιο B200", amount: 100 });
    expect(drawerPayments(next)).toBe(100);
    expect(supplierBalance(next, NEW)).toBe(0);
    expect(supplierBalance(next, SUP)).toBe(0);
  });

  it("a Quick Receive paid for this invoice moves along, so nothing looks unpaid", () => {
    let s = receiveDelivery(base(), { supplier: SUP, docNumber: "A100", paid: 100 }, at("q1", 9));
    s = saveSupplyDoc(s, invoice(), at("d1"), "done");
    const next = updateSupplyDocHeader(s, "d1", header());
    expect(next.deliveries[0]).toMatchObject({ supplier: NEW, docNumber: "B200", paid: 100 });
    expect(next.movements.find((m) => m.id === "q1-pay")?.party).toBe(NEW);
    expect(quickPaymentFor(next, NEW, "b200")?.paid).toBe(100);
    expect(supplierBalance(next, NEW)).toBe(0);
    expect(supplierBalance(next, SUP)).toBe(0);
    expect(drawerPayments(next)).toBe(100);
  });

  it("leaves a missing, cancelled or draft document untouched", () => {
    const s = saveSupplyDoc(base(), invoice(), at("d1"), "done");
    expect(updateSupplyDocHeader(s, "nope", header())).toBe(s);
    const voided = voidSupplyDoc(s, "d1", "2026-12-04T10:00:00.000Z");
    expect(updateSupplyDocHeader(voided, "d1", header())).toBe(voided);
    const draft = saveSupplyDoc(base(), invoice(), at("d2"), "draft");
    expect(updateSupplyDocHeader(draft, "d2", header())).toBe(draft);
  });

  it("refuses an empty supplier or number, and a number the supplier already has", () => {
    let s = saveSupplyDoc(base(), invoice(), at("d1"), "done");
    s = saveSupplyDoc(s, invoice({ docNumber: "A200" }), at("d2"), "done");
    expect(() => updateSupplyDocHeader(s, "d1", header({ supplier: " " }))).toThrow();
    expect(() => updateSupplyDocHeader(s, "d1", header({ docNumber: "" }))).toThrow();
    expect(() =>
      updateSupplyDocHeader(s, "d2", header({ supplier: "καρελια", docNumber: " a100 " })),
    ).toThrow("ήδη καταχωρηθεί");
    // keeping its own number is fine
    expect(() =>
      updateSupplyDocHeader(s, "d1", header({ supplier: SUP, docNumber: "A100" })),
    ).not.toThrow();
  });

  it("keeps the sign of the balance: a credit invoice stays credit, goods never become credit", () => {
    let s = saveSupplyDoc(
      base(),
      invoice({ kind: "credit", docNumber: "P7", lines: [line({ qty: 1 })] }),
      at("c1"),
      "done",
    );
    s = saveSupplyDoc(s, invoice(), at("d1"), "done");
    const next = updateSupplyDocHeader(s, "c1", header({ supplier: SUP, docType: "invoice" }));
    expect(next.supplyDocs.find((d) => d.id === "c1")?.docType).toBe("credit");
    expect(() => updateSupplyDocHeader(s, "d1", header({ docType: "credit" }))).toThrow();
  });
});

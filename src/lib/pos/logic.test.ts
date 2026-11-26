import { describe, expect, it } from "vitest";
import {
  addToCart,
  applyImport,
  calcChange,
  cartTotal,
  checkPin,
  closeShift,
  findByBarcode,
  installCatalog,
  completeSale,
  openReceipts,
  parkCart,
  recallParked,
  settleCustomer,
  shiftSummary,
} from "./logic";
import { parsePrice } from "./import";
import type { PosState, Product } from "./types";

const cola: Product = {
  id: "p1",
  name: "Cola",
  barcode: "111",
  price: 1.5,
  categoryId: "c",
  color: "red",
};
const coffee: Product = {
  id: "p2",
  name: "Καφές",
  barcode: "",
  price: 2.2,
  categoryId: "c",
  color: "orange",
};

const base = (): PosState => ({
  products: [cola, coffee],
  categories: [{ id: "c", name: "Γενικά" }],
  customers: [{ id: "k1", name: "Νίκος", phone: "", balance: 0 }],
  cart: [],
  parked: [],
  receipts: [],
  closures: [],
  nextNumber: 1,
});

const sell = (
  s: PosState,
  products: Product[],
  payment: "cash" | "card" | "credit",
  id: string,
) => {
  const cart = products.reduce(addToCart, s.cart);
  return completeSale(
    { ...s, cart },
    payment === "credit" ? { payment, customerId: "k1" } : { payment },
    { id, now: "2026-11-26T10:00:00.000Z" },
  );
};

describe("ταμείο", () => {
  it("opens the back office only with PIN 1234", () => {
    expect(checkPin("1234")).toBe(true);
    expect(checkPin("0000")).toBe(false);
  });

  it("adds the same product again as quantity and totals the receipt", () => {
    const cart = [cola, cola, coffee].reduce(addToCart, [] as PosState["cart"]);
    expect(cart).toHaveLength(2);
    expect(cart[0]?.qty).toBe(2);
    expect(cartTotal(cart)).toBe(5.2);
  });

  it("calculates change for cash", () => {
    expect(calcChange(5.2, 10)).toBe(4.8);
    expect(() =>
      completeSale(
        { ...base(), cart: addToCart([], cola) },
        { payment: "cash", cashGiven: 1 },
        { id: "r", now: "" },
      ),
    ).toThrow();
  });

  it("puts a credit sale on the customer's balance and settling pays it off", () => {
    const sold = sell(base(), [cola, coffee], "credit", "r1");
    expect(sold.customers[0]?.balance).toBe(3.7);
    expect(sold.receipts[0]?.customerName).toBe("Νίκος");
    expect(settleCustomer(sold, "k1", 3.7).customers[0]?.balance).toBe(0);
    expect(settleCustomer(sold, "k1", 100).customers[0]?.balance).toBe(0);
  });

  it("refuses a credit sale without a customer", () => {
    expect(() =>
      completeSale(
        { ...base(), cart: addToCart([], cola) },
        { payment: "credit" },
        { id: "r", now: "" },
      ),
    ).toThrow();
  });

  it("parks a receipt and brings it back", () => {
    const parked = parkCart({ ...base(), cart: addToCart([], cola) }, { id: "h1", now: "" });
    expect(parked.cart).toHaveLength(0);
    const back = recallParked(parked, "h1", { id: "h2", now: "" });
    expect(back.cart[0]?.name).toBe("Cola");
    expect(back.parked).toHaveLength(0);
  });

  it("splits the day total into cash, card and credit, and closing the shift resets it", () => {
    let s = sell(base(), [cola], "cash", "r1");
    s = sell(s, [coffee], "card", "r2");
    s = sell(s, [cola, cola], "credit", "r3");
    expect(shiftSummary(openReceipts(s.receipts))).toEqual({
      count: 3,
      cash: 1.5,
      card: 2.2,
      credit: 3,
      total: 6.7,
    });
    const closed = closeShift(s, { id: "z1", now: "2026-11-26T20:00:00.000Z" });
    expect(openReceipts(closed.receipts)).toHaveLength(0);
    expect(closed.closures[0]?.total).toBe(6.7);
  });

  it("imports new products and updates existing ones by barcode instead of duplicating", () => {
    let n = 0;
    const result = applyImport(
      base(),
      [
        { name: "Cola 330", barcode: "111", price: 1.7, category: "" },
        { name: "Τσίχλες", barcode: "222", price: 1.2, category: "Ψιλικά" },
      ],
      () => `new-${n++}`,
    );
    expect(result.added).toBe(1);
    expect(result.updated).toBe(1);
    expect(result.state.products).toHaveLength(3);
    expect(result.state.products[0]?.price).toBe(1.7);
    expect(result.state.categories.map((c) => c.name)).toContain("Ψιλικά");
  });

  it("reads prices written with a comma or a dot", () => {
    expect(parsePrice({ text: "1,50", value: "1,50" })).toBe(1.5);
    expect(parsePrice({ text: "2.20 €", value: "2.20 €" })).toBe(2.2);
    expect(parsePrice({ text: "1.234,50", value: "1.234,50" })).toBe(1234.5);
    expect(parsePrice({ text: "abc", value: "abc" })).toBeNull();
  });

  it("scans any of a product's barcodes", () => {
    const rizla: Product = {
      ...coffee,
      id: "r",
      name: "Rizla",
      barcode: "54009691",
      extraBarcodes: ["54034099"],
    };
    expect(findByBarcode([cola, rizla], "54034099")?.id).toBe("r");
    expect(findByBarcode([cola, rizla], "54009691")?.id).toBe("r");
    expect(findByBarcode([cola, rizla], "999")).toBeUndefined();
  });

  it("replaces the sample products with the shop's own list, once", () => {
    const catalog = {
      categories: ["ΤΣΙΓΑΡΑ 0,0 %"],
      products: [
        ["L&M BLUE 22Τ", 4.4, 0, ["5201222302063", "111"]],
        ["Καφές", 9, 0, []],
      ] as [string, number, number, string[]][],
    };
    const mine: Product = { ...coffee, id: "mine" };
    const start = { ...base(), products: [cola, mine] };
    const done = installCatalog(start, catalog, 1);
    // "p1" is a sample product and goes away; the user's own "Καφές" keeps its price.
    expect(done.products.map((p) => p.name)).toEqual(["Καφές", "L&M BLUE 22Τ"]);
    expect(done.products[0]?.price).toBe(2.2);
    expect(done.products[1]?.price).toBe(4.4);
    expect(findByBarcode(done.products, "111")?.name).toBe("L&M BLUE 22Τ");
    expect(installCatalog(done, catalog, 1)).toBe(done);
  });
});

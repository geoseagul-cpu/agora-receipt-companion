import { describe, expect, it } from "vitest";
import {
  addQtyToCart,
  addToQuickGroup,
  createQuickProduct,
  defaultQuickGroups,
  removeFromQuickGroup,
  addToCart,
  parseTypedAmount,
  parseTypedQty,
  applyImport,
  calcChange,
  cartTotal,
  checkPin,
  closeShift,
  addMovement,
  draftZReport,
  hasOpenShift,
  receiptsOfZ,
  zReportToCsv,
  findByBarcode,
  installCatalog,
  stockValue,
  filterProducts,
  supplierOptions,
  stockByCategory,
  stockMargin,
  stockReportToCsv,
  stockTakeToCsv,
  stockTakeList,
  stockWarning,
  completeSale,
  completeWaste,
  toggleRefund,
  openReceipts,
  parkCart,
  recallParked,
  settleCustomer,
  shiftSummary,
  countStock,
  partyOptions,
  receiveDelivery,
  searchProducts,
  suggestParties,
  openShift,
  overVarianceLimit,
  filterShifts,
  ledgerOfDay,
  voidReceipt,
  voidMovement,
  refundToCart,
  dayKey,
} from "./logic";
import { guessMapping, parsePrice, previewImport } from "./import";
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
      waste: 0,
      wasteValue: 0,
      cash: 1.5,
      card: 2.2,
      credit: 3,
      total: 6.7,
    });
    const closed = closeShift(s, { id: "z1", now: "2026-11-26T20:00:00.000Z" });
    expect(openReceipts(closed.receipts)).toHaveLength(0);
    expect(closed.zReports[0]).toMatchObject({ number: 1, shift: 1, total: 6.7, card: 2.2 });
  });

  it("cash movements change the drawer but not the turnover, and the Z report keeps them", () => {
    let s = sell(base(), [cola, cola], "cash", "r1");
    s = sell(s, [coffee], "card", "r2");
    const at = (id: string) => ({ id, now: "2026-11-28T09:00:00.000Z" });
    s = addMovement(s, { kind: "payment", amount: 1, party: "Καρέλιας" }, at("m1"));
    s = addMovement(s, { kind: "collection", amount: 10, party: "Νίκος" }, at("m2"));
    s = addMovement(s, { kind: "withdrawal", amount: 4 }, at("m3"));
    s = addMovement(s, { kind: "deposit", amount: 20 }, at("m4"));
    expect(s.parties).toEqual(["Καρέλιας", "Νίκος"]);
    const z = draftZReport(s, at("z1"));
    expect(z).toMatchObject({
      number: 1,
      total: 5.2,
      cash: 3,
      card: 2.2,
      payments: 1,
      collections: 10,
      withdrawals: 4,
      deposits: 20,
      expectedCash: 28,
    });

    const closed = closeShift(s, at("z1"));
    expect(closed.zReports).toEqual([z]);
    expect(hasOpenShift(closed)).toBe(false);
    expect(draftZReport(closed, at("z2"))).toMatchObject({
      number: 2,
      shift: 2,
      total: 0,
      payments: 0,
      expectedCash: 0,
    });
    expect(closeShift(closed, at("z2"))).toBe(closed);
    expect(
      zReportToCsv(z, receiptsOfZ(closed.receipts, z)).startsWith("\uFEFFΚΛΕΙΣΙΜΟ ΒΑΡΔΙΑΣ;"),
    ).toBe(true);
  });

  it("refuses a movement without an amount, and a payment without a name", () => {
    const at = { id: "m", now: "" };
    expect(() => addMovement(base(), { kind: "deposit", amount: 0 }, at)).toThrow();
    expect(() => addMovement(base(), { kind: "payment", amount: 5, party: " " }, at)).toThrow();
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

  it("takes sold quantities off the stock, even below zero", () => {
    const start = {
      ...base(),
      products: [
        { ...cola, stock: 3 },
        { ...coffee, stock: 0 },
      ],
    };
    const sold = sell(start, [cola, cola, coffee], "cash", "r1");
    expect(sold.products[0]?.stock).toBe(1);
    expect(sold.products[1]?.stock).toBe(-1);
  });

  it("warns about missing stock without stopping the sale", () => {
    expect(stockWarning({ ...cola, stock: 2 }, 2)).toBeNull();
    expect(stockWarning({ ...cola, stock: 2 }, 3)).toBe("Στοκ μόνο 2: Cola");
    expect(stockWarning({ ...cola, stock: 0 }, 1)).toBe("Χωρίς στοκ: Cola");
    const sold = sell(
      { ...base(), products: [{ ...cola, stock: 0 }, coffee] },
      [cola],
      "cash",
      "r",
    );
    expect(sold.receipts).toHaveLength(1);
  });

  it("values the stock at purchase prices and ignores negative stock", () => {
    expect(
      stockValue([
        { ...cola, stock: 10, cost: 0.8 },
        { ...coffee, stock: -4, cost: 1 },
      ]),
    ).toBe(8);
  });

  it("reads stock and purchase price from the shop's spreadsheet columns", () => {
    const cell = (v: string | number) => ({ text: String(v), value: v });
    const header = [
      "ΕΣ. ΚΩΔ",
      "ΟΝΟΜΑ ΠΡΟΪΟΝΤΟΣ",
      "ΚΑΤΗΓΟΡΙΑ",
      "ΤΡΕΧΟΝ ΣΤΟΚ",
      "ΜΕΣΗ ΤΙΜΗ ΑΓΟΡΑΣ",
      "ΤΙΜΗ ΠΩΛΗΣΗΣ",
      "ΜΕ Φ.Π.Α.",
    ].map(cell);
    const mapping = guessMapping(header);
    expect(mapping).toEqual({ name: 1, category: 2, stock: 3, cost: 4, price: 6, barcode: -1 });
    const row = ["", "Cola", "ΑΝΑΨΥΚΤΙΚΑ", -2, 0.8123, 1.21, 1.5].map(cell);
    const [parsed] = previewImport({ grid: [header, row], headerRow: 1 }, mapping);
    expect(parsed?.errors).toEqual([]);
    const result = applyImport({ ...base(), products: [] }, [parsed!.product], () => "n");
    expect(result.state.products[0]).toMatchObject({ price: 1.5, stock: -2, cost: 0.8123 });
  });

  it("keeps stock and purchase price when a re-import has no such columns", () => {
    const start = { ...base(), products: [{ ...cola, stock: 7, cost: 0.9 }] };
    const result = applyImport(
      start,
      [{ name: "Cola", barcode: "111", price: 1.6, category: "" }],
      () => "n",
    );
    expect(result.state.products[0]).toMatchObject({ price: 1.6, stock: 7, cost: 0.9 });
  });

  it("adds stock and purchase price to a list installed before, keeping local changes", () => {
    const v1 = {
      categories: ["ΤΣΙΓΑΡΑ 0,0 %"],
      products: [["L&M BLUE 22Τ", 4.4, 0, ["5201222302063"]]] as [
        string,
        number,
        number,
        string[],
      ][],
    };
    const v2 = {
      categories: v1.categories,
      products: [["L&M BLUE 22Τ", 4.4, 0, ["5201222302063"], 12, 4.2688]] as [
        string,
        number,
        number,
        string[],
        number,
        number,
      ][],
    };
    const first = installCatalog({ ...base(), products: [] }, v1, 1);
    const edited = { ...first, products: first.products.map((p) => ({ ...p, price: 4.5 })) };
    const second = installCatalog(edited, v2, 2);
    expect(second.products).toHaveLength(1);
    expect(second.products[0]).toMatchObject({ price: 4.5, stock: 12, cost: 4.2688 });
  });

  it("adds the quantity typed on the keypad before the product", () => {
    expect(parseTypedQty("3")).toBe(3);
    expect(parseTypedQty("0")).toBeNull();
    expect(parseTypedQty("2,5")).toBeNull();
    expect(parseTypedQty("1000")).toBeNull();
    const cart = addQtyToCart(addToCart([], cola), cola, 3);
    expect(cart).toHaveLength(1);
    expect(cart[0]?.qty).toBe(4);
    expect(cartTotal(cart)).toBe(6);
  });

  it("reads the cash amount typed on the keypad", () => {
    expect(parseTypedAmount("4,50")).toBe(4.5);
    expect(parseTypedAmount("20")).toBe(20);
    expect(parseTypedAmount("")).toBeNull();
  });
});

describe("bottom-row buttons", () => {
  const start: PosState = {
    products: [cola],
    categories: [],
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
  };

  it("starts with the owner's eight buttons, all empty", () => {
    expect(start.quickGroups.map((g) => g.name)).toEqual([
      "ΠΑΙΧΝΙΔΙΑ2",
      "ΠΑΙΧΝΙΔΙΑ",
      "Μπισκ/Καραμελες",
      "ΤΣΙΧΛΕΣ",
      "Διαφορα",
      "Ποτα",
      "Ξ.ΚΑΡΠΟΙ Καφεδες",
      "ΕΙΣΙΤ.&ΚΑΡΤΕΣ",
    ]);
    expect(start.quickGroups.every((g) => g.productIds.length === 0)).toBe(true);
  });

  it("adds a product to a button once and removes it without deleting the product", () => {
    const twice = addToQuickGroup(addToQuickGroup(start, "q4", "p1"), "q4", "p1");
    expect(twice.quickGroups[3]?.productIds).toEqual(["p1"]);
    const off = removeFromQuickGroup(twice, "q4", "p1");
    expect(off.quickGroups[3]?.productIds).toEqual([]);
    expect(off.products).toHaveLength(1);
  });

  it("creates a product without barcode under the chosen button", () => {
    let n = 0;
    const next = createQuickProduct(
      start,
      "q6",
      { name: " Ούζο ποτήρι ", price: 2.5 },
      () => `n${++n}`,
    );
    const made = next.products.at(-1);
    expect(made).toMatchObject({ name: "Ούζο ποτήρι", price: 2.5, barcode: "" });
    expect(next.quickGroups[5]?.productIds).toEqual([made?.id]);
    expect(next.products).toHaveLength(2);
  });
});

describe("returns and shop consumption", () => {
  const start: PosState = {
    products: [{ ...cola, stock: 10 }],
    categories: [],
    customers: [],
    cart: [{ productId: "p1", name: "Cola", price: 1.5, qty: 2 }],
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
  };
  const meta = { id: "r1", now: "2026-11-27T08:00:00.000Z" };

  it("a consumption receipt is worth zero, adds nothing to the till and takes the stock", () => {
    const next = completeWaste(start, meta);
    expect(next.receipts[0]).toMatchObject({ kind: "waste", total: 0 });
    expect(next.products[0]?.stock).toBe(8);
    expect(next.cart).toEqual([]);
    expect(shiftSummary(next.receipts)).toMatchObject({
      total: 0,
      cash: 0,
      count: 0,
      waste: 1,
      wasteValue: 3,
    });
  });

  it("a returned line gives the money back and puts the product back in stock", () => {
    const cart = toggleRefund(start.cart, "p1");
    expect(cartTotal(cart)).toBe(-3);
    const next = completeSale({ ...start, cart }, { payment: "cash" }, meta);
    expect(next.products[0]?.stock).toBe(12);
    expect(shiftSummary(next.receipts).cash).toBe(-3);
    expect(cartTotal(toggleRefund(cart, "p1"))).toBe(3);
  });

  it("a card payment is counted in the day's total, apart from cash", () => {
    const next = completeSale(start, { payment: "card" }, meta);
    expect(shiftSummary(next.receipts)).toMatchObject({ card: 3, cash: 0, total: 3 });
  });
});

describe("quick delivery and stock take", () => {
  const at = (id: string) => ({ id, now: "2026-11-29T07:00:00.000Z" });

  it("money paid to the supplier for a delivery leaves the drawer as a payment", () => {
    let s = sell(base(), [cola, cola], "cash", "r1");
    s = receiveDelivery(
      s,
      { supplier: "Καρέλιας", docNumber: "Τ-15", note: "τσιγάρα", paid: 2 },
      at("d1"),
    );
    expect(s.deliveries).toEqual([
      {
        id: "d1",
        createdAt: "2026-11-29T07:00:00.000Z",
        supplier: "Καρέλιας",
        docNumber: "Τ-15",
        note: "τσιγάρα",
        paid: 2,
      },
    ]);
    const z = draftZReport(s, at("z1"));
    expect(z).toMatchObject({ total: 3, payments: 2, expectedCash: 1 });
    expect(s.parties).toEqual(["Καρέλιας"]);
  });

  it("a delivery with nothing paid is noted without touching the drawer or the stock", () => {
    const start = { ...base(), products: [{ ...cola, stock: 4 }] };
    const s = receiveDelivery(start, { supplier: "Καρέλιας" }, at("d1"));
    expect(s.deliveries).toHaveLength(1);
    expect(s.movements).toEqual([]);
    expect(s.products[0]?.stock).toBe(4);
  });

  it("a delivery needs a supplier", () => {
    expect(() => receiveDelivery(base(), { supplier: "  ", paid: 5 }, at("d1"))).toThrow();
  });

  it("the supplier list holds the regular suppliers and the names typed, once each", () => {
    const s = receiveDelivery(base(), { supplier: "ανθυμιαδης ηλιας" }, at("d1"));
    const options = partyOptions(receiveDelivery(s, { supplier: "Καρέλιας" }, at("d2")));
    expect(options).toContain("ΑΝΘΥΜΙΑΔΗΣ ΗΛΙΑΣ");
    expect(options.filter((o) => o.toLowerCase().startsWith("ανθ"))).toHaveLength(1);
    expect(options.at(-1)).toBe("Καρέλιας");
    expect(suggestParties(options, "θεοδ")).toEqual(["ΘΕΟΔΟΣΙΑΔΗΣ ΚΥΡ. ΘΕΟΔΩΡΟΣ"]);
    expect(suggestParties(options, "")).toEqual(options);
  });

  it("a stock take replaces the stock with what was counted and keeps the difference", () => {
    const start = { ...base(), products: [{ ...cola, stock: 8 }, coffee] };
    let s = countStock(start, { sessionId: "t1", productId: "p1", counted: 5 }, "T1");
    s = countStock(s, { sessionId: "t1", productId: "p2", counted: 0 }, "T2");
    s = countStock(s, { sessionId: "t1", productId: "p1", counted: 6 }, "T3");
    expect(s.products.map((p) => p.stock)).toEqual([6, 0]);
    expect(s.stockTakes).toEqual([
      {
        id: "t1",
        startedAt: "T1",
        finishedAt: "T3",
        lines: [
          { productId: "p2", name: "Καφές", before: 0, after: 0 },
          { productId: "p1", name: "Cola", before: 8, after: 6 },
        ],
      },
    ]);
    expect(() => countStock(s, { sessionId: "t1", productId: "p1", counted: -1 }, "T4")).toThrow();
  });

  it("finding a product looks at the name or at the barcode, as chosen", () => {
    const products = [cola, coffee, { ...cola, id: "p3", name: "Coca Cola Zero", barcode: "2111" }];
    expect(searchProducts(products, "καφε", "name").map((p) => p.id)).toEqual(["p2"]);
    expect(searchProducts(products, "cola", "name").map((p) => p.id)).toEqual(["p1", "p3"]);
    expect(searchProducts(products, "11", "barcode").map((p) => p.id)).toEqual(["p1", "p3"]);
    expect(searchProducts(products, "cola", "barcode")).toEqual([]);
    expect(searchProducts(products, "", "name")).toEqual([]);
  });
});

describe("shifts and cash reconciliation", () => {
  const at = (id: string, now = "2026-11-30T10:00:00.000Z") => ({ id, now });

  it("expected cash = float + cash sales + collections + deposits − payments − withdrawals", () => {
    let s = openShift(base(), { operator: "Γιώργος", float: 50 }, at("sh1"));
    s = sell(s, [cola, cola], "cash", "r1"); // 3,00 cash
    s = sell(s, [coffee], "card", "r2"); // card: not in the drawer
    s = addMovement(s, { kind: "collection", amount: 10, party: "Νίκος" }, at("m1"));
    s = addMovement(s, { kind: "deposit", amount: 20 }, at("m2"));
    s = addMovement(s, { kind: "payment", amount: 7, party: "Καρέλιας" }, at("m3"));
    s = addMovement(s, { kind: "withdrawal", amount: 4 }, at("m4"));
    expect(draftZReport(s, at("z1")).expectedCash).toBe(72);
  });

  it("difference = counted − expected, kept with the operator on the closed shift", () => {
    let s = openShift(base(), { operator: "Γιώργος", float: 50 }, at("sh1"));
    s = sell(s, [cola, cola], "cash", "r1");
    const closed = closeShift(s, at("z1", "2026-11-30T20:00:00.000Z"), 51.5);
    expect(closed.zReports[0]).toMatchObject({
      operator: "Γιώργος",
      float: 50,
      expectedCash: 53,
      counted: 51.5,
      variance: -1.5,
    });
    expect(closed.shift).toBeUndefined();
    expect(hasOpenShift(closed)).toBe(false);
  });

  it("the next shift starts from the float typed then, not from the cash left before", () => {
    let s = openShift(base(), { operator: "Γιώργος", float: 50 }, at("sh1"));
    s = sell(s, [cola], "cash", "r1");
    s = closeShift(s, at("z1"), 51.5);
    s = openShift(s, { operator: "Μαρία", float: 30 }, at("sh2"));
    expect(draftZReport(s, at("z2"))).toMatchObject({ float: 30, expectedCash: 30, shift: 2 });
  });

  it("an opening needs an operator and an amount, and only one shift runs at a time", () => {
    expect(() => openShift(base(), { operator: " ", float: 10 }, at("a"))).toThrow();
    expect(() => openShift(base(), { operator: "Γιώργος", float: -1 }, at("a"))).toThrow();
    const open = openShift(base(), { operator: "Γιώργος", float: 0 }, at("a"));
    expect(() => openShift(open, { operator: "Μαρία", float: 5 }, at("b"))).toThrow();
  });

  it("a difference of 10 € or more, either way, raises the alert", () => {
    expect(overVarianceLimit(-10, 10)).toBe(true);
    expect(overVarianceLimit(12.3, 10)).toBe(true);
    expect(overVarianceLimit(9.99, 10)).toBe(false);
    expect(overVarianceLimit(0, 10)).toBe(false);
  });

  it("closed shifts are found by day, by operator and by having a difference", () => {
    let s = openShift(base(), { operator: "Γιώργος", float: 10 }, at("a"));
    s = closeShift(s, at("z1", "2026-11-28T12:00:00.000Z"), 10);
    s = openShift(s, { operator: "Μαρία", float: 10 }, at("b"));
    s = closeShift(s, at("z2", "2026-11-30T12:00:00.000Z"), 8);
    const ids = (f: Parameters<typeof filterShifts>[1]) =>
      filterShifts(s.zReports, f).map((z) => z.id);
    expect(ids({})).toEqual(["z1", "z2"]);
    expect(ids({ operator: "μαρια" })).toEqual(["z2"]);
    expect(ids({ from: "2026-11-29", to: "2026-11-30" })).toEqual(["z2"]);
    expect(ids({ to: "2026-11-28" })).toEqual(["z1"]);
    expect(ids({ withVariance: true })).toEqual(["z2"]);
  });
});

describe("previous transactions", () => {
  const noon = "2026-11-30T12:00:00.000Z";
  const day = dayKey(noon);
  const setup = () => {
    let s: PosState = { ...base(), products: [{ ...cola, stock: 5 }, coffee] };
    s = sell(s, [cola, cola], "cash", "r1");
    s = { ...s, receipts: s.receipts.map((r) => ({ ...r, createdAt: noon })) };
    s = addMovement(
      s,
      { kind: "payment", amount: 7, party: "Καρέλιας", note: "τιμ. 15" },
      { id: "m1", now: "2026-11-30T12:05:00.000Z" },
    );
    return s;
  };

  it("lists the day's receipts and movements, newest first, a movement with its plain reason", () => {
    const list = ledgerOfDay(setup(), { day });
    expect(list.map((e) => [e.kind, e.amount, e.reason])).toEqual([
      ["payment", -7, "Πληρωμή τιμολογίου"],
      ["sale", 3, ""],
    ]);
    expect(list[1]?.lines).toMatchObject([{ name: "Cola", qty: 2, price: 1.5 }]);
    expect(ledgerOfDay(setup(), { day: "2026-11-01" })).toEqual([]);
  });

  it("filters by type, receipt number or product name", () => {
    const s = setup();
    expect(ledgerOfDay(s, { day, kind: "payment" }).map((e) => e.id)).toEqual(["m1"]);
    expect(ledgerOfDay(s, { day, text: "col" }).map((e) => e.id)).toEqual(["r1"]);
    expect(ledgerOfDay(s, { day, text: "1" }).map((e) => e.id)).toEqual(["r1"]);
    expect(ledgerOfDay(s, { day, text: "καρελ" })).toEqual([]);
  });

  it("a cancelled receipt leaves the till and gives its stock back", () => {
    const s = voidReceipt(setup(), "r1", noon);
    expect(s.products[0]?.stock).toBe(5);
    expect(shiftSummary(openReceipts(s.receipts)).total).toBe(0);
    expect(ledgerOfDay(s, { day, kind: "sale" })[0]?.voided).toBe(true);
  });

  it("a cancelled movement no longer changes the drawer", () => {
    const s = voidMovement(setup(), "m1", noon);
    expect(draftZReport(s, { id: "z", now: noon })).toMatchObject({ payments: 0, expectedCash: 3 });
  });

  it("nothing of a closed shift can be cancelled", () => {
    const closed = closeShift(setup(), { id: "z", now: noon });
    expect(() => voidReceipt(closed, "r1", noon)).toThrow();
    expect(() => voidMovement(closed, "m1", noon)).toThrow();
  });

  it("a return puts the receipt's products on an empty receipt as returns", () => {
    const s = setup();
    expect(refundToCart(s, "r1").cart).toEqual([
      { productId: "p1", name: "Cola", price: 1.5, qty: 2, refund: true },
    ]);
    const busy = { ...s, cart: addToCart([], coffee) };
    expect(() => refundToCart(busy, "r1")).toThrow();
  });
});

describe("back-office product list", () => {
  const base = { price: 1, categoryId: "c1", color: "blue" as const };
  const list = [
    { ...base, id: "a", name: "Καφές", barcode: "111", extraBarcodes: ["999"], stock: 10 },
    {
      ...base,
      id: "b",
      name: "Τσίχλες",
      barcode: "222",
      stock: 2,
      lowStock: 3,
      suppliers: ["Κύμα"],
    },
    { ...base, id: "c", name: "Νερό", barcode: "333", stock: 0, lowStock: 3, categoryId: "c2" },
  ];
  const ids = (f: Parameters<typeof filterProducts>[1]) => filterProducts(list, f).map((p) => p.id);

  it("finds a product by part of its name or by any of its barcodes", () => {
    expect(ids({ text: "καφες" })).toEqual(["a"]);
    expect(ids({ text: "999" })).toEqual(["a"]);
  });

  it("splits products into with stock, low stock and without stock", () => {
    expect(ids({ stock: "in" })).toEqual(["a", "b"]);
    expect(ids({ stock: "low" })).toEqual(["b"]);
    expect(ids({ stock: "out" })).toEqual(["c"]);
  });

  it("filters by category and by supplier together with the rest", () => {
    expect(ids({ categoryId: "c2" })).toEqual(["c"]);
    expect(ids({ supplier: "κυμα" })).toEqual(["b"]);
    expect(ids({ supplier: "Κύμα", stock: "out" })).toEqual([]);
  });

  it("offers suppliers set on products next to the known ones, each once", () => {
    const options = supplierOptions({ products: list, parties: ["Κύμα"], suppliers: [] } as never);
    expect(options.filter((n) => n === "Κύμα")).toHaveLength(1);
    expect(options).toContain("ΑΝΘΥΜΙΑΔΗΣ ΗΛΙΑΣ");
  });
});

describe("warehouse", () => {
  const state = (): PosState => ({
    ...base(),
    categories: [
      { id: "c", name: "Ροφήματα" },
      { id: "t", name: "Αναψυκτικά" },
    ],
    products: [
      { ...cola, categoryId: "t", stock: 10, cost: 0.8 },
      { ...cola, id: "p3", name: "Fanta", barcode: "333", categoryId: "t", stock: -4, cost: 0.7 },
      { ...coffee, stock: 2, cost: 1 },
      { ...coffee, id: "p4", name: "Τσίχλα", categoryId: "x", stock: 1 },
    ],
  });

  it("adds up pieces, purchase value and retail value per category, by name", () => {
    const { rows, total } = stockByCategory(state());
    expect(rows).toEqual([
      { name: "Αναψυκτικά", units: 10, cost: 8, retail: 15 },
      { name: "Ροφήματα", units: 2, cost: 2, retail: 4.4 },
      { name: "Χωρίς κατηγορία", units: 1, cost: 0, retail: 2.2 },
    ]);
    expect(total).toEqual({ name: "Σύνολο", units: 13, cost: 10, retail: 21.6 });
  });

  it("the expected gross profit is retail value minus purchase value", () => {
    expect(stockMargin(stockByCategory(state()).total)).toEqual({ profit: 11.6, percent: 53.7 });
    expect(stockMargin({ name: "", units: 0, cost: 0, retail: 0 })).toEqual({
      profit: 0,
      percent: 0,
    });
  });

  it("exports the stock per category for Greek Excel", () => {
    const csv = stockReportToCsv(stockByCategory(state()), "2026-12-02T08:00:00.000Z");
    expect(csv.startsWith("\uFEFFΑΠΟΘΕΜΑ ΚΑΤΑΣΤΗΜΑΤΟΣ;")).toBe(true);
    expect(csv).toContain("Αναψυκτικά;10;8,00;15,00");
    expect(csv).toContain("ΣΥΝΟΛΟ;13;10,00;21,60");
  });

  it("a stock take remembers who counted and lists every product with its difference", () => {
    const open = openShift(
      { ...state(), stockTakes: [] },
      { operator: "Γιώργος", float: 0 },
      { id: "s1", now: "2026-12-01T06:00:00.000Z" },
    );
    let s = countStock(
      open,
      { sessionId: "t1", productId: "p1", counted: 7 },
      "2026-12-01T07:00:00.000Z",
    );
    s = countStock(s, { sessionId: "t2", productId: "p2", counted: 5 }, "2026-12-01T09:00:00.000Z");
    expect(stockTakeList(s).map((t) => t.id)).toEqual(["t2", "t1"]);
    const first = stockTakeList(s)[1]!;
    expect(first.operator).toBe("Γιώργος");
    const csv = stockTakeToCsv(first, s.products);
    expect(csv).toContain("Χειριστής;Γιώργος");
    expect(csv).toContain("Cola;111;10;7;-3");
  });
});

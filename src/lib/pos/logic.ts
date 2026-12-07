import {
  TILE_COLORS,
  type CartLine,
  type CashMovement,
  type Delivery,
  type StockTake,
  type StockTakeLine,
  type Catalog,
  type MovementKind,
  type ImportedProduct,
  type PaymentMethod,
  type PosState,
  type Product,
  type QuickGroup,
  type TileColor,
  type Receipt,
  type Shift,
  type ZReport,
} from "./types";

export const ADMIN_PIN = "1234";
export const SHOP_NAME = "ΤΣΙΜΒΡΗΣ ΓΙΩΡΓΟΣ";

export const checkPin = (pin: string) => pin === ADMIN_PIN;

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export const round4 = (n: number) => Math.round((n + Number.EPSILON) * 10000) / 10000;

const moneyFormat = new Intl.NumberFormat("el-GR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
export const formatMoney = (n: number) => `${moneyFormat.format(n)} €`;

export const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("el-GR", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

export const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  cash: "Μετρητά",
  card: "Κάρτα",
  credit: "Πίστωση",
};

/** Lowercase and strip Greek accents so "καφες" finds "Καφές". */
export const normalizeText = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ς/g, "σ").trim();

/** A returned line counts against the receipt. */
const signedQty = (line: CartLine) => (line.refund ? -line.qty : line.qty);

export const lineTotal = (line: CartLine) => round2(line.price * signedQty(line));
export const cartTotal = (lines: CartLine[]) =>
  round2(lines.reduce((sum, l) => sum + l.price * signedQty(l), 0));

/** Turns a receipt line into a return of the product, or back into a sale. */
export const toggleRefund = (cart: CartLine[], productId: string): CartLine[] =>
  cart.map((l) => {
    if (l.productId !== productId) return l;
    const { refund, ...sale } = l;
    return refund ? sale : { ...sale, refund: true };
  });

export const lineText = (l: CartLine) => `${l.refund ? "Επιστροφή " : ""}${l.qty}× ${l.name}`;

export const receiptLabel = (r: Receipt) =>
  r.kind === "waste" ? "Καταστροφή" : PAYMENT_LABEL[r.payment];

export const addToCart = (cart: CartLine[], product: Product): CartLine[] =>
  addQtyToCart(cart, product, 1);

/** Adds several pieces at once, for a quantity typed on the keypad before the product. */
export function addQtyToCart(cart: CartLine[], product: Product, qty: number): CartLine[] {
  const existing = cart.find((l) => l.productId === product.id);
  if (existing) {
    return cart.map((l) => (l.productId === product.id ? { ...l, qty: l.qty + qty } : l));
  }
  return [...cart, { productId: product.id, name: product.name, price: product.price, qty }];
}

export const MAX_TYPED_QTY = 999;

/** A quantity typed on the keypad: whole pieces from 1 to 999, anything else is refused. */
export function parseTypedQty(text: string): number | null {
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return n >= 1 && n <= MAX_TYPED_QTY ? n : null;
}

/** An amount typed on the keypad with a decimal comma, e.g. "4,50". */
export function parseTypedAmount(text: string): number | null {
  if (!/^\d+(,\d{0,2})?$/.test(text)) return null;
  return Number(text.replace(",", "."));
}

export function changeQty(cart: CartLine[], productId: string, delta: number): CartLine[] {
  return cart
    .map((l) => (l.productId === productId ? { ...l, qty: l.qty + delta } : l))
    .filter((l) => l.qty > 0);
}

export const removeLine = (cart: CartLine[], productId: string) =>
  cart.filter((l) => l.productId !== productId);

export const calcChange = (total: number, given: number) => round2(given - total);

export function findByBarcode(products: Product[], code: string): Product | undefined {
  const c = code.trim();
  if (!c) return undefined;
  return products.find((p) => hasBarcode(p, c));
}

export const productBarcodes = (p: Product): string[] =>
  [p.barcode, ...(p.extraBarcodes ?? [])].filter((code) => code !== "");

export const hasBarcode = (p: Product, code: string) =>
  code !== "" && (p.barcode === code || (p.extraBarcodes ?? []).includes(code));

export const stockOf = (p: Product) => p.stock ?? 0;

/** Message for the cashier when the receipt asks for more than is on hand; the sale still goes on. */
export function stockWarning(product: Product, qtyInCart: number): string | null {
  const stock = stockOf(product);
  if (stock >= qtyInCart) return null;
  return stock <= 0 ? `Χωρίς στοκ: ${product.name}` : `Στοκ μόνο ${stock}: ${product.name}`;
}

/** What the goods on hand cost to buy; products with negative stock count as none. */
export const stockValue = (products: Product[]) =>
  round2(products.reduce((sum, p) => sum + Math.max(stockOf(p), 0) * (p.cost ?? 0), 0));

export interface SaleInput {
  payment: PaymentMethod;
  customerId?: string;
  cashGiven?: number;
}

export function completeSale(
  state: PosState,
  input: SaleInput,
  meta: { id: string; now: string },
): PosState {
  if (state.cart.length === 0) throw new Error("Η απόδειξη είναι άδεια.");
  const total = cartTotal(state.cart);
  const receipt: Receipt = {
    id: meta.id,
    number: state.nextNumber,
    createdAt: meta.now,
    lines: state.cart,
    total,
    payment: input.payment,
  };
  let customers = state.customers;

  if (input.payment === "cash" && input.cashGiven !== undefined) {
    if (input.cashGiven < total)
      throw new Error("Το ποσό που δόθηκε είναι μικρότερο από το σύνολο.");
    receipt.cashGiven = round2(input.cashGiven);
    receipt.change = calcChange(total, input.cashGiven);
  }
  if (input.payment === "credit") {
    const customer = state.customers.find((c) => c.id === input.customerId);
    if (!customer) throw new Error("Επιλέξτε πελάτη για την πίστωση.");
    receipt.customerId = customer.id;
    receipt.customerName = customer.name;
    customers = state.customers.map((c) =>
      c.id === customer.id ? { ...c, balance: round2(c.balance + total) } : c,
    );
  }

  return {
    ...state,
    products: takeFromStock(state.products, state.cart),
    customers,
    cart: [],
    receipts: [...state.receipts, receipt],
    nextNumber: state.nextNumber + 1,
  };
}

/** Sold lines leave the stock, returned lines go back into it. */
function takeFromStock(products: Product[], lines: CartLine[], sign: 1 | -1 = 1): Product[] {
  const sold = new Map<string, number>();
  for (const line of lines)
    sold.set(line.productId, (sold.get(line.productId) ?? 0) + sign * signedQty(line));
  return products.map((p) => {
    const qty = sold.get(p.id);
    return qty === undefined ? p : { ...p, stock: stockOf(p) - qty };
  });
}

/**
 * Goods the shop used up itself: the receipt is kept at zero value so the till
 * does not grow, and the stock goes down exactly as with a sale.
 */
export function completeWaste(state: PosState, meta: { id: string; now: string }): PosState {
  if (state.cart.length === 0) throw new Error("Η απόδειξη είναι άδεια.");
  const lines = state.cart.map(({ refund: _refund, ...l }) => ({ ...l, price: 0 }));
  const receipt: Receipt = {
    id: meta.id,
    number: state.nextNumber,
    createdAt: meta.now,
    lines,
    total: 0,
    payment: "cash",
    kind: "waste",
    value: round2(state.cart.reduce((sum, l) => sum + l.price * l.qty, 0)),
  };
  return {
    ...state,
    products: takeFromStock(state.products, lines),
    cart: [],
    receipts: [...state.receipts, receipt],
    nextNumber: state.nextNumber + 1,
  };
}

export function parkCart(state: PosState, meta: { id: string; now: string }): PosState {
  if (state.cart.length === 0) return state;
  return {
    ...state,
    cart: [],
    parked: [...state.parked, { id: meta.id, createdAt: meta.now, lines: state.cart }],
  };
}

/** Brings a parked receipt back; a receipt in progress is parked in its place. */
export function recallParked(
  state: PosState,
  parkedId: string,
  meta: { id: string; now: string },
): PosState {
  const target = state.parked.find((p) => p.id === parkedId);
  if (!target) return state;
  const rest = state.parked.filter((p) => p.id !== parkedId);
  const parked =
    state.cart.length > 0
      ? [...rest, { id: meta.id, createdAt: meta.now, lines: state.cart }]
      : rest;
  return { ...state, cart: target.lines, parked };
}

/** Pays off part or all of a customer's debt; never goes below zero. */
export function settleCustomer(state: PosState, customerId: string, amount: number): PosState {
  return {
    ...state,
    customers: state.customers.map((c) => {
      if (c.id !== customerId) return c;
      const paid = Math.min(Math.max(amount, 0), c.balance);
      return { ...c, balance: round2(c.balance - paid) };
    }),
  };
}

/** Receipts of the running shift; cancelled ones count nowhere. */
export const openReceipts = (receipts: Receipt[]) =>
  receipts.filter((r) => !r.closedAt && !r.voidedAt);

export function shiftSummary(receipts: Receipt[]) {
  const sum = (m: PaymentMethod) =>
    round2(receipts.filter((r) => r.payment === m).reduce((s, r) => s + r.total, 0));
  const cash = sum("cash");
  const card = sum("card");
  const credit = sum("credit");
  const wasted = receipts.filter((r) => r.kind === "waste");
  const waste = wasted.length;
  return {
    count: receipts.length - waste,
    waste,
    wasteValue: round2(wasted.reduce((s, r) => s + (r.value ?? 0), 0)),
    cash,
    card,
    credit,
    total: round2(cash + card + credit),
  };
}

export const MOVEMENT_LABEL: Record<MovementKind, string> = {
  payment: "Πληρωμή",
  collection: "Είσπραξη",
  withdrawal: "Ανάληψη",
  deposit: "Κατάθεση",
};

/** Payments and collections name who the money went to or came from. */
export const movementNeedsParty = (kind: MovementKind) =>
  kind === "payment" || kind === "collection";

export const openMovements = (movements: CashMovement[]) =>
  movements.filter((m) => !m.closedAt && !m.voidedAt);

export function movementTotals(movements: CashMovement[]) {
  const sum = (kind: MovementKind) =>
    round2(movements.filter((m) => m.kind === kind).reduce((s, m) => s + m.amount, 0));
  return {
    payments: sum("payment"),
    collections: sum("collection"),
    withdrawals: sum("withdrawal"),
    deposits: sum("deposit"),
  };
}

/**
 * Cash that should be in the drawer: starting float + cash sales + collections + deposits
 * − payments − withdrawals.
 */
export const expectedDrawer = (
  cashSales: number,
  t: { payments: number; collections: number; withdrawals: number; deposits: number },
  float = 0,
) => round2(float + cashSales + t.collections + t.deposits - t.payments - t.withdrawals);

export const DEFAULT_VARIANCE_LIMIT = 10;
export const varianceLimitOf = (state: PosState) => state.varianceLimit ?? DEFAULT_VARIANCE_LIMIT;

/** Counted cash minus expected cash: negative when money is missing. */
export const cashVariance = (counted: number, expected: number) => round2(counted - expected);

/** A difference at or over the limit, either way, must be confirmed before the shift closes. */
export const overVarianceLimit = (variance: number, limit: number) =>
  variance !== 0 && Math.abs(variance) >= limit;

export function setVarianceLimit(state: PosState, limit: number): PosState {
  if (!(limit >= 0)) throw new Error("Το όριο δεν είναι έγκυρο.");
  return { ...state, varianceLimit: round2(limit) };
}

export const formatSigned = (n: number) => `${n > 0 ? "+" : ""}${formatMoney(n)}`;

/** Offered as operator at the next opening. */
export const lastOperator = (state: PosState) =>
  state.shift?.operator ?? state.zReports.at(-1)?.operator ?? "admin";

/**
 * Starts a shift. The float is what the operator typed now: nothing is carried over
 * from the shift before.
 */
export function openShift(
  state: PosState,
  input: { operator: string; float: number },
  meta: { id: string; now: string },
): PosState {
  if (state.shift) throw new Error("Υπάρχει ήδη ανοιχτή βάρδια.");
  const operator = input.operator.trim();
  if (!operator) throw new Error("Γράψτε τον χειριστή.");
  if (!(input.float >= 0)) throw new Error("Γράψτε το ποσό έναρξης της βάρδιας.");
  const shift: Shift = {
    id: meta.id,
    number: state.closures.length + state.zReports.length + 1,
    openedAt: meta.now,
    operator,
    float: round2(input.float),
  };
  return { ...state, shift };
}

/** An amount typed in a form field, with comma or dot: "12,5", "12.50". */
export function parseAmountText(text: string): number | null {
  const s = text.trim().replace(",", ".");
  return /^\d+(\.\d{1,2})?$/.test(s) ? Number(s) : null;
}

export function addMovement(
  state: PosState,
  input: { kind: MovementKind; amount: number; party?: string; note?: string },
  meta: { id: string; now: string },
): PosState {
  if (!(input.amount > 0)) throw new Error("Γράψτε το ποσό.");
  const party = movementNeedsParty(input.kind) ? (input.party ?? "").trim() : "";
  if (movementNeedsParty(input.kind) && !party) throw new Error("Γράψτε τον συναλλασσόμενο.");
  const note = (input.note ?? "").trim();
  const movement: CashMovement = {
    id: meta.id,
    createdAt: meta.now,
    kind: input.kind,
    amount: round2(input.amount),
    ...(party ? { party } : {}),
    ...(note ? { note } : {}),
  };
  return {
    ...state,
    movements: [...state.movements, movement],
    parties: rememberParty(state.parties, party),
  };
}

/** A name typed once is offered again; the same name in other letter case is not added twice. */
const rememberParty = (parties: string[], party: string) =>
  !party || parties.some((p) => normalizeText(p) === normalizeText(party))
    ? parties
    : [...parties, party];

/** Every closed shift, oldest first; shifts closed before Z reports existed come first. */
export function zReportList(state: PosState): ZReport[] {
  const old = state.closures.map((c, i) => ({
    id: c.id,
    number: i + 1,
    shift: i + 1,
    closedAt: c.closedAt,
    count: c.count,
    total: c.total,
    cash: c.cash,
    card: c.card,
    credit: c.credit,
    waste: c.waste ?? 0,
    wasteValue: 0,
    payments: 0,
    collections: 0,
    withdrawals: 0,
    deposits: 0,
    expectedCash: c.cash,
  }));
  return [...old, ...state.zReports];
}

/** The Z report the running shift would give if it were closed now. */
export function draftZReport(state: PosState, meta: { id: string; now: string }): ZReport {
  const summary = shiftSummary(openReceipts(state.receipts));
  const moves = movementTotals(openMovements(state.movements));
  const shift = state.shift;
  const number = state.closures.length + state.zReports.length + 1;
  return {
    id: meta.id,
    number,
    shift: number,
    closedAt: meta.now,
    ...summary,
    ...moves,
    expectedCash: expectedDrawer(summary.cash, moves, shift?.float ?? 0),
    ...(shift ? { openedAt: shift.openedAt, operator: shift.operator, float: shift.float } : {}),
  };
}

export const hasOpenShift = (state: PosState) =>
  state.shift !== undefined ||
  openReceipts(state.receipts).length > 0 ||
  openMovements(state.movements).length > 0;

/**
 * Files the shift report and leaves no shift open. `counted` is the cash found in the
 * drawer; the report keeps it with its difference from the expected cash.
 */
export function closeShift(
  state: PosState,
  meta: { id: string; now: string },
  counted?: number,
): PosState {
  if (!hasOpenShift(state)) return state;
  if (counted !== undefined && !(counted >= 0)) {
    throw new Error("Γράψτε το ποσό που μετρήσατε στο συρτάρι.");
  }
  const close = <T extends { closedAt?: string }>(x: T): T =>
    x.closedAt ? x : { ...x, closedAt: meta.now };
  const draft = draftZReport(state, meta);
  const report: ZReport =
    counted === undefined
      ? draft
      : {
          ...draft,
          counted: round2(counted),
          variance: cashVariance(counted, draft.expectedCash),
        };
  const { shift: _shift, ...rest } = state;
  return {
    ...rest,
    receipts: state.receipts.map(close),
    movements: state.movements.map(close),
    zReports: [...state.zReports, report],
  };
}

export const receiptsOfZ = (receipts: Receipt[], report: ZReport) =>
  receipts.filter((r) => r.closedAt === report.closedAt && !r.voidedAt);

/** The calendar day of a moment on this device, as YYYY-MM-DD. */
export function dayKey(iso: string): string {
  const d = new Date(iso);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

export type Period = "day" | "week" | "month";

/** Today, the last 7 days or the last 30 days, as day keys with both ends included. */
export function periodRange(period: Period, now: string): { from: string; to: string } {
  const start = new Date(now);
  start.setDate(start.getDate() - (period === "day" ? 0 : period === "week" ? 6 : 29));
  return { from: dayKey(start.toISOString()), to: dayKey(now) };
}

export interface ShiftFilter {
  from?: string;
  to?: string;
  operator?: string;
  /** Only shifts whose counted cash differed from the expected cash. */
  withVariance?: boolean;
}

/** Closed shifts by closing day (YYYY-MM-DD, both ends included) and operator. */
export function filterShifts(reports: ZReport[], f: ShiftFilter): ZReport[] {
  const who = normalizeText(f.operator ?? "");
  return reports.filter((z) => {
    const day = dayKey(z.closedAt);
    if (f.from && day < f.from) return false;
    if (f.to && day > f.to) return false;
    if (who && !normalizeText(z.operator ?? "").includes(who)) return false;
    return !f.withVariance || (z.variance ?? 0) !== 0;
  });
}

export const formatDate = (iso: string) => new Date(iso).toLocaleDateString("el-GR");

const csvCell = (v: string | number) => {
  const s = typeof v === "number" ? moneyFormat.format(v).replace(/\./g, "") : v;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/**
 * The Z report for the accountant, then the receipts it covers. Semicolon-separated
 * with decimal commas and a BOM, which is what Greek Excel opens cleanly.
 */
export function zReportToCsv(report: ZReport, receipts: Receipt[]): string {
  const rows: (string | number)[][] = [
    ["ΚΛΕΙΣΙΜΟ ΒΑΡΔΙΑΣ", SHOP_NAME],
    ["Βάρδια", String(report.shift)],
    ["Ημερομηνία", formatDate(report.closedAt)],
    ["Ώρα", formatTime(report.closedAt)],
    ...(report.operator ? [["Χειριστής", report.operator]] : []),
    [],
    ["Τζίρος", report.total],
    ["Αποδείξεις", String(report.count)],
    ["Μετρητά", report.cash],
    ["Κάρτα (POS)", report.card],
    ...(report.credit !== 0 ? [["Πίστωση", report.credit]] : []),
    [],
    ["Πληρωμές", report.payments],
    ["Εισπράξεις", report.collections],
    ["Αναλήψεις", report.withdrawals],
    ["Καταθέσεις", report.deposits],
    ...(report.float !== undefined ? [["Αρχική μαγιά", report.float]] : []),
    ["Αναμενόμενα μετρητά συρταριού", report.expectedCash],
    ...(report.counted !== undefined ? [["Καταμετρημένα μετρητά", report.counted]] : []),
    ...(report.variance !== undefined ? [["Διαφορά", report.variance]] : []),
    [],
    ["Αποδείξεις καταστροφής", String(report.waste)],
    ["Αξία καταστροφής", report.wasteValue],
  ];
  if (receipts.length > 0) {
    rows.push(
      [],
      ["Αρ. απόδειξης", "Ημερομηνία", "Ώρα", "Τρόπος πληρωμής", "Πελάτης", "Είδη", "Σύνολο"],
    );
    for (const r of receipts) {
      rows.push([
        String(r.number),
        formatDate(r.createdAt),
        formatTime(r.createdAt),
        receiptLabel(r),
        r.customerName ?? "",
        r.lines.map(lineText).join(", "),
        r.total,
      ]);
    }
  }
  return "\uFEFF" + rows.map((row) => row.map(csvCell).join(";")).join("\r\n");
}

/**
 * Adds imported products. A row matching an existing product (same barcode, or
 * same name when it has no barcode) updates it instead of creating a duplicate.
 */
export function applyImport(
  state: PosState,
  rows: ImportedProduct[],
  makeId: () => string,
): { state: PosState; added: number; updated: number } {
  const categories = [...state.categories];
  const products = [...state.products];
  let added = 0;
  let updated = 0;

  const categoryId = (name: string) => {
    const wanted = normalizeText(name || "Γενικά");
    const found = categories.find((c) => normalizeText(c.name) === wanted);
    if (found) return found.id;
    const created = { id: makeId(), name: name.trim() || "Γενικά" };
    categories.push(created);
    return created.id;
  };

  for (const row of rows) {
    const barcode = row.barcode.trim();
    const name = row.name.trim();
    const index = products.findIndex((p) =>
      barcode ? hasBarcode(p, barcode) : normalizeText(p.name) === normalizeText(name),
    );
    const existing = index >= 0 ? products[index] : undefined;
    const extra = {
      ...(row.stock !== undefined ? { stock: row.stock } : {}),
      ...(row.cost !== undefined ? { cost: round4(row.cost) } : {}),
    };
    if (existing) {
      products[index] = {
        ...existing,
        name,
        price: round2(row.price),
        barcode: existing.barcode || barcode,
        categoryId: row.category.trim() ? categoryId(row.category) : existing.categoryId,
        ...extra,
      };
      updated++;
    } else {
      const catId = categoryId(row.category);
      const colorIndex = categories.findIndex((c) => c.id === catId) % TILE_COLORS.length;
      products.push({
        id: makeId(),
        name,
        barcode,
        price: round2(row.price),
        categoryId: catId,
        color: TILE_COLORS[colorIndex] ?? "slate",
        ...extra,
      });
      added++;
    }
  }
  return { state: { ...state, categories, products }, added, updated };
}

const DEMO_PRODUCT = /^p([1-9]|1[0-8])$/;
const DEMO_CATEGORY = /^cat-(coffee|drinks|cigs|misc)$/;

/**
 * Puts the shop's own product list on the device, once per version. The sample
 * products are removed; products the user already has (same name) are kept as
 * they are, and a barcode already in use is not given to a second product.
 * Products from an earlier version only get the stock and purchase price they lack.
 */
export function installCatalog(state: PosState, catalog: Catalog, version: number): PosState {
  if ((state.catalogVersion ?? 0) >= version) return state;
  const products = state.products.filter((p) => !DEMO_PRODUCT.test(p.id));
  const categories = state.categories.filter(
    (c) => !DEMO_CATEGORY.test(c.id) || products.some((p) => p.categoryId === c.id),
  );
  const names = new Set(products.map((p) => normalizeText(p.name)));
  const usedCodes = new Set(products.flatMap(productBarcodes));
  const categoryIds = new Map(categories.map((c) => [normalizeText(c.name), c.id]));
  const installedAt = new Map(products.map((p, i) => [p.id, i]));

  const catalogCategory = catalog.categories.map((name, index) => {
    const known = categoryIds.get(normalizeText(name));
    if (known) return { id: known, position: categories.findIndex((c) => c.id === known) };
    const id = `kc${index}`;
    categoryIds.set(normalizeText(name), id);
    return { id, position: categories.push({ id, name }) - 1 };
  });

  catalog.products.forEach(([name, price, categoryIndex, barcodes, stock, cost], index) => {
    const at = installedAt.get(`k${index}`);
    const installed = at === undefined ? undefined : products[at];
    if (at !== undefined && installed) {
      products[at] = {
        ...installed,
        ...(installed.stock === undefined && stock !== undefined ? { stock } : {}),
        ...(installed.cost === undefined && cost !== undefined ? { cost } : {}),
      };
      return;
    }
    const category = catalogCategory[categoryIndex];
    if (!category || names.has(normalizeText(name))) return;
    const codes = barcodes.filter((code) => code !== "" && !usedCodes.has(code));
    codes.forEach((code) => usedCodes.add(code));
    products.push({
      id: `k${index}`,
      name,
      barcode: codes[0] ?? "",
      ...(codes.length > 1 ? { extraBarcodes: codes.slice(1) } : {}),
      price: round2(price),
      ...(stock !== undefined ? { stock } : {}),
      ...(cost !== undefined ? { cost } : {}),
      categoryId: category.id,
      color: TILE_COLORS[category.position % TILE_COLORS.length] ?? "slate",
    });
  });
  return { ...state, products, categories, catalogVersion: version };
}

/** The owner's eight bottom-row buttons, for products that have no barcode. */
export const QUICK_GROUP_NAMES = [
  "ΠΑΙΧΝΙΔΙΑ2",
  "ΠΑΙΧΝΙΔΙΑ",
  "Μπισκ/Καραμελες",
  "ΤΣΙΧΛΕΣ",
  "Διαφορα",
  "Ποτα",
  "Ξ.ΚΑΡΠΟΙ Καφεδες",
  "ΕΙΣΙΤ.&ΚΑΡΤΕΣ",
] as const;

/** They start empty: the owner fills them from the sale screen. */
export const defaultQuickGroups = (): QuickGroup[] =>
  QUICK_GROUP_NAMES.map((name, i) => ({
    id: `q${i + 1}`,
    name,
    color: TILE_COLORS[i % TILE_COLORS.length] ?? "slate",
    productIds: [],
  }));

const mapGroup = (state: PosState, groupId: string, fn: (ids: string[]) => string[]): PosState => ({
  ...state,
  quickGroups: state.quickGroups.map((g) =>
    g.id === groupId ? { ...g, productIds: fn(g.productIds) } : g,
  ),
});

/** Puts a product under a bottom-row button; a product appears there only once. */
export function addToQuickGroup(state: PosState, groupId: string, productId: string): PosState {
  const group = state.quickGroups.find((g) => g.id === groupId);
  if (!group || group.productIds.includes(productId)) return state;
  if (!state.products.some((p) => p.id === productId)) return state;
  return mapGroup(state, groupId, (ids) => [...ids, productId]);
}

/** Takes the product off the button only; the product itself stays in the shop's list. */
export const removeFromQuickGroup = (state: PosState, groupId: string, productId: string) =>
  mapGroup(state, groupId, (ids) => ids.filter((id) => id !== productId));

/** Makes a new bottom-row button with no products yet; the name must not be empty. */
export function createQuickGroup(
  state: PosState,
  name: string,
  color: TileColor,
  makeId: () => string,
): PosState {
  const clean = name.trim();
  if (!clean) throw new Error("Γράψτε το όνομα της συντόμευσης.");
  const group: QuickGroup = { id: makeId(), name: clean, color, productIds: [] };
  return { ...state, quickGroups: [...state.quickGroups, group] };
}

/** Changes the name and/or the colour of a button; its products stay as they are. */
export function updateQuickGroup(
  state: PosState,
  groupId: string,
  data: { name?: string; color?: TileColor },
): PosState {
  const name = data.name === undefined ? undefined : data.name.trim();
  if (name === "") throw new Error("Γράψτε το όνομα της συντόμευσης.");
  return {
    ...state,
    quickGroups: state.quickGroups.map((g) =>
      g.id === groupId
        ? { ...g, name: name ?? g.name, color: data.color ?? g.color }
        : g,
    ),
  };
}

/** Removes a button only; its products stay in the shop's list. */
export const deleteQuickGroup = (state: PosState, groupId: string): PosState => ({
  ...state,
  quickGroups: state.quickGroups.filter((g) => g.id !== groupId),
});

/** Puts the buttons in the given order; any button not listed goes to the end, none is lost. */
export function reorderQuickGroups(state: PosState, groupIds: string[]): PosState {
  const byId = new Map(state.quickGroups.map((g) => [g.id, g]));
  const ordered = groupIds.flatMap((id) => byId.get(id) ?? []);
  const listed = new Set(groupIds);
  const rest = state.quickGroups.filter((g) => !listed.has(g.id));
  return { ...state, quickGroups: [...ordered, ...rest] };
}

/** A new product without barcode, made straight from the sale screen and placed under a button. */
export function createQuickProduct(
  state: PosState,
  groupId: string,
  input: { name: string; price: number },
  makeId: () => string,
): PosState {
  const group = state.quickGroups.find((g) => g.id === groupId);
  const name = input.name.trim();
  if (!group) throw new Error("Η κατηγορία δεν υπάρχει.");
  if (!name) throw new Error("Γράψτε το όνομα του προϊόντος.");
  if (!(input.price >= 0)) throw new Error("Η τιμή δεν είναι έγκυρη.");
  const same = state.products.find((p) => normalizeText(p.name) === normalizeText(name));
  if (same) return addToQuickGroup(state, groupId, same.id);
  let categories = state.categories;
  let category = categories.find((c) => normalizeText(c.name) === normalizeText(group.name));
  if (!category) {
    category = { id: makeId(), name: group.name };
    categories = [...categories, category];
  }
  const product: Product = {
    id: makeId(),
    name,
    barcode: "",
    price: round2(input.price),
    stock: 0,
    categoryId: category.id,
    color: group.color,
  };
  return addToQuickGroup(
    { ...state, categories, products: [...state.products, product] },
    groupId,
    product.id,
  );
}

/** The owner's regular suppliers, offered on every device before any name has been typed. */
export const KNOWN_SUPPLIERS = [
  "ΑΝΘΥΜΙΑΔΗΣ ΗΛΙΑΣ",
  "ΘΕΟΔΟΣΙΑΔΗΣ ΚΥΡ. ΘΕΟΔΩΡΟΣ",
  "ΜΑΡΙΑ ΚΑΙ ΔΗΜΗΤΡΑ ΣΟΛΑΚΙΔΟΥ ΟΕ",
] as const;

/** Every supplier or payer name to choose from: the regular ones, then those typed on this device. */
export const partyOptions = (state: PosState): string[] =>
  state.parties.reduce(rememberParty, [...KNOWN_SUPPLIERS] as string[]);

/** Names containing what was typed, those starting with it first; all of them when nothing is typed. */
export function suggestParties(options: string[], text: string): string[] {
  const q = normalizeText(text);
  if (!q) return options;
  const starts = (name: string) => Number(normalizeText(name).startsWith(q));
  return options
    .filter((name) => normalizeText(name).includes(q))
    .sort((a, b) => starts(b) - starts(a));
}

export type FindMode = "name" | "barcode";

/** Products to suggest while typing: by part of the name, or by the digits of any of their barcodes. */
export function searchProducts(
  products: Product[],
  text: string,
  mode: FindMode,
  limit = 30,
): Product[] {
  const q = mode === "name" ? normalizeText(text) : text.trim();
  if (!q) return [];
  const key = (p: Product) => (mode === "name" ? [normalizeText(p.name)] : productBarcodes(p));
  const starts = (p: Product) => Number(key(p).some((k) => k.startsWith(q)));
  return products
    .filter((p) => key(p).some((k) => k.includes(q)))
    .sort((a, b) => starts(b) - starts(a))
    .slice(0, limit);
}

/**
 * Notes a delivery from a supplier. Money paid for it leaves the drawer as a payment of
 * the running shift; the stock is not touched here.
 */
export function receiveDelivery(
  state: PosState,
  input: { supplier: string; docNumber?: string; note?: string; paid?: number },
  meta: { id: string; now: string },
): PosState {
  const supplier = input.supplier.trim();
  if (!supplier) throw new Error("Διαλέξτε προμηθευτή.");
  const paid = round2(input.paid ?? 0);
  if (!(paid >= 0)) throw new Error("Το ποσό πληρωμής δεν είναι έγκυρο.");
  const docNumber = (input.docNumber ?? "").trim();
  const note = (input.note ?? "").trim();
  const delivery: Delivery = {
    id: meta.id,
    createdAt: meta.now,
    supplier,
    paid,
    ...(docNumber ? { docNumber } : {}),
    ...(note ? { note } : {}),
    ...(state.shift ? { operator: state.shift.operator } : {}),
  };
  const reason = ["Παραλαβή", docNumber && `παρ. ${docNumber}`, note].filter(Boolean).join(" · ");
  const next =
    paid > 0
      ? addMovement(
          state,
          { kind: "payment", amount: paid, party: supplier, note: reason },
          { id: `${meta.id}-pay`, now: meta.now },
        )
      : { ...state, parties: rememberParty(state.parties, supplier) };
  return { ...next, deliveries: [...state.deliveries, delivery] };
}

/** Pieces counted on the shelf: a whole number, zero included. */
export function parseCount(text: string): number | null {
  const s = text.trim();
  return /^\d{1,5}$/.test(s) ? Number(s) : null;
}

/**
 * Stock take: what was counted becomes the product's stock, and the change is kept
 * under the counting round it belongs to.
 */
export function countStock(
  state: PosState,
  input: { sessionId: string; productId: string; counted: number },
  now: string,
): PosState {
  const product = state.products.find((p) => p.id === input.productId);
  if (!product) throw new Error("Το προϊόν δεν υπάρχει.");
  if (!Number.isInteger(input.counted) || input.counted < 0) {
    throw new Error("Γράψτε πόσα τεμάχια μετρήσατε.");
  }
  const take = state.stockTakes.find((t) => t.id === input.sessionId) ?? {
    id: input.sessionId,
    startedAt: now,
    finishedAt: now,
    ...(state.shift ? { operator: state.shift.operator } : {}),
    lines: [],
  };
  // Counted again in the same round: the stock from before the round started is kept.
  const earlier = take.lines.find((l) => l.productId === product.id);
  const line: StockTakeLine = {
    productId: product.id,
    name: product.name,
    before: earlier?.before ?? stockOf(product),
    after: input.counted,
  };
  const updated: StockTake = {
    ...take,
    finishedAt: now,
    lines: [...take.lines.filter((l) => l.productId !== product.id), line],
  };
  return {
    ...state,
    products: state.products.map((p) => (p.id === product.id ? { ...p, stock: input.counted } : p)),
    stockTakes: [...state.stockTakes.filter((t) => t.id !== take.id), updated],
  };
}

export const formatTimeSec = (iso: string) =>
  new Date(iso).toLocaleTimeString("el-GR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });

/** The newest receipt that still counts, for the "previous transaction" figures. */
export const lastReceipt = (state: PosState) => state.receipts.filter((r) => !r.voidedAt).at(-1);

export type LedgerKind = "sale" | "waste" | MovementKind;

export const LEDGER_KINDS: LedgerKind[] = [
  "sale",
  "payment",
  "collection",
  "deposit",
  "withdrawal",
  "waste",
];

/** Short names for the type filter. */
export const LEDGER_FILTER_LABEL: Record<LedgerKind, string> = {
  sale: "Πώληση",
  waste: "Καταστροφή",
  ...MOVEMENT_LABEL,
};

/** The document name shown on each transaction. */
export const LEDGER_LABEL: Record<LedgerKind, string> = {
  sale: "Απόδειξη Λιανικής",
  waste: "Απόδειξη Καταστροφής",
  payment: "Πληρωμή Προμηθευτή",
  collection: "Είσπραξη",
  withdrawal: "Ανάληψη",
  deposit: "Κατάθεση",
};

/** Movements show a plain reason only: no supplier, document number or note. */
const MOVEMENT_REASON: Record<MovementKind, string> = {
  payment: "Πληρωμή τιμολογίου",
  collection: "Είσπραξη",
  withdrawal: "Ανάληψη",
  deposit: "Κατάθεση",
};

const MOVEMENT_SIGN: Record<MovementKind, 1 | -1> = {
  payment: -1,
  collection: 1,
  withdrawal: -1,
  deposit: 1,
};

/** One row of "previous transactions": a receipt or a cash movement. */
export interface LedgerEntry {
  id: string;
  source: "receipt" | "movement";
  kind: LedgerKind;
  at: string;
  /** Receipt number; movements have none. */
  number?: number;
  /** Positive when money came in, negative when it went out. */
  amount: number;
  payment: PaymentMethod;
  lines: CartLine[];
  /** Shown instead of products on a movement. */
  reason: string;
  voided: boolean;
  /** Its shift has closed, so it can no longer be cancelled. */
  locked: boolean;
}

/** Everything that happened on one day (YYYY-MM-DD), newest first. */
export function ledgerOfDay(
  state: PosState,
  filter: { day: string; kind?: LedgerKind; text?: string },
): LedgerEntry[] {
  const q = normalizeText(filter.text ?? "");
  const receipts: LedgerEntry[] = state.receipts.map((r) => ({
    id: r.id,
    source: "receipt",
    kind: r.kind === "waste" ? "waste" : "sale",
    at: r.createdAt,
    number: r.number,
    amount: r.total,
    payment: r.payment,
    lines: r.lines,
    reason: "",
    voided: r.voidedAt !== undefined,
    locked: r.closedAt !== undefined,
  }));
  const movements: LedgerEntry[] = state.movements.map((m) => ({
    id: m.id,
    source: "movement",
    kind: m.kind,
    at: m.createdAt,
    amount: round2(MOVEMENT_SIGN[m.kind] * m.amount),
    payment: "cash",
    lines: [],
    reason: MOVEMENT_REASON[m.kind],
    voided: m.voidedAt !== undefined,
    locked: m.closedAt !== undefined,
  }));
  return [...receipts, ...movements]
    .filter((e) => dayKey(e.at) === filter.day)
    .filter((e) => !filter.kind || e.kind === filter.kind)
    .filter(
      (e) =>
        !q ||
        String(e.number ?? "") === q ||
        e.lines.some((l) => normalizeText(l.name).includes(q)) ||
        normalizeText(e.reason).includes(q),
    )
    .sort((a, b) => b.at.localeCompare(a.at));
}

const SHIFT_CLOSED = "Η βάρδια αυτής της συναλλαγής έχει κλείσει και δεν ακυρώνεται.";

/** Cancels a receipt of the running shift: its money no longer counts and its stock goes back. */
export function voidReceipt(state: PosState, receiptId: string, now: string): PosState {
  const receipt = state.receipts.find((r) => r.id === receiptId);
  if (!receipt || receipt.voidedAt) return state;
  if (receipt.closedAt) throw new Error(SHIFT_CLOSED);
  return {
    ...state,
    products: takeFromStock(state.products, receipt.lines, -1),
    customers:
      receipt.payment === "credit" && receipt.customerId
        ? state.customers.map((c) =>
            c.id === receipt.customerId ? { ...c, balance: round2(c.balance - receipt.total) } : c,
          )
        : state.customers,
    receipts: state.receipts.map((r) => (r.id === receiptId ? { ...r, voidedAt: now } : r)),
  };
}

/** Cancels a cash movement of the running shift; a delivery paid by it becomes unpaid. */
export function voidMovement(state: PosState, movementId: string, now: string): PosState {
  const movement = state.movements.find((m) => m.id === movementId);
  if (!movement || movement.voidedAt) return state;
  if (movement.closedAt) throw new Error(SHIFT_CLOSED);
  return {
    ...state,
    movements: state.movements.map((m) => (m.id === movementId ? { ...m, voidedAt: now } : m)),
    deliveries: state.deliveries.map((d) => (`${d.id}-pay` === movementId ? { ...d, paid: 0 } : d)),
  };
}

/**
 * Starts a return from an old receipt: its sold lines are put on the empty receipt as
 * returns, for the cashier to take off whatever is not coming back.
 */
export function refundToCart(state: PosState, receiptId: string): PosState {
  const receipt = state.receipts.find((r) => r.id === receiptId);
  const lines = (receipt?.lines ?? []).filter((l) => !l.refund);
  if (!receipt || receipt.voidedAt || receipt.kind === "waste" || lines.length === 0) {
    throw new Error("Σε αυτή τη συναλλαγή δεν γίνεται επιστροφή.");
  }
  if (state.cart.length > 0) {
    throw new Error("Ολοκληρώστε ή βάλτε σε αναμονή την τρέχουσα απόδειξη πρώτα.");
  }
  return { ...state, cart: lines.map((l) => ({ ...l, refund: true })) };
}

export type StockFilter = "all" | "in" | "low" | "out";

/** Still on the shelf, but at or under the alert level the owner set for it. */
export const isLowStock = (p: Product) =>
  p.lowStock !== undefined && stockOf(p) > 0 && stockOf(p) <= p.lowStock;

export const matchesStock = (p: Product, filter: StockFilter) =>
  filter === "in"
    ? stockOf(p) > 0
    : filter === "low"
      ? isLowStock(p)
      : filter === "out"
        ? stockOf(p) <= 0
        : true;

export interface ProductFilter {
  /** Part of the name, or part of any of the product's barcodes. */
  text?: string;
  categoryId?: string;
  supplier?: string;
  stock?: StockFilter;
}

/** The back-office product list: every given condition must hold. */
export function filterProducts(products: Product[], f: ProductFilter): Product[] {
  const q = normalizeText(f.text ?? "");
  const code = (f.text ?? "").trim();
  const supplier = normalizeText(f.supplier ?? "");
  return products.filter(
    (p) =>
      matchesStock(p, f.stock ?? "all") &&
      (!f.categoryId || p.categoryId === f.categoryId) &&
      (!supplier || (p.suppliers ?? []).some((name) => normalizeText(name) === supplier)) &&
      (!q || normalizeText(p.name).includes(q) || productBarcodes(p).some((c) => c.includes(code))),
  );
}

/** Supplier names to pick from: the known ones, those typed at the till, active profiles and those set on products. */
export const supplierOptions = (state: PosState): string[] =>
  [
    ...state.suppliers.filter((x) => x.active).map((x) => x.name),
    ...state.products.flatMap((p) => p.suppliers ?? []),
  ].reduce(rememberParty, partyOptions(state));

export interface StockRow {
  name: string;
  /** Pieces on hand, what they cost to buy and what they sell for. */
  units: number;
  cost: number;
  retail: number;
}

/**
 * Goods on hand per category, by name, with the shop total. A product with negative
 * stock counts as none, as in `stockValue`.
 */
export function stockByCategory(state: Pick<PosState, "products" | "categories">): {
  rows: StockRow[];
  total: StockRow;
} {
  const names = new Map(state.categories.map((c) => [c.id, c.name]));
  const groups = new Map<string, StockRow>();
  const total: StockRow = { name: "Σύνολο", units: 0, cost: 0, retail: 0 };
  for (const p of state.products) {
    const name = names.get(p.categoryId) ?? "Χωρίς κατηγορία";
    const row = groups.get(name) ?? { name, units: 0, cost: 0, retail: 0 };
    const units = Math.max(stockOf(p), 0);
    for (const sum of [row, total]) {
      sum.units += units;
      sum.cost += units * (p.cost ?? 0);
      sum.retail += units * p.price;
    }
    groups.set(name, row);
  }
  const rounded = (r: StockRow): StockRow => ({
    ...r,
    cost: round2(r.cost),
    retail: round2(r.retail),
  });
  return {
    rows: [...groups.values()].map(rounded).sort((a, b) => a.name.localeCompare(b.name, "el")),
    total: rounded(total),
  };
}

/** What the stock would leave if all of it sold: in euros and as a share of the retail value. */
export function stockMargin(total: StockRow): { profit: number; percent: number } {
  const profit = round2(total.retail - total.cost);
  return { profit, percent: total.retail > 0 ? round2((profit / total.retail) * 100) : 0 };
}

export const csvText = (rows: (string | number)[][]) =>
  "\uFEFF" + rows.map((row) => row.map(csvCell).join(";")).join("\r\n");

const formatPercent = (n: number) => `${moneyFormat.format(n)}%`;

/** The stock per category for the accountant, in the same file format as the Z report. */
export function stockReportToCsv(
  report: { rows: StockRow[]; total: StockRow },
  now: string,
): string {
  const margin = stockMargin(report.total);
  const line = (r: StockRow, name = r.name) => [name, String(r.units), r.cost, r.retail];
  return csvText([
    ["ΑΠΟΘΕΜΑ ΚΑΤΑΣΤΗΜΑΤΟΣ", SHOP_NAME],
    ["Ημερομηνία", `${formatDate(now)} ${formatTime(now)}`],
    [],
    ["Κατηγορία", "Στοκ (τεμάχια)", "Αξία αγοράς", "Αξία λιανικής"],
    ...report.rows.map((r) => line(r)),
    line(report.total, "ΣΥΝΟΛΟ"),
    [],
    ["Αναμενόμενο μικτό κέρδος", margin.profit],
    ["Ποσοστό επί της λιανικής", formatPercent(margin.percent)],
  ]);
}

/** Counted products and pieces of one stock take. */
export const stockTakeTotals = (take: StockTake) => ({
  items: take.lines.length,
  pieces: take.lines.reduce((sum, l) => sum + l.after, 0),
});

export const formatSignedCount = (n: number) => `${n > 0 ? "+" : ""}${n}`;

/** Stock takes with the newest first. */
export const stockTakeList = (state: PosState): StockTake[] =>
  [...state.stockTakes].sort((a, b) => b.finishedAt.localeCompare(a.finishedAt));

/** One stock take line by line; barcodes come from the products as they are now. */
export function stockTakeToCsv(take: StockTake, products: Product[]): string {
  const barcode = new Map(products.map((p) => [p.id, p.barcode]));
  const totals = stockTakeTotals(take);
  return csvText([
    ["ΑΠΟΓΡΑΦΗ", SHOP_NAME],
    ["Ημερομηνία", `${formatDate(take.finishedAt)} ${formatTime(take.finishedAt)}`],
    ...(take.operator ? [["Χειριστής", take.operator]] : []),
    ["Είδη", String(totals.items)],
    ["Τεμάχια", String(totals.pieces)],
    [],
    ["Προϊόν", "Barcode", "Προηγούμενο στοκ", "Καταμέτρηση", "Διαφορά"],
    ...take.lines.map((l) => [
      l.name,
      barcode.get(l.productId) ?? "",
      String(l.before),
      String(l.after),
      formatSignedCount(l.after - l.before),
    ]),
  ]);
}

import {
  SHOP_NAME,
  addMovement,
  csvText,
  dayKey,
  formatDate,
  formatTime,
  lastOperator,
  normalizeText,
  round2,
  round4,
  stockOf,
  supplierOptions,
} from "./logic";
import type {
  Delivery,
  OrderLine,
  PosState,
  Product,
  PurchaseOrder,
  Supplier,
  SupplierLink,
  SupplyDoc,
  SupplyDocKind,
  SupplyDocType,
  SupplyLine,
} from "./types";

type Meta = { id: string; now: string };

export const sameName = (a: string, b: string) => normalizeText(a) === normalizeText(b);
const sameDoc = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The shop's category names end with their VAT rate, e.g. "ΣΟΚΟΛΑΤΕΣ 13,0 %". */
export function vatOfCategory(name: string): number {
  const rate = /(\d+(?:[.,]\d+)?)\s*%\s*$/.exec(name)?.[1];
  return rate === undefined ? 24 : Number(rate.replace(",", "."));
}

export const DOC_TYPE_LABEL: Record<SupplyDocType, string> = {
  invoice: "Τιμολόγιο παραλαβής",
  note: "Δελτίο αποστολής",
  credit: "Πιστωτικό τιμολόγιο αγοράς",
};

export const ORDER_STATUS_LABEL: Record<PurchaseOrder["status"], string> = {
  draft: "Προσχέδιο",
  executed: "Εκτελεσμένη",
  received: "Παρελήφθη",
};

/** "2026-11-30" as 30/11/2026. */
export const formatDay = (day: string) => day.split("-").reverse().join("/");

// ---------- Suppliers ----------

export const blankSupplier = (name = ""): Supplier => ({
  id: "",
  name,
  active: true,
  code: "",
  address: "",
  city: "",
  zip: "",
  profession: "",
  afm: "",
  doy: "",
  contact: "",
  email: "",
  phone: "",
  mobile: "",
  products: [],
});

export const findSupplier = (state: Pick<PosState, "suppliers">, name: string) =>
  state.suppliers.find((s) => sameName(s.name, name));

/** A name used on a document gets a profile the first time, so it has a card to open. */
function ensureSupplier(state: PosState, name: string, id: string): PosState {
  if (findSupplier(state, name)) return state;
  return { ...state, suppliers: [...state.suppliers, { ...blankSupplier(name.trim()), id }] };
}

/** Carries a corrected name to everything already written under the old one. */
function renameSupplier(state: PosState, from: string, to: string): PosState {
  const swap = (name: string) => (sameName(name, from) ? to : name);
  return {
    ...state,
    products: state.products.map((p) =>
      p.suppliers?.some((n) => sameName(n, from)) ? { ...p, suppliers: p.suppliers.map(swap) } : p,
    ),
    movements: state.movements.map((m) =>
      m.party !== undefined && sameName(m.party, from) ? { ...m, party: to } : m,
    ),
    deliveries: state.deliveries.map((d) => ({ ...d, supplier: swap(d.supplier) })),
    supplyDocs: state.supplyDocs.map((d) => ({ ...d, supplier: swap(d.supplier) })),
    orders: state.orders.map((o) => ({ ...o, supplier: swap(o.supplier) })),
    parties: state.parties.map(swap),
  };
}

/**
 * Saves a supplier's card. `previousName` is the name the card was opened with: when it
 * changed, the supplier's history follows the new name.
 */
export function saveSupplier(
  state: PosState,
  input: Supplier,
  makeId: () => string,
  previousName = "",
): PosState {
  const name = input.name.trim();
  if (!name) throw new Error("Γράψτε την επωνυμία του προμηθευτή.");
  const existing = state.suppliers.find((s) => s.id === input.id);
  if (state.suppliers.some((s) => s.id !== existing?.id && sameName(s.name, name))) {
    throw new Error("Υπάρχει ήδη προμηθευτής με αυτή την επωνυμία.");
  }
  const saved: Supplier = { ...input, name, id: existing?.id ?? makeId() };
  const next: PosState = {
    ...state,
    suppliers: existing
      ? state.suppliers.map((s) => (s.id === existing.id ? saved : s))
      : [...state.suppliers, saved],
  };
  const old = existing?.name ?? previousName.trim();
  return old && old !== name ? renameSupplier(next, old, name) : next;
}

/** Ties a product to a supplier with his code, price and discount. */
export function linkSupplierProduct(
  state: PosState,
  supplierName: string,
  link: SupplierLink,
  makeId: () => string,
): PosState {
  const product = state.products.find((p) => p.id === link.productId);
  if (!product) throw new Error("Διαλέξτε προϊόν.");
  if (!(link.cost >= 0)) throw new Error("Η τιμή αγοράς δεν είναι έγκυρη.");
  if (!(link.discount >= 0 && link.discount <= 100)) {
    throw new Error("Η έκπτωση είναι από 0 έως 100%.");
  }
  const withProfile = ensureSupplier(state, supplierName, makeId());
  const clean: SupplierLink = {
    productId: product.id,
    code: link.code.trim(),
    cost: round4(link.cost),
    discount: round2(link.discount),
  };
  return {
    ...withProfile,
    suppliers: withProfile.suppliers.map((s) =>
      sameName(s.name, supplierName)
        ? { ...s, products: [...s.products.filter((l) => l.productId !== product.id), clean] }
        : s,
    ),
    products: withProfile.products.map((p) =>
      p.id === product.id && !(p.suppliers ?? []).some((n) => sameName(n, supplierName))
        ? { ...p, suppliers: [...(p.suppliers ?? []), supplierName.trim()] }
        : p,
    ),
  };
}

export function unlinkSupplierProduct(
  state: PosState,
  supplierName: string,
  productId: string,
): PosState {
  return {
    ...state,
    suppliers: state.suppliers.map((s) =>
      sameName(s.name, supplierName)
        ? { ...s, products: s.products.filter((l) => l.productId !== productId) }
        : s,
    ),
    products: state.products.map((p) =>
      p.id === productId && p.suppliers
        ? { ...p, suppliers: p.suppliers.filter((n) => !sameName(n, supplierName)) }
        : p,
    ),
  };
}

/** What one piece costs from this supplier without VAT, after his standing discount. */
export function buyCost(state: PosState, supplier: string, product: Product): number {
  const link = findSupplier(state, supplier)?.products.find((l) => l.productId === product.id);
  return link ? round4(link.cost * (1 - link.discount / 100)) : (product.cost ?? 0);
}

// ---------- Documents: goods received and credit invoices ----------

/** A new line for a product, with the supplier's known price and the category's VAT. */
export function supplyLineFor(state: PosState, supplier: string, product: Product): SupplyLine {
  const link = findSupplier(state, supplier)?.products.find((l) => l.productId === product.id);
  const category = state.categories.find((c) => c.id === product.categoryId)?.name ?? "";
  return {
    productId: product.id,
    name: product.name,
    cost: link?.cost ?? product.cost ?? 0,
    qty: 1,
    discount: link?.discount ?? 0,
    vat: vatOfCategory(category),
    price: product.price,
  };
}

/** Value of a line without VAT, after its own discount. */
export const lineNet = (l: SupplyLine) => round2(l.cost * l.qty * (1 - l.discount / 100));

/** Profit as a share of the selling price without VAT. */
export function lineMargin(l: SupplyLine): number {
  const retail = l.price / (1 + l.vat / 100);
  const unit = l.cost * (1 - l.discount / 100);
  return retail > 0 ? round2(((retail - unit) / retail) * 100) : 0;
}

/**
 * Net value − line discounts − extra discount + VAT = final value. The extra discount is
 * spread over the lines before VAT is counted.
 */
export function docTotals(lines: SupplyLine[], discount = 0) {
  const gross = lines.reduce((sum, l) => sum + l.cost * l.qty, 0);
  const afterLines = lines.reduce((sum, l) => sum + l.cost * l.qty * (1 - l.discount / 100), 0);
  const extra = Math.min(Math.max(discount, 0), afterLines);
  const factor = afterLines > 0 ? (afterLines - extra) / afterLines : 1;
  const rates = new Map<number, { rate: number; net: number; vat: number }>();
  for (const l of lines) {
    const net = l.cost * l.qty * (1 - l.discount / 100) * factor;
    const row = rates.get(l.vat) ?? { rate: l.vat, net: 0, vat: 0 };
    row.net += net;
    row.vat += (net * l.vat) / 100;
    rates.set(l.vat, row);
  }
  const vatRows = [...rates.values()]
    .map((r) => ({ rate: r.rate, net: round2(r.net), vat: round2(r.vat) }))
    .sort((a, b) => a.rate - b.rate);
  const vat = round2(vatRows.reduce((sum, r) => sum + r.vat, 0));
  return {
    items: lines.length,
    pieces: lines.reduce((sum, l) => sum + l.qty, 0),
    net: round2(gross),
    lineDiscount: round2(gross - afterLines),
    discount: round2(extra),
    vat,
    total: round2(afterLines - extra + vat),
    vatRows,
  };
}

/** Adds a line; with `merge` a product already in the table only grows in quantity. */
export function mergeLines<T extends { productId: string; qty: number }>(
  lines: T[],
  line: T,
  merge: boolean,
): T[] {
  if (!merge || !lines.some((l) => l.productId === line.productId)) return [...lines, line];
  let done = false;
  return lines.map((l) => {
    if (done || l.productId !== line.productId) return l;
    done = true;
    return { ...l, qty: l.qty + line.qty };
  });
}

/** Cash already handed over at the till for this supplier and invoice number. */
export function quickPaymentFor(
  state: Pick<PosState, "deliveries">,
  supplier: string,
  docNumber: string,
): Delivery | undefined {
  if (!supplier.trim() || !docNumber.trim()) return undefined;
  return state.deliveries.find(
    (d) => d.paid > 0 && sameName(d.supplier, supplier) && sameDoc(d.docNumber ?? "", docNumber),
  );
}

export interface SupplyDocInput {
  /** The draft being finished or saved again. */
  id?: string;
  kind: SupplyDocKind;
  supplier: string;
  date: string;
  docType: SupplyDocType;
  docNumber: string;
  lines: SupplyLine[];
  discount?: number;
  /** Final value as written on the paper, when it differs from the calculated one. */
  total?: number;
  note?: string;
  changeStock?: boolean;
  /** Goods received only: purchase and selling prices of the products follow the invoice. */
  updateCosts?: boolean;
  orderId?: string;
}

/**
 * Saves goods received or a credit invoice.
 * - "draft" keeps it for later and changes nothing else.
 * - "done" enters it: stock and the supplier's balance follow. Money is not touched, so an
 *   invoice already paid at the till (quick receive) is simply matched by supplier and number.
 * - "paid" also takes the final value out of the drawer as a payment to the supplier.
 */
export function saveSupplyDoc(
  state: PosState,
  input: SupplyDocInput,
  meta: Meta,
  mode: "draft" | "done" | "paid",
): PosState {
  const supplier = input.supplier.trim();
  if (!supplier) throw new Error("Διαλέξτε προμηθευτή.");
  const docNumber = input.docNumber.trim();
  if (mode === "paid" && quickPaymentFor(state, supplier, docNumber)) {
    throw new Error(
      "Το παραστατικό έχει ήδη πληρωθεί από το ταμείο. Επιλέξτε παραλαβή χωρίς πληρωμή.",
    );
  }
  const lines = input.lines.filter((l) => l.qty > 0);
  const draft = state.supplyDocs.find((d) => d.id === input.id && d.status === "draft");
  if (mode !== "draft") {
    if (!docNumber) throw new Error("Γράψτε τον αριθμό του παραστατικού.");
    if (lines.length === 0) throw new Error("Προσθέστε τουλάχιστον ένα προϊόν.");
    const twice = state.supplyDocs.some(
      (d) =>
        d.kind === input.kind &&
        d.status === "done" &&
        !d.voidedAt &&
        sameName(d.supplier, supplier) &&
        sameDoc(d.docNumber, docNumber),
    );
    if (twice) {
      throw new Error(`Το παραστατικό ${docNumber} έχει ήδη καταχωρηθεί για αυτόν τον προμηθευτή.`);
    }
  }
  const t = docTotals(lines, input.discount ?? 0);
  const total = input.total !== undefined ? round2(input.total) : t.total;
  if (!(total >= 0)) throw new Error("Η τελική αξία δεν είναι έγκυρη.");
  const note = (input.note ?? "").trim();
  const id = draft?.id ?? meta.id;
  const doc: SupplyDoc = {
    id,
    kind: input.kind,
    status: mode === "draft" ? "draft" : "done",
    createdAt: meta.now,
    date: input.date || dayKey(meta.now),
    supplier,
    docType: input.kind === "credit" ? "credit" : input.docType,
    docNumber,
    lines,
    net: t.net,
    lineDiscount: t.lineDiscount,
    discount: t.discount,
    vat: t.vat,
    total,
    operator: lastOperator(state),
    ...(note ? { note } : {}),
    ...(input.orderId ? { orderId: input.orderId } : {}),
    ...(input.kind === "credit" ? { changeStock: input.changeStock ?? false } : {}),
    ...(mode === "paid" ? { paid: total } : {}),
  };
  const others = state.supplyDocs.filter((d) => d.id !== id);
  if (mode === "draft") return { ...state, supplyDocs: [...others, doc] };

  let next = ensureSupplier(state, supplier, `sup-${meta.id}`);
  if (input.kind === "receipt") {
    next = {
      ...next,
      products: receiveLines(next.products, lines, supplier, input.updateCosts ?? true),
      suppliers: next.suppliers.map((s) =>
        sameName(s.name, supplier) ? { ...s, products: rememberPrices(s.products, lines) } : s,
      ),
      orders: next.orders.map((o) =>
        o.id === input.orderId && o.status === "executed" ? { ...o, status: "received" } : o,
      ),
    };
  } else if (doc.changeStock) {
    next = { ...next, products: moveStock(next.products, lines, -1) };
  }
  if (mode === "paid") {
    if (!(total > 0)) throw new Error("Δεν υπάρχει ποσό για πληρωμή.");
    next = addMovement(
      next,
      { kind: "payment", amount: total, party: supplier, note: `Τιμολόγιο ${docNumber}` },
      { id: `${id}-pay`, now: meta.now },
    );
  }
  return { ...next, supplyDocs: [...others, doc] };
}

function moveStock(products: Product[], lines: SupplyLine[], sign: 1 | -1): Product[] {
  const moved = new Map<string, number>();
  for (const l of lines) moved.set(l.productId, (moved.get(l.productId) ?? 0) + sign * l.qty);
  return products.map((p) => {
    const qty = moved.get(p.id);
    return qty === undefined ? p : { ...p, stock: stockOf(p) + qty };
  });
}

/**
 * Received pieces enter the stock. The purchase price becomes the weighted average of the
 * pieces on hand and those arriving; pieces missing from the stock (negative) count as none.
 */
function receiveLines(
  products: Product[],
  lines: SupplyLine[],
  supplier: string,
  updateCosts: boolean,
): Product[] {
  const byId = new Map(products.map((p) => [p.id, p]));
  for (const l of lines) {
    const p = byId.get(l.productId);
    if (!p) continue;
    const unit = l.cost * (1 - l.discount / 100);
    const have = Math.max(stockOf(p), 0);
    const names = p.suppliers ?? [];
    byId.set(p.id, {
      ...p,
      stock: stockOf(p) + l.qty,
      ...(updateCosts
        ? {
            cost: round4(
              p.cost === undefined ? unit : (have * p.cost + l.qty * unit) / (have + l.qty),
            ),
            ...(l.price > 0 ? { price: round2(l.price) } : {}),
          }
        : {}),
      ...(names.some((n) => sameName(n, supplier)) ? {} : { suppliers: [...names, supplier] }),
    });
  }
  return products.map((p) => byId.get(p.id) ?? p);
}

/** The supplier's card keeps the last price and discount of every product he brought. */
function rememberPrices(links: SupplierLink[], lines: SupplyLine[]): SupplierLink[] {
  const byId = new Map(links.map((l) => [l.productId, l]));
  for (const l of lines) {
    byId.set(l.productId, {
      productId: l.productId,
      code: byId.get(l.productId)?.code ?? "",
      cost: round4(l.cost),
      discount: round2(l.discount),
    });
  }
  return [...byId.values()];
}

export const deleteSupplyDraft = (state: PosState, id: string): PosState => ({
  ...state,
  supplyDocs: state.supplyDocs.filter((d) => d.id !== id || d.status !== "draft"),
});

/**
 * Cancels an entered document: its pieces leave (or return to) the stock, it no longer
 * counts in the supplier's balance and its order waits for goods again. Money already paid
 * stays as a payment to the supplier.
 */
export function voidSupplyDoc(state: PosState, id: string, now: string): PosState {
  const doc = state.supplyDocs.find((d) => d.id === id);
  if (!doc || doc.status !== "done" || doc.voidedAt) return state;
  const products =
    doc.kind === "receipt"
      ? moveStock(state.products, doc.lines, -1)
      : doc.changeStock
        ? moveStock(state.products, doc.lines, 1)
        : state.products;
  return {
    ...state,
    products,
    supplyDocs: state.supplyDocs.map((d) => (d.id === id ? { ...d, voidedAt: now } : d)),
    orders: state.orders.map((o) =>
      o.id === doc.orderId && o.status === "received" ? { ...o, status: "executed" } : o,
    ),
  };
}

export const docStatusLabel = (d: SupplyDoc) =>
  d.voidedAt
    ? "Ακυρώθηκε"
    : d.status === "draft"
      ? "Προσχέδιο"
      : d.kind === "receipt"
        ? "Παρελήφθη"
        : "Καταχωρήθηκε";

export interface DocFilter {
  from?: string;
  to?: string;
  supplier?: string;
  type?: SupplyDocType;
}

/** Entered documents by their day, supplier and type, newest first. */
export function filterDocs(docs: SupplyDoc[], f: DocFilter): SupplyDoc[] {
  return docs
    .filter(
      (d) =>
        d.status === "done" &&
        (!f.from || d.date >= f.from) &&
        (!f.to || d.date <= f.to) &&
        (!f.supplier || sameName(d.supplier, f.supplier)) &&
        (!f.type || d.docType === f.type),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

// ---------- Supplier balance ----------

export interface SupplierRow {
  id: string;
  at: string;
  number: string;
  type: string;
  /** Debit: what we paid him or he credited us. Credit: what his invoices are worth. */
  debit: number;
  credit: number;
  /** Running balance: positive when we owe him, negative when he owes us. */
  balance: number;
}

/**
 * A supplier's card, oldest first. Invoices raise what we owe; payments from the drawer
 * (quick receive included) and credit invoices lower it; money he gives back raises it.
 */
export function supplierLedger(state: PosState, name: string): SupplierRow[] {
  const rows: Omit<SupplierRow, "balance">[] = [];
  for (const d of state.supplyDocs) {
    if (d.status !== "done" || d.voidedAt || !sameName(d.supplier, name)) continue;
    rows.push({
      id: d.id,
      at: d.createdAt,
      number: d.docNumber,
      type: DOC_TYPE_LABEL[d.docType],
      debit: d.kind === "credit" ? d.total : 0,
      credit: d.kind === "receipt" ? d.total : 0,
    });
  }
  for (const m of state.movements) {
    if (m.voidedAt || m.party === undefined || !sameName(m.party, name)) continue;
    if (m.kind !== "payment" && m.kind !== "collection") continue;
    const source = m.id.endsWith("-pay") ? m.id.slice(0, -4) : "";
    const delivery = state.deliveries.find((d) => d.id === source);
    const doc = state.supplyDocs.find((d) => d.id === source);
    rows.push({
      id: m.id,
      at: m.createdAt,
      number: delivery?.docNumber ?? doc?.docNumber ?? "",
      type:
        m.kind === "collection"
          ? "Λήψη πληρωμής"
          : delivery
            ? "Γενική παραλαβή"
            : doc
              ? "Πληρωμή τιμολογίου"
              : "Πληρωμή",
      debit: m.kind === "payment" ? m.amount : 0,
      credit: m.kind === "collection" ? m.amount : 0,
    });
  }
  let balance = 0;
  return rows
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((r) => {
      balance = round2(balance + r.credit - r.debit);
      return { ...r, balance };
    });
}

export const supplierBalance = (state: PosState, name: string) =>
  supplierLedger(state, name).at(-1)?.balance ?? 0;

/** "Χρωστάτε" when we owe the supplier, "Σας χρωστούν" when he owes us. */
export const balanceLabel = (balance: number) =>
  balance > 0 ? "Χρωστάτε" : balance < 0 ? "Σας χρωστούν" : "Εξοφλημένος";

/** Every supplier: the profiles, then names used so far that have no card yet. */
export function supplierList(state: PosState): { supplier: Supplier; balance: number }[] {
  const named = supplierOptions(state)
    .filter((name) => !findSupplier(state, name))
    .map((name) => blankSupplier(name));
  return [...state.suppliers, ...named]
    .map((supplier) => ({ supplier, balance: supplierBalance(state, supplier.name) }))
    .sort((a, b) => a.supplier.name.localeCompare(b.supplier.name, "el"));
}

// ---------- Orders ----------

export const orderTotals = (lines: OrderLine[]) => ({
  items: lines.length,
  pieces: lines.reduce((sum, l) => sum + l.qty, 0),
  total: round2(lines.reduce((sum, l) => sum + l.cost * l.qty, 0)),
});

export type OrderSource =
  | { kind: "draft"; orderId: string }
  | { kind: "supplier" }
  | { kind: "category"; categoryId: string }
  | { kind: "low" };

/** Pieces to bring the shelf back to the wanted stock; one when no wanted stock is set. */
const suggestedQty = (p: Product) =>
  p.targetStock === undefined ? 1 : Math.max(p.targetStock - Math.max(stockOf(p), 0), 1);

/**
 * Lines to put on a new order: a draft with its own quantities at today's prices, the
 * supplier's products, a category, or everything at or under its low-stock level.
 */
export function orderLinesFrom(
  state: PosState,
  supplier: string,
  source: OrderSource,
): OrderLine[] {
  const line = (p: Product, qty: number): OrderLine => ({
    productId: p.id,
    name: p.name,
    cost: buyCost(state, supplier, p),
    qty,
  });
  if (source.kind === "draft") {
    const draft = state.orders.find((o) => o.id === source.orderId);
    return (draft?.lines ?? []).map((l) => {
      const p = state.products.find((x) => x.id === l.productId);
      return p ? line(p, l.qty) : l;
    });
  }
  const wanted = (p: Product) =>
    source.kind === "supplier"
      ? (p.suppliers ?? []).some((n) => sameName(n, supplier))
      : source.kind === "category"
        ? p.categoryId === source.categoryId
        : p.lowStock !== undefined && stockOf(p) <= p.lowStock;
  return state.products.filter(wanted).map((p) => line(p, suggestedQty(p)));
}

/**
 * Saves an order. A draft is saved in place. Executing always leaves the draft it came
 * from untouched, so the standing list is there for the next order; an executed order
 * can still be corrected until its goods are received.
 */
export function saveOrder(
  state: PosState,
  input: { id?: string; supplier: string; date: string; lines: OrderLine[]; note?: string },
  meta: Meta,
  status: "draft" | "executed",
): PosState {
  const supplier = input.supplier.trim();
  if (!supplier) throw new Error("Διαλέξτε προμηθευτή.");
  const lines = input.lines.filter((l) => l.qty > 0);
  if (status === "executed" && lines.length === 0) {
    throw new Error("Προσθέστε τουλάχιστον ένα προϊόν.");
  }
  const existing = state.orders.find((o) => o.id === input.id);
  if (existing?.status === "received") throw new Error("Η παραγγελία έχει ήδη παραληφθεί.");
  const inPlace = existing?.status === status;
  const note = (input.note ?? "").trim();
  const order: PurchaseOrder = {
    id: inPlace && existing ? existing.id : meta.id,
    createdAt: meta.now,
    date: input.date || dayKey(meta.now),
    supplier,
    status,
    lines,
    total: orderTotals(lines).total,
    operator: lastOperator(state),
    ...(note ? { note } : {}),
  };
  return {
    ...state,
    orders: inPlace
      ? state.orders.map((o) => (o.id === order.id ? order : o))
      : [...state.orders, order],
  };
}

/** Removes a draft or an executed order; a received one stays in the history. */
export const deleteOrder = (state: PosState, id: string): PosState => ({
  ...state,
  orders: state.orders.filter((o) => o.id !== id || o.status === "received"),
});

export interface OrderFilter {
  from?: string;
  to?: string;
  supplier?: string;
  /** "executed" also shows the ones already received. */
  status?: "executed" | "draft";
}

export function filterOrders(orders: PurchaseOrder[], f: OrderFilter): PurchaseOrder[] {
  return orders
    .filter(
      (o) =>
        (!f.from || o.date >= f.from) &&
        (!f.to || o.date <= f.to) &&
        (!f.supplier || sameName(o.supplier, f.supplier)) &&
        (!f.status || (o.status === "draft") === (f.status === "draft")),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

/** Money and count of executed orders (received included) and of drafts. */
export function ordersSummary(orders: PurchaseOrder[]) {
  const sum = (list: PurchaseOrder[]) => ({
    count: list.length,
    total: round2(list.reduce((s, o) => s + o.total, 0)),
  });
  return {
    executed: sum(orders.filter((o) => o.status !== "draft")),
    drafts: sum(orders.filter((o) => o.status === "draft")),
  };
}

// ---------- Exports ----------

const price4 = (n: number) => String(round4(n)).replace(".", ",");

export function ordersToCsv(orders: PurchaseOrder[]): string {
  return csvText([
    ["ΠΑΡΑΓΓΕΛΙΕΣ", SHOP_NAME],
    [],
    ["Χρήστης", "Ημερομηνία", "Προμηθευτής", "Κατάσταση", "Τελική τιμή"],
    ...orders.map((o) => [
      o.operator ?? "",
      formatDay(o.date),
      o.supplier,
      ORDER_STATUS_LABEL[o.status],
      o.total,
    ]),
  ]);
}

/** One order line by line, to hand to the supplier. */
export function orderToCsv(
  order: Pick<PurchaseOrder, "supplier" | "date" | "lines">,
  products: Product[],
): string {
  const barcode = new Map(products.map((p) => [p.id, p.barcode]));
  const totals = orderTotals(order.lines);
  return csvText([
    ["ΠΑΡΑΓΓΕΛΙΑ", SHOP_NAME],
    ["Προμηθευτής", order.supplier],
    ["Ημερομηνία", formatDay(order.date)],
    [],
    ["Προϊόν", "Barcode", "Τιμή αγοράς χωρίς ΦΠΑ", "Ποσότητα", "Αξία"],
    ...order.lines.map((l) => [
      l.name,
      barcode.get(l.productId) ?? "",
      price4(l.cost),
      String(l.qty),
      round2(l.cost * l.qty),
    ]),
    [],
    ["Προϊόντα", String(totals.items)],
    ["Τεμάχια", String(totals.pieces)],
    ["Σύνολο αξίας αγοράς", totals.total],
  ]);
}

export function supplyDocsToCsv(docs: SupplyDoc[]): string {
  return csvText([
    ["ΠΑΡΑΛΑΒΕΣ ΚΑΙ ΠΙΣΤΩΤΙΚΑ", SHOP_NAME],
    [],
    [
      "Χρήστης",
      "Ημερομηνία",
      "Προμηθευτής",
      "Τύπος",
      "Αριθμός",
      "Κατάσταση",
      "Καθαρή αξία",
      "ΦΠΑ",
      "Τελική τιμή",
    ],
    ...docs.map((d) => [
      d.operator ?? "",
      formatDay(d.date),
      d.supplier,
      DOC_TYPE_LABEL[d.docType],
      d.docNumber,
      docStatusLabel(d),
      round2(d.net - d.lineDiscount - d.discount),
      d.vat,
      d.total,
    ]),
  ]);
}

export function supplierLedgerToCsv(name: string, rows: SupplierRow[]): string {
  return csvText([
    ["ΚΑΡΤΕΛΑ ΠΡΟΜΗΘΕΥΤΗ", name],
    [],
    ["Ημερομηνία", "Ώρα", "Αριθμός", "Τύπος παραστατικού", "Χρέωση", "Πίστωση", "Υπόλοιπο"],
    ...rows.map((r) => [
      formatDate(r.at),
      formatTime(r.at),
      r.number,
      r.type,
      r.debit,
      r.credit,
      r.balance,
    ]),
  ]);
}

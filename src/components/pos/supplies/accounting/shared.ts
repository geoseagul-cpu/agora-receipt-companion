import type { PosState } from "@/lib/pos/types";
import { formatDate, round2 } from "@/lib/pos/logic";
import { lineNet, sameName, vatOfCategory } from "@/lib/pos/supply";

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

/** incoming = ⟵ (purchases, payments, withdrawals). outgoing = ⟶ (sales, collections, deposits). */
export type DocDirection = "incoming" | "outgoing";
export type DocEnvironment = "pos" | "backoffice";

export type UnifiedDocType =
  | "receipt_sale"
  | "receipt_void"
  | "receipt_waste"
  | "quick_receive"
  | "supply_invoice"
  | "supply_note"
  | "supply_credit"
  | "drawer_payment"
  | "drawer_collection"
  | "drawer_withdrawal"
  | "drawer_deposit";

type RawReceipt = PosState["receipts"][number];
type RawDelivery = PosState["deliveries"][number];
type RawSupplyDoc = PosState["supplyDocs"][number];
type RawMovement = PosState["movements"][number];

export type RawRef =
  | { kind: "receipt"; item: RawReceipt }
  | { kind: "delivery"; item: RawDelivery }
  | { kind: "supplyDoc"; item: RawSupplyDoc }
  | { kind: "movement"; item: RawMovement };

export interface UnifiedDoc {
  id: string;
  rawId: string;
  createdAt: string;
  docNumber: string;
  docType: UnifiedDocType;
  docTypeLabel: string;
  direction: DocDirection;
  environment: DocEnvironment;
  net: number;
  vat: number;
  total: number;
  paymentMethod: string;
  party: string;
  operator: string;
  notes: string;
  hasLines: boolean;
  isVoided?: boolean;
  rawRef: RawRef;
}

export interface LineRow {
  name: string;
  qty: number;
  /** unit price: gross for retail lines, cost for supply lines */
  unit: number;
  vatRate: number;
  net: number;
  vat: number;
  gross: number;
}

export const DOC_TYPE_LABEL: Record<UnifiedDocType, string> = {
  receipt_sale: "Απόδειξη Λιανικής",
  receipt_void: "Ακυρωμένη Απόδειξη",
  receipt_waste: "Φθορά / Απώλεια",
  quick_receive: "Γρήγορη Παραλαβή",
  supply_invoice: "Τιμολόγιο Παραλαβής",
  supply_note: "Δελτίο Αποστολής",
  supply_credit: "Πιστωτικό Τιμολόγιο",
  drawer_payment: "Πληρωμή Ταμείου",
  drawer_collection: "Είσπραξη Ταμείου",
  drawer_withdrawal: "Ανάληψη Ταμείου",
  drawer_deposit: "Κατάθεση στο Ταμείο",
};

export const DIRECTION_LABEL: Record<DocDirection, string> = {
  incoming: "Εισερχόμενο",
  outgoing: "Εξερχόμενο",
};

export const ENVIRONMENT_LABEL: Record<DocEnvironment, string> = {
  pos: "POS",
  backoffice: "Back Office",
};

/* ------------------------------------------------------------------ */
/* Field readers                                                       */
/*                                                                     */
/* The raw POS entities are read through these helpers. Every field    */
/* name the normalizer relies on is listed in the key arrays below,    */
/* so a rename in the project is a one-line change here.               */
/* ------------------------------------------------------------------ */

type Bag = Record<string, unknown>;

function asBag(x: unknown): Bag {
  return (x ?? {}) as Bag;
}

function str(o: unknown, keys: string[]): string {
  const b = asBag(o);
  for (const k of keys) {
    const v = b[k];
    if (typeof v === "string" && v.trim() !== "") return v.trim();
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
  }
  return "";
}

function num(o: unknown, keys: string[]): number | undefined {
  const b = asBag(o);
  for (const k of keys) {
    const v = b[k];
    if (typeof v === "number" && Number.isFinite(v)) return v;
  }
  return undefined;
}

const K = {
  createdAt: ["createdAt", "at", "date"],
  docNumber: ["docNumber", "number", "no", "receiptNo"],
  operator: ["operator", "cashier", "user"],
  note: ["note", "notes", "comment"],
  customer: ["customer", "customerName", "party"],
  payment: ["paymentMethod", "payment", "method", "tender"],
};

const PAYMENT_LABEL: Record<string, string> = {
  cash: "Μετρητά",
  card: "Κάρτα",
  transfer: "Έμβασμα",
  check: "Επιταγή",
  cheque: "Επιταγή",
};

function paymentLabel(raw: string): string {
  if (!raw) return "—";
  return PAYMENT_LABEL[raw.toLowerCase()] ?? raw;
}

function sameDoc(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function isVoidedRaw(o: unknown): boolean {
  return str(o, ["voidedAt"]) !== "";
}

function isWaste(r: unknown): boolean {
  const b = asBag(r);
  if (b["waste"] === true || b["isWaste"] === true) return true;
  return ["kind", "type", "mode"].some((k) => b[k] === "waste");
}

/* ------------------------------------------------------------------ */
/* VAT index and line breakdowns                                       */
/* ------------------------------------------------------------------ */

interface ProductInfo {
  name: string;
  rate: number;
}

function buildProductIndex(state: PosState): Map<string, ProductInfo> {
  const categoriesById = new Map<string, string>();
  const categoriesByName = new Map<string, string>();
  for (const c of state.categories as unknown[]) {
    const id = str(c, ["id"]);
    const name = str(c, ["name"]);
    if (id) categoriesById.set(id, name);
    if (name) categoriesByName.set(name, name);
  }
  const index = new Map<string, ProductInfo>();
  for (const p of state.products as unknown[]) {
    const id = str(p, ["id"]);
    if (!id) continue;
    const ref = str(p, ["categoryId", "category"]);
    const categoryName = categoriesById.get(ref) ?? categoriesByName.get(ref) ?? "";
    index.set(id, { name: str(p, ["name"]), rate: vatOfCategory(categoryName) });
  }
  return index;
}

function receiptLines(r: unknown, index: Map<string, ProductInfo>): LineRow[] {
  const raw = asBag(r)["lines"];
  if (!Array.isArray(raw)) return [];
  return raw.map((l: unknown) => {
    const productId = str(l, ["productId", "id"]);
    const info = index.get(productId);
    const rate = info ? info.rate : (num(l, ["vat"]) ?? vatOfCategory(""));
    // A returned line gives money back, so it counts against the receipt.
    const sign = asBag(l)["refund"] === true ? -1 : 1;
    const qty = sign * (num(l, ["qty", "quantity"]) ?? 0);
    const unit = num(l, ["price", "unitPrice"]) ?? 0;
    const gross = unit * qty;
    const net = gross / (1 + rate / 100);
    return {
      name: str(l, ["name"]) || info?.name || "—",
      qty,
      unit,
      vatRate: rate,
      net,
      vat: gross - net,
      gross,
    };
  });
}

function supplyLines(doc: RawSupplyDoc): LineRow[] {
  return doc.lines.map((l) => {
    const net = lineNet(l);
    const vat = (net * l.vat) / 100;
    return { name: l.name, qty: l.qty, unit: l.cost, vatRate: l.vat, net, vat, gross: net + vat };
  });
}

/** Line items of a unified doc, when it has any. Money values are rounded to cents. */
export function docLines(doc: UnifiedDoc, state: PosState): LineRow[] {
  let rows: LineRow[] = [];
  if (doc.rawRef.kind === "receipt") rows = receiptLines(doc.rawRef.item, buildProductIndex(state));
  else if (doc.rawRef.kind === "supplyDoc") rows = supplyLines(doc.rawRef.item);
  return rows.map((l) => ({
    ...l,
    net: round2(l.net),
    vat: round2(l.vat),
    gross: round2(l.gross),
  }));
}

/* ------------------------------------------------------------------ */
/* Normalizer                                                          */
/* ------------------------------------------------------------------ */

function fromReceipt(r: RawReceipt, index: Map<string, ProductInfo>): UnifiedDoc {
  const lines = receiptLines(r, index);
  const net = round2(lines.reduce((s, l) => s + l.net, 0));
  const vat = round2(lines.reduce((s, l) => s + l.vat, 0));
  const total = round2(lines.reduce((s, l) => s + l.gross, 0));

  const voided = isVoidedRaw(r);
  const waste = isWaste(r);
  const docType: UnifiedDocType = voided
    ? "receipt_void"
    : waste
      ? "receipt_waste"
      : "receipt_sale";

  let method = paymentLabel(str(r, K.payment));
  const payments = asBag(r)["payments"];
  if (Array.isArray(payments) && payments.length > 0) {
    const labels = [
      ...new Set(
        payments
          .map((p: unknown) => paymentLabel(str(p, ["method", "kind", "type"])))
          .filter((s) => s !== "—"),
      ),
    ];
    if (labels.length > 0) method = labels.join(" + ");
  }

  const rawId = str(r, ["id"]);
  return {
    id: `receipt:${rawId}`,
    rawId,
    createdAt: str(r, K.createdAt),
    docNumber: str(r, K.docNumber) || "-",
    docType,
    docTypeLabel: DOC_TYPE_LABEL[docType],
    // Waste is a loss (value leaves the business), so it counts on the ⟵ side.
    direction: waste && !voided ? "incoming" : "outgoing",
    environment: "pos",
    net,
    vat,
    total,
    paymentMethod: method,
    party: str(r, K.customer),
    operator: str(r, K.operator),
    notes: str(r, K.note),
    hasLines: lines.length > 0,
    ...(voided ? { isVoided: true } : {}),
    rawRef: { kind: "receipt", item: r },
  };
}

function fromDelivery(d: RawDelivery): UnifiedDoc {
  const total = round2(num(d, ["paid"]) ?? 0);
  const netField = num(d, ["net"]);
  const net = netField !== undefined ? round2(netField) : total;
  const rawId = str(d, ["id"]);
  return {
    id: `delivery:${rawId}`,
    rawId,
    createdAt: str(d, K.createdAt),
    docNumber: str(d, ["docNumber"]) || "-",
    docType: "quick_receive",
    docTypeLabel: DOC_TYPE_LABEL.quick_receive,
    direction: "incoming",
    environment: "pos",
    net,
    vat: round2(total - net),
    total,
    paymentMethod: "Μετρητά",
    party: str(d, ["supplier"]),
    operator: str(d, K.operator),
    notes: str(d, K.note),
    hasLines: false,
    ...(isVoidedRaw(d) ? { isVoided: true } : {}),
    rawRef: { kind: "delivery", item: d },
  };
}

function fromSupplyDoc(doc: RawSupplyDoc, paidAtTill: boolean): UnifiedDoc {
  const docType: UnifiedDocType =
    doc.kind === "credit" || doc.docType === "credit"
      ? "supply_credit"
      : doc.docType === "note"
        ? "supply_note"
        : "supply_invoice";
  const paid = typeof doc.paid === "number" && doc.paid > 0;
  return {
    id: `supplyDoc:${doc.id}`,
    rawId: doc.id,
    createdAt: doc.createdAt,
    docNumber: doc.docNumber || "-",
    docType,
    docTypeLabel: DOC_TYPE_LABEL[docType],
    direction: "incoming",
    environment: "backoffice",
    net: round2(doc.net),
    vat: round2(doc.vat),
    total: round2(doc.total),
    paymentMethod:
      docType === "supply_credit"
        ? "—"
        : paidAtTill
          ? "Μετρητά (Γρήγορη Παραλαβή)"
          : paid
            ? "Μετρητά"
            : "Επί πιστώσει",
    party: doc.supplier,
    operator: doc.operator ?? "",
    notes: doc.note ?? "",
    hasLines: doc.lines.length > 0,
    ...(doc.voidedAt ? { isVoided: true } : {}),
    rawRef: { kind: "supplyDoc", item: doc },
  };
}

const MOVEMENT_TYPE: Record<string, { type: UnifiedDocType; direction: DocDirection }> = {
  payment: { type: "drawer_payment", direction: "incoming" },
  withdrawal: { type: "drawer_withdrawal", direction: "incoming" },
  collection: { type: "drawer_collection", direction: "outgoing" },
  deposit: { type: "drawer_deposit", direction: "outgoing" },
};

function fromMovement(m: RawMovement): UnifiedDoc | null {
  const meta = MOVEMENT_TYPE[str(m, ["kind"])];
  if (!meta) return null;
  const total = round2(num(m, ["amount"]) ?? 0);
  const rawId = str(m, ["id"]);
  return {
    id: `movement:${rawId}`,
    rawId,
    createdAt: str(m, K.createdAt),
    docNumber: str(m, K.docNumber) || "-",
    docType: meta.type,
    docTypeLabel: DOC_TYPE_LABEL[meta.type],
    direction: meta.direction,
    environment: "pos",
    net: total,
    vat: 0,
    total,
    paymentMethod: "Μετρητά",
    party: str(m, ["party"]),
    operator: str(m, K.operator),
    notes: str(m, ["note"]),
    hasLines: false,
    rawRef: { kind: "movement", item: m },
  };
}

/**
 * A Quick Receive with cash paid at the till is matched to the back-office invoice with the
 * same supplier and number (the same rule as `quickPaymentFor`). The invoice is then the
 * document of record, so the Quick Receive is not counted a second time.
 */
function linkedQuickReceives(state: PosState): { deliveries: Set<string>; docs: Set<string> } {
  const deliveries = new Set<string>();
  const docs = new Set<string>();
  for (const d of state.deliveries) {
    const number = (d.docNumber ?? "").trim();
    if (!(d.paid > 0) || number === "") continue;
    const doc = state.supplyDocs.find(
      (x) =>
        x.kind === "receipt" &&
        x.status === "done" &&
        !x.voidedAt &&
        sameName(x.supplier, d.supplier) &&
        sameDoc(x.docNumber, number),
    );
    if (doc) {
      deliveries.add(d.id);
      docs.add(doc.id);
    }
  }
  return { deliveries, docs };
}

export function normalizeAllDocs(state: PosState): UnifiedDoc[] {
  const index = buildProductIndex(state);
  const linked = linkedQuickReceives(state);
  const out: UnifiedDoc[] = [];

  for (const r of state.receipts) {
    // Sales on credit (βερεσέ) are not used in this shop, so they are left out.
    if (r.payment === "credit") continue;
    out.push(fromReceipt(r, index));
  }
  for (const d of state.deliveries) {
    if (!linked.deliveries.has(d.id)) out.push(fromDelivery(d));
  }
  for (const doc of state.supplyDocs) {
    if (doc.status === "done") out.push(fromSupplyDoc(doc, linked.docs.has(doc.id)));
  }
  for (const m of state.movements) {
    // "-pay" movements are already counted inside their Delivery / SupplyDoc.
    if (str(m, ["id"]).endsWith("-pay")) continue;
    if (isVoidedRaw(m)) continue;
    const doc = fromMovement(m);
    if (doc) out.push(doc);
  }

  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/* ------------------------------------------------------------------ */
/* Totals                                                              */
/* ------------------------------------------------------------------ */

export interface LedgerTotals {
  count: number;
  /** Εισροές ⟶ */
  inflow: number;
  /** Εκροές ⟵ (supplier credit notes are subtracted) */
  outflow: number;
  net: number;
}

/** Voided documents are counted but never summed. */
export function ledgerTotals(docs: UnifiedDoc[]): LedgerTotals {
  let inflow = 0;
  let outflow = 0;
  for (const d of docs) {
    if (d.isVoided) continue;
    if (d.direction === "outgoing") inflow += d.total;
    else outflow += d.docType === "supply_credit" ? -d.total : d.total;
  }
  inflow = round2(inflow);
  outflow = round2(outflow);
  return { count: docs.length, inflow, outflow, net: round2(inflow - outflow) };
}

/* ------------------------------------------------------------------ */
/* CSV                                                                 */
/* ------------------------------------------------------------------ */

const BOM = "\uFEFF";
const EOL = "\r\n";

function money(n: number): string {
  return round2(n).toFixed(2).replace(".", ",");
}

function cell(v: string | number): string {
  const s = typeof v === "number" ? money(v) : v;
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function row(values: (string | number)[]): string {
  return values.map(cell).join(";");
}

function dateOf(doc: UnifiedDoc): string {
  return doc.createdAt ? formatDate(doc.createdAt) : "";
}

function typeLabelOf(doc: UnifiedDoc): string {
  return doc.isVoided && doc.docType !== "receipt_void"
    ? `${doc.docTypeLabel} (ακυρωμένο)`
    : doc.docTypeLabel;
}

export function ledgerSummaryToCsv(docs: UnifiedDoc[]): string {
  const header = row([
    "Αριθμός",
    "Ημερομηνία",
    "Τύπος",
    "Κατεύθυνση",
    "Καθαρή Αξία",
    "ΦΠΑ",
    "Τελική Αξία",
    "Τρόπος Πληρωμής",
    "Συναλλασσόμενος",
    "Περιβάλλον",
    "Σχόλια",
  ]);
  const body = docs.map((d) =>
    row([
      d.docNumber,
      dateOf(d),
      typeLabelOf(d),
      DIRECTION_LABEL[d.direction],
      d.net,
      d.vat,
      d.total,
      d.paymentMethod,
      d.party,
      ENVIRONMENT_LABEL[d.environment],
      d.notes,
    ]),
  );
  return BOM + [header, ...body].join(EOL) + EOL;
}

export function ledgerDetailedToCsv(docs: UnifiedDoc[], state: PosState): string {
  const header = row([
    "Αριθμός",
    "Ημερομηνία",
    "Τύπος",
    "Κατεύθυνση",
    "Συναλλασσόμενος",
    "Περιβάλλον",
    "Προϊόν",
    "Ποσότητα",
    "Τιμή Μονάδας",
    "ΦΠΑ %",
    "Καθαρή Αξία Γραμμής",
    "ΦΠΑ Γραμμής",
    "Σύνολο Γραμμής",
    "Τρόπος Πληρωμής",
    "Σχόλια",
  ]);

  const lines: string[] = [header];
  for (const d of docs) {
    const base = [
      d.docNumber,
      dateOf(d),
      typeLabelOf(d),
      DIRECTION_LABEL[d.direction],
      d.party,
      ENVIRONMENT_LABEL[d.environment],
    ];
    const items = d.hasLines ? docLines(d, state) : [];
    if (items.length === 0) {
      lines.push(row([...base, "", "", "", "", d.net, d.vat, d.total, d.paymentMethod, d.notes]));
      continue;
    }
    for (const l of items) {
      lines.push(
        row([
          ...base,
          l.name,
          String(l.qty).replace(".", ","),
          l.unit,
          `${l.vatRate}`,
          l.net,
          l.vat,
          l.gross,
          d.paymentMethod,
          d.notes,
        ]),
      );
    }
  }
  return BOM + lines.join(EOL) + EOL;
}

export const TILE_COLORS = [
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "blue",
  "pink",
  "slate",
] as const;
export type TileColor = (typeof TILE_COLORS)[number];

export type PaymentMethod = "cash" | "card" | "credit";

export interface Category {
  id: string;
  name: string;
}

export interface Product {
  id: string;
  name: string;
  barcode: string;
  /** More barcodes that scan as this same product. */
  extraBarcodes?: string[];
  price: number;
  /** Units on hand; goes down with every sale and may go below zero. */
  stock?: number;
  /** Purchase price per unit, kept to four decimals. */
  cost?: number;
  /** At this many units or fewer the product counts as low on stock; missing means no alert. */
  lowStock?: number;
  /** Units the owner wants on the shelf; used later to propose order quantities. */
  targetStock?: number;
  /** Names of the suppliers that bring this product. */
  suppliers?: string[];
  categoryId: string;
  color: TileColor;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  balance: number;
}

export interface CartLine {
  productId: string;
  name: string;
  price: number;
  qty: number;
  /** The customer brings the product back: money is given back and stock goes up. */
  refund?: boolean;
}

export interface ParkedReceipt {
  id: string;
  createdAt: string;
  lines: CartLine[];
}

export interface Receipt {
  id: string;
  number: number;
  createdAt: string;
  lines: CartLine[];
  total: number;
  payment: PaymentMethod;
  customerId?: string;
  customerName?: string;
  cashGiven?: number;
  change?: number;
  /** Goods the shop used up itself: no money, but stock goes down. */
  kind?: "waste";
  /** What the used-up goods would have sold for; kept only on such receipts. */
  value?: number;
  /** Set when the shift containing this receipt was closed. */
  closedAt?: string;
  /** Set when the receipt was cancelled: it no longer counts anywhere and its stock went back. */
  voidedAt?: string;
}

export interface ShiftClosure {
  id: string;
  closedAt: string;
  count: number;
  total: number;
  cash: number;
  card: number;
  credit: number;
  /** Receipts for goods the shop used up; they are not counted in `count`. */
  waste?: number;
}

export type MovementKind = "payment" | "collection" | "withdrawal" | "deposit";

/** Cash put into or taken out of the drawer outside of sales. */
export interface CashMovement {
  id: string;
  createdAt: string;
  kind: MovementKind;
  amount: number;
  /** Supplier or other person, for payments and collections. */
  party?: string;
  note?: string;
  /** Set when the shift containing this movement was closed. */
  closedAt?: string;
  /** Set when the movement was cancelled: it no longer counts in the drawer. */
  voidedAt?: string;
}

/** The shift that is running now, as the operator opened it. */
export interface Shift {
  id: string;
  number: number;
  openedAt: string;
  operator: string;
  /** Cash put in the drawer at the start, typed by hand every time. */
  float: number;
}

/** The figures of a closed shift, kept as they were at closing time. */
export interface ZReport {
  id: string;
  number: number;
  shift: number;
  closedAt: string;
  count: number;
  total: number;
  cash: number;
  card: number;
  credit: number;
  waste: number;
  wasteValue: number;
  payments: number;
  collections: number;
  withdrawals: number;
  deposits: number;
  /** Starting float plus cash sales and money put in, minus money taken out. */
  expectedCash: number;
  /** Kept from the shift opening; missing on shifts closed before openings existed. */
  openedAt?: string;
  operator?: string;
  float?: number;
  /** Cash counted in the drawer at closing, and how far it is from `expectedCash`. */
  counted?: number;
  variance?: number;
}

/** Goods that arrived from a supplier, noted at the till with what was paid for them. */
export interface Delivery {
  id: string;
  createdAt: string;
  supplier: string;
  docNumber?: string;
  note?: string;
  /** Cash handed to the supplier from the drawer for this delivery; zero when nothing was paid. */
  paid: number;
  /** Who was on shift when it was noted. */
  operator?: string;
}

/** A product a supplier brings, with what he charges for it. */
export interface SupplierLink {
  productId: string;
  /** The supplier's own code for the product; empty when unknown. */
  code: string;
  /** Purchase price per unit without VAT, and the standing discount in percent. */
  cost: number;
  discount: number;
}

/** A supplier's profile; text fields are empty when not filled in. */
export interface Supplier {
  id: string;
  name: string;
  active: boolean;
  code: string;
  address: string;
  city: string;
  zip: string;
  profession: string;
  afm: string;
  doy: string;
  contact: string;
  email: string;
  phone: string;
  mobile: string;
  products: SupplierLink[];
}

export interface OrderLine {
  productId: string;
  name: string;
  /** Purchase price per unit without VAT. */
  cost: number;
  qty: number;
}

/**
 * An order to a supplier. A draft is a standing list the owner reuses; executing it
 * makes a separate executed order, which becomes received when its goods are entered.
 */
export interface PurchaseOrder {
  id: string;
  createdAt: string;
  /** Order day, YYYY-MM-DD. */
  date: string;
  supplier: string;
  status: "draft" | "executed" | "received";
  lines: OrderLine[];
  total: number;
  operator?: string;
  note?: string;
}

export interface SupplyLine {
  productId: string;
  name: string;
  /** Purchase price per unit without VAT, before the line discount (percent). */
  cost: number;
  qty: number;
  discount: number;
  /** VAT percent, and the selling price with VAT. */
  vat: number;
  price: number;
}

export type SupplyDocKind = "receipt" | "credit";
export type SupplyDocType = "invoice" | "note" | "credit";

/** Goods received from a supplier with their invoice, or a credit invoice from him. */
export interface SupplyDoc {
  id: string;
  kind: SupplyDocKind;
  /** A draft changes nothing: no stock, no supplier balance. */
  status: "draft" | "done";
  createdAt: string;
  /** Day written on the document, YYYY-MM-DD. */
  date: string;
  supplier: string;
  docType: SupplyDocType;
  docNumber: string;
  lines: SupplyLine[];
  net: number;
  lineDiscount: number;
  /** Extra discount on the whole document, in euros. */
  discount: number;
  vat: number;
  /** What the document is worth; may be typed by hand when the paper differs by cents. */
  total: number;
  note?: string;
  operator?: string;
  /** The executed order these goods answer. */
  orderId?: string;
  /** Cash paid from the drawer when the goods were entered. */
  paid?: number;
  /** Credit invoices only: whether the returned pieces left the stock with it. */
  changeStock?: boolean;
  voidedAt?: string;
}

export interface StockTakeLine {
  productId: string;
  name: string;
  /** Stock the app had before the count, and what was counted on the shelf. */
  before: number;
  after: number;
}

/** One round of counting the shelves; every counted product replaces its stock. */
export interface StockTake {
  id: string;
  startedAt: string;
  finishedAt: string;
  /** Who was on shift when the count started; missing on counts made with no open shift. */
  operator?: string;
  lines: StockTakeLine[];
}

/** A button on the bottom row of the sale screen and the products it opens. */
export interface QuickGroup {
  id: string;
  name: string;
  color: TileColor;
  productIds: string[];
}

export interface PosState {
  products: Product[];
  categories: Category[];
  customers: Customer[];
  cart: CartLine[];
  parked: ParkedReceipt[];
  receipts: Receipt[];
  /** Shifts closed before Z reports existed; shown in the archive with the rest. */
  closures: ShiftClosure[];
  zReports: ZReport[];
  movements: CashMovement[];
  /** Names typed as supplier or payer, offered again next time. */
  parties: string[];
  deliveries: Delivery[];
  stockTakes: StockTake[];
  suppliers: Supplier[];
  orders: PurchaseOrder[];
  supplyDocs: SupplyDoc[];
  nextNumber: number;
  /** Missing while no shift is open. */
  shift?: Shift;
  /** A closing difference of this many euros or more asks for a second look. */
  varianceLimit?: number;
  quickGroups: QuickGroup[];
  /** Version of the built-in product list already added to this device. */
  catalogVersion?: number;
}

export interface ImportedProduct {
  name: string;
  barcode: string;
  price: number;
  category: string;
  /** Left out when the file has no such column, so the stored value is kept. */
  stock?: number;
  cost?: number;
}

/** Built-in product list: each product is [name, price, category index, barcodes, stock, cost]. */
export interface Catalog {
  categories: string[];
  products: [
    name: string,
    price: number,
    category: number,
    barcodes: string[],
    stock?: number,
    cost?: number,
  ][];
}

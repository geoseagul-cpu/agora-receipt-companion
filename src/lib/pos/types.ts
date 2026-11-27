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
  /** Set when the shift containing this receipt was closed. */
  closedAt?: string;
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
  closures: ShiftClosure[];
  nextNumber: number;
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

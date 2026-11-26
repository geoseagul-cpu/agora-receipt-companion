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
  /** Version of the built-in product list already added to this device. */
  catalogVersion?: number;
}

export interface ImportedProduct {
  name: string;
  barcode: string;
  price: number;
  category: string;
}

/** Built-in product list: each product is [name, price, category index, barcodes]. */
export interface Catalog {
  categories: string[];
  products: [name: string, price: number, category: number, barcodes: string[]][];
}

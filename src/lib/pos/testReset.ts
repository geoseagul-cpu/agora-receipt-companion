import type { PosState } from "./types";

/**
 * Wipes the test history so the till can start officially: sales, shifts, Z reports, cash
 * movements, deliveries, stock takes, orders and goods-received documents go, the receipt
 * counter returns to 1 and no shift is left open. Products, categories, customers, supplier
 * names and cards, shortcuts and settings stay exactly as they are.
 */
export function resetTestTransactions(state: PosState): PosState {
  const { shift: _shift, ...rest } = state;
  return {
    ...rest,
    cart: [],
    parked: [],
    receipts: [],
    closures: [],
    zReports: [],
    movements: [],
    deliveries: [],
    stockTakes: [],
    orders: [],
    supplyDocs: [],
    nextNumber: 1,
  };
}

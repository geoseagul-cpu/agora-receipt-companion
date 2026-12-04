export type SuppliesSection = "overview" | "order" | "receive" | "credit" | "suppliers" | "history";

/**
 * Describes where the user is going inside the Supplies tab and with what context.
 * `nonce` changes on every navigation, so a view remounts and re-reads its context.
 */
export interface SuppliesIntent {
  section: SuppliesSection;
  /** order: open this purchase order for editing / executing */
  orderId?: string;
  /** receive: prefill lines from this executed order */
  fromOrderId?: string;
  /** receive / credit: open this saved draft supply doc */
  docId?: string;
  /** order / receive / credit: preselect this supplier */
  supplier?: string;
  /** suppliers: open the "new supplier" modal immediately */
  newSupplier?: boolean;
  /** suppliers: open the ledger modal of this supplier immediately */
  ledgerSupplier?: string;
  nonce: number;
}

export type SuppliesNavigate = (next: Omit<SuppliesIntent, "nonce">) => void;

export interface SuppliesViewProps {
  intent: SuppliesIntent;
  onNavigate: SuppliesNavigate;
}

export const SECTION_LABELS: Record<SuppliesSection, string> = {
  overview: "Επισκόπηση",
  order: "Παραγγελία",
  receive: "Παραλαβή",
  credit: "Πιστωτικά",
  suppliers: "Προμηθευτές",
  history: "Ιστορικό",
};

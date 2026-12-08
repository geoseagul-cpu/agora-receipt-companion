import { normalizeText } from "./logic";
import { quickPaymentFor, sameName } from "./supply";
import type { PosState, SupplyDoc, SupplyDocType } from "./types";

const sameDoc = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export interface SupplyDocHeaderPatch {
  supplier: string;
  docNumber: string;
  date: string;
  docType: SupplyDocType;
  note?: string;
}

/**
 * Corrects the header of an entered supply document: supplier, number, date, type and
 * note. Lines, amounts and stock stay as they were.
 *
 * - A missing, draft or cancelled document is left alone (the same state comes back).
 * - The same supplier and number cannot belong to two documents of the same kind.
 * - A goods-received document stays goods received (invoice or delivery note) and a
 *   credit invoice stays a credit invoice, so the supplier's balance keeps its sign.
 * - Money paid for the document follows the new supplier and number: the payment made by
 *   the document itself, and the payment of a Quick Receive that was matched to it.
 * - A supplier name that is new is added to the known names once, whatever the case.
 */
export function updateSupplyDocHeader(
  state: PosState,
  id: string,
  patch: SupplyDocHeaderPatch,
): PosState {
  const doc = state.supplyDocs.find((d) => d.id === id);
  if (!doc || doc.status !== "done" || doc.voidedAt) return state;

  const supplier = patch.supplier.trim();
  const docNumber = patch.docNumber.trim();
  if (!supplier) throw new Error("Διαλέξτε προμηθευτή.");
  if (!docNumber) throw new Error("Γράψτε τον αριθμό του παραστατικού.");
  if (doc.kind === "receipt" && patch.docType === "credit") {
    throw new Error("Ένα παραστατικό παραλαβής δεν μπορεί να γίνει πιστωτικό.");
  }
  const docType: SupplyDocType = doc.kind === "credit" ? "credit" : patch.docType;

  const twice = state.supplyDocs.some(
    (d) =>
      d.id !== id &&
      d.kind === doc.kind &&
      d.status === "done" &&
      !d.voidedAt &&
      sameName(d.supplier, supplier) &&
      sameDoc(d.docNumber, docNumber),
  );
  if (twice) {
    throw new Error(`Το παραστατικό ${docNumber} έχει ήδη καταχωρηθεί για αυτόν τον προμηθευτή.`);
  }

  // A Quick Receive paid at the till for this very invoice moves along with it.
  const quick =
    doc.kind === "receipt" ? quickPaymentFor(state, doc.supplier, doc.docNumber) : undefined;

  const payNotes = new Map<string, string>([[`${id}-pay`, `Τιμολόγιο ${docNumber}`]]);
  if (quick) {
    payNotes.set(
      `${quick.id}-pay`,
      ["Παραλαβή", `παρ. ${docNumber}`, quick.note ?? ""].filter(Boolean).join(" · "),
    );
  }

  const note = (patch.note ?? "").trim();
  const { note: _oldNote, ...rest } = doc;
  const updated: SupplyDoc = {
    ...rest,
    supplier,
    docNumber,
    date: patch.date || doc.date,
    docType,
    ...(note ? { note } : {}),
  };

  return {
    ...state,
    supplyDocs: state.supplyDocs.map((d) => (d.id === id ? updated : d)),
    deliveries: state.deliveries.map((d) =>
      quick && d.id === quick.id ? { ...d, supplier, docNumber } : d,
    ),
    movements: state.movements.map((m) => {
      const text = payNotes.get(m.id);
      return text === undefined ? m : { ...m, party: supplier, note: text };
    }),
    parties: state.parties.some((p) => normalizeText(p) === normalizeText(supplier))
      ? state.parties
      : [...state.parties, supplier],
  };
}

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { supplierOptions } from "@/lib/pos/logic";
import { updatePos, usePos } from "@/lib/pos/store";
import { updateSupplyDocHeader } from "@/lib/pos/supplyEdit";
import type { SupplyDoc, SupplyDocType } from "@/lib/pos/types";
import { cn } from "@/lib/utils";
import { Btn, Field, Modal, inputClass } from "../ui";

/** "Are you sure?" asked before a correction is saved. */
export function ConfirmSaveModal({
  message,
  onConfirm,
  onCancel,
}: {
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal title="Επιβεβαίωση αλλαγής" onClose={onCancel}>
      <div className="space-y-4">
        <p>{message}</p>
        <div className="flex justify-end gap-2">
          <Btn variant="outline" onClick={onCancel}>
            Άκυρο
          </Btn>
          <Btn onClick={onConfirm}>Επιβεβαίωση</Btn>
        </div>
      </div>
    </Modal>
  );
}

/**
 * Corrects the header of an entered supply document: supplier, number, date, type and
 * note. Products and amounts do not change. Saving asks for a confirmation first.
 */
export function SupplyDocEditModal({ doc, onClose }: { doc: SupplyDoc; onClose: () => void }) {
  const state = usePos();
  const options = useMemo(() => supplierOptions(state), [state]);

  const [supplier, setSupplier] = useState(doc.supplier);
  const [docNumber, setDocNumber] = useState(doc.docNumber);
  const [date, setDate] = useState(doc.date);
  const [docType, setDocType] = useState<SupplyDocType>(doc.docType);
  const [note, setNote] = useState(doc.note ?? "");
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);

  /** A credit invoice stays a credit invoice, so the supplier's balance keeps its sign. */
  const isCredit = doc.kind === "credit";

  const check = (): boolean => {
    if (!supplier.trim()) {
      setError("Γράψτε τον προμηθευτή.");
      return false;
    }
    if (!docNumber.trim()) {
      setError("Γράψτε τον αριθμό του παραστατικού.");
      return false;
    }
    return true;
  };

  const askToSave = () => {
    if (check()) setConfirming(true);
  };

  const commit = () => {
    if (!check()) {
      setConfirming(false);
      return;
    }
    try {
      updatePos((s) => updateSupplyDocHeader(s, doc.id, { supplier, docNumber, date, docType, note }));
      toast.success("Το παραστατικό διορθώθηκε.");
      onClose();
    } catch (e) {
      setConfirming(false);
      setError(e instanceof Error ? e.message : "Η αλλαγή δεν αποθηκεύτηκε.");
    }
  };

  return (
    <>
      <Modal title="Διόρθωση παραστατικού" onClose={onClose}>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Τα προϊόντα και τα ποσά δεν αλλάζουν. Αν το παραστατικό έχει πληρωθεί από το ταμείο, η
            πληρωμή ακολουθεί τον νέο προμηθευτή και αριθμό.
          </p>

          <Field label="Προμηθευτής">
            <input
              type="text"
              list="supply-edit-suppliers"
              value={supplier}
              onChange={(e) => {
                setSupplier(e.target.value);
                setError("");
              }}
              className={inputClass}
            />
            <datalist id="supply-edit-suppliers">
              {options.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </Field>

          <Field label="Αριθμός τιμολογίου">
            <input
              type="text"
              value={docNumber}
              onChange={(e) => {
                setDocNumber(e.target.value);
                setError("");
              }}
              className={inputClass}
            />
          </Field>

          <Field label="Ημερομηνία παραστατικού">
            <input
              type="date"
              value={date}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              className={inputClass}
            />
          </Field>

          <Field label="Τύπος παραστατικού">
            <select
              value={docType}
              disabled={isCredit}
              onChange={(e) => setDocType(e.target.value as SupplyDocType)}
              className={cn(inputClass, isCredit && "opacity-60")}
            >
              {isCredit ? (
                <option value="credit">Πιστωτικό</option>
              ) : (
                <>
                  <option value="invoice">Τιμολόγιο</option>
                  <option value="note">Δελτίο Αποστολής</option>
                </>
              )}
            </select>
          </Field>
          {isCredit && (
            <p className="-mt-2 text-xs text-muted-foreground">
              Το πιστωτικό δεν αλλάζει τύπο, γιατί θα άλλαζε το υπόλοιπο του προμηθευτή.
            </p>
          )}

          <Field label="Σχόλια">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className={inputClass}
            />
          </Field>

          {error && <p className="text-sm font-semibold text-destructive">{error}</p>}

          <div className="flex justify-end gap-2">
            <Btn variant="outline" onClick={onClose}>
              Άκυρο
            </Btn>
            <Btn onClick={askToSave}>Αποθήκευση αλλαγών</Btn>
          </div>
        </div>
      </Modal>

      {confirming && (
        <ConfirmSaveModal
          message="Είστε σίγουροι για την αποθήκευση των αλλαγών στο παραστατικό;"
          onConfirm={commit}
          onCancel={() => setConfirming(false)}
        />
      )}
    </>
  );
}

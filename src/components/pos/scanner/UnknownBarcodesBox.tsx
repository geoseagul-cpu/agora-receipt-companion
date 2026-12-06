import React from 'react';
import { AlertTriangle, PlusCircle } from 'lucide-react';
import { ScannedItem } from '../../../lib/pos/scannerSync';

interface UnknownBarcodesBoxProps {
  unknownItems: ScannedItem[];
  onCreateProduct: (barcode: string, defaultQty: number) => void;
}

export const UnknownBarcodesBox: React.FC<UnknownBarcodesBoxProps> = ({
  unknownItems,
  onCreateProduct,
}) => {
  if (unknownItems.length === 0) return null;

  return (
    <div className="rounded-xl border border-amber-500/50 bg-amber-950/30 p-4 space-y-3">
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
        <div>
          <h4 className="text-sm font-bold text-amber-200">
            Βρέθηκαν {unknownItems.length} άγνωστα barcodes
          </h4>
          <p className="text-xs text-amber-300/80">
            Τα παρακάτω barcodes δεν αντιστοιχούν σε υπάρχον προϊόν. Δημιουργήστε τα για να προστεθούν αυτόματα.
          </p>
        </div>
      </div>

      <div className="divide-y divide-amber-500/20 border border-amber-500/30 rounded-lg bg-slate-950/50">
        {unknownItems.map((item) => (
          <div
            key={item.barcode}
            className="px-3 py-2.5 flex items-center justify-between gap-3"
          >
            <div>
              <div className="font-mono text-sm font-semibold text-white">{item.barcode}</div>
              <div className="text-xs text-slate-400">
                Σαρωμένη ποσότητα: <strong className="text-slate-200">{item.qty}</strong>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onCreateProduct(item.barcode, item.qty)}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              Δημιουργία προϊόντος
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

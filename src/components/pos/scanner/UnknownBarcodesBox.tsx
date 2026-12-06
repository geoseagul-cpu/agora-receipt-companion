import { AlertTriangle } from "lucide-react";
import type { ScannedItem } from "@/lib/pos/scannerSync";

export function UnknownBarcodesBox({ unknownItems }: { unknownItems: ScannedItem[] }) {
  if (!unknownItems.length) return null;
  return (
    <section className="space-y-2 rounded-lg border border-border bg-muted p-3">
      <h3 className="flex items-center gap-2 font-semibold">
        <AlertTriangle className="size-5 text-destructive" />
        Άγνωστα barcodes ({unknownItems.length})
      </h3>
      <ul className="max-h-32 overflow-y-auto text-sm">
        {unknownItems.map((i, index) => (
          <li key={`${i.barcode}-${index}`} className="flex justify-between gap-2">
            <span className="break-all">{i.barcode}</span>
            <span>{i.qty} τεμ.</span>
          </li>
        ))}
      </ul>
      <p className="text-sm text-destructive">
        Δεν θα ενημερωθούν αυτά τα είδη. Το αρχείο παραμένει διαθέσιμο για νέα εισαγωγή μετά την
        καταχώρισή τους.
      </p>
    </section>
  );
}

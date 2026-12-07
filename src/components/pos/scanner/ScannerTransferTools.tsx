import { Camera, FileUp } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  parseScannerJson,
  resolveScans,
  type ScanMode,
  type ScannerTransferPayload,
} from "@/lib/pos/scannerSync";
import { stockOf } from "@/lib/pos/logic";
import { usePos } from "@/lib/pos/store";
import { MobileScannerModal } from "@/components/MobileScannerModal";
import { Btn, Modal } from "../ui";
import { UnknownBarcodesBox } from "./UnknownBarcodesBox";

export function ScannerTransferTools({
  mode,
  onApply,
  disabled = false,
}: {
  mode: ScanMode;
  onApply: (payload: ScannerTransferPayload) => void;
  disabled?: boolean;
}) {
  const state = usePos();
  const ref = useRef<HTMLInputElement>(null);
  const [camera, setCamera] = useState(false);
  const [pending, setPending] = useState<ScannerTransferPayload | null>(null);
  const resolved = pending ? resolveScans(state.products, pending.items) : null;
  const preview = (payload: ScannerTransferPayload) => {
    setCamera(false);
    setPending(payload);
  };
  return (
    <>
      <Btn variant="outline" disabled={disabled} onClick={() => setCamera(true)}>
        <Camera className="size-5" />
        Σκάνερ κάμερας
      </Btn>
      <Btn variant="outline" disabled={disabled} onClick={() => ref.current?.click()}>
        <FileUp className="size-5" />
        Εισαγωγή σκάνερ
      </Btn>
      <input
        ref={ref}
        type="file"
        aria-label={mode === "stocktake" ? "Αρχείο απογραφής σκάνερ" : "Αρχείο παραλαβής σκάνερ"}
        accept=".json,application/json"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            const p = parseScannerJson(await file.text());
            if (p.type === "products")
              throw new Error(
                "Αυτό είναι αρχείο προϊόντων και όχι αρχείο σάρωσης. Διαλέξτε το αρχείο .json από το κουμπί «Εξαγωγή / αποστολή» του σκάνερ.",
              );
            if (p.type !== mode)
              throw new Error(
                mode === "stocktake"
                  ? "Επιλέξατε αρχείο παραλαβής. Εδώ χρειάζεται αρχείο απογραφής."
                  : "Επιλέξατε αρχείο απογραφής. Εδώ χρειάζεται αρχείο παραλαβής.",
              );
            preview(p);
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Σφάλμα ανάγνωσης σκάνερ.");
          }
        }}
      />
      {camera && (
        <MobileScannerModal mode={mode} onClose={() => setCamera(false)} onApply={preview} />
      )}
      {pending && resolved && (
        <Modal
          title={
            mode === "stocktake" ? "Επιβεβαίωση απογραφής σκάνερ" : "Επιβεβαίωση παραλαβής σκάνερ"
          }
          onClose={() => setPending(null)}
        >
          <div className="space-y-3">
            <p className="font-semibold">{resolved.quantities.size} αντιστοιχισμένα προϊόντα</p>
            <ul className="max-h-64 divide-y divide-border overflow-y-auto">
              {[...resolved.quantities].map(([id, qty]) => {
                const p = state.products.find((p) => p.id === id);
                return (
                  <li key={id} className="flex justify-between gap-3 py-2">
                    <span className="min-w-0 flex-1">{p?.name}</span>
                    <span className="shrink-0 font-bold tabular-nums">
                      {mode === "stocktake" ? `${p ? stockOf(p) : 0} → ${qty}` : `+${qty}`}
                    </span>
                  </li>
                );
              })}
            </ul>
            <UnknownBarcodesBox unknownItems={resolved.unknown} />
            {mode === "stocktake" && (
              <p className="text-sm text-destructive">
                Το απόθεμα των παραπάνω ειδών θα αντικατασταθεί από την καταμέτρηση.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Btn
                disabled={!resolved.quantities.size || disabled}
                onClick={() => {
                  try {
                    onApply(pending);
                    setPending(null);
                  } catch (err) {
                    toast.error(
                      err instanceof Error ? err.message : "Η εισαγωγή δεν ολοκληρώθηκε.",
                    );
                  }
                }}
              >
                Επιβεβαίωση εισαγωγής
              </Btn>
              <Btn variant="outline" onClick={() => setPending(null)}>
                Άκυρο
              </Btn>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

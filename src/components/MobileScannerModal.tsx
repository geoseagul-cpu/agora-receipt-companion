import type { ScanMode, ScannerTransferPayload } from "@/lib/pos/scannerSync";
import { catalogForScanner } from "@/lib/pos/scannerSync";
import { usePos } from "@/lib/pos/store";
import { Modal } from "./pos/ui";
import { ScannerPanel } from "./pos/scanner/ScannerPanel";

export function MobileScannerModal({
  mode,
  onClose,
  onApply,
}: {
  mode: ScanMode;
  onClose: () => void;
  onApply: (payload: ScannerTransferPayload) => void;
}) {
  const { products } = usePos();
  return (
    <Modal title={mode === "stocktake" ? "Σκάνερ απογραφής" : "Σκάνερ παραλαβής"} onClose={onClose}>
      <ScannerPanel mode={mode} catalog={catalogForScanner(products).products} onApply={onApply} />
    </Modal>
  );
}

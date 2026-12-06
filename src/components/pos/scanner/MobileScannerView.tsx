import { Link } from "@tanstack/react-router";
import { ArrowLeft, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  isProductCatalogPayload,
  parseScannerJson,
  type ProductCatalogItem,
  type ScanMode,
} from "@/lib/pos/scannerSync";
import { SHOP_NAME } from "@/lib/pos/logic";
import { Btn } from "../ui";
import { ScannerPanel } from "./ScannerPanel";

const KEY = "pos_scanner_catalog_v1";
export function MobileScannerView() {
  const [mode, setMode] = useState<ScanMode>("receiving");
  const [catalog, setCatalog] = useState<ProductCatalogItem[]>([]);
  const [pending, setPending] = useState<ProductCatalogItem[] | null>(null);
  const [status, setStatus] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
      const value = {
        version: 1,
        type: "products",
        exportedAt: new Date().toISOString(),
        products: saved,
      };
      if (isProductCatalogPayload(value)) setCatalog(value.products);
    } catch {
      setStatus("Δεν ήταν δυνατή η ανάκτηση του καταλόγου.");
    }
  }, []);
  return (
    <main className="mx-auto min-h-dvh w-full max-w-lg space-y-4 bg-background p-3 text-foreground">
      <header className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-extrabold">Σκάνερ προϊόντων</h1>
          <p className="truncate text-xs text-muted-foreground">{SHOP_NAME}</p>
        </div>
        <Link to="/admin" aria-label="Επιστροφή στη διαχείριση" className="p-2">
          <ArrowLeft className="size-5" />
        </Link>
        <Btn variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
          <Upload className="size-4" />
          Κατάλογος
        </Btn>
        <input
          ref={fileRef}
          aria-label="Εισαγωγή καταλόγου σκάνερ"
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            try {
              const p = parseScannerJson(await file.text());
              if (p.type !== "products") throw new Error("Απαιτείται αρχείο καταλόγου προϊόντων.");
              setPending(p.products);
            } catch (err) {
              setStatus(err instanceof Error ? err.message : "Σφάλμα ανάγνωσης.");
            }
          }}
        />
      </header>
      <p className="text-sm text-muted-foreground">Κατάλογος: {catalog.length} προϊόντα</p>
      {status && (
        <p role="status" className="text-sm text-info-foreground">
          {status}
        </p>
      )}
      {pending && (
        <section className="space-y-2 border-y border-border py-3">
          <p>Ενημέρωση καταλόγου: {pending.length} προϊόντα</p>
          <div className="flex gap-2">
            <Btn
              onClick={() => {
                setCatalog(pending);
                try {
                  localStorage.setItem(KEY, JSON.stringify(pending));
                  setStatus("Ο κατάλογος ενημερώθηκε.");
                } catch {
                  setStatus("Ο κατάλογος δεν αποθηκεύτηκε στη συσκευή.");
                }
                setPending(null);
              }}
            >
              Εφαρμογή καταλόγου
            </Btn>
            <Btn variant="outline" onClick={() => setPending(null)}>
              Άκυρο
            </Btn>
          </div>
        </section>
      )}
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Τύπος σάρωσης">
        <Btn
          variant={mode === "receiving" ? "primary" : "outline"}
          aria-pressed={mode === "receiving"}
          onClick={() => setMode("receiving")}
        >
          Παραλαβή
        </Btn>
        <Btn
          variant={mode === "stocktake" ? "primary" : "outline"}
          aria-pressed={mode === "stocktake"}
          onClick={() => setMode("stocktake")}
        >
          Απογραφή
        </Btn>
      </div>
      <ScannerPanel
        key={mode}
        mode={mode}
        catalog={catalog}
        storageKey={`pos_scanner_scans_${mode}_v1`}
      />
    </main>
  );
}

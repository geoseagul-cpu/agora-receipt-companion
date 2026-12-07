import { Check, Download, Minus, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  isScannerTransferPayload,
  shareOrDownloadJson,
  triggerScanFeedback,
  type ProductCatalogItem,
  type ScanMode,
  type ScannedItem,
  type ScannerTransferPayload,
} from "@/lib/pos/scannerSync";
import { Btn, inputClass } from "../ui";
import { CameraCapture } from "./CameraCapture";

type Flash = { kind: "ok" | "duplicate" | "unknown"; text: string };

const FLASH_STYLES: Record<Flash["kind"], string> = {
  ok: "border-emerald-400 bg-emerald-100 text-emerald-900",
  duplicate: "border-amber-400 bg-amber-100 text-amber-900",
  unknown: "border-red-400 bg-red-100 text-red-900",
};

export function ScannerPanel({
  mode,
  catalog,
  storageKey,
  onApply,
}: {
  mode: ScanMode;
  catalog: ProductCatalogItem[];
  storageKey?: string;
  onApply?: (payload: ScannerTransferPayload) => void;
}) {
  const [items, setItems] = useState<ScannedItem[]>([]);
  const [ready, setReady] = useState(!storageKey);
  const [manual, setManual] = useState("");
  const [status, setStatus] = useState("");
  const [flash, setFlash] = useState<Flash | null>(null);
  const [highlight, setHighlight] = useState("");
  const flashTimer = useRef<number | undefined>(undefined);
  const currentItems = useRef(items);
  currentItems.current = items;
  useEffect(() => {
    return () => window.clearTimeout(flashTimer.current);
  }, []);
  useEffect(() => {
    if (!storageKey) return;
    try {
      const raw = localStorage.getItem(storageKey);
      const saved: unknown = raw ? JSON.parse(raw) : [];
      const payload = { version: 1, type: mode, createdAt: new Date().toISOString(), items: saved };
      if (isScannerTransferPayload(payload)) setItems(payload.items);
    } catch {
      setStatus("Δεν ήταν δυνατή η ανάκτηση της λίστας.");
    }
    setReady(true);
  }, [storageKey, mode]);
  useEffect(() => {
    if (!ready || !storageKey) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(items));
    } catch {
      setStatus("Η λίστα δεν αποθηκεύτηκε στη συσκευή. Εξάγετε το αρχείο πριν κλείσετε.");
    }
  }, [ready, storageKey, items]);
  const showFlash = (next: Flash, highlightBarcode = "") => {
    window.clearTimeout(flashTimer.current);
    setFlash(next);
    setHighlight(highlightBarcode);
    flashTimer.current = window.setTimeout(() => {
      setFlash(null);
      setHighlight("");
    }, 3500);
  };
  const register = (raw: string) => {
    const barcode = raw.trim();
    if (!barcode) return;
    const p = catalog.find((p) => p.barcode === barcode || p.extraBarcodes?.includes(barcode));
    const existing = currentItems.current.find((i) => i.barcode === barcode);
    if (existing) {
      // Each product is registered only once. A repeated scan never changes the quantity.
      triggerScanFeedback("duplicate");
      const label = existing.productName ?? barcode;
      showFlash(
        {
          kind: "duplicate",
          text:
            mode === "stocktake"
              ? `Ήδη σαρώθηκε: ${label}. Διορθώστε την ποσότητα αν χρειάζεται.`
              : `Ήδη σαρώθηκε: ${label}`,
        },
        barcode,
      );
      return;
    }
    triggerScanFeedback(p ? "success" : "unknown");
    showFlash(
      p
        ? { kind: "ok", text: `Καταχωρήθηκε: ${p.name}` }
        : { kind: "unknown", text: `Άγνωστο barcode: ${barcode}` },
    );
    setItems((prev) => {
      if (prev.some((i) => i.barcode === barcode)) return prev;
      const item: ScannedItem = {
        barcode,
        qty: 1,
        scannedAt: new Date().toISOString(),
        ...(p ? { productId: p.id, productName: p.name } : {}),
      };
      return [item, ...prev];
    });
  };
  const payload = (): ScannerTransferPayload => ({
    version: 1,
    type: mode,
    createdAt: new Date().toISOString(),
    items: currentItems.current,
  });
  const exportFile = async () => {
    try {
      const result = await shareOrDownloadJson(
        payload(),
        mode === "stocktake" ? "apografi" : "paralavi",
      );
      setStatus(result === "shared" ? "Το αρχείο στάλθηκε." : "Το αρχείο αποθηκεύτηκε.");
    } catch (err) {
      if (!(err instanceof Error && err.name === "AbortError"))
        setStatus("Δεν ήταν δυνατή η εξαγωγή.");
    }
  };
  return (
    <div className="space-y-3">
      <CameraCapture onScan={register} />
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          register(manual);
          setManual("");
        }}
      >
        <input
          aria-label="Barcode σκάνερ"
          placeholder="Barcode"
          inputMode="numeric"
          value={manual}
          onChange={(e) => setManual(e.target.value)}
          className={`${inputClass} min-w-0 flex-1`}
        />
        <Btn type="submit" size="icon" aria-label="Προσθήκη barcode" title="Προσθήκη barcode">
          <Plus className="size-5" />
        </Btn>
      </form>
      {flash && (
        <p
          role="status"
          className={`rounded-lg border px-3 py-2 text-sm font-semibold ${FLASH_STYLES[flash.kind]}`}
        >
          {flash.text}
        </p>
      )}
      {status && (
        <p role="status" className="text-sm text-info-foreground">
          {status}
        </p>
      )}
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold">
          {items.length} κωδικοί · {items.reduce((n, i) => n + i.qty, 0)} τεμάχια
        </p>
        <Btn
          variant="ghost"
          size="icon"
          title="Καθαρισμός λίστας"
          aria-label="Καθαρισμός λίστας"
          disabled={!items.length}
          onClick={() => {
            if (window.confirm("Να διαγραφεί η λίστα σαρώσεων;")) setItems([]);
          }}
        >
          <Trash2 className="size-5" />
        </Btn>
      </div>
      <ul className="max-h-80 divide-y divide-border overflow-y-auto rounded-lg border border-border">
        {items.map((i) => (
          <li
            key={i.barcode}
            className={`flex items-center gap-2 p-2 ${
              highlight === i.barcode ? "bg-amber-100 ring-2 ring-amber-400" : ""
            }`}
          >
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{i.productName ?? "Άγνωστο προϊόν"}</p>
              <p className="break-all text-xs text-muted-foreground">{i.barcode}</p>
            </div>
            <Btn
              variant="outline"
              size="icon"
              aria-label={`Μείωση ${i.barcode}`}
              onClick={() =>
                setItems((prev) =>
                  prev
                    .map((p) =>
                      p.barcode === i.barcode ? { ...p, qty: Math.max(0, p.qty - 1) } : p,
                    )
                    .filter((p) => mode === "stocktake" || p.qty > 0),
                )
              }
            >
              <Minus className="size-4" />
            </Btn>
            <input
              type="number"
              min={mode === "stocktake" ? 0 : 1}
              step="any"
              aria-label={`Ποσότητα ${i.barcode}`}
              value={i.qty}
              className="h-10 w-16 rounded-lg border border-input bg-card text-center tabular-nums"
              onChange={(e) => {
                const qty = Number(e.target.value);
                if (
                  e.target.value !== "" &&
                  Number.isFinite(qty) &&
                  qty >= (mode === "stocktake" ? 0 : 1)
                )
                  setItems((prev) =>
                    prev.map((p) => (p.barcode === i.barcode ? { ...p, qty } : p)),
                  );
              }}
            />
            <Btn
              variant="ghost"
              size="icon"
              aria-label={`Διαγραφή ${i.barcode}`}
              onClick={() => setItems((prev) => prev.filter((p) => p.barcode !== i.barcode))}
            >
              <Trash2 className="size-4" />
            </Btn>
          </li>
        ))}
        {!items.length && (
          <li className="p-5 text-center text-muted-foreground">Δεν υπάρχουν σαρωμένα είδη.</li>
        )}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Btn
          variant="outline"
          disabled={!ready || !items.length}
          onClick={() => {
            void exportFile();
          }}
        >
          <Download className="size-5" />
          Εξαγωγή / αποστολή
        </Btn>
        {onApply && (
          <Btn disabled={!ready || !items.length} onClick={() => onApply(payload())}>
            <Check className="size-5" />
            Μεταφορά στη λίστα
          </Btn>
        )}
      </div>
    </div>
  );
}

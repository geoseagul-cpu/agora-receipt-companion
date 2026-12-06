import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Check,
  Download,
  Flashlight,
  FlashlightOff,
  Keyboard,
  Minus,
  PackageCheck,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  isProductCatalogPayload,
  ProductCatalogItem,
  ScannedItem,
  ScannerTransferPayload,
  shareOrDownloadJson,
  triggerScanFeedback,
} from '../../../lib/pos/scannerSync';

const STORAGE_CATALOG_KEY = 'pos_scanner_catalog_v1';
const STORAGE_SCANS_RECEIVING_KEY = 'pos_scanner_scans_receiving_v1';
const STORAGE_SCANS_STOCKTAKE_KEY = 'pos_scanner_scans_stocktake_v1';

type ScanMode = 'receiving' | 'stocktake';

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
}

export const MobileScannerView: React.FC = () => {
  const [mode, setMode] = useState<ScanMode>('receiving');
  const [catalog, setCatalog] = useState<ProductCatalogItem[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_CATALOG_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [receivingItems, setReceivingItems] = useState<ScannedItem[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_SCANS_RECEIVING_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [stocktakeItems, setStocktakeItems] = useState<ScannedItem[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_SCANS_STOCKTAKE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [cameraActive, setCameraActive] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualBarcode, setManualBarcode] = useState('');
  const [lastScannedBanner, setLastScannedBanner] = useState<{ code: string; name?: string; isUnknown: boolean } | null>(null);
  const [pendingCatalogPreview, setPendingCatalogPreview] = useState<{
    products: ProductCatalogItem[];
    added: number;
    updated: number;
  } | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanLoopRef = useRef<number | null>(null);
  const lastScanRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeItems = mode === 'receiving' ? receivingItems : stocktakeItems;
  const setActiveItems = mode === 'receiving' ? setReceivingItems : setStocktakeItems;

  useEffect(() => {
    localStorage.setItem(STORAGE_CATALOG_KEY, JSON.stringify(catalog));
  }, [catalog]);

  useEffect(() => {
    localStorage.setItem(STORAGE_SCANS_RECEIVING_KEY, JSON.stringify(receivingItems));
  }, [receivingItems]);

  useEffect(() => {
    localStorage.setItem(STORAGE_SCANS_STOCKTAKE_KEY, JSON.stringify(stocktakeItems));
  }, [stocktakeItems]);

  const catalogByBarcode = useMemo(() => {
    const map = new Map<string, ProductCatalogItem>();
    for (const item of catalog) {
      if (item.barcode) {
        map.set(item.barcode.trim(), item);
      }
    }
    return map;
  }, [catalog]);

  const registerBarcode = useCallback(
    (rawCode: string) => {
      const barcode = rawCode.trim();
      if (!barcode) return;

      const product = catalogByBarcode.get(barcode);
      triggerScanFeedback(Boolean(product));

      setLastScannedBanner({
        code: barcode,
        name: product?.name,
        isUnknown: !product,
      });

      setActiveItems((prev) => {
        const existingIndex = prev.findIndex((i) => i.barcode === barcode);
        const now = new Date().toISOString();
        if (existingIndex >= 0) {
          const updated = [...prev];
          updated[existingIndex] = {
            ...updated[existingIndex],
            qty: updated[existingIndex].qty + 1,
            productId: product?.id ?? updated[existingIndex].productId,
            productName: product?.name ?? updated[existingIndex].productName,
            scannedAt: now,
          };
          const [moved] = updated.splice(existingIndex, 1);
          return [moved, ...updated];
        }

        return [
          {
            barcode,
            qty: 1,
            productId: product?.id,
            productName: product?.name,
            scannedAt: now,
          },
          ...prev,
        ];
      });
    },
    [catalogByBarcode, setActiveItems]
  );

  const stopCamera = useCallback(() => {
    if (scanLoopRef.current) {
      cancelAnimationFrame(scanLoopRef.current);
      scanLoopRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const track = stream.getVideoTracks()[0];
      const capabilities = track?.getCapabilities?.() as { torch?: boolean } | undefined;
      setTorchSupported(Boolean(capabilities?.torch));
      setCameraActive(true);

      const BarcodeDetectorCtor = (window as unknown as { BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike }).BarcodeDetector;
      if (!BarcodeDetectorCtor) {
        setCameraError('Ο browser δεν υποστηρίζει αυτόματη αναγνώριση BarcodeDetector. Χρησιμοποιήστε Chrome σε Android ή χειροκίνητη εισαγωγή.');
        return;
      }

      const detector = new BarcodeDetectorCtor({
        formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'],
      });

      const detectFrame = async () => {
        if (!videoRef.current || !streamRef.current) return;
        try {
          if (videoRef.current.readyState >= 2) {
            const barcodes = await detector.detect(videoRef.current);
            if (barcodes.length > 0 && barcodes[0].rawValue) {
              const code = barcodes[0].rawValue.trim();
              const now = Date.now();
              if (code !== lastScanRef.current.code || now - lastScanRef.current.time > 1400) {
                lastScanRef.current = { code, time: now };
                registerBarcode(code);
              }
            }
          }
        } catch {
          // Ignore single frame detection error
        }
        scanLoopRef.current = requestAnimationFrame(detectFrame);
      };

      scanLoopRef.current = requestAnimationFrame(detectFrame);
    } catch {
      setCameraError('Αδυναμία πρόσβασης στην κάμερα. Ελέγξτε τα δικαιώματα κάμερας του browser.');
      stopCamera();
    }
  }, [registerBarcode, stopCamera]);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      setStatusMessage('Ο φακός δεν μπόρεσε να ενεργοποιηθεί.');
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualBarcode.trim()) return;
    registerBarcode(manualBarcode);
    setManualBarcode('');
  };

  const updateQty = (barcode: string, delta: number) => {
    setActiveItems((prev) =>
      prev
        .map((item) => (item.barcode === barcode ? { ...item, qty: Math.max(0, item.qty + delta) } : item))
        .filter((item) => item.qty > 0)
    );
  };

  const setExactQty = (barcode: string, value: string) => {
    const num = parseInt(value, 10);
    if (Number.isNaN(num)) return;
    setActiveItems((prev) =>
      prev
        .map((item) => (item.barcode === barcode ? { ...item, qty: Math.max(0, num) } : item))
        .filter((item) => item.qty > 0)
    );
  };

  const handleExportToTablet = async () => {
    if (activeItems.length === 0) return;
    const payload: ScannerTransferPayload = {
      version: 1,
      type: mode,
      createdAt: new Date().toISOString(),
      items: activeItems,
    };

    try {
      const result = await shareOrDownloadJson(payload, mode === 'receiving' ? 'pos_paralavi' : 'pos_apografi');
      setStatusMessage(
        result === 'shared'
          ? 'Το αρχείο στάλθηκε επιτυχώς!'
          : 'Το αρχείο αποθηκεύτηκε στις Λήψεις. Στείλτε το στο tablet.'
      );
    } catch {
      // User cancelled share sheet
    }
  };

  const handleCatalogFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!isProductCatalogPayload(parsed)) {
        setStatusMessage('Μη έγκυρο αρχείο καταλόγου προϊόντων.');
        return;
      }

      const existingMap = new Map(catalog.map((p) => [p.id, p]));
      let added = 0;
      let updated = 0;
      for (const incoming of parsed.products) {
        if (existingMap.has(incoming.id)) {
          updated++;
        } else {
          added++;
        }
      }

      setPendingCatalogPreview({
        products: parsed.products,
        added,
        updated,
      });
    } catch {
      setStatusMessage('Σφάλμα ανάγνωσης αρχείου JSON.');
    }
  };

  const confirmCatalogImport = () => {
    if (!pendingCatalogPreview) return;
    setCatalog(pendingCatalogPreview.products);
    setPendingCatalogPreview(null);
    setStatusMessage(`Ο κατάλογος ενημερώθηκε (${pendingCatalogPreview.products.length} προϊόντα).`);
  };

  const clearCurrentList = () => {
    if (activeItems.length === 0) return;
    if (window.confirm('Να διαγραφεί όλη η τρέχουσα λίστα σαρώσεων;')) {
      setActiveItems([]);
      setLastScannedBanner(null);
    }
  };

  const totalUnits = useMemo(() => activeItems.reduce((sum, i) => sum + i.qty, 0), [activeItems]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col max-w-lg mx-auto">
      {/* Header */}
      <header className="px-4 py-3 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
        <div>
          <h1 className="text-base font-bold text-white flex items-center gap-2">
            <PackageCheck className="w-5 h-5 text-emerald-400" />
            Mobile POS Scanner
          </h1>
          <p className="text-xs text-slate-400">
            Κατάλογος: {catalog.length} είδη
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleCatalogFileSelected}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 border border-slate-700"
          >
            <Upload className="w-3.5 h-3.5 text-sky-400" />
            Κατάλογος
          </button>
        </div>
      </header>

      {/* Mode Tabs */}
      <div className="grid grid-cols-2 gap-2 p-3 bg-slate-900/60 border-b border-slate-800">
        <button
          type="button"
          onClick={() => setMode('receiving')}
          className={`py-2.5 px-3 rounded-xl text-sm font-semibold transition ${
            mode === 'receiving'
              ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-950/50'
              : 'bg-slate-800 text-slate-300 hover:bg-slate-750'
          }`}
        >
          Παραλαβή ({receivingItems.reduce((s, i) => s + i.qty, 0)})
        </button>
        <button
          type="button"
          onClick={() => setMode('stocktake')}
          className={`py-2.5 px-3 rounded-xl text-sm font-semibold transition ${
            mode === 'stocktake'
              ? 'bg-amber-600 text-white shadow-lg shadow-amber-950/50'
              : 'bg-slate-800 text-slate-300 hover:bg-slate-750'
          }`}
        >
          Απογραφή ({stocktakeItems.reduce((s, i) => s + i.qty, 0)})
        </button>
      </div>

      {/* Status & Catalog Preview Modals/Banners */}
      {statusMessage && (
        <div className="mx-3 mt-3 px-3 py-2 rounded-lg bg-sky-950/80 border border-sky-700 text-sky-200 text-xs flex items-center justify-between">
          <span>{statusMessage}</span>
          <button type="button" onClick={() => setStatusMessage(null)} className="text-sky-400 font-bold ml-2">
            ✕
          </button>
        </div>
      )}

      {pendingCatalogPreview && (
        <div className="mx-3 mt-3 p-3.5 rounded-xl bg-slate-900 border border-sky-500/60 space-y-2.5">
          <div className="text-sm font-semibold text-white">Ενημέρωση Καταλόγου</div>
          <p className="text-xs text-slate-300">
            Βρέθηκαν <strong>{pendingCatalogPreview.products.length}</strong> προϊόντα ({pendingCatalogPreview.added} νέα,{' '}
            {pendingCatalogPreview.updated} ενημερώσεις).
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={confirmCatalogImport}
              className="flex-1 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center justify-center gap-1"
            >
              <Check className="w-4 h-4" /> Εφαρμογή
            </button>
            <button
              type="button"
              onClick={() => setPendingCatalogPreview(null)}
              className="px-3 py-2 rounded-lg bg-slate-800 text-slate-300 text-xs"
            >
              Άκυρο
            </button>
          </div>
        </div>
      )}

      {/* Camera Viewport */}
      <div className="p-3 space-y-2.5">
        <div className="relative rounded-2xl overflow-hidden bg-slate-900 border border-slate-800 aspect-[16/10] flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
          />

          {cameraActive && (
            <>
              <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 h-0.5 bg-emerald-400/80 shadow-[0_0_8px_#34d399]" />
              <div className="absolute top-2.5 right-2.5 flex gap-2">
                {torchSupported && (
                  <button
                    type="button"
                    onClick={toggleTorch}
                    className="p-2 rounded-full bg-slate-950/75 text-white border border-slate-700"
                    title="Φακός"
                  >
                    {torchOn ? <FlashlightOff className="w-4 h-4 text-amber-400" /> : <Flashlight className="w-4 h-4" />}
                  </button>
                )}
                <button
                  type="button"
                  onClick={stopCamera}
                  className="p-2 rounded-full bg-rose-950/85 text-rose-200 border border-rose-700"
                  title="Κλείσιμο κάμερας"
                >
                  <CameraOff className="w-4 h-4" />
                </button>
              </div>
            </>
          )}

          {!cameraActive && (
            <button
              type="button"
              onClick={startCamera}
              className="flex flex-col items-center gap-2 px-5 py-4 rounded-xl bg-slate-800/90 hover:bg-slate-800 border border-slate-700 text-slate-200"
            >
              <Camera className="w-7 h-7 text-emerald-400" />
              <span className="text-sm font-medium">Ενεργοποίηση Κάμερας</span>
            </button>
          )}
        </div>

        {cameraError && (
          <div className="text-xs text-amber-300 bg-amber-950/50 border border-amber-800/70 rounded-lg px-3 py-2">
            {cameraError}
          </div>
        )}

        {/* Manual Barcode Form */}
        <form onSubmit={handleManualSubmit} className="flex gap-2">
          <div className="relative flex-1">
            <Keyboard className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              inputMode="numeric"
              value={manualBarcode}
              onChange={(e) => setManualBarcode(e.target.value)}
              placeholder="Πληκτρολόγηση barcode..."
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-semibold text-white border border-slate-700"
          >
            Προσθήκη
          </button>
        </form>

        {/* Last Scanned Toast */}
        {lastScannedBanner && (
          <div
            className={`px-3 py-2 rounded-xl border text-xs flex items-center justify-between ${
              lastScannedBanner.isUnknown
                ? 'bg-amber-950/60 border-amber-700/80 text-amber-200'
                : 'bg-emerald-950/60 border-emerald-700/80 text-emerald-200'
            }`}
          >
            <div className="truncate">
              <span className="font-mono font-bold">{lastScannedBanner.code}</span>
              <span className="mx-1.5">•</span>
              <span>{lastScannedBanner.name ?? 'Άγνωστο barcode (θα ζητηθεί καταχώριση στο tablet)'}</span>
            </div>
          </div>
        )}
      </div>

      {/* Scanned List */}
      <div className="flex-1 px-3 pb-28 overflow-y-auto space-y-2">
        <div className="flex items-center justify-between text-xs text-slate-400 px-1">
          <span>
            Είδη: <strong className="text-slate-200">{activeItems.length}</strong> | Τεμάχια:{' '}
            <strong className="text-slate-200">{totalUnits}</strong>
          </span>
          {activeItems.length > 0 && (
            <button
              type="button"
              onClick={clearCurrentList}
              className="text-rose-400 hover:text-rose-300 flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" /> Καθαρισμός
            </button>
          )}
        </div>

        {activeItems.length === 0 ? (
          <div className="text-center py-10 text-slate-500 text-sm border border-dashed border-slate-800 rounded-2xl">
            Δεν υπάρχουν σαρωμένα είδη στη λίστα.
          </div>
        ) : (
          activeItems.map((item) => (
            <div
              key={item.barcode}
              className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2"
            >
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-white truncate">
                  {item.productName ?? <span className="text-amber-400">Άγνωστο προϊόν</span>}
                </div>
                <div className="text-xs font-mono text-slate-400">{item.barcode}</div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => updateQty(item.barcode, -1)}
                  className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-200"
                >
                  {item.qty === 1 ? <Trash2 className="w-3.5 h-3.5 text-rose-400" /> : <Minus className="w-3.5 h-3.5" />}
                </button>
                <input
                  type="number"
                  min={0}
                  value={item.qty}
                  onChange={(e) => setExactQty(item.barcode, e.target.value)}
                  className="w-12 text-center py-1 rounded-lg bg-slate-950 border border-slate-700 text-sm font-bold text-white"
                />
                <button
                  type="button"
                  onClick={() => updateQty(item.barcode, 1)}
                  className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-200"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Bottom Sticky Export Bar */}
      <div className="fixed bottom-0 inset-x-0 max-w-lg mx-auto p-3 bg-slate-900/95 backdrop-blur border-t border-slate-800">
        <button
          type="button"
          disabled={activeItems.length === 0}
          onClick={handleExportToTablet}
          className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg"
        >
          <Send className="w-4 h-4" />
          Αποστολή στο Tablet ({totalUnits} τεμ.)
          <Download className="w-4 h-4 opacity-75" />
        </button>
      </div>
    </div>
  );
};

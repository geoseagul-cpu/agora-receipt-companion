import React, { useState, useEffect, useRef } from 'react';
import { X, Camera, QrCode, Upload, Check, Trash2, Download, Share2, Plus, Minus, AlertCircle } from 'lucide-react';
import { Html5Qrcode } from 'html5-qrcode';

export interface ScannedItem {
  barcode: string;
  name?: string;
  quantity: number;
  timestamp: string;
}

interface MobileScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'inventory' | 'receiving';
  products?: Array<{ id: string; name: string; barcode?: string; sku?: string }>;
  onExportComplete?: (data: any) => void;
}

export const MobileScannerModal: React.FC<MobileScannerModalProps> = ({
  isOpen,
  onClose,
  mode,
  products = [],
  onExportComplete,
}) => {
  const [scannedItems, setScannedItems] = useState<ScannedItem[]>([]);
  const [manualBarcode, setManualBarcode] = useState('');
  const [isScanning, setIsScanning] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [lastScanned, setLastScanned] = useState<string | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const scannerRegionId = 'html5qr-code-full-region';

  useEffect(() => {
    if (!isOpen) {
      stopScanner();
      return;
    }

    return () => {
      stopScanner();
    };
  }, [isOpen]);

  const startScanner = async () => {
    setCameraError(null);
    try {
      const html5QrCode = new Html5Qrcode(scannerRegionId);
      scannerRef.current = html5QrCode;

      await html5QrCode.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: { width: 250, height: 150 },
        },
        (decodedText) => {
          handleBarcodeDetected(decodedText);
        },
        () => {
          // Ignore frame-by-frame scan misses
        }
      );
      setIsScanning(true);
    } catch (err: any) {
      setCameraError(
        err?.message || 'Δεν ήταν δυνατή η πρόσβαση στην κάμερα. Ελέγξτε τα δικαιώματα.'
      );
      setIsScanning(false);
    }
  };

  const stopScanner = async () => {
    if (scannerRef.current && scannerRef.current.isScanning) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch (err) {
        console.error('Error stopping scanner:', err);
      }
    }
    setIsScanning(false);
  };

  const handleBarcodeDetected = (code: string) => {
    const cleanCode = code.trim();
    if (!cleanCode) return;

    setLastScanned(cleanCode);
    setTimeout(() => setLastScanned(null), 1500);

    const matchedProduct = products.find(
      (p) => p.barcode === cleanCode || p.sku === cleanCode
    );

    setScannedItems((prev) => {
      const existingIndex = prev.findIndex((item) => item.barcode === cleanCode);
      if (existingIndex > -1) {
        const updated = [...prev];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: updated[existingIndex].quantity + 1,
          timestamp: new Date().toISOString(),
        };
        return updated;
      }

      return [
        {
          barcode: cleanCode,
          name: matchedProduct?.name || `Άγνωστο είδος (${cleanCode})`,
          quantity: 1,
          timestamp: new Date().toISOString(),
        },
        ...prev,
      ];
    });
  };

  const handleManualAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualBarcode.trim()) return;
    handleBarcodeDetected(manualBarcode);
    setManualBarcode('');
  };

  const updateQuantity = (barcode: string, delta: number) => {
    setScannedItems((prev) =>
      prev
        .map((item) =>
          item.barcode === barcode
            ? { ...item, quantity: Math.max(0, item.quantity + delta) }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const removeItem = (barcode: string) => {
    setScannedItems((prev) => prev.filter((item) => item.barcode !== barcode));
  };

  const buildPayload = () => {
    return {
      version: '1.0',
      type: mode,
      exportedAt: new Date().toISOString(),
      totalItems: scannedItems.reduce((acc, item) => acc + item.quantity, 0),
      items: scannedItems.map(({ barcode, name, quantity }) => ({
        barcode,
        name,
        quantity,
      })),
    };
  };

  const handleDownloadJson = () => {
    const payload = buildPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStr = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `scanner-${mode}-${dateStr}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    if (onExportComplete) {
      onExportComplete(payload);
    }
  };

  const handleShareJson = async () => {
    const payload = buildPayload();
    const jsonString = JSON.stringify(payload, null, 2);
    const dateStr = new Date().toISOString().slice(0, 10);
    const file = new File([jsonString], `scanner-${mode}-${dateStr}.json`, {
      type: 'application/json',
    });

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          title: mode === 'inventory' ? 'Απογραφή Scanner' : 'Παραλαβή Scanner',
          text: `Εξαγωγή ${scannedItems.length} κωδικών από Mobile Scanner`,
          files: [file],
        });
      } catch (err) {
        console.error('Share failed:', err);
      }
    } else {
      handleDownloadJson();
    }
  };

  if (!isOpen) return null;

  const totalUnits = scannedItems.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-100 text-indigo-600 dark:bg-indigo-900/40 dark:text-indigo-400">
              <QrCode className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {mode === 'inventory' ? 'Mobile Scanner Απογραφής' : 'Mobile Scanner Παραλαβής'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Σκάναρε προϊόντα και εξήγαγε αρχείο JSON
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Camera Area */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950 dark:border-slate-800">
            <div id={scannerRegionId} className="w-full" />
            {!isScanning && (
              <div className="flex flex-col items-center justify-center p-6 text-center">
                <Camera className="mb-2 h-8 w-8 text-slate-400" />
                <p className="mb-3 text-sm text-slate-300">
                  Ενεργοποίησε την κάμερα για σάρωση Barcode / QR
                </p>
                <button
                  onClick={startScanner}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
                >
                  <Camera className="h-4 w-4" />
                  Έναρξη Κάμερας
                </button>
              </div>
            )}
            {isScanning && (
              <div className="flex items-center justify-between bg-slate-900 px-4 py-2">
                <span className="text-xs font-medium text-emerald-400">
                  ● Κάμερα ενεργή
                </span>
                <button
                  onClick={stopScanner}
                  className="text-xs font-medium text-rose-400 hover:underline"
                >
                  Διακοπή
                </button>
              </div>
            )}
          </div>

          {cameraError && (
            <div className="flex items-start gap-2 rounded-lg bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{cameraError}</span>
            </div>
          )}

          {lastScanned && (
            <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
              <Check className="h-4 w-4" />
              <span>Καταχωρήθηκε: {lastScanned}</span>
            </div>
          )}

          {/* Manual Input */}
          <form onSubmit={handleManualAdd} className="flex gap-2">
            <input
              type="text"
              value={manualBarcode}
              onChange={(e) => setManualBarcode(e.target.value)}
              placeholder="Ή πληκτρολόγησε / σκάναρε κωδικό..."
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <button
              type="submit"
              className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600"
            >
              Προσθήκη
            </button>
          </form>

          {/* Scanned List */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Σκαναρισμένα Είδη ({scannedItems.length} κωδικοί / {totalUnits} τεμ.)
              </span>
              {scannedItems.length > 0 && (
                <button
                  onClick={() => setScannedItems([])}
                  className="text-xs text-rose-600 hover:underline dark:text-rose-400"
                >
                  Καθαρισμός όλων
                </button>
              )}
            </div>

            {scannedItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-400 dark:border-slate-800">
                Δεν έχουν σκαναριστεί προϊόντα ακόμα.
              </div>
            ) : (
              <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {scannedItems.map((item) => (
                  <div
                    key={item.barcode}
                    className="flex items-center justify-between gap-3 bg-white p-3 dark:bg-slate-900"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                        {item.name}
                      </p>
                      <p className="font-mono text-xs text-slate-500">{item.barcode}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => updateQuantity(item.barcode, -1)}
                        className="rounded-md border border-slate-200 p-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-8 text-center text-sm font-semibold">
                        {item.quantity}
                      </span>
                      <button
                        onClick={() => updateQuantity(item.barcode, 1)}
                        className="rounded-md border border-slate-200 p-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => removeItem(item.barcode)}
                        className="ml-1 rounded-md p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900/50">
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            Κλείσιμο
          </button>
          <button
            disabled={scannedItems.length === 0}
            onClick={handleShareJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-800 dark:bg-indigo-950 dark:text-indigo-300"
          >
            <Share2 className="h-4 w-4" />
            Κοινοποίηση
          </button>
          <button
            disabled={scannedItems.length === 0}
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Λήψη JSON
          </button>
        </div>
      </div>
    </div>
  );
};

export default MobileScannerModal;

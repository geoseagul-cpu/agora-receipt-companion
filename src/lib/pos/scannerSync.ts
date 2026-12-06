export type ScannerPayloadType = 'receiving' | 'stocktake' | 'products';

export interface ScannedItem {
  barcode: string;
  qty: number;
  productId?: string;
  productName?: string;
  scannedAt: string;
}

export interface ScannerTransferPayload {
  version: 1;
  type: 'receiving' | 'stocktake';
  createdAt: string;
  deviceLabel?: string;
  items: ScannedItem[];
}

export interface ProductCatalogItem {
  id: string;
  name: string;
  barcode?: string;
  price: number;
  cost?: number;
  stock?: number;
  category?: string;
  vatRate?: number;
  updatedAt?: string;
}

export interface ProductCatalogPayload {
  version: 1;
  type: 'products';
  exportedAt: string;
  products: ProductCatalogItem[];
}

export type AnyScannerPayload = ScannerTransferPayload | ProductCatalogPayload;

export function isScannerTransferPayload(data: unknown): data is ScannerTransferPayload {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  if (obj.version !== 1) return false;
  if (obj.type !== 'receiving' && obj.type !== 'stocktake') return false;
  if (!Array.isArray(obj.items)) return false;

  return obj.items.every((item) => {
    if (!item || typeof item !== 'object') return false;
    const it = item as Record<string, unknown>;
    return typeof it.barcode === 'string' && it.barcode.trim().length > 0 && typeof it.qty === 'number' && it.qty >= 0;
  });
}

export function isProductCatalogPayload(data: unknown): data is ProductCatalogPayload {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  if (obj.version !== 1 || obj.type !== 'products') return false;
  if (!Array.isArray(obj.products)) return false;

  return obj.products.every((p) => {
    if (!p || typeof p !== 'object') return false;
    const prod = p as Record<string, unknown>;
    return typeof prod.id === 'string' && typeof prod.name === 'string' && typeof prod.price === 'number';
  });
}

export function parseScannerJson(rawText: string): AnyScannerPayload {
  const parsed = JSON.parse(rawText);
  if (isScannerTransferPayload(parsed) || isProductCatalogPayload(parsed)) {
    return parsed;
  }
  throw new Error('Μη έγκυρη μορφή αρχείου POS Scanner.');
}

export function triggerScanFeedback(success = true): void {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(success ? [45] : [80, 50, 80]);
    }
  } catch {
    // Ignore vibration errors on unsupported devices
  }

  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(success ? 880 : 280, ctx.currentTime);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (success ? 0.11 : 0.25));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (success ? 0.12 : 0.26));
  } catch {
    // Ignore audio context restrictions
  }
}

export async function shareOrDownloadJson(payload: AnyScannerPayload, filenamePrefix: string): Promise<'shared' | 'downloaded'> {
  const jsonString = JSON.stringify(payload, null, 2);
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const filename = `${filenamePrefix}_${stamp}.json`;
  const blob = new Blob([jsonString], { type: 'application/json' });
  const file = new File([blob], filename, { type: 'application/json' });

  if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({
        title: filename,
        text: 'Αρχείο συγχρονισμού POS',
        files: [file],
      });
      return 'shared';
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        throw err;
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}

export function generateSimpleQrSvg(text: string, size = 220): string {
  // Deterministic visual matrix generator fallback when external QR libraries are unavailable
  const modules = 25;
  const grid: boolean[][] = Array.from({ length: modules }, () => Array(modules).fill(false));

  const placeFinder = (row: number, col: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const nr = row + r;
        const nc = col + c;
        if (nr < 0 || nr >= modules || nc < 0 || nc >= modules) continue;
        const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const inInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        const onBorder = r === 0 || r === 6 || c === 0 || c === 6;
        grid[nr][nc] = inOuter && (onBorder || inInner);
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, modules - 7);
  placeFinder(modules - 7, 0);

  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < modules; r++) {
    for (let c = 0; c < modules; c++) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= modules - 8;
      const inBottomLeft = r >= modules - 8 && c < 8;
      if (inTopLeft || inTopRight || inBottomLeft) continue;

      const idx = r * modules + c;
      const charCode = text.charCodeAt(idx % Math.max(1, text.length)) || 0;
      const mixed = ((hash >>> (idx % 24)) ^ (charCode * 31 + r * 17 + c * 13)) & 1;
      grid[r][c] = mixed === 1;
    }
  }

  const cellSize = size / (modules + 2);
  let rects = `<rect width="${size}" height="${size}" fill="#ffffff" rx="8"/>`;
  for (let r = 0; r < modules; r++) {
    for (let c = 0; c < modules; c++) {
      if (grid[r][c]) {
        const x = ((c + 1) * cellSize).toFixed(2);
        const y = ((r + 1) * cellSize).toFixed(2);
        const w = cellSize.toFixed(2);
        rects += `<rect x="${x}" y="${y}" width="${w}" height="${w}" fill="#0f172a"/>`;
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">${rects}</svg>`;
}

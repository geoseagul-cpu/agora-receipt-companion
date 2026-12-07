import { countStock, hasBarcode, productBarcodes } from "./logic";
import { supplyLineFor } from "./supply";
import type { PosState, Product, SupplyLine } from "./types";

export type ScanMode = "receiving" | "stocktake";
export interface ScannedItem {
  barcode: string;
  qty: number;
  productId?: string;
  productName?: string;
  scannedAt: string;
}
export interface ScannerTransferPayload {
  version: 1;
  type: ScanMode;
  createdAt: string;
  items: ScannedItem[];
}
export interface ProductCatalogItem {
  id: string;
  name: string;
  barcode?: string;
  extraBarcodes?: string[];
  price: number;
}
export interface ProductCatalogPayload {
  version: 1;
  type: "products";
  exportedAt: string;
  products: ProductCatalogItem[];
}
export type AnyScannerPayload = ScannerTransferPayload | ProductCatalogPayload;
const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
const validDate = (value: unknown): value is string =>
  typeof value === "string" && Number.isFinite(Date.parse(value));

export function isScannerTransferPayload(value: unknown): value is ScannerTransferPayload {
  const obj = record(value);
  if (
    !obj ||
    obj["version"] !== 1 ||
    !["receiving", "stocktake"].includes(String(obj["type"])) ||
    !validDate(obj["createdAt"]) ||
    !Array.isArray(obj["items"])
  )
    return false;
  return obj["items"].every((value: unknown) => {
    const item = record(value);
    return (
      item &&
      typeof item["barcode"] === "string" &&
      item["barcode"].trim().length > 0 &&
      typeof item["qty"] === "number" &&
      Number.isFinite(item["qty"]) &&
      item["qty"] >= 0 &&
      (obj["type"] === "stocktake" || item["qty"] > 0) &&
      validDate(item["scannedAt"]) &&
      (item["productId"] === undefined || typeof item["productId"] === "string") &&
      (item["productName"] === undefined || typeof item["productName"] === "string")
    );
  });
}
export function isProductCatalogPayload(value: unknown): value is ProductCatalogPayload {
  const obj = record(value);
  if (
    !obj ||
    obj["version"] !== 1 ||
    obj["type"] !== "products" ||
    !validDate(obj["exportedAt"]) ||
    !Array.isArray(obj["products"])
  )
    return false;
  return obj["products"].every((value: unknown) => {
    const p = record(value);
    return (
      p &&
      typeof p["id"] === "string" &&
      typeof p["name"] === "string" &&
      typeof p["price"] === "number" &&
      Number.isFinite(p["price"]) &&
      p["price"] >= 0 &&
      (p["barcode"] === undefined || typeof p["barcode"] === "string") &&
      (p["extraBarcodes"] === undefined ||
        (Array.isArray(p["extraBarcodes"]) &&
          p["extraBarcodes"].every((b: unknown) => typeof b === "string")))
    );
  });
}
export function parseScannerJson(raw: string): AnyScannerPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(
      "Το αρχείο δεν είναι αρχείο σάρωσης. Διαλέξτε το αρχείο .json που έστειλε το κινητό (όχι αρχείο CSV).",
    );
  }
  if (isScannerTransferPayload(parsed) || isProductCatalogPayload(parsed)) return parsed;
  // Accept exports from the previously uploaded modal, using one canonical format internally.
  const old = record(parsed);
  if (
    old?.["version"] === "1.0" &&
    ["inventory", "receiving"].includes(String(old["type"])) &&
    Array.isArray(old["items"])
  ) {
    const at = old["exportedAt"];
    const normalized = {
      version: 1,
      type: old["type"] === "inventory" ? "stocktake" : "receiving",
      createdAt: at,
      items: old["items"].map((value: unknown) => {
        const i = record(value);
        return { barcode: i?.["barcode"], qty: i?.["quantity"], scannedAt: at };
      }),
    };
    if (isScannerTransferPayload(normalized)) return normalized;
  }
  throw new Error(
    "Μη έγκυρο αρχείο σάρωσης. Ελέγξτε ότι είναι το αρχείο .json του κουμπιού «Εξαγωγή / αποστολή» του σκάνερ και ότι οι ποσότητες είναι σωστές.",
  );
}
export function catalogForScanner(products: Product[]): ProductCatalogPayload {
  return {
    version: 1,
    type: "products",
    exportedAt: new Date().toISOString(),
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      barcode: p.barcode,
      extraBarcodes: productBarcodes(p).slice(1),
      price: p.price,
    })),
  };
}
export function resolveScans(products: Product[], items: ScannedItem[]) {
  const quantities = new Map<string, number>();
  const unknown: ScannedItem[] = [];
  for (const item of items) {
    const product = products.find((p) => hasBarcode(p, item.barcode.trim()));
    if (!product) {
      unknown.push(item);
      continue;
    }
    quantities.set(product.id, (quantities.get(product.id) ?? 0) + item.qty);
  }
  return { quantities, unknown };
}
export function applyScannerStocktake(
  state: PosState,
  payload: ScannerTransferPayload,
  sessionId: string,
  now: string,
): PosState {
  if (!isScannerTransferPayload(payload) || payload.type !== "stocktake")
    throw new Error("Απαιτείται αρχείο απογραφής.");
  const { quantities } = resolveScans(state.products, payload.items);
  let next = state;
  for (const [productId, counted] of quantities)
    next = countStock(next, { sessionId, productId, counted }, now);
  return next;
}
export function mergeScannerReceiving(
  state: PosState,
  supplier: string,
  lines: SupplyLine[],
  payload: ScannerTransferPayload,
): SupplyLine[] {
  if (!supplier.trim() || !isScannerTransferPayload(payload) || payload.type !== "receiving")
    throw new Error("Επιλέξτε προμηθευτή και αρχείο παραλαβής.");
  const { quantities } = resolveScans(state.products, payload.items);
  const next = lines.map((l) => ({ ...l }));
  for (const [id, qty] of quantities) {
    const existing = next.find((l) => l.productId === id);
    if (existing) existing.qty += qty;
    else {
      const p = state.products.find((p) => p.id === id);
      if (p) next.push({ ...supplyLineFor(state, supplier, p), qty });
    }
  }
  return next;
}

/* ------------------------------------------------------------------ */
/* Sound and vibration feedback                                        */
/* ------------------------------------------------------------------ */

export type ScanFeedbackKind = "success" | "duplicate" | "unknown";

/** One shared audio context: browsers allow sound only after a tap, so we create it once. */
let sharedAudio: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    if (!sharedAudio || sharedAudio.state === "closed") sharedAudio = new AudioContext();
    return sharedAudio;
  } catch {
    return null;
  }
}

/**
 * Call this from a tap/click handler (for example the button that opens the camera).
 * Android Chrome blocks sound until the user has touched the page.
 */
export function unlockScanAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    // Almost silent tick, so the browser counts audio as started by the user's tap.
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start();
    oscillator.stop(ctx.currentTime + 0.02);
  } catch {
    /* Audio is not available on this device. */
  }
}

function playBeep(
  ctx: AudioContext,
  frequency: number,
  startAt: number,
  duration: number,
  volume: number,
): void {
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = "square";
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  oscillator.connect(gain);
  gain.connect(ctx.destination);
  oscillator.start(startAt);
  oscillator.stop(startAt + duration + 0.02);
}

/**
 * Success: one short high beep. Duplicate: one lower beep.
 * Unknown barcode: two low beeps. A boolean is still accepted (true = success, false = unknown).
 */
export function triggerScanFeedback(kind: ScanFeedbackKind | boolean = "success"): void {
  const type: ScanFeedbackKind = kind === true ? "success" : kind === false ? "unknown" : kind;
  try {
    navigator.vibrate?.(
      type === "success" ? 60 : type === "duplicate" ? [40, 40, 40] : [90, 50, 90],
    );
  } catch {
    /* Unsupported device. */
  }
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    if (type === "success") {
      playBeep(ctx, 1000, now, 0.14, 0.6);
    } else if (type === "duplicate") {
      playBeep(ctx, 600, now, 0.2, 0.6);
    } else {
      playBeep(ctx, 300, now, 0.16, 0.6);
      playBeep(ctx, 300, now + 0.26, 0.16, 0.6);
    }
  } catch {
    /* Audio may be blocked until the user taps the page. */
  }
}

export async function shareOrDownloadJson(
  payload: AnyScannerPayload,
  prefix: string,
): Promise<"shared" | "downloaded"> {
  const name = `${prefix}_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`;
  const file = new File([JSON.stringify(payload, null, 2)], name, { type: "application/json" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "Αρχείο σκάνερ" });
      return "shared";
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") throw err;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return "downloaded";
}

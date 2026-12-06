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
  const parsed: unknown = JSON.parse(raw);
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
  throw new Error("Μη έγκυρο αρχείο σκάνερ. Ελέγξτε τον τύπο και τις ποσότητες.");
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
export function triggerScanFeedback(success = true): void {
  try {
    navigator.vibrate?.(success ? 45 : [80, 50, 80]);
  } catch {
    /* Unsupported device. */
  }
  try {
    const ctx = new AudioContext();
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.frequency.value = success ? 880 : 280;
    gain.gain.value = 0.08;
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start();
    oscillator.stop(ctx.currentTime + 0.12);
    oscillator.onended = () => {
      void ctx.close();
    };
  } catch {
    /* Audio may require a user gesture. */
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

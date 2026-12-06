import { describe, expect, it } from "vitest";
import {
  applyScannerStocktake,
  catalogForScanner,
  isScannerTransferPayload,
  mergeScannerReceiving,
  parseScannerJson,
  resolveScans,
  type ScannerTransferPayload,
} from "./scannerSync";
import type { PosState, Product } from "./types";
const now = "2026-12-06T16:00:00.000Z";
const p: Product = {
  id: "p1",
  name: "Προϊόν",
  barcode: "111",
  extraBarcodes: ["222"],
  stock: 10,
  cost: 2,
  price: 3,
  categoryId: "cat",
  color: "blue",
};
const state = (): PosState => ({
  products: [p],
  categories: [{ id: "cat", name: "Τρόφιμα 13%" }],
  customers: [],
  cart: [],
  parked: [],
  receipts: [],
  closures: [],
  zReports: [],
  movements: [],
  parties: [],
  deliveries: [],
  stockTakes: [],
  suppliers: [],
  orders: [],
  supplyDocs: [],
  quickGroups: [],
  nextNumber: 1,
});
const transfer = (type: "receiving" | "stocktake", qty = 3): ScannerTransferPayload => ({
  version: 1,
  type,
  createdAt: now,
  items: [{ barcode: "222", qty, scannedAt: now }],
});
describe("Scanner transfers", () => {
  it("recognizes every product barcode and exports secondary barcodes", () => {
    expect(resolveScans([p], transfer("receiving").items).quantities.get("p1")).toBe(3);
    expect(catalogForScanner([p]).products[0]?.extraBarcodes).toEqual(["222"]);
  });
  it("sets absolute inventory to 3 instead of adding to existing stock 10 and keeps history", () => {
    const next = applyScannerStocktake(state(), transfer("stocktake"), "take1", now);
    expect(next.products[0]?.stock).toBe(3);
    expect(next.stockTakes[0]?.lines[0]).toMatchObject({ before: 10, after: 3 });
    expect(next.movements).toEqual([]);
  });
  it("permits an explicit zero stock count", () => {
    expect(
      applyScannerStocktake(state(), transfer("stocktake", 0), "take1", now).products[0]?.stock,
    ).toBe(0);
  });
  it("merges scans under two barcodes belonging to the same product", () => {
    const payload = transfer("stocktake");
    payload.items.push({ barcode: "111", qty: 2, scannedAt: now });
    expect(applyScannerStocktake(state(), payload, "take1", now).products[0]?.stock).toBe(5);
  });
  it("receiving stages 3 units without changing stock or drawer payments", () => {
    const s = state();
    const lines = mergeScannerReceiving(s, "Προμηθευτής", [], transfer("receiving"));
    expect(lines[0]).toMatchObject({ productId: "p1", qty: 3 });
    expect(s.products[0]?.stock).toBe(10);
    expect(s.movements).toEqual([]);
    expect(s.supplyDocs).toEqual([]);
    expect(mergeScannerReceiving(s, "Προμηθευτής", lines, transfer("receiving"))[0]?.qty).toBe(6);
  });
  it("rejects receiving transfers in the stocktake workflow", () => {
    expect(() => applyScannerStocktake(state(), transfer("receiving"), "take1", now)).toThrow();
  });
  it("rejects stocktake transfers and absent suppliers in receiving", () => {
    expect(() =>
      mergeScannerReceiving(state(), "Προμηθευτής", [], transfer("stocktake")),
    ).toThrow();
    expect(() => mergeScannerReceiving(state(), "", [], transfer("receiving"))).toThrow();
  });
  it("keeps unknown barcodes visible and never trusts a stale device product ID", () => {
    const payload = transfer("stocktake");
    payload.items = [{ barcode: "unknown", productId: "p1", qty: 99, scannedAt: now }];
    expect(resolveScans([p], payload.items).unknown).toHaveLength(1);
    expect(applyScannerStocktake(state(), payload, "take1", now).products[0]?.stock).toBe(10);
  });
  it("rejects invalid and nonfinite quantities, malformed dates and missing item fields", () => {
    for (const qty of [-1, NaN, Infinity])
      expect(isScannerTransferPayload(transfer("stocktake", qty))).toBe(false);
    expect(isScannerTransferPayload(transfer("receiving", 0))).toBe(false);
    expect(isScannerTransferPayload({ ...transfer("stocktake"), createdAt: "bad" })).toBe(false);
    expect(() =>
      parseScannerJson('{"version":1,"type":"stocktake","items":[{"barcode":"111"}]}'),
    ).toThrow();
  });
  it("normalizes earlier inventory modal exports into canonical stocktake transfers", () => {
    expect(
      parseScannerJson(
        JSON.stringify({
          version: "1.0",
          type: "inventory",
          exportedAt: now,
          items: [{ barcode: "111", quantity: 3 }],
        }),
      ),
    ).toEqual({
      version: 1,
      type: "stocktake",
      createdAt: now,
      items: [{ barcode: "111", qty: 3, scannedAt: now }],
    });
  });
});

import { useSyncExternalStore } from "react";
import type { PosState, Product, TileColor } from "./types";

const STORAGE_KEY = "pos-tameio-v1";

const EMPTY: PosState = {
  products: [],
  categories: [],
  customers: [],
  cart: [],
  parked: [],
  receipts: [],
  closures: [],
  nextNumber: 1,
};

function seed(): PosState {
  const p = (
    id: string,
    name: string,
    barcode: string,
    price: number,
    categoryId: string,
    color: TileColor,
  ): Product => ({ id, name, barcode, price, categoryId, color });
  return {
    ...EMPTY,
    categories: [
      { id: "cat-coffee", name: "Καφές" },
      { id: "cat-drinks", name: "Αναψυκτικά" },
      { id: "cat-cigs", name: "Τσιγάρα" },
      { id: "cat-misc", name: "Ψιλικά" },
    ],
    products: [
      p("p1", "Freddo Espresso", "", 2.2, "cat-coffee", "orange"),
      p("p2", "Freddo Cappuccino", "", 2.5, "cat-coffee", "orange"),
      p("p3", "Φραπέ", "", 1.8, "cat-coffee", "yellow"),
      p("p4", "Ελληνικός", "", 1.5, "cat-coffee", "yellow"),
      p("p5", "Espresso", "", 1.6, "cat-coffee", "slate"),
      p("p6", "Coca-Cola 330ml", "5449000000996", 1.5, "cat-drinks", "red"),
      p("p7", "Coca-Cola Zero 330ml", "5449000131805", 1.5, "cat-drinks", "slate"),
      p("p8", "Fanta Πορτοκαλάδα 330ml", "5449000011527", 1.5, "cat-drinks", "orange"),
      p("p9", "Sprite 330ml", "5449000014535", 1.5, "cat-drinks", "green"),
      p("p10", "Νερό 500ml", "5201024781080", 0.5, "cat-drinks", "blue"),
      p("p11", "Marlboro Red", "4026100000108", 5.2, "cat-cigs", "red"),
      p("p12", "Marlboro Gold", "4026100000207", 5.2, "cat-cigs", "yellow"),
      p("p13", "Camel Blue", "4033100007002", 4.9, "cat-cigs", "blue"),
      p("p14", "Καπνός Old Holborn 30g", "5000112100013", 8.5, "cat-cigs", "teal"),
      p("p15", "Τσίχλες Trident", "7622210100016", 1.2, "cat-misc", "green"),
      p("p16", "Αναπτήρας BIC", "3086126600017", 1.5, "cat-misc", "pink"),
      p("p17", "Σοκολάτα Lacta", "7622300300012", 1.9, "cat-misc", "pink"),
      p("p18", "Πατατάκια Lay's", "5201360500015", 1.6, "cat-misc", "teal"),
    ],
    customers: [
      { id: "c1", name: "Γιώργος Παπαδόπουλος", phone: "", balance: 0 },
      { id: "c2", name: "Μαρία Νικολάου", phone: "", balance: 0 },
    ],
  };
}

let state: PosState = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    state = raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<PosState>) } : seed();
  } catch {
    state = seed();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  load();
  return state;
}

export function usePos(): PosState {
  return useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
}

export function getPos(): PosState {
  load();
  return state;
}

export function updatePos(fn: (s: PosState) => PosState) {
  load();
  const next = fn(state);
  if (next === state) return;
  state = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage full or blocked: the sale still works for this session.
  }
  listeners.forEach((l) => l());
}

export function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export const stamp = () => ({ id: newId(), now: new Date().toISOString() });

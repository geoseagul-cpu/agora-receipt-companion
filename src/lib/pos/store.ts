import { useSyncExternalStore } from "react";
import { defaultQuickGroups, installCatalog } from "./logic";
import type { Catalog, PosState } from "./types";

const STORAGE_KEY = "pos-tameio-v1";

const EMPTY: PosState = {
  products: [],
  categories: [],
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
  nextNumber: 1,
  quickGroups: defaultQuickGroups(),
};

/** Bump when `catalog.json` is replaced, so every device picks up the new list. */
const CATALOG_VERSION = 2;

function seed(): PosState {
  return {
    ...EMPTY,
    customers: [
      { id: "c1", name: "Γιώργος Παπαδόπουλος", phone: "", balance: 0 },
      { id: "c2", name: "Μαρία Νικολάου", phone: "", balance: 0 },
    ],
  };
}

/** The shop's product list ships with the app and is added once per device. */
function installBuiltInCatalog() {
  if ((state.catalogVersion ?? 0) >= CATALOG_VERSION) return;
  void import("./catalog.json")
    .then((file) =>
      updatePos((s) => installCatalog(s, file.default as unknown as Catalog, CATALOG_VERSION)),
    )
    .catch(() => {
      // Offline before the list was downloaded: it is tried again on the next start.
    });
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
  installBuiltInCatalog();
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

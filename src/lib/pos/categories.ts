import { normalizeText } from "./logic";
import { vatOfCategory } from "./supply";
import type { PosState } from "./types";

const sameCategoryName = (a: string, b: string) => normalizeText(a) === normalizeText(b);

/** The VAT rates offered as quick buttons when naming a category, as written in the name. */
export const VAT_RATES = ["24,0", "13,0", "6,0", "0,0"] as const;

const TRAILING_VAT = /\s*\d+(?:[.,]\d+)?\s*%\s*$/;

/** Puts a VAT rate at the end of a name, replacing the one already there: "ΣΟΚΟΛΑΤΕΣ 24,0 %" → "ΣΟΚΟΛΑΤΕΣ 13,0 %". */
export function withVatSuffix(name: string, rate: string): string {
  const base = name.replace(TRAILING_VAT, "").trim();
  return base ? `${base} ${rate} %` : `${rate} %`;
}

/** The VAT of a category as shown on its badge, e.g. "13%" or "6,5%". */
export const vatLabel = (name: string) => `${String(vatOfCategory(name)).replace(".", ",")}%`;

export const categoryProductCount = (state: Pick<PosState, "products">, id: string) =>
  state.products.filter((p) => p.categoryId === id).length;

/** Categories no product belongs to. */
export const unusedCategories = (state: Pick<PosState, "products" | "categories">) =>
  state.categories.filter((c) => !state.products.some((p) => p.categoryId === c.id));

/** Adds a category. The name is trimmed; an empty name, or one that already exists, is refused. */
export function createCategory(
  state: PosState,
  name: string,
  idGenerator?: () => string,
): PosState {
  const clean = name.trim();
  if (!clean) throw new Error("Γράψτε το όνομα της κατηγορίας.");
  if (state.categories.some((c) => sameCategoryName(c.name, clean))) {
    throw new Error("Υπάρχει ήδη κατηγορία με αυτό το όνομα.");
  }
  const id = idGenerator ? idGenerator() : `cat-${Date.now()}`;
  return { ...state, categories: [...state.categories, { id, name: clean }] };
}

/** Renames a category. Its products stay in it; the name of another category cannot be taken. */
export function updateCategory(state: PosState, id: string, name: string): PosState {
  const clean = name.trim();
  if (!clean) throw new Error("Γράψτε το όνομα της κατηγορίας.");
  if (!state.categories.some((c) => c.id === id)) throw new Error("Η κατηγορία δεν υπάρχει.");
  if (state.categories.some((c) => c.id !== id && sameCategoryName(c.name, clean))) {
    throw new Error("Υπάρχει ήδη κατηγορία με αυτό το όνομα.");
  }
  return {
    ...state,
    categories: state.categories.map((c) => (c.id === id ? { ...c, name: clean } : c)),
  };
}

/**
 * Removes a category. With a fallback category, its products move there first. Without one,
 * only the category goes and the products are left as they are.
 */
export function deleteCategory(
  state: PosState,
  id: string,
  fallbackCategoryId?: string,
): PosState {
  if (!state.categories.some((c) => c.id === id)) return state;
  if (fallbackCategoryId) {
    const valid =
      fallbackCategoryId !== id && state.categories.some((c) => c.id === fallbackCategoryId);
    if (!valid) throw new Error("Η κατηγορία μεταφοράς δεν υπάρχει.");
  }
  return {
    ...state,
    categories: state.categories.filter((c) => c.id !== id),
    products: fallbackCategoryId
      ? state.products.map((p) => (p.categoryId === id ? { ...p, categoryId: fallbackCategoryId } : p))
      : state.products,
  };
}

/** Removes every category that has no products. */
export function cleanUnusedCategories(state: PosState): PosState {
  const used = state.categories.filter((c) => state.products.some((p) => p.categoryId === c.id));
  return used.length === state.categories.length ? state : { ...state, categories: used };
}

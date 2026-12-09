import { describe, expect, it } from "vitest";
import {
  categoryProductCount,
  cleanUnusedCategories,
  createCategory,
  deleteCategory,
  unusedCategories,
  updateCategory,
  vatLabel,
  withVatSuffix,
} from "./categories";
import { defaultQuickGroups } from "./logic";
import type { PosState, Product } from "./types";

const product = (id: string, categoryId: string): Product => ({
  id,
  name: `Προϊόν ${id}`,
  barcode: "",
  price: 1,
  categoryId,
  color: "blue",
});

const base = (): PosState => ({
  products: [product("p1", "c24"), product("p2", "c24"), product("p3", "c13")],
  categories: [
    { id: "c24", name: "ΣΟΚΟΛΑΤΕΣ 24,0 %" },
    { id: "c13", name: "ΣΟΚΟΛΑΤΕΣ 13,0 %" },
    { id: "empty1", name: "ΑΔΕΙΑ ΕΝΑ" },
    { id: "empty2", name: "ΑΔΕΙΑ ΔΥΟ 6,0 %" },
  ],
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
});

describe("createCategory", () => {
  it("adds a category with the trimmed name and the given id", () => {
    const next = createCategory(base(), "  ΤΣΙΓΑΡΑ 0,0 %  ", () => "new1");
    expect(next.categories).toHaveLength(5);
    expect(next.categories.at(-1)).toEqual({ id: "new1", name: "ΤΣΙΓΑΡΑ 0,0 %" });
  });

  it("makes its own id when none is given", () => {
    const next = createCategory(base(), "ΝΕΑ");
    expect(next.categories.at(-1)?.id.startsWith("cat-")).toBe(true);
  });

  it("does not change the state it was given", () => {
    const start = base();
    createCategory(start, "ΝΕΑ", () => "x");
    expect(start.categories).toHaveLength(4);
  });

  it("refuses an empty name", () => {
    expect(() => createCategory(base(), "   ")).toThrow();
  });

  it("refuses a name that exists, whatever the letter case or accents", () => {
    expect(() => createCategory(base(), "σοκολατεσ 13,0 %")).toThrow();
    expect(() => createCategory(base(), "  ΣΟΚΟΛΆΤΕΣ 13,0 %  ")).toThrow();
  });
});

describe("updateCategory", () => {
  it("renames the category with the trimmed name and keeps its products", () => {
    const next = updateCategory(base(), "c24", "  ΣΟΚΟΛΑΤΕΣ ΠΑΛΙΕΣ  ");
    expect(next.categories[0]).toEqual({ id: "c24", name: "ΣΟΚΟΛΑΤΕΣ ΠΑΛΙΕΣ" });
    expect(next.categories.slice(1)).toEqual(base().categories.slice(1));
    expect(next.products).toEqual(base().products);
  });

  it("lets a category change only the letter case of its own name", () => {
    const next = updateCategory(base(), "empty1", "αδεια ενα");
    expect(next.categories[2]?.name).toBe("αδεια ενα");
  });

  it("refuses an empty name, the name of another category and an unknown category", () => {
    expect(() => updateCategory(base(), "c24", "  ")).toThrow();
    expect(() => updateCategory(base(), "c24", "ΣΟΚΟΛΑΤΕΣ 13,0 %")).toThrow();
    expect(() => updateCategory(base(), "nope", "ΝΕΑ")).toThrow();
  });
});

describe("deleteCategory", () => {
  it("moves the products to the fallback category and removes the category", () => {
    const next = deleteCategory(base(), "c24", "c13");
    expect(next.categories.map((c) => c.id)).toEqual(["c13", "empty1", "empty2"]);
    expect(next.products.map((p) => p.categoryId)).toEqual(["c13", "c13", "c13"]);
  });

  it("leaves the products of other categories alone", () => {
    const next = deleteCategory(base(), "c13", "c24");
    expect(next.products.map((p) => [p.id, p.categoryId])).toEqual([
      ["p1", "c24"],
      ["p2", "c24"],
      ["p3", "c24"],
    ]);
  });

  it("without a fallback only the category goes and the products stay as they are", () => {
    const start = base();
    const next = deleteCategory(start, "empty1");
    expect(next.categories.map((c) => c.id)).toEqual(["c24", "c13", "empty2"]);
    expect(next.products).toBe(start.products);
  });

  it("refuses a fallback that does not exist or is the category itself", () => {
    expect(() => deleteCategory(base(), "c24", "nope")).toThrow();
    expect(() => deleteCategory(base(), "c24", "c24")).toThrow();
  });

  it("an unknown category changes nothing", () => {
    const start = base();
    expect(deleteCategory(start, "nope")).toBe(start);
  });
});

describe("cleanUnusedCategories", () => {
  it("removes the categories without products and keeps the others", () => {
    const next = cleanUnusedCategories(base());
    expect(next.categories.map((c) => c.id)).toEqual(["c24", "c13"]);
    expect(next.products).toHaveLength(3);
  });

  it("changes nothing when every category has products", () => {
    const once = cleanUnusedCategories(base());
    expect(cleanUnusedCategories(once)).toBe(once);
  });

  it("counts products and unused categories", () => {
    const state = base();
    expect(categoryProductCount(state, "c24")).toBe(2);
    expect(categoryProductCount(state, "empty1")).toBe(0);
    expect(unusedCategories(state).map((c) => c.id)).toEqual(["empty1", "empty2"]);
  });
});

describe("VAT in the category name", () => {
  it("puts the chosen rate at the end, replacing the one already there", () => {
    expect(withVatSuffix("ΣΟΚΟΛΑΤΕΣ", "13,0")).toBe("ΣΟΚΟΛΑΤΕΣ 13,0 %");
    expect(withVatSuffix("ΣΟΚΟΛΑΤΕΣ 24,0 %", "13,0")).toBe("ΣΟΚΟΛΑΤΕΣ 13,0 %");
    expect(withVatSuffix("  ΤΣΙΓΑΡΑ 6,0 %  ", "0,0")).toBe("ΤΣΙΓΑΡΑ 0,0 %");
  });

  it("shows the VAT of the name, and 24% when the name has none", () => {
    expect(vatLabel("ΣΟΚΟΛΑΤΕΣ 13,0 %")).toBe("13%");
    expect(vatLabel("ΤΣΙΓΑΡΑ 0,0 %")).toBe("0%");
    expect(vatLabel("ΠΑΙΧΝΙΔΙΑ")).toBe("24%");
  });
});

import { FileUp, Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  formatMoney,
  hasBarcode,
  normalizeText,
  productBarcodes,
  round2,
  round4,
  stockOf,
  stockValue,
} from "@/lib/pos/logic";
import { newId, updatePos, usePos } from "@/lib/pos/store";
import { TILE_COLORS, type Product, type TileColor } from "@/lib/pos/types";
import { parseNumber, parsePrice } from "@/lib/pos/import";
import { ImportDialog } from "./ImportDialog";
import { Btn, Field, Modal, TILE_CLASS, inputClass } from "./ui";

export function ProductsTab() {
  const { products, categories } = usePos();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [importing, setImporting] = useState(false);
  const [onlyOut, setOnlyOut] = useState(false);

  const categoryName = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const q = normalizeText(search);
  const outCount = useMemo(() => products.filter((p) => stockOf(p) <= 0).length, [products]);
  const value = useMemo(() => stockValue(products), [products]);
  const list = products.filter(
    (p) =>
      (!onlyOut || stockOf(p) <= 0) &&
      (!q ||
        normalizeText(p.name).includes(q) ||
        productBarcodes(p).some((code) => code.includes(q))),
  );

  const remove = (p: Product) => {
    if (!window.confirm(`Διαγραφή του «${p.name}»;`)) return;
    updatePos((s) => ({ ...s, products: s.products.filter((x) => x.id !== p.id) }));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Αναζήτηση με όνομα ή barcode"
          aria-label="Αναζήτηση προϊόντος"
          className={cn(inputClass, "min-w-48 flex-1")}
        />
        <Btn onClick={() => setEditing("new")}>
          <Plus className="size-5" /> Νέο προϊόν
        </Btn>
        <Btn variant="highlight" onClick={() => setImporting(true)}>
          <FileUp className="size-5" /> Εισαγωγή από CSV/Excel
        </Btn>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-sm text-muted-foreground">
          {list.length} από {products.length} προϊόντα · Αξία στοκ (σε τιμές αγοράς):{" "}
          <span className="font-bold text-foreground">{formatMoney(value)}</span>
        </p>
        <button
          type="button"
          aria-pressed={onlyOut}
          onClick={() => setOnlyOut((v) => !v)}
          className={cn(
            "ml-auto h-11 rounded-xl border px-4 text-sm font-semibold transition",
            onlyOut
              ? "border-destructive bg-destructive text-destructive-foreground"
              : "border-border bg-card hover:bg-accent",
          )}
        >
          Χωρίς στοκ ({outCount})
        </button>
      </div>

      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        {list.slice(0, 300).map((p) => (
          <li key={p.id} className="flex items-center gap-3 px-3 py-2">
            <span className={cn("size-9 shrink-0 rounded-lg", TILE_CLASS[p.color])} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{p.name}</p>
              <p className="truncate text-sm text-muted-foreground">
                {categoryName.get(p.categoryId) ?? "—"}
                {p.barcode && ` · ${p.barcode}`}
                {p.extraBarcodes?.length ? ` (+${p.extraBarcodes.length})` : ""}
              </p>
              <p className="truncate text-sm tabular-nums text-muted-foreground">
                <span className={cn("font-semibold", stockOf(p) <= 0 && "text-destructive")}>
                  Στοκ {stockOf(p)}
                </span>
                {p.cost !== undefined && ` · Αγορά ${formatMoney(p.cost)}`}
              </p>
            </div>
            <span className="shrink-0 font-bold tabular-nums">{formatMoney(p.price)}</span>
            <Btn
              variant="outline"
              size="icon"
              className="size-11"
              aria-label={`Επεξεργασία ${p.name}`}
              onClick={() => setEditing(p)}
            >
              <Pencil className="size-5" />
            </Btn>
            <Btn
              variant="outline"
              size="icon"
              className="size-11 text-destructive"
              aria-label={`Διαγραφή ${p.name}`}
              onClick={() => remove(p)}
            >
              <Trash2 className="size-5" />
            </Btn>
          </li>
        ))}
        {list.length === 0 && (
          <li className="p-8 text-center text-muted-foreground">Δεν βρέθηκαν προϊόντα.</li>
        )}
      </ul>
      {list.length > 300 && (
        <p className="text-center text-sm text-muted-foreground">
          Εμφανίζονται τα πρώτα 300. Χρησιμοποιήστε την αναζήτηση για τα υπόλοιπα.
        </p>
      )}

      {editing && (
        <ProductForm
          product={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
    </div>
  );
}

function ProductForm({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const { categories, products } = usePos();
  const [name, setName] = useState(product?.name ?? "");
  const [barcode, setBarcode] = useState(product ? productBarcodes(product).join(", ") : "");
  const [price, setPrice] = useState(product ? String(product.price).replace(".", ",") : "");
  const [stock, setStock] = useState(product ? String(stockOf(product)) : "0");
  const [cost, setCost] = useState(
    product?.cost !== undefined ? String(product.cost).replace(".", ",") : "",
  );
  const [category, setCategory] = useState(
    categories.find((c) => c.id === product?.categoryId)?.name ?? categories[0]?.name ?? "",
  );
  const [color, setColor] = useState<TileColor>(product?.color ?? "blue");

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const codes = [...new Set(barcode.split(/[\s,;]+/).filter(Boolean))];
    const amount = parsePrice({ text: price, value: price });
    const catName = category.trim();
    const units = stock.trim() ? parseNumber({ text: stock, value: stock }) : 0;
    const bought = cost.trim() ? parsePrice({ text: cost, value: cost }) : undefined;
    if (units === null) {
      toast.error("Το στοκ δεν είναι έγκυρο.");
      return;
    }
    if (bought === null) {
      toast.error("Η τιμή αγοράς δεν είναι έγκυρη.");
      return;
    }
    if (!cleanName) {
      toast.error("Γράψτε το όνομα του προϊόντος.");
      return;
    }
    if (amount === null) {
      toast.error("Η τιμή δεν είναι έγκυρη.");
      return;
    }
    if (!catName) {
      toast.error("Γράψτε μια κατηγορία.");
      return;
    }
    if (products.some((p) => p.id !== product?.id && codes.some((code) => hasBarcode(p, code)))) {
      toast.error("Υπάρχει ήδη προϊόν με αυτό το barcode.");
      return;
    }
    updatePos((s) => {
      let cats = s.categories;
      let cat = cats.find((c) => normalizeText(c.name) === normalizeText(catName));
      if (!cat) {
        cat = { id: newId(), name: catName };
        cats = [...cats, cat];
      }
      const next: Product = {
        id: product?.id ?? newId(),
        name: cleanName,
        barcode: codes[0] ?? "",
        ...(codes.length > 1 ? { extraBarcodes: codes.slice(1) } : {}),
        price: round2(amount),
        stock: units,
        ...(bought !== undefined ? { cost: round4(bought) } : {}),
        categoryId: cat.id,
        color,
      };
      return {
        ...s,
        categories: cats,
        products: product
          ? s.products.map((p) => (p.id === product.id ? next : p))
          : [...s.products, next],
      };
    });
    toast.success(product ? "Το προϊόν ενημερώθηκε." : "Το προϊόν προστέθηκε.");
    onClose();
  };

  return (
    <Modal title={product ? "Επεξεργασία προϊόντος" : "Νέο προϊόν"} onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        <Field label="Όνομα">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
            autoFocus={!product}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Barcode (πολλά με κόμμα)">
            <input
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Τιμή (€)">
            <input
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              inputMode="decimal"
              placeholder="0,00"
              className={inputClass}
            />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Στοκ (τεμάχια)">
            <input
              value={stock}
              onChange={(e) => setStock(e.target.value)}
              inputMode="text"
              className={inputClass}
            />
          </Field>
          <Field label="Τιμή αγοράς (€)">
            <input
              value={cost}
              onChange={(e) => setCost(e.target.value)}
              inputMode="decimal"
              placeholder="0,00"
              className={inputClass}
            />
          </Field>
        </div>
        <Field label="Κατηγορία (διαλέξτε ή γράψτε νέα)">
          <input
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            list="pos-categories"
            className={inputClass}
          />
          <datalist id="pos-categories">
            {categories.map((c) => (
              <option key={c.id} value={c.name} />
            ))}
          </datalist>
        </Field>
        <div>
          <span className="mb-1.5 block text-sm font-medium text-muted-foreground">
            Χρώμα κουμπιού
          </span>
          <div className="flex flex-wrap gap-2">
            {TILE_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Χρώμα ${c}`}
                aria-pressed={color === c}
                onClick={() => setColor(c)}
                className={cn(
                  "size-11 rounded-xl ring-offset-2 ring-offset-card transition",
                  TILE_CLASS[c],
                  color === c && "ring-4 ring-foreground",
                )}
              />
            ))}
          </div>
        </div>
        <div className="flex gap-2 pt-2">
          <Btn variant="outline" className="flex-1" onClick={onClose}>
            Άκυρο
          </Btn>
          <Btn type="submit" className="flex-1">
            Αποθήκευση
          </Btn>
        </div>
      </form>
    </Modal>
  );
}

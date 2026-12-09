import { Download, FileUp, FolderTree, Layers, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  filterProducts,
  formatMoney,
  hasBarcode,
  isLowStock,
  matchesStock,
  normalizeText,
  productBarcodes,
  round2,
  round4,
  stockOf,
  stockValue,
  supplierOptions,
  type StockFilter,
} from "@/lib/pos/logic";
import { newId, updatePos, usePos } from "@/lib/pos/store";
import { TILE_COLORS, type Product, type TileColor } from "@/lib/pos/types";
import { parseNumber, parsePrice } from "@/lib/pos/import";
import {
  applyScannerStocktake,
  catalogForScanner,
  shareOrDownloadJson,
} from "@/lib/pos/scannerSync";
import { ScannerTransferTools } from "./scanner/ScannerTransferTools";
import { CategoriesModal } from "./CategoriesModal";
import { ImportDialog } from "./ImportDialog";
import { QuickGroupsModal } from "./QuickGroupsModal";
import { ResetTestTransactionsModal } from "./ResetTestTransactionsModal";
import { Btn, Modal, TILE_CLASS, inputClass } from "./ui";

const STOCK_FILTERS: { id: StockFilter; label: string }[] = [
  { id: "all", label: "Όλα" },
  { id: "in", label: "Με στοκ" },
  { id: "low", label: "Με χαμηλό στοκ" },
  { id: "out", label: "Χωρίς στοκ" },
];

const ROW =
  "grid grid-cols-[minmax(0,1fr)_5rem_7rem_7rem] items-center gap-3 px-3 md:grid-cols-[minmax(0,1fr)_minmax(0,15rem)_5rem_7rem_7rem]";
const SHOWN = 300;

export function ProductsTab() {
  const state = usePos();
  const { products, categories } = state;
  const [search, setSearch] = useState("");
  const [stock, setStock] = useState<StockFilter>("all");
  const [categoryId, setCategoryId] = useState("");
  const [supplier, setSupplier] = useState("");
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [importing, setImporting] = useState(false);
  const [managingGroups, setManagingGroups] = useState(false);
  const [managingCategories, setManagingCategories] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);

  const categoryName = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => a.name.localeCompare(b.name, "el")),
    [categories],
  );
  const suppliers = useMemo(() => supplierOptions(state), [state]);
  const value = useMemo(() => stockValue(products), [products]);
  const counts = useMemo(
    () =>
      Object.fromEntries(
        STOCK_FILTERS.map((f) => [f.id, products.filter((p) => matchesStock(p, f.id)).length]),
      ),
    [products],
  );
  const list = useMemo(
    () => filterProducts(products, { text: search, stock, categoryId, supplier }),
    [products, search, stock, categoryId, supplier],
  );
  const filtered = search !== "" || stock !== "all" || categoryId !== "" || supplier !== "";
  const clear = () => {
    setSearch("");
    setStock("all");
    setCategoryId("");
    setSupplier("");
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-xl font-extrabold">Όλα τα Προϊόντα</h1>
        <ScannerTransferTools
          mode="stocktake"
          onApply={(payload) => {
            updatePos((s) => applyScannerStocktake(s, payload, newId(), new Date().toISOString()));
            toast.success("Η απογραφή καταχωρήθηκε.");
          }}
        />
        <Btn
          variant="outline"
          onClick={() => {
            void shareOrDownloadJson(catalogForScanner(products), "katalogos").catch(() =>
              toast.error("Η εξαγωγή ακυρώθηκε."),
            );
          }}
        >
          <Download className="size-5" /> Κατάλογος σκάνερ
        </Btn>
        <Btn onClick={() => setEditing("new")}>
          <Plus className="size-5" /> Νέο προϊόν
        </Btn>
        <Btn variant="outline" onClick={() => setImporting(true)}>
          <FileUp className="size-5" /> Εισαγωγή από CSV/Excel
        </Btn>
        <Btn variant="outline" onClick={() => setManagingGroups(true)}>
          <Layers className="size-5" /> Συντομεύσεις Ταμείου
        </Btn>
        <Btn variant="outline" onClick={() => setManagingCategories(true)}>
          <FolderTree className="size-5" /> Κατηγορίες
        </Btn>
        <Btn
          variant="outline"
          className="border-destructive/40 text-destructive hover:bg-destructive/10"
          onClick={() => setResetModalOpen(true)}
        >
          <RotateCcw className="size-5" /> Μηδενισμός Δοκιμών
        </Btn>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Φίλτρο στοκ">
        {STOCK_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={stock === f.id}
            onClick={() => setStock(f.id)}
            className={cn(
              "h-11 rounded-xl border px-4 text-sm font-semibold transition",
              stock === f.id
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card hover:bg-accent",
            )}
          >
            {f.label} ({counts[f.id] ?? 0})
          </button>
        ))}
      </div>

      <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_15rem_15rem_auto]">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Αναζήτηση με όνομα ή barcode"
          aria-label="Αναζήτηση προϊόντος"
          className={inputClass}
        />
        <select
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          aria-label="Κατηγορία"
          className={inputClass}
        >
          <option value="">Όλες οι κατηγορίες</option>
          {sortedCategories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={supplier}
          onChange={(e) => setSupplier(e.target.value)}
          aria-label="Προμηθευτής"
          className={inputClass}
        >
          <option value="">Όλοι οι προμηθευτές</option>
          {suppliers.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <Btn variant="ghost" className="text-destructive" disabled={!filtered} onClick={clear}>
          Εκκαθάριση
        </Btn>
      </div>

      <p className="text-sm text-muted-foreground">
        {list.length} από {products.length} προϊόντα · Αξία στοκ (σε τιμές αγοράς):{" "}
        <span className="font-bold text-foreground">{formatMoney(value)}</span>
      </p>

      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div
          className={cn(
            ROW,
            "bg-panel py-2.5 text-xs font-bold uppercase tracking-wide text-panel-foreground",
          )}
        >
          <span>Τίτλος</span>
          <span className="hidden md:block">Κατηγορία</span>
          <span className="text-right">Στοκ</span>
          <span className="text-right">Μέση τιμή αγοράς</span>
          <span className="text-right">Τιμή πώλησης</span>
        </div>
        <ul className="divide-y divide-border">
          {list.slice(0, SHOWN).map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => setEditing(p)}
                aria-label={`Καρτέλα ${p.name}`}
                className={cn(ROW, "min-h-14 w-full py-2 text-left hover:bg-accent")}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span
                    className={cn("size-8 shrink-0 rounded-lg", TILE_CLASS[p.color])}
                    aria-hidden
                  />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{p.name}</span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {p.barcode || "Χωρίς barcode"}
                      {p.extraBarcodes?.length ? ` (+${p.extraBarcodes.length})` : ""}
                    </span>
                  </span>
                </span>
                <span className="hidden truncate text-sm text-muted-foreground md:block">
                  {categoryName.get(p.categoryId) ?? "—"}
                </span>
                <span
                  className={cn(
                    "text-right font-semibold tabular-nums",
                    stockOf(p) <= 0 && "text-destructive",
                    isLowStock(p) && "text-highlight",
                  )}
                >
                  {stockOf(p)}
                </span>
                <span className="text-right tabular-nums text-muted-foreground">
                  {p.cost !== undefined ? formatMoney(p.cost) : "—"}
                </span>
                <span className="text-right font-bold tabular-nums">{formatMoney(p.price)}</span>
              </button>
            </li>
          ))}
          {list.length === 0 && (
            <li className="p-8 text-center text-muted-foreground">Δεν βρέθηκαν προϊόντα.</li>
          )}
        </ul>
      </div>
      {list.length > SHOWN && (
        <p className="text-center text-sm text-muted-foreground">
          Εμφανίζονται τα πρώτα {SHOWN}. Χρησιμοποιήστε την αναζήτηση ή τα φίλτρα για τα υπόλοιπα.
        </p>
      )}

      {editing && (
        <ProductCard
          product={editing === "new" ? null : editing}
          suppliers={suppliers}
          onClose={() => setEditing(null)}
        />
      )}
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
      {managingGroups && <QuickGroupsModal onClose={() => setManagingGroups(false)} />}
      {managingCategories && <CategoriesModal onClose={() => setManagingCategories(false)} />}
      {resetModalOpen && <ResetTestTransactionsModal onClose={() => setResetModalOpen(false)} />}
    </div>
  );
}

const CARD_TABS = [
  { id: "summary", label: "Συνοπτικά" },
  { id: "prices", label: "Τιμές Προϊόντος" },
  { id: "stock", label: "Στοκ" },
  { id: "barcodes", label: "Barcodes" },
  { id: "suppliers", label: "Προμηθευτές" },
] as const;
type CardTab = (typeof CARD_TABS)[number]["id"];

/** A field with the explanation the owner asked to keep under it. */
function Row({ label, help, children }: { label: string; help: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold">{label}</span>
      {children}
      <span className="mt-1 block text-sm text-muted-foreground">{help}</span>
    </label>
  );
}

function Chips({
  items,
  onRemove,
  mainFirst = false,
}: {
  items: string[];
  onRemove: (item: string) => void;
  mainFirst?: boolean;
}) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">Κανένα ακόμα.</p>;
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((item, i) => (
        <li
          key={item}
          className="flex items-center gap-1 rounded-xl bg-muted py-1 pl-3 pr-1 font-semibold"
        >
          <span className="tabular-nums">{item}</span>
          {mainFirst && i === 0 && items.length > 1 && (
            <span className="text-xs font-normal text-muted-foreground">(κύριο)</span>
          )}
          <Btn
            variant="ghost"
            size="icon"
            className="size-9 text-destructive"
            aria-label={`Αφαίρεση ${item}`}
            onClick={() => onRemove(item)}
          >
            <X className="size-4" />
          </Btn>
        </li>
      ))}
    </ul>
  );
}

const decimalText = (n: number | undefined) => (n === undefined ? "" : String(n).replace(".", ","));

function ProductCard({
  product,
  suppliers: supplierNames,
  onClose,
}: {
  product: Product | null;
  suppliers: string[];
  onClose: () => void;
}) {
  const { categories, products } = usePos();
  const [tab, setTab] = useState<CardTab>("summary");
  const [name, setName] = useState(product?.name ?? "");
  const [category, setCategory] = useState(
    categories.find((c) => c.id === product?.categoryId)?.name ?? "",
  );
  const [color, setColor] = useState<TileColor>(product?.color ?? "blue");
  const [price, setPrice] = useState(decimalText(product?.price));
  const [cost, setCost] = useState(decimalText(product?.cost));
  const [stock, setStock] = useState(product ? String(stockOf(product)) : "0");
  const [lowStock, setLowStock] = useState(decimalText(product?.lowStock));
  const [targetStock, setTargetStock] = useState(decimalText(product?.targetStock));
  const [codes, setCodes] = useState(product ? productBarcodes(product) : []);
  const [codeDraft, setCodeDraft] = useState("");
  const [suppliers, setSuppliers] = useState(product?.suppliers ?? []);
  const [supplierDraft, setSupplierDraft] = useState("");

  const withDraft = (list: string[], draft: string) => {
    const clean = draft.trim();
    const known = list.some((item) => normalizeText(item) === normalizeText(clean));
    return clean && !known ? [...list, clean] : list;
  };
  const addCode = () => {
    setCodes(withDraft(codes, codeDraft));
    setCodeDraft("");
  };
  const addSupplier = () => {
    setSuppliers(withDraft(suppliers, supplierDraft));
    setSupplierDraft("");
  };
  const onEnter = (add: () => void) => (e: React.KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    add();
  };

  const fail = (where: CardTab, message: string) => {
    setTab(where);
    toast.error(message);
  };
  const optional = (text: string) => (text.trim() ? parseNumber({ text, value: text }) : undefined);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const catName = category.trim();
    const amount = parsePrice({ text: price, value: price });
    const bought = cost.trim() ? parsePrice({ text: cost, value: cost }) : undefined;
    const units = optional(stock) ?? 0;
    const low = optional(lowStock);
    const target = optional(targetStock);
    const allCodes = withDraft(codes, codeDraft);
    const allSuppliers = withDraft(suppliers, supplierDraft);

    if (!cleanName) return fail("summary", "Γράψτε τον τίτλο του προϊόντος.");
    if (!catName) return fail("summary", "Διαλέξτε ή γράψτε μια κατηγορία.");
    if (amount === null) return fail("prices", "Η τιμή πώλησης δεν είναι έγκυρη.");
    if (bought === null) return fail("prices", "Η τιμή αγοράς δεν είναι έγκυρη.");
    if (units === null) return fail("stock", "Το στοκ δεν είναι έγκυρο.");
    if (low === null || (low ?? 0) < 0)
      return fail("stock", "Το όριο χαμηλού στοκ δεν είναι έγκυρο.");
    if (target === null || (target ?? 0) < 0)
      return fail("stock", "Το επιθυμητό στοκ δεν είναι έγκυρο.");
    const taken = allCodes.find((code) =>
      products.some((p) => p.id !== product?.id && hasBarcode(p, code)),
    );
    if (taken) return fail("barcodes", `Το barcode ${taken} ανήκει ήδη σε άλλο προϊόν.`);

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
        barcode: allCodes[0] ?? "",
        ...(allCodes.length > 1 ? { extraBarcodes: allCodes.slice(1) } : {}),
        price: round2(amount),
        stock: units,
        ...(bought !== undefined ? { cost: round4(bought) } : {}),
        ...(low !== undefined ? { lowStock: low } : {}),
        ...(target !== undefined ? { targetStock: target } : {}),
        ...(allSuppliers.length ? { suppliers: allSuppliers } : {}),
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

  const remove = () => {
    if (!product || !window.confirm(`Διαγραφή του «${product.name}»;`)) return;
    updatePos((s) => ({ ...s, products: s.products.filter((x) => x.id !== product.id) }));
    toast.success("Το προϊόν διαγράφηκε.");
    onClose();
  };

  return (
    <Modal title={product ? "Καρτέλα Προϊόντος" : "Νέο Προϊόν"} onClose={onClose} wide>
      <form onSubmit={save} className="space-y-4">
        <div role="tablist" className="flex gap-2 overflow-x-auto [scrollbar-width:none]">
          {CARD_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "h-11 shrink-0 rounded-xl px-4 text-sm font-semibold transition",
                tab === t.id ? "bg-primary text-primary-foreground" : "bg-muted hover:bg-accent",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="min-h-72 space-y-4">
          {tab === "summary" && (
            <>
              <Row label="Τίτλος" help="Το όνομα που εμφανίζεται στο ταμείο και στην απόδειξη.">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputClass}
                  autoFocus={!product}
                />
              </Row>
              <Row
                label="Κατηγορία"
                help="Διαλέξτε μια από τις κατηγορίες του καταστήματος ή γράψτε νέα."
              >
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
              </Row>
              <div>
                <span className="mb-1.5 block text-sm font-semibold">Χρώμα κουμπιού</span>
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
                <span className="mt-1 block text-sm text-muted-foreground">
                  Το χρώμα του προϊόντος όταν μπαίνει σε γρήγορο κουμπί του ταμείου.
                </span>
              </div>
            </>
          )}

          {tab === "prices" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Row label="Τιμή πώλησης (€)" help="Η τιμή που πληρώνει ο πελάτης, μαζί με τον ΦΠΑ.">
                <input
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  inputMode="decimal"
                  placeholder="0,00"
                  className={inputClass}
                />
              </Row>
              <Row
                label="Μέση τιμή αγοράς (€)"
                help="Τι κοστίζει ένα τεμάχιο από τον προμηθευτή. Με αυτήν υπολογίζεται η αξία του στοκ."
              >
                <input
                  value={cost}
                  onChange={(e) => setCost(e.target.value)}
                  inputMode="decimal"
                  placeholder="0,0000"
                  className={inputClass}
                />
              </Row>
            </div>
          )}

          {tab === "stock" && (
            <div className="grid gap-4 sm:grid-cols-3">
              <Row
                label="Τρέχον στοκ"
                help="Τα τεμάχια που υπάρχουν τώρα. Μειώνεται μόνο του με κάθε πώληση."
              >
                <input
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  inputMode="text"
                  className={inputClass}
                />
              </Row>
              <Row
                label="Όριο χαμηλού στοκ"
                help="Όταν το στοκ πέσει σε αυτό ή πιο κάτω, το προϊόν εμφανίζεται στα «Με χαμηλό στοκ»."
              >
                <input
                  value={lowStock}
                  onChange={(e) => setLowStock(e.target.value)}
                  inputMode="numeric"
                  placeholder="—"
                  className={inputClass}
                />
              </Row>
              <Row
                label="Επιθυμητό στοκ"
                help="Πόσα τεμάχια θέλετε να έχετε στο ράφι. Θα χρησιμεύσει στις παραγγελίες."
              >
                <input
                  value={targetStock}
                  onChange={(e) => setTargetStock(e.target.value)}
                  inputMode="numeric"
                  placeholder="—"
                  className={inputClass}
                />
              </Row>
            </div>
          )}

          {tab === "barcodes" && (
            <>
              <Row
                label="Νέο barcode"
                help="Σκανάρετε ή πληκτρολογήστε. Ένα προϊόν μπορεί να έχει πολλά barcodes και όλα σκανάρονται στο ταμείο."
              >
                <span className="flex gap-2">
                  <input
                    value={codeDraft}
                    onChange={(e) => setCodeDraft(e.target.value)}
                    onKeyDown={onEnter(addCode)}
                    inputMode="numeric"
                    aria-label="Νέο barcode"
                    className={inputClass}
                  />
                  <Btn variant="outline" onClick={addCode}>
                    Προσθήκη
                  </Btn>
                </span>
              </Row>
              <Chips
                mainFirst
                items={codes}
                onRemove={(c) => setCodes(codes.filter((x) => x !== c))}
              />
            </>
          )}

          {tab === "suppliers" && (
            <>
              <Row
                label="Νέος προμηθευτής"
                help="Οι προμηθευτές που φέρνουν αυτό το προϊόν. Χρησιμεύουν στο φίλτρο της λίστας και αργότερα στις παραγγελίες."
              >
                <span className="flex gap-2">
                  <input
                    value={supplierDraft}
                    onChange={(e) => setSupplierDraft(e.target.value)}
                    onKeyDown={onEnter(addSupplier)}
                    list="pos-suppliers"
                    aria-label="Νέος προμηθευτής"
                    className={inputClass}
                  />
                  <Btn variant="outline" onClick={addSupplier}>
                    Προσθήκη
                  </Btn>
                </span>
                <datalist id="pos-suppliers">
                  {supplierNames.map((n) => (
                    <option key={n} value={n} />
                  ))}
                </datalist>
              </Row>
              <Chips
                items={suppliers}
                onRemove={(n) => setSuppliers(suppliers.filter((x) => x !== n))}
              />
            </>
          )}
        </div>

        <div className="flex gap-2 border-t border-border pt-4">
          {product && (
            <Btn variant="outline" className="text-destructive" onClick={remove}>
              <Trash2 className="size-5" /> Διαγραφή
            </Btn>
          )}
          <Btn variant="outline" className="ml-auto" onClick={onClose}>
            Επιστροφή
          </Btn>
          <Btn type="submit">Αποθήκευση</Btn>
        </div>
      </form>
    </Modal>
  );
}

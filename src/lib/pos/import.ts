import Papa from "papaparse";
import { normalizeText } from "./logic";
import type { ImportedProduct } from "./types";

/** `text` is what the sheet shows (keeps codes like 00123); `value` is the raw value. */
export interface Cell {
  text: string;
  value: unknown;
}

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_ROWS = 20000;

export type ImportField = "name" | "price" | "barcode" | "category" | "stock" | "cost";
export const IMPORT_FIELDS: { key: ImportField; label: string; required: boolean }[] = [
  { key: "name", label: "Όνομα", required: true },
  { key: "price", label: "Τιμή", required: true },
  { key: "barcode", label: "Barcode", required: false },
  { key: "category", label: "Κατηγορία", required: false },
  { key: "stock", label: "Στοκ", required: false },
  { key: "cost", label: "Τιμή αγοράς", required: false },
];

const isBlank = (cell: Cell | undefined) => !cell || !cell.text.trim();

function decodeText(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    // Older Greek Excel exports are saved in the Windows Greek code page.
    return new TextDecoder("windows-1253").decode(buffer);
  }
}

function parseCsv(text: string): string[][] {
  const result = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), { dynamicTyping: false });
  const error = result.errors.find((issue) => issue.code !== "UndetectableDelimiter");
  if (error) throw new Error(`Το αρχείο δεν διαβάζεται: ${error.message}`);
  return result.data;
}

async function readWorkbook(buffer: ArrayBuffer): Promise<Cell[][]> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(buffer, { type: "array" });
  const sheetName = workbook.SheetNames[0];
  const sheet = sheetName ? workbook.Sheets[sheetName] : undefined;
  const ref = sheet?.["!ref"];
  if (!sheet || !ref) throw new Error("Το αρχείο Excel δεν έχει δεδομένα.");
  const range = XLSX.utils.decode_range(ref);
  const grid: Cell[][] = [];
  for (let r = range.s.r; r <= range.e.r; r++) {
    const row: Cell[] = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cell = sheet[XLSX.utils.encode_cell({ r, c })] as
        { w?: string; v?: unknown } | undefined;
      row.push({ text: String(cell?.w ?? cell?.v ?? ""), value: cell?.v ?? "" });
    }
    grid.push(row);
  }
  return grid;
}

export interface Sheet {
  /** Rows starting at the header row. */
  grid: Cell[][];
  /** 1-based row number of the header in the original file. */
  headerRow: number;
}

export async function readSpreadsheet(file: File): Promise<Sheet> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("Το αρχείο είναι πολύ μεγάλο (όριο 5 MB). Χωρίστε το σε μικρότερα.");
  }
  const buffer = await file.arrayBuffer();
  const isExcel = /\.(xlsx|xls|ods)$/i.test(file.name);
  const all: Cell[][] = isExcel
    ? await readWorkbook(buffer)
    : parseCsv(decodeText(buffer)).map((row) => row.map((text) => ({ text, value: text })));

  const headerIndex = all.findIndex((row) => row.some((cell) => !isBlank(cell)));
  if (headerIndex < 0) throw new Error("Το αρχείο είναι άδειο.");
  const grid = all.slice(headerIndex);
  if (grid.length - 1 > MAX_ROWS) {
    throw new Error(`Το αρχείο έχει πάνω από ${MAX_ROWS} γραμμές. Χωρίστε το σε μικρότερα.`);
  }
  return { grid, headerRow: headerIndex + 1 };
}

const HINTS: Record<ImportField, string[]> = {
  name: ["ονομα", "περιγραφ", "ειδος", "προιον", "name", "description", "title"],
  // Most specific first: the price with VAT wins over a plain "τιμή" column.
  price: ["με φ.π.α", "με φπα", "λιανικ", "πωλησ", "τιμη", "price", "αξια"],
  stock: ["στοκ", "stock", "αποθεμα", "υπολοιπ", "ποσοτ", "τεμαχ"],
  cost: ["αγορα", "κοστ", "cost", "χονδρ"],
  barcode: ["barcode", "ean", "κωδικ", "code", "sku"],
  category: ["κατηγορ", "ομαδα", "category", "group"],
};

export type Mapping = Record<ImportField, number>;

/** Pre-selects columns from their headings; -1 means "not in the file". */
export function guessMapping(header: Cell[]): Mapping {
  const titles = header.map((cell) => normalizeText(cell.text));
  const taken = new Set<number>();
  const pick = (field: ImportField) => {
    for (const hint of HINTS[field]) {
      const index = titles.findIndex((title, i) => !taken.has(i) && title.includes(hint));
      if (index >= 0) {
        taken.add(index);
        return index;
      }
    }
    return -1;
  };
  // Barcode before name: "Κωδικός" should not be stolen by a looser name match.
  const barcode = pick("barcode");
  // Purchase price before price: "Μέση τιμή αγοράς" is not the selling price.
  const cost = pick("cost");
  const stock = pick("stock");
  const price = pick("price");
  const category = pick("category");
  const name = pick("name");
  return { name, price, barcode, category, stock, cost };
}

export function parsePrice(cell: Cell): number | null {
  const n = parseNumber(cell);
  return n === null || n < 0 ? null : n;
}

/** Like a price, but a leading minus is allowed (stock can be below zero). */
export function parseNumber(cell: Cell): number | null {
  if (typeof cell.value === "number") return Number.isFinite(cell.value) ? cell.value : null;
  let s = cell.text.replace(/[€\s]/g, "").replace(/^[-−]/, "-");
  if (!s) return null;
  const comma = s.lastIndexOf(",");
  const dot = s.lastIndexOf(".");
  if (comma > dot) s = s.replace(/\./g, "").replace(",", ".");
  else if (dot > comma) s = s.replace(/,/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

export interface PreviewRow {
  /** Row number in the original file. */
  record: number;
  product: ImportedProduct;
  errors: string[];
}

export function previewImport(sheet: Sheet, mapping: Mapping): PreviewRow[] {
  const [header, ...rows] = sheet.grid;
  if (!header) throw new Error("Το αρχείο είναι άδειο.");
  for (const field of ["name", "price"] as const) {
    const index = mapping[field];
    if (index < 0 || index >= header.length) {
      throw new Error(
        field === "name" ? "Διαλέξτε τη στήλη με το όνομα." : "Διαλέξτε τη στήλη με την τιμή.",
      );
    }
  }
  const at = (cells: Cell[], field: ImportField): Cell =>
    (mapping[field] >= 0 ? cells[mapping[field]] : undefined) ?? { text: "", value: "" };

  return rows.flatMap((cells, index) => {
    if (cells.every(isBlank)) return [];
    const errors: string[] = [];
    const name = at(cells, "name").text.trim();
    const price = parsePrice(at(cells, "price"));
    if (!name) errors.push("Λείπει το όνομα");
    if (price === null) errors.push("Μη έγκυρη τιμή");
    const stockCell = at(cells, "stock");
    const costCell = at(cells, "cost");
    const stock = isBlank(stockCell) ? undefined : parseNumber(stockCell);
    const cost = isBlank(costCell) ? undefined : parsePrice(costCell);
    if (stock === null) errors.push("Μη έγκυρο στοκ");
    if (cost === null) errors.push("Μη έγκυρη τιμή αγοράς");
    return [
      {
        record: sheet.headerRow + index + 1,
        product: {
          name,
          price: price ?? 0,
          barcode: at(cells, "barcode").text.trim(),
          category: at(cells, "category").text.trim(),
          ...(typeof stock === "number" ? { stock } : {}),
          ...(typeof cost === "number" ? { cost } : {}),
        },
        errors,
      },
    ];
  });
}

import { FileUp } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { applyImport, formatMoney, hasBarcode, normalizeText } from "@/lib/pos/logic";
import {
  IMPORT_FIELDS,
  guessMapping,
  previewImport,
  readSpreadsheet,
  type Mapping,
  type PreviewRow,
  type Sheet,
} from "@/lib/pos/import";
import { newId, updatePos, usePos } from "@/lib/pos/store";
import { Btn, Field, Modal, inputClass } from "./ui";

export function ImportDialog({ onClose }: { onClose: () => void }) {
  const { products } = usePos();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [fileName, setFileName] = useState("");
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [busy, setBusy] = useState(false);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const read = await readSpreadsheet(file);
      setSheet(read);
      setFileName(file.name);
      setMapping(guessMapping(read.grid[0] ?? []));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Το αρχείο δεν διαβάζεται.");
    } finally {
      setBusy(false);
    }
  };

  // Recomputed whenever a column choice changes.
  const preview = useMemo((): { rows: PreviewRow[]; error: string | null } => {
    if (!sheet || !mapping) return { rows: [], error: null };
    try {
      return { rows: previewImport(sheet, mapping), error: null };
    } catch (error) {
      return { rows: [], error: error instanceof Error ? error.message : "Σφάλμα" };
    }
  }, [sheet, mapping]);

  const valid = preview.rows.filter((r) => r.errors.length === 0);
  const invalid = preview.rows.filter((r) => r.errors.length > 0);
  const updates = valid.filter((r) =>
    products.some((p) =>
      r.product.barcode
        ? hasBarcode(p, r.product.barcode)
        : normalizeText(p.name) === normalizeText(r.product.name),
    ),
  ).length;

  const confirm = () => {
    let added = 0;
    let updated = 0;
    updatePos((s) => {
      const result = applyImport(
        s,
        valid.map((r) => r.product),
        newId,
      );
      added = result.added;
      updated = result.updated;
      return result.state;
    });
    toast.success(
      `Προστέθηκαν ${added}, ενημερώθηκαν ${updated}` +
        (invalid.length ? `, παραλείφθηκαν ${invalid.length} με λάθη.` : "."),
    );
    onClose();
  };

  const header = sheet?.grid[0] ?? [];

  return (
    <Modal title="Εισαγωγή από CSV/Excel" onClose={onClose} wide>
      {!sheet || !mapping ? (
        <div className="space-y-4">
          <p className="text-muted-foreground">
            Διαλέξτε αρχείο .csv ή .xlsx με μία γραμμή ανά προϊόν. Η πρώτη γραμμή πρέπει να έχει
            τους τίτλους των στηλών (π.χ. Όνομα, Barcode, Τιμή, Κατηγορία, Στοκ, Τιμή αγοράς).
          </p>
          <label className="flex min-h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border bg-muted p-6 text-center hover:bg-accent">
            <FileUp className="size-8 text-muted-foreground" />
            <span className="font-semibold">
              {busy ? "Ανάγνωση αρχείου…" : "Πατήστε για επιλογή αρχείου"}
            </span>
            <input
              type="file"
              accept=".csv,.tsv,.txt,.xlsx,.xls"
              className="sr-only"
              disabled={busy}
              onChange={(e) => void pick(e.target.files?.[0])}
            />
          </label>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Αρχείο: <span className="font-semibold text-foreground">{fileName}</span> ·
            Αντιστοιχίστε τις στήλες του αρχείου.
          </p>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            {IMPORT_FIELDS.map((f) => (
              <Field key={f.key} label={f.label + (f.required ? " *" : "")}>
                <select
                  value={mapping[f.key]}
                  onChange={(e) => setMapping({ ...mapping, [f.key]: Number(e.target.value) })}
                  className={inputClass}
                >
                  <option value={-1}>— καμία —</option>
                  {header.map((cell, i) => (
                    <option key={i} value={i}>
                      {cell.text.trim() || `Στήλη ${i + 1}`}
                    </option>
                  ))}
                </select>
              </Field>
            ))}
          </div>

          {preview.error ? (
            <p className="rounded-xl bg-muted p-4 font-semibold text-destructive">
              {preview.error}
            </p>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2 text-center">
                <Stat label="Νέα προϊόντα" value={valid.length - updates} />
                <Stat label="Ενημερώσεις" value={updates} />
                <Stat label="Με λάθη" value={invalid.length} bad={invalid.length > 0} />
              </div>

              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full text-left text-sm">
                  <thead className="bg-muted text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Γρ.</th>
                      <th className="px-3 py-2 font-medium">Όνομα</th>
                      <th className="px-3 py-2 font-medium">Barcode</th>
                      <th className="px-3 py-2 font-medium">Κατηγορία</th>
                      <th className="px-3 py-2 text-right font-medium">Στοκ</th>
                      <th className="px-3 py-2 text-right font-medium">Αγορά</th>
                      <th className="px-3 py-2 text-right font-medium">Τιμή</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...invalid.slice(0, 5), ...valid.slice(0, 8)].map((r) => (
                      <tr key={r.record} className="border-t border-border">
                        <td className="px-3 py-2 tabular-nums text-muted-foreground">{r.record}</td>
                        <td className="px-3 py-2">
                          {r.product.name || "—"}
                          {r.errors.length > 0 && (
                            <span className="block font-semibold text-destructive">
                              {r.errors.join(", ")}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 tabular-nums">{r.product.barcode}</td>
                        <td className="px-3 py-2">{r.product.category}</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {r.product.stock ?? "—"}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {r.product.cost === undefined ? "—" : formatMoney(r.product.cost)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {r.errors.includes("Μη έγκυρη τιμή") ? "—" : formatMoney(r.product.price)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-sm text-muted-foreground">
                Δείγμα από {preview.rows.length} γραμμές. Προϊόντα με ίδιο barcode (ή ίδιο όνομα, αν
                δεν έχουν barcode) ενημερώνονται αντί να μπουν δεύτερη φορά. Οι γραμμές με λάθη
                παραλείπονται.
              </p>
            </>
          )}

          <div className="flex gap-2">
            <Btn
              variant="outline"
              className="flex-1"
              onClick={() => {
                setSheet(null);
                setMapping(null);
              }}
            >
              Άλλο αρχείο
            </Btn>
            <Btn className="flex-1" disabled={valid.length === 0} onClick={confirm}>
              Εισαγωγή {valid.length} προϊόντων
            </Btn>
          </div>
        </div>
      )}
    </Modal>
  );
}

function Stat({ label, value, bad = false }: { label: string; value: number; bad?: boolean }) {
  return (
    <div className="rounded-xl bg-muted p-3">
      <p className={"text-2xl font-extrabold tabular-nums " + (bad ? "text-destructive" : "")}>
        {value}
      </p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  VAT_RATES,
  cleanUnusedCategories,
  createCategory,
  deleteCategory,
  unusedCategories,
  updateCategory,
  vatLabel,
  withVatSuffix,
} from "@/lib/pos/categories";
import { normalizeText } from "@/lib/pos/logic";
import { newId, updatePos, usePos } from "@/lib/pos/store";
import { vatOfCategory } from "@/lib/pos/supply";
import type { PosState } from "@/lib/pos/types";
import { Btn, Modal, inputClass } from "./ui";

type Confirm =
  | { kind: "clean" }
  | { kind: "delete"; id: string }
  | { kind: "rename"; id: string; name: string };

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const countLabel = (n: number) => (n === 1 ? "1 είδος" : `${n} είδη`);
const rate = (name: string) => `${String(vatOfCategory(name)).replace(".", ",")}%`;

const WARNING = "rounded-xl border border-highlight bg-highlight/10 p-3 space-y-3";

/** Name field with the quick VAT buttons, used for a new category and for renaming. */
function NameForm({
  value,
  onChange,
  onSave,
  onCancel,
}: {
  value: string;
  onChange: (value: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
      className="space-y-3"
    >
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Όνομα κατηγορίας"
        aria-label="Όνομα κατηγορίας"
        className={inputClass}
        autoFocus
      />
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">ΦΠΑ στο όνομα:</span>
        {VAT_RATES.map((r) => (
          <Btn key={r} variant="outline" onClick={() => onChange(withVatSuffix(value, r))}>
            + {r} %
          </Btn>
        ))}
      </div>
      <div className="flex gap-2">
        <Btn type="submit">Αποθήκευση</Btn>
        <Btn variant="outline" onClick={onCancel}>
          Άκυρο
        </Btn>
      </div>
    </form>
  );
}

export function CategoriesModal({ onClose }: { onClose: () => void }) {
  const state = usePos();
  const { categories, products } = state;
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [moveTo, setMoveTo] = useState("");

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) map.set(p.categoryId, (map.get(p.categoryId) ?? 0) + 1);
    return map;
  }, [products]);
  const sorted = useMemo(
    () => [...categories].sort((a, b) => a.name.localeCompare(b.name, "el")),
    [categories],
  );
  const list = useMemo(() => {
    const q = normalizeText(search);
    return q ? sorted.filter((c) => normalizeText(c.name).includes(q)) : sorted;
  }, [sorted, search]);
  const emptyCount = useMemo(() => unusedCategories(state).length, [state]);

  /** Checks the change on the current data first, so a mistake shows a message and changes nothing. */
  const run = (action: (s: PosState) => PosState, success: string): boolean => {
    try {
      action(state);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Κάτι πήγε στραβά.");
      return false;
    }
    updatePos(action);
    toast.success(success);
    return true;
  };

  const toggleCreate = () => {
    setCreating(!creating);
    setNewName("");
    setEditingId(null);
    setConfirm(null);
  };

  const saveNew = () => {
    const id = newId();
    if (run((s) => createCategory(s, newName, () => id), "Η κατηγορία προστέθηκε.")) {
      setCreating(false);
      setNewName("");
    }
  };

  const toggleEdit = (id: string, name: string) => {
    const closing = editingId === id;
    setEditingId(closing ? null : id);
    setEditName(name);
    setConfirm(null);
    if (!closing) setCreating(false);
  };

  const applyRename = (id: string, name: string) => {
    if (run((s) => updateCategory(s, id, name), "Η κατηγορία μετονομάστηκε.")) {
      setEditingId(null);
      setConfirm(null);
    }
  };

  const saveEdit = (id: string, oldName: string) => {
    const name = editName.trim();
    try {
      updateCategory(state, id, name);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Κάτι πήγε στραβά.");
      return;
    }
    const inside = counts.get(id) ?? 0;
    if (inside > 0 && vatOfCategory(name) !== vatOfCategory(oldName)) {
      setConfirm({ kind: "rename", id, name });
      return;
    }
    applyRename(id, name);
  };

  const toggleDelete = (id: string) => {
    const closing = confirm?.kind === "delete" && confirm.id === id;
    setConfirm(closing ? null : { kind: "delete", id });
    setMoveTo("");
    setEditingId(null);
  };

  const confirmDelete = (id: string) => {
    const inside = counts.get(id) ?? 0;
    if (inside > 0 && !moveTo) {
      toast.error("Διαλέξτε κατηγορία για τη μεταφορά των προϊόντων.");
      return;
    }
    const done = run(
      (s) => deleteCategory(s, id, inside > 0 ? moveTo : undefined),
      inside > 0
        ? `Η κατηγορία διαγράφηκε και ${inside} ${plural(inside, "προϊόν μεταφέρθηκε", "προϊόντα μεταφέρθηκαν")}.`
        : "Η κατηγορία διαγράφηκε.",
    );
    if (done) {
      setConfirm(null);
      setMoveTo("");
    }
  };

  const confirmClean = () => {
    const n = emptyCount;
    if (
      run(
        (s) => cleanUnusedCategories(s),
        n === 1 ? "Διαγράφηκε 1 κατηγορία." : `Διαγράφηκαν ${n} κατηγορίες.`,
      )
    ) {
      setConfirm(null);
    }
  };

  return (
    <Modal title="Διαχείριση Κατηγοριών" onClose={onClose} wide>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Αναζήτηση κατηγορίας"
              aria-label="Αναζήτηση κατηγορίας"
              className={cn(inputClass, "pl-11")}
            />
          </div>
          <Btn onClick={toggleCreate}>
            <Plus className="size-5" /> Νέα Κατηγορία
          </Btn>
          <Btn
            variant="outline"
            disabled={emptyCount === 0}
            onClick={() => {
              setConfirm(confirm?.kind === "clean" ? null : { kind: "clean" });
              setEditingId(null);
              setCreating(false);
            }}
          >
            Εκκαθάριση κενών ({emptyCount})
          </Btn>
        </div>

        {creating && (
          <div className="rounded-xl border border-border bg-muted/40 p-3">
            <NameForm
              value={newName}
              onChange={setNewName}
              onSave={saveNew}
              onCancel={toggleCreate}
            />
          </div>
        )}

        {confirm?.kind === "clean" && (
          <div className={WARNING}>
            <p className="font-semibold">
              {emptyCount === 1
                ? "Να διαγραφεί 1 κατηγορία χωρίς προϊόντα;"
                : `Να διαγραφούν ${emptyCount} κατηγορίες χωρίς προϊόντα;`}
            </p>
            <div className="flex gap-2">
              <Btn variant="highlight" onClick={confirmClean}>
                Εκκαθάριση
              </Btn>
              <Btn variant="outline" onClick={() => setConfirm(null)}>
                Άκυρο
              </Btn>
            </div>
          </div>
        )}

        <p className="text-sm text-muted-foreground">
          {list.length} από {categories.length} κατηγορίες
        </p>

        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {list.map((c) => {
            const inside = counts.get(c.id) ?? 0;
            const others = sorted.filter((x) => x.id !== c.id);
            const target = categories.find((x) => x.id === moveTo);
            const vatChanges = target !== undefined && vatOfCategory(target.name) !== vatOfCategory(c.name);
            const deleting = confirm?.kind === "delete" && confirm.id === c.id;
            const renaming = confirm?.kind === "rename" && confirm.id === c.id ? confirm : null;
            return (
              <li key={c.id} className="space-y-3 px-4 py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="min-w-0 flex-1 truncate text-base font-semibold">{c.name}</span>
                  <span
                    title="ΦΠΑ"
                    className="rounded-lg bg-muted px-2.5 py-1 text-sm font-bold tabular-nums"
                  >
                    {vatLabel(c.name)}
                  </span>
                  <span
                    className={cn(
                      "rounded-lg px-2.5 py-1 text-sm font-semibold tabular-nums",
                      inside === 0 ? "bg-muted text-muted-foreground" : "bg-primary/10",
                    )}
                  >
                    {countLabel(inside)}
                  </span>
                  <Btn
                    variant="outline"
                    size="icon"
                    className="size-12"
                    aria-label={`Μετονομασία ${c.name}`}
                    onClick={() => toggleEdit(c.id, c.name)}
                  >
                    <Pencil className="size-5" />
                  </Btn>
                  <Btn
                    variant="outline"
                    size="icon"
                    className="size-12 text-destructive"
                    aria-label={`Διαγραφή ${c.name}`}
                    onClick={() => toggleDelete(c.id)}
                  >
                    <Trash2 className="size-5" />
                  </Btn>
                </div>

                {editingId === c.id && (
                  <div className="rounded-xl border border-border bg-muted/40 p-3">
                    <NameForm
                      value={editName}
                      onChange={setEditName}
                      onSave={() => saveEdit(c.id, c.name)}
                      onCancel={() => toggleEdit(c.id, c.name)}
                    />
                  </div>
                )}

                {renaming && (
                  <div className={WARNING}>
                    <p className="font-semibold">
                      Προσοχή: η αλλαγή θα αλλάξει το ΦΠΑ σε {inside}{" "}
                      {plural(inside, "προϊόν", "προϊόντα")}, από {rate(c.name)} σε{" "}
                      {rate(renaming.name)}. Να συνεχίσω;
                    </p>
                    <div className="flex gap-2">
                      <Btn variant="highlight" onClick={() => applyRename(c.id, renaming.name)}>
                        Ναι, αλλαγή
                      </Btn>
                      <Btn variant="outline" onClick={() => setConfirm(null)}>
                        Άκυρο
                      </Btn>
                    </div>
                  </div>
                )}

                {deleting && inside === 0 && (
                  <div className={WARNING}>
                    <p className="font-semibold">Να διαγραφεί η κατηγορία «{c.name}»;</p>
                    <div className="flex gap-2">
                      <Btn variant="danger" onClick={() => confirmDelete(c.id)}>
                        Ναι, διαγραφή
                      </Btn>
                      <Btn variant="outline" onClick={() => setConfirm(null)}>
                        Άκυρο
                      </Btn>
                    </div>
                  </div>
                )}

                {deleting && inside > 0 && (
                  <div className={WARNING}>
                    <p className="font-semibold">
                      Η κατηγορία περιέχει {inside} {plural(inside, "προϊόν", "προϊόντα")}.
                      Επιλέξτε κατηγορία για μεταφορά τους:
                    </p>
                    {others.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        Δεν υπάρχει άλλη κατηγορία. Φτιάξτε πρώτα μια νέα.
                      </p>
                    ) : (
                      <select
                        value={moveTo}
                        onChange={(e) => setMoveTo(e.target.value)}
                        aria-label="Κατηγορία μεταφοράς"
                        className={inputClass}
                      >
                        <option value="">Διαλέξτε κατηγορία…</option>
                        {others.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                      </select>
                    )}
                    {vatChanges && target && (
                      <p className="text-sm font-semibold">
                        Προσοχή: το ΦΠΑ των {inside} {plural(inside, "προϊόντος", "προϊόντων")} θα
                        αλλάξει από {rate(c.name)} σε {rate(target.name)}.
                      </p>
                    )}
                    <div className="flex gap-2">
                      <Btn
                        variant="danger"
                        disabled={others.length === 0}
                        onClick={() => confirmDelete(c.id)}
                      >
                        Μεταφορά &amp; Διαγραφή
                      </Btn>
                      <Btn variant="outline" onClick={() => setConfirm(null)}>
                        Άκυρο
                      </Btn>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
          {list.length === 0 && (
            <li className="p-8 text-center text-muted-foreground">Δεν βρέθηκαν κατηγορίες.</li>
          )}
        </ul>
      </div>
    </Modal>
  );
}

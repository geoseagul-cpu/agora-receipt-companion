import { ArrowDown, ArrowUp, Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  addToQuickGroup,
  createQuickGroup,
  deleteQuickGroup,
  formatMoney,
  normalizeText,
  productBarcodes,
  removeFromQuickGroup,
  reorderQuickGroups,
  updateQuickGroup,
} from "@/lib/pos/logic";
import { newId, updatePos, usePos } from "@/lib/pos/store";
import { TILE_COLORS, type TileColor } from "@/lib/pos/types";
import { Btn, Field, Modal, TILE_CLASS, inputClass } from "./ui";

const COLOR_LABEL: Record<TileColor, string> = {
  red: "Κόκκινο",
  orange: "Πορτοκαλί",
  yellow: "Κίτρινο",
  green: "Πράσινο",
  teal: "Τυρκουάζ",
  blue: "Μπλε",
  pink: "Ροζ",
  slate: "Γκρι",
};

/** How many suggestions to list while typing, so the tablet never has to draw thousands. */
const MAX_FOUND = 8;

type FormState = null | { kind: "new" } | { kind: "edit"; id: string };

/** Name and colour of one shortcut, used both for a new one and for changing an existing one. */
function GroupForm({
  title,
  initialName,
  initialColor,
  onSave,
  onCancel,
}: {
  title: string;
  initialName: string;
  initialColor: TileColor;
  onSave: (name: string, color: TileColor) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [color, setColor] = useState<TileColor>(initialColor);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave(name, color);
      }}
      className="space-y-3 rounded-xl border border-border bg-muted p-3"
    >
      <p className="font-bold">{title}</p>
      <Field label="Όνομα">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="π.χ. ΠΟΤΑ"
          autoComplete="off"
          autoFocus
          className={inputClass}
        />
      </Field>
      <div>
        <span className="mb-1.5 block text-sm font-medium text-muted-foreground">Χρώμα</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Χρώμα">
          {TILE_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={COLOR_LABEL[c]}
              aria-pressed={color === c}
              onClick={() => setColor(c)}
              className={cn(
                "flex size-11 items-center justify-center rounded-xl text-white shadow-soft transition active:scale-95",
                TILE_CLASS[c],
                color === c && "ring-2 ring-ring ring-offset-2 ring-offset-muted",
              )}
            >
              {color === c && <Check className="size-5" />}
            </button>
          ))}
        </div>
      </div>
      <div className="flex gap-2">
        <Btn type="submit" className="flex-1" disabled={!name.trim()}>
          Αποθήκευση
        </Btn>
        <Btn variant="outline" onClick={onCancel}>
          Άκυρο
        </Btn>
      </div>
    </form>
  );
}

/** Manage the buttons of the sale screen's bottom row: create, rename, recolour, order, delete, fill. */
export function QuickGroupsModal({ onClose }: { onClose: () => void }) {
  const { quickGroups, products } = usePos();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const selected = quickGroups.find((g) => g.id === selectedId) ?? quickGroups[0];
  const editing = form?.kind === "edit" ? quickGroups.find((g) => g.id === form.id) : undefined;

  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const inside = useMemo(
    () => (selected ? selected.productIds.flatMap((id) => byId.get(id) ?? []) : []),
    [selected, byId],
  );

  const q = normalizeText(query);
  const found = useMemo(() => {
    if (!selected || q === "") return [];
    const already = new Set(selected.productIds);
    return products
      .filter(
        (p) =>
          !already.has(p.id) &&
          (normalizeText(p.name).includes(q) || productBarcodes(p).some((code) => code.includes(q))),
      )
      .sort(
        (a, b) =>
          Number(normalizeText(b.name).startsWith(q)) - Number(normalizeText(a.name).startsWith(q)),
      )
      .slice(0, MAX_FOUND);
  }, [products, selected, q]);

  const run = (change: () => void) => {
    try {
      change();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Η αλλαγή δεν έγινε.");
    }
  };

  const move = (id: string, delta: number) => {
    const ids = quickGroups.map((g) => g.id);
    const from = ids.indexOf(id);
    const to = from + delta;
    const a = ids[from];
    const b = ids[to];
    if (a === undefined || b === undefined) return;
    ids[from] = b;
    ids[to] = a;
    updatePos((s) => reorderQuickGroups(s, ids));
  };

  const saveForm = (name: string, color: TileColor) =>
    run(() => {
      if (form?.kind === "new") {
        const id = newId();
        updatePos((s) => createQuickGroup(s, name, color, () => id));
        setSelectedId(id);
        toast.success(`Η συντόμευση «${name.trim()}» δημιουργήθηκε.`);
      } else if (form?.kind === "edit") {
        const id = form.id;
        updatePos((s) => updateQuickGroup(s, id, { name, color }));
        toast.success("Η συντόμευση άλλαξε.");
      }
      setForm(null);
    });

  const remove = (id: string) => {
    updatePos((s) => deleteQuickGroup(s, id));
    setDeletingId(null);
    toast.success("Η συντόμευση διαγράφηκε. Τα προϊόντα παραμένουν στον κατάλογο.");
  };

  return (
    <Modal title="Διαχείριση Συντομεύσεων Ταμείου" onClose={onClose} wide>
      <p className="mb-3 text-sm text-muted-foreground">
        {quickGroups.length} συντομεύσεις στην κάτω μπάρα του ταμείου
      </p>

      <div className="grid gap-4 md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
        {/* Left: the list of shortcuts */}
        <section aria-label="Συντομεύσεις" className="space-y-2">
          <Btn
            className="w-full"
            onClick={() => {
              setForm({ kind: "new" });
              setDeletingId(null);
            }}
          >
            <Plus className="size-5" /> Νέα Ομάδα
          </Btn>

          {form?.kind === "new" && (
            <GroupForm
              key="new"
              title="Νέα συντόμευση"
              initialName=""
              initialColor={TILE_COLORS[quickGroups.length % TILE_COLORS.length] ?? "slate"}
              onSave={saveForm}
              onCancel={() => setForm(null)}
            />
          )}
          {form?.kind === "edit" && editing && (
            <GroupForm
              key={editing.id}
              title="Αλλαγή συντόμευσης"
              initialName={editing.name}
              initialColor={editing.color}
              onSave={saveForm}
              onCancel={() => setForm(null)}
            />
          )}

          {quickGroups.length === 0 && (
            <p className="py-6 text-center text-muted-foreground">
              Δεν υπάρχουν συντομεύσεις. Πατήστε «Νέα Ομάδα».
            </p>
          )}

          <ul className="space-y-2">
            {quickGroups.map((g, i) => {
              const isSelected = selected?.id === g.id;
              return (
                <li
                  key={g.id}
                  className={cn(
                    "rounded-xl border p-2",
                    isSelected ? "border-primary bg-accent" : "border-border bg-card",
                  )}
                >
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedId(g.id)}
                    className="flex min-h-11 w-full items-center gap-2 text-left"
                  >
                    <span
                      className={cn("size-5 shrink-0 rounded-full", TILE_CLASS[g.color])}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate font-semibold">{g.name}</span>
                    <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                      {g.productIds.length}
                    </span>
                  </button>

                  {deletingId === g.id ? (
                    <div className="mt-1 space-y-2 rounded-lg bg-muted p-2">
                      <p className="text-sm">
                        Να διαγραφεί η συντόμευση «{g.name}»; Τα προϊόντα δεν διαγράφονται.
                      </p>
                      <div className="flex gap-2">
                        <Btn variant="danger" size="sm" className="flex-1" onClick={() => remove(g.id)}>
                          Ναι, διαγραφή
                        </Btn>
                        <Btn variant="outline" size="sm" onClick={() => setDeletingId(null)}>
                          Άκυρο
                        </Btn>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-1 flex gap-1">
                      <Btn
                        variant="ghost"
                        size="icon"
                        aria-label={`Μετακίνηση πάνω: ${g.name}`}
                        disabled={i === 0}
                        onClick={() => move(g.id, -1)}
                      >
                        <ArrowUp className="size-5" />
                      </Btn>
                      <Btn
                        variant="ghost"
                        size="icon"
                        aria-label={`Μετακίνηση κάτω: ${g.name}`}
                        disabled={i === quickGroups.length - 1}
                        onClick={() => move(g.id, 1)}
                      >
                        <ArrowDown className="size-5" />
                      </Btn>
                      <Btn
                        variant="ghost"
                        size="icon"
                        aria-label={`Αλλαγή: ${g.name}`}
                        onClick={() => {
                          setForm({ kind: "edit", id: g.id });
                          setDeletingId(null);
                        }}
                      >
                        <Pencil className="size-5" />
                      </Btn>
                      <Btn
                        variant="ghost"
                        size="icon"
                        className="ml-auto text-destructive"
                        aria-label={`Διαγραφή: ${g.name}`}
                        onClick={() => {
                          setDeletingId(g.id);
                          setForm(null);
                        }}
                      >
                        <Trash2 className="size-5" />
                      </Btn>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        {/* Right: the products of the chosen shortcut */}
        <section aria-label="Προϊόντα συντόμευσης" className="min-w-0 space-y-3">
          {selected ? (
            <>
              <div className="flex items-center gap-2">
                <span
                  className={cn("size-5 shrink-0 rounded-full", TILE_CLASS[selected.color])}
                  aria-hidden
                />
                <h3 className="min-w-0 truncate text-lg font-bold">{selected.name}</h3>
                <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-sm font-semibold tabular-nums">
                  {selected.productIds.length} προϊόντα
                </span>
              </div>

              <Field label="Προσθήκη προϊόντος (όνομα ή barcode)">
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Γράψτε τα πρώτα γράμματα"
                  autoComplete="off"
                  className={inputClass}
                />
              </Field>

              {q !== "" && (
                <ul className="space-y-1.5">
                  {found.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => {
                          updatePos((s) => addToQuickGroup(s, selected.id, p.id));
                          setQuery("");
                        }}
                        className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-border px-3 py-1.5 text-left hover:bg-accent"
                      >
                        <span className="min-w-0 truncate font-semibold">{p.name}</span>
                        <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                          {formatMoney(p.price)}
                        </span>
                      </button>
                    </li>
                  ))}
                  {found.length === 0 && (
                    <li className="py-2 text-center text-sm text-muted-foreground">
                      Δεν βρέθηκαν προϊόντα που δεν είναι ήδη εδώ.
                    </li>
                  )}
                </ul>
              )}

              {inside.length === 0 ? (
                <p className="py-6 text-center text-muted-foreground">
                  Δεν υπάρχουν προϊόντα σε αυτή τη συντόμευση. Προσθέστε προϊόντα παραπάνω.
                </p>
              ) : (
                <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                  {inside.map((p) => (
                    <li key={p.id} className="flex min-h-12 items-center gap-2 pl-3 pr-1">
                      <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
                      <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                        {formatMoney(p.price)}
                      </span>
                      <Btn
                        variant="ghost"
                        size="icon"
                        className="text-destructive"
                        aria-label={`Αφαίρεση: ${p.name}`}
                        onClick={() => updatePos((s) => removeFromQuickGroup(s, selected.id, p.id))}
                      >
                        <X className="size-5" />
                      </Btn>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <p className="py-10 text-center text-muted-foreground">
              Φτιάξτε μια συντόμευση για να βάλετε προϊόντα μέσα της.
            </p>
          )}
        </section>
      </div>
    </Modal>
  );
}

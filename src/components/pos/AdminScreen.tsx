import { Link } from "@tanstack/react-router";
import { ArrowLeft, Hammer, Lock } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { SHOP_NAME, checkPin } from "@/lib/pos/logic";
import { DayTab } from "./DayTab";
import { ProductsTab } from "./ProductsTab";
import { StockTab } from "./StockTab";
import { NumPad } from "./ui";

const SECTIONS = [
  { id: "products", label: "Προϊόντα" },
  { id: "stock", label: "Αποθήκη" },
  { id: "supply", label: "Προμήθειες" },
  { id: "accounting", label: "Λογιστικά" },
  { id: "stats", label: "Στατιστικά" },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];

/** Screens of the sections that are not built yet, so the owner sees what each one will hold. */
const COMING: Record<Exclude<SectionId, "products" | "stock" | "stats">, string[]> = {
  supply: [
    "Παραγγελία",
    "Παραλαβή",
    "Πιστωτικά τιμολόγια",
    "Προμηθευτές",
    "Όλες οι παραγγελίες",
    "Ολοκληρωμένες παραλαβές",
  ],
  accounting: ["Όλα τα παραστατικά", "Λογαριασμοί (πάροχοι εξόδων)"],
};

const backLink =
  "inline-flex h-12 shrink-0 items-center gap-2 rounded-xl border border-panel-border bg-panel-raised px-4 font-semibold text-panel-foreground hover:bg-panel-border";

export function AdminScreen() {
  const [unlocked, setUnlocked] = useState(false);
  const [section, setSection] = useState<SectionId>("products");

  if (!unlocked) return <PinGate onUnlock={() => setUnlocked(true)} />;

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="flex flex-wrap items-center gap-3 border-b border-panel-border bg-panel px-3 py-3 text-panel-foreground">
        <Link to="/" className={backLink}>
          <ArrowLeft className="size-5" /> Ταμείο
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-extrabold">{SHOP_NAME}</p>
          <p className="truncate text-xs text-panel-muted">Back Office</p>
        </div>
        <nav
          aria-label="Ενότητες"
          className="flex w-full gap-2 overflow-x-auto lg:w-auto [scrollbar-width:none]"
        >
          {SECTIONS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-current={section === t.id ? "page" : undefined}
              onClick={() => setSection(t.id)}
              className={cn(
                "h-12 shrink-0 rounded-xl px-4 font-semibold uppercase tracking-wide transition",
                section === t.id
                  ? "bg-highlight text-highlight-foreground"
                  : "bg-panel-raised text-panel-foreground hover:bg-panel-border",
              )}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 p-3 md:p-5">
        {section === "products" && <ProductsTab />}
        {section === "stock" && <StockTab />}
        {section === "stats" && (
          <>
            <h1 className="mb-3 text-xl font-extrabold">Προσωπικού · Βάρδιες</h1>
            <DayTab />
          </>
        )}
        {(section === "supply" || section === "accounting") && (
          <div className="rounded-2xl border border-border bg-card p-8 text-center">
            <Hammer className="mx-auto size-8 text-muted-foreground" />
            <h1 className="mt-2 text-xl font-extrabold">
              {SECTIONS.find((s) => s.id === section)?.label}
            </h1>
            <p className="mt-1 text-muted-foreground">
              Η ενότητα ετοιμάζεται στα επόμενα βήματα. Θα περιέχει:
            </p>
            <ul className="mt-3 flex flex-wrap justify-center gap-2">
              {COMING[section].map((name) => (
                <li key={name} className="rounded-xl bg-muted px-3 py-2 text-sm font-semibold">
                  {name}
                </li>
              ))}
            </ul>
          </div>
        )}
      </main>
    </div>
  );
}

function PinGate({ onUnlock }: { onUnlock: () => void }) {
  const [pin, setPin] = useState("");
  const [wrong, setWrong] = useState(false);

  const press = (key: string) => {
    const next = (pin + key).slice(0, 4);
    setWrong(false);
    if (next.length < 4) return setPin(next);
    if (checkPin(next)) return onUnlock();
    setWrong(true);
    setPin("");
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background p-4">
      <div className="w-full max-w-xs rounded-2xl bg-card p-5 text-card-foreground shadow-2xl">
        <div className="flex flex-col items-center gap-1 text-center">
          <Lock className="size-7 text-muted-foreground" />
          <h1 className="text-xl font-extrabold">Διαχείριση</h1>
          <p
            className={cn(
              "text-sm",
              wrong ? "font-semibold text-destructive" : "text-muted-foreground",
            )}
          >
            {wrong ? "Λάθος PIN. Δοκιμάστε ξανά." : "Πληκτρολογήστε το PIN"}
          </p>
        </div>
        <div className="my-4 flex justify-center gap-3" aria-label={`${pin.length} από 4 ψηφία`}>
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={cn(
                "size-4 rounded-full border-2 border-primary",
                i < pin.length && "bg-primary",
              )}
            />
          ))}
        </div>
        <NumPad decimal={false} onKey={press} onBackspace={() => setPin((p) => p.slice(0, -1))} />
        <Link
          to="/"
          className="mt-4 flex h-12 items-center justify-center rounded-xl font-semibold text-muted-foreground hover:bg-accent"
        >
          Πίσω στην πώληση
        </Link>
      </div>
    </div>
  );
}

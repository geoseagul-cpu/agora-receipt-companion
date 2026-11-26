import { Link } from "@tanstack/react-router";
import { ArrowLeft, Lock } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { SHOP_NAME, checkPin } from "@/lib/pos/logic";
import { CustomersTab } from "./CustomersTab";
import { DayTab } from "./DayTab";
import { ProductsTab } from "./ProductsTab";
import { NumPad } from "./ui";

const TABS = [
  { id: "products", label: "Προϊόντα" },
  { id: "customers", label: "Πελάτες (Βερεσέ)" },
  { id: "day", label: "Ταμείο Ημέρας (Ζ)" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const backLink =
  "inline-flex h-12 shrink-0 items-center gap-2 rounded-xl border border-panel-border bg-panel-raised px-4 font-semibold text-panel-foreground hover:bg-panel-border";

export function AdminScreen() {
  const [unlocked, setUnlocked] = useState(false);
  const [tab, setTab] = useState<TabId>("products");

  if (!unlocked) return <PinGate onUnlock={() => setUnlocked(true)} />;

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="flex flex-wrap items-center gap-3 border-b border-panel-border bg-panel px-3 py-3 text-panel-foreground">
        <Link to="/" className={backLink}>
          <ArrowLeft className="size-5" /> Πώληση
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-extrabold">Διαχείριση</p>
          <p className="truncate text-xs text-panel-muted">{SHOP_NAME}</p>
        </div>
        <nav className="flex w-full gap-2 overflow-x-auto md:w-auto [scrollbar-width:none]">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                "h-12 shrink-0 rounded-xl px-4 font-semibold transition",
                tab === t.id
                  ? "bg-highlight text-highlight-foreground"
                  : "bg-panel-raised text-panel-foreground hover:bg-panel-border",
              )}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 p-3 md:p-5">
        {tab === "products" && <ProductsTab />}
        {tab === "customers" && <CustomersTab />}
        {tab === "day" && <DayTab />}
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

import { Link } from "@tanstack/react-router";
import { ArrowLeft, Hammer, Lock } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { SHOP_NAME, checkPin } from "@/lib/pos/logic";
import { DayTab } from "./DayTab";
import { ProductsTab } from "./ProductsTab";
import { StockTab } from "./StockTab";
import { SuppliesTab } from "./SuppliesTab";tsx
import { DocumentsView } from "./accounting/DocumentsView";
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
const COMING: Record<"accounting", string[]> = {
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

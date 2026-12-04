import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowUpDown,
  Download,
  Eye,
  Pencil,
  Search,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { formatDate, formatMoney, round2 } from "@/lib/pos/logic";
import { updatePos, usePos } from "@/lib/pos/store";
import type { CashMovement, Delivery } from "@/lib/pos/types";
import { cn } from "@/lib/utils";
import { Btn, Field, Modal, downloadCsv, inputClass } from "../ui";
import {
  DOC_TYPE_LABEL,
  ENVIRONMENT_LABEL,
  docLines,
  ledgerDetailedToCsv,
  ledgerSummaryToCsv,
  ledgerTotals,
  normalizeAllDocs,
  type DocDirection,
  type DocEnvironment,
  type UnifiedDoc,
  type UnifiedDocType,
} from "./shared";

type SortKey = "createdAt" | "docNumber" | "docTypeLabel" | "party" | "net" | "vat" | "total";

export function DocumentsView() {
  const state = usePos();

  const allDocs = useMemo(() => normalizeAllDocs(state), [state]);

  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [direction, setDirection] = useState<"all" | DocDirection>("all");
  const [environment, setEnvironment] = useState<"all" | DocEnvironment>("all");
  const [docType, setDocType] = useState<"all" | UnifiedDocType>("all");
  const [hideVoided, setHideVoided] = useState(false);

  const [sortKey, setSortKey] = useState<SortKey>("createdAt");
  const [sortAsc, setSortAsc] = useState(false);

  const [selectedDoc, setSelectedDoc] = useState<UnifiedDoc | null>(null);
  const [editingDelivery, setEditingDelivery] = useState<Delivery | null>(null);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = allDocs.filter((d) => {
      if (hideVoided && d.isVoided) return false;
      if (direction !== "all" && d.direction !== direction) return false;
      if (environment !== "all" && d.environment !== environment) return false;
      if (docType !== "all" && d.docType !== docType) return false;
      const day = d.createdAt.slice(0, 10);
      if (dateFrom && day < dateFrom) return false;
      if (dateTo && day > dateTo) return false;
      if (q) {
        const hay = `${d.docNumber} ${d.party} ${d.docTypeLabel} ${d.operator} ${d.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortKey === "net" || sortKey === "vat" || sortKey === "total") {
        cmp = a[sortKey] - b[sortKey];
      } else {
        cmp = String(a[sortKey]).localeCompare(String(b[sortKey]), "el");
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [allDocs, search, dateFrom, dateTo, direction, environment, docType, hideVoided, sortKey, sortAsc]);

  const totals = useMemo(() => ledgerTotals(filteredDocs), [filteredDocs]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc((v) => !v);
    else {
      setSortKey(key);
      setSortAsc(key === "party" || key === "docTypeLabel");
    }
  };

  const resetFilters = () => {
    setSearch("");
    setDateFrom("");
    setDateTo("");
    setDirection("all");
    setEnvironment("all");
    setDocType("all");
    setHideVoided(false);
  };

  const hasActiveFilters =
    search !== "" ||
    dateFrom !== "" ||
    dateTo !== "" ||
    direction !== "all" ||
    environment !== "all" ||
    docType !== "all" ||
    hideVoided;

  const handleExportSummary = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsv(`parastatika-sygkentrotiko-${stamp}.csv`, ledgerSummaryToCsv(filteredDocs));
    toast.success("Εξήχθη το συγκεντρωτικό αρχείο CSV.");
  };

  const handleExportDetailed = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsv(`parastatika-analytiko-${stamp}.csv`, ledgerDetailedToCsv(filteredDocs, state));
    toast.success("Εξήχθη το αναλυτικό αρχείο CSV.");
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Πλήθος Παραστατικών
          </p>
          <p className="mt-1 text-2xl font-extrabold">{totals.count}</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-emerald-600">
            <ArrowUpRight className="size-4" /> Εισροές (⟶)
          </p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-700">
            {formatMoney(totals.inflow)}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-rose-600">
            <ArrowDownLeft className="size-4" /> Εκροές (⟵)
          </p>
          <p className="mt-1 text-2xl font-extrabold text-rose-700">
            {formatMoney(totals.outflow)}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Καθαρό Υπόλοιπο
          </p>
          <p
            className={cn(
              "mt-1 text-2xl font-extrabold",
              totals.net >= 0 ? "text-foreground" : "text-destructive",
            )}
          >
            {formatMoney(totals.net)}
          </p>
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Αναζήτηση αριθμού, προμηθευτή, πελάτη, σχολίων..."
              className={cn(inputClass, "pl-11")}
            />
          </div>
          <Btn variant="outline" size="md" onClick={handleExportSummary}>
            <Download className="size-4" /> CSV Συγκεντρωτικό
          </Btn>
          <Btn variant="outline" size="md" onClick={handleExportDetailed}>
            <Download className="size-4" /> CSV Αναλυτικό
          </Btn>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <input
            type="date"
            aria-label="Από ημερομηνία"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className={inputClass}
          />
          <input
            type="date"
            aria-label="Έως ημερομηνία"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className={inputClass}
          />
          <select
            aria-label="Κατεύθυνση"
            value={direction}
            onChange={(e) => setDirection(e.target.value as "all" | DocDirection)}
            className={inputClass}
          >
            <option value="all">Όλες οι κατευθύνσεις</option>
            <option value="outgoing">Εισροές ⟶ (Πωλήσεις / Εισπράξεις)</option>
            <option value="incoming">Εκροές ⟵ (Αγορές / Πληρωμές)</option>
          </select>
          <select
            aria-label="Περιβάλλον"
            value={environment}
            onChange={(e) => setEnvironment(e.target.value as "all" | DocEnvironment)}
            className={inputClass}
          >
            <option value="all">Όλα τα περιβάλλοντα</option>
            <option value="pos">POS (Ταμείο)</option>
            <option value="backoffice">Back Office</option>
          </select>
          <select
            aria-label="Τύπος παραστατικού"
            value={docType}
            onChange={(e) => setDocType(e.target.value as "all" | UnifiedDocType)}
            className={inputClass}
          >
            <option value="all">Όλοι οι τύποι</option>
            {(Object.keys(DOC_TYPE_LABEL) as UnifiedDocType[]).map((k) => (
              <option key={k} value={k}>
                {DOC_TYPE_LABEL[k]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={hideVoided}
              onChange={(e) => setHideVoided(e.target.checked)}
              className="size-4 rounded border-input"
            />
            Απόκρυψη ακυρωμένων
          </label>
          {hasActiveFilters && (
            <Btn variant="ghost" size="sm" onClick={resetFilters}>
              <X className="size-4" /> Καθαρισμός φίλτρων
            </Btn>
          )}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50 text-xs font-bold uppercase text-muted-foreground">
                <Th label="Ημ/νία" active={sortKey === "createdAt"} onClick={() => toggleSort("createdAt")} />
                <Th label="Αριθμός" active={sortKey === "docNumber"} onClick={() => toggleSort("docNumber")} />
                <Th label="Τύπος" active={sortKey === "docTypeLabel"} onClick={() => toggleSort("docTypeLabel")} />
                <Th label="Συναλλασσόμενος" active={sortKey === "party"} onClick={() => toggleSort("party")} />
                <th className="px-3 py-3">Πληρωμή</th>

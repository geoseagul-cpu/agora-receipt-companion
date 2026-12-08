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
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  formatDate,
  formatMoney,
  formatTime,
  normalizeText,
  parseAmountText,
  round2,
  supplierOptions,
} from "@/lib/pos/logic";
import { updatePos, usePos } from "@/lib/pos/store";
import type { Delivery, SupplyDoc } from "@/lib/pos/types";
import { cn } from "@/lib/utils";
import { Btn, Field, Modal, downloadCsv, inputClass } from "../../ui";
import { ConfirmSaveModal, SupplyDocEditModal } from "../SupplyDocEditModal";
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

/** How many rows are drawn at first; "Εμφάνιση περισσότερων" adds this many again. */
const PAGE_SIZE = 200;

const TYPE_BADGE: Record<UnifiedDocType, string> = {
  receipt_sale: "bg-emerald-100 text-emerald-800",
  receipt_void: "bg-rose-100 text-rose-800",
  receipt_waste: "bg-amber-100 text-amber-800",
  quick_receive: "bg-sky-100 text-sky-800",
  supply_invoice: "bg-blue-100 text-blue-800",
  supply_note: "bg-slate-200 text-slate-800",
  supply_credit: "bg-purple-100 text-purple-800",
  drawer_payment: "bg-orange-100 text-orange-800",
  drawer_collection: "bg-teal-100 text-teal-800",
  drawer_withdrawal: "bg-orange-100 text-orange-800",
  drawer_deposit: "bg-teal-100 text-teal-800",
};

export function DocumentsView() {
  const state = usePos();

  const allDocs = useMemo(() => normalizeAllDocs(state), [state]);

  // Filters
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [direction, setDirection] = useState<"all" | DocDirection>("all");
  const [environment, setEnvironment] = useState<"all" | DocEnvironment>("all");
  const [docType, setDocType] = useState<"all" | UnifiedDocType>("all");
  const [hideVoided, setHideVoided] = useState(false);

  // Sorting
  const [sortKey, setSortKey] = useState<SortKey>("createdAt");
  const [sortAsc, setSortAsc] = useState(false);

  // Paging
  const [limit, setLimit] = useState(PAGE_SIZE);

  // Modals
  const [selectedDoc, setSelectedDoc] = useState<UnifiedDoc | null>(null);
  const [editingDelivery, setEditingDelivery] = useState<Delivery | null>(null);
  const [editingSupplyDoc, setEditingSupplyDoc] = useState<SupplyDoc | null>(null);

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
  const visibleDocs = filteredDocs.slice(0, limit);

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
    setLimit(PAGE_SIZE);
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
      {/* Top KPI Summary */}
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

      {/* Filters & Exports Bar */}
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

      {/* Documents Table */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50 text-xs font-bold uppercase text-muted-foreground">
                <Th label="Ημ/νία" active={sortKey === "createdAt"} onClick={() => toggleSort("createdAt")} />
                <Th label="Αριθμός" active={sortKey === "docNumber"} onClick={() => toggleSort("docNumber")} />
                <Th label="Τύπος" active={sortKey === "docTypeLabel"} onClick={() => toggleSort("docTypeLabel")} />
                <th className="px-3 py-2.5 text-center">⇄</th>
                <Th label="Καθ. Αξία" align="right" active={sortKey === "net"} onClick={() => toggleSort("net")} />
                <Th label="Φ.Π.Α." align="right" active={sortKey === "vat"} onClick={() => toggleSort("vat")} />
                <Th label="Τελ. Αξία" align="right" active={sortKey === "total"} onClick={() => toggleSort("total")} />
                <th className="px-3 py-2.5">Τρόπος Πληρ.</th>
                <th className="px-3 py-2.5">Σχόλια</th>
                <Th label="Συναλλασσόμενος" active={sortKey === "party"} onClick={() => toggleSort("party")} />
                <th className="px-3 py-2.5">Περιβάλλον</th>
                <th className="px-3 py-2.5 text-right">
                  <span className="sr-only">Ενέργειες</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleDocs.length === 0 && (
                <tr>
                  <td colSpan={12} className="px-4 py-10 text-center text-muted-foreground">
                    {allDocs.length === 0
                      ? "Δεν υπάρχουν ακόμα παραστατικά."
                      : "Κανένα παραστατικό δεν ταιριάζει με τα φίλτρα."}
                  </td>
                </tr>
              )}
              {visibleDocs.map((d) => (
                <tr
                  key={d.id}
                  onClick={() => setSelectedDoc(d)}
                  className={cn(
                    "cursor-pointer border-b border-border/60 align-top hover:bg-accent/50",
                    d.isVoided && "text-muted-foreground",
                  )}
                >
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <div className="font-medium">{d.createdAt ? formatDate(d.createdAt) : "—"}</div>
                    <div className="text-xs text-muted-foreground">
                      {d.createdAt && d.createdAt.length > 10 ? formatTime(d.createdAt) : ""}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs">{d.docNumber}</td>
                  <td className="px-3 py-2.5">
                    <span
                      className={cn(
                        "inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold",
                        TYPE_BADGE[d.docType],
                      )}
                    >
                      {d.docTypeLabel}
                    </span>
                    {d.isVoided && d.docType !== "receipt_void" && (
                      <span className="ml-1 inline-block rounded-full bg-rose-100 px-2 py-1 text-xs font-semibold text-rose-800">
                        Ακυρώθηκε
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    {d.direction === "outgoing" ? (
                      <ArrowUpRight
                        className="mx-auto size-5 text-emerald-600"
                        aria-label="Εισροή"
                      />
                    ) : (
                      <ArrowDownLeft className="mx-auto size-5 text-rose-600" aria-label="Εκροή" />
                    )}
                  </td>
                  <td className={cn("whitespace-nowrap px-3 py-2.5 text-right", d.isVoided && "line-through")}>
                    {formatMoney(d.net)}
                  </td>
                  <td className={cn("whitespace-nowrap px-3 py-2.5 text-right", d.isVoided && "line-through")}>
                    {formatMoney(d.vat)}
                  </td>
                  <td
                    className={cn(
                      "whitespace-nowrap px-3 py-2.5 text-right font-bold",
                      d.isVoided && "line-through",
                    )}
                  >
                    {formatMoney(d.total)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">{d.paymentMethod}</td>
                  <td className="max-w-[220px] truncate px-3 py-2.5" title={d.notes}>
                    {d.notes}
                  </td>
                  <td className="px-3 py-2.5">{d.party || "—"}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <span
                      className={cn(
                        "inline-block rounded-full px-2.5 py-1 text-xs font-semibold",
                        d.environment === "pos"
                          ? "bg-slate-200 text-slate-800"
                          : "bg-indigo-100 text-indigo-800",
                      )}
                    >
                      {ENVIRONMENT_LABEL[d.environment]}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <div className="flex justify-end gap-1">
                      <Btn
                        variant="ghost"
                        size="icon"
                        aria-label="Προβολή"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDoc(d);
                        }}
                      >
                        <Eye className="size-5" />
                      </Btn>
                      {d.rawRef.kind === "delivery" && (
                        <Btn
                          variant="ghost"
                          size="icon"
                          aria-label="Διόρθωση Γρήγορης Παραλαβής"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (d.rawRef.kind === "delivery") setEditingDelivery(d.rawRef.item);
                          }}
                        >
                          <Pencil className="size-5" />
                        </Btn>
                      )}
                      {d.rawRef.kind === "supplyDoc" && !d.isVoided && (
                        <Btn
                          variant="ghost"
                          size="icon"
                          aria-label="Διόρθωση παραστατικού"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (d.rawRef.kind === "supplyDoc") setEditingSupplyDoc(d.rawRef.item);
                          }}
                        >
                          <Pencil className="size-5" />
                        </Btn>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-sm text-muted-foreground">
          <span>
            Εμφανίζονται {visibleDocs.length} από {filteredDocs.length} παραστατικά
          </span>
          {filteredDocs.length > visibleDocs.length && (
            <Btn variant="outline" size="sm" onClick={() => setLimit((n) => n + PAGE_SIZE)}>
              Εμφάνιση περισσότερων
            </Btn>
          )}
        </div>
      </div>

      <p className="px-1 text-xs text-muted-foreground">
        Οι εκροές δεν μετρούν δύο φορές μια πληρωμή: όταν μια Γρήγορη Παραλαβή ταιριάζει με
        τιμολόγιο των Προμηθειών (ίδιος προμηθευτής και αριθμός), φαίνεται μόνο το τιμολόγιο. Τα
        πιστωτικά προμηθευτών αφαιρούνται από τις εκροές και τα ακυρωμένα δεν αθροίζονται.
      </p>

      {selectedDoc && (
        <DocDetailModal
          doc={selectedDoc}
          onClose={() => setSelectedDoc(null)}
          onEditDelivery={(d) => {
            setSelectedDoc(null);
            setEditingDelivery(d);
          }}
          onEditSupplyDoc={(d) => {
            setSelectedDoc(null);
            setEditingSupplyDoc(d);
          }}
        />
      )}
      {editingDelivery && (
        <DeliveryEditModal delivery={editingDelivery} onClose={() => setEditingDelivery(null)} />
      )}
      {editingSupplyDoc && (
        <SupplyDocEditModal doc={editingSupplyDoc} onClose={() => setEditingSupplyDoc(null)} />
      )}
    </div>
  );
}

function Th({
  label,
  active,
  onClick,
  align = "left",
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  align?: "left" | "right";
}) {
  return (
    <th className={cn("px-3 py-2.5", align === "right" && "text-right")}>
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "inline-flex items-center gap-1 font-bold uppercase",
          active ? "text-foreground" : "hover:text-foreground",
        )}
      >
        {label}
        <ArrowUpDown className={cn("size-3.5", active ? "opacity-100" : "opacity-40")} />
      </button>
    </th>
  );
}

function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-xs font-semibold text-muted-foreground">{label}</p>
      <p className="mt-0.5 font-medium">{children}</p>
    </div>
  );
}

/** One document with its lines (when it has any), notes and amounts. */
function DocDetailModal({
  doc,
  onClose,
  onEditDelivery,
  onEditSupplyDoc,
}: {
  doc: UnifiedDoc;
  onClose: () => void;
  onEditDelivery: (d: Delivery) => void;
  onEditSupplyDoc: (d: SupplyDoc) => void;
}) {
  const state = usePos();
  const lines = doc.hasLines ? docLines(doc, state) : [];

  return (
    <Modal title={doc.docTypeLabel} onClose={onClose} wide>
      <div className="space-y-4">
        {doc.isVoided && (
          <p className="rounded-xl bg-rose-100 px-4 py-2 text-sm font-semibold text-rose-800">
            Το παραστατικό έχει ακυρωθεί και δεν μετρά στα σύνολα.
          </p>
        )}

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Info label="Αριθμός">{doc.docNumber}</Info>
          <Info label="Ημερομηνία">
            {doc.createdAt ? formatDate(doc.createdAt) : "—"}
            {doc.createdAt.length > 10 ? ` · ${formatTime(doc.createdAt)}` : ""}
          </Info>
          <Info label="Συναλλασσόμενος">{doc.party || "—"}</Info>
          <Info label="Χειριστής">{doc.operator || "—"}</Info>
          <Info label="Τρόπος πληρωμής">{doc.paymentMethod}</Info>
          <Info label="Περιβάλλον">{ENVIRONMENT_LABEL[doc.environment]}</Info>
        </div>

        {doc.notes && <Info label="Σχόλια">{doc.notes}</Info>}

        {lines.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/50 text-xs font-bold text-muted-foreground">
                  <th className="px-3 py-2">Προϊόν</th>
                  <th className="px-3 py-2 text-right">Ποσότητα</th>
                  <th className="px-3 py-2 text-right">Τιμή</th>
                  <th className="px-3 py-2 text-right">ΦΠΑ %</th>
                  <th className="px-3 py-2 text-right">Καθαρή</th>
                  <th className="px-3 py-2 text-right">ΦΠΑ</th>
                  <th className="px-3 py-2 text-right">Σύνολο</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={`${l.name}-${i}`} className="border-b border-border/60">
                    <td className="px-3 py-2">{l.name}</td>
                    <td className="px-3 py-2 text-right">{l.qty}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">{formatMoney(l.unit)}</td>
                    <td className="px-3 py-2 text-right">{l.vatRate}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">{formatMoney(l.net)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">{formatMoney(l.vat)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-semibold">
                      {formatMoney(l.gross)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="grid grid-cols-3 gap-3 rounded-xl bg-muted/50 p-4 text-center">
          <div>
            <p className="text-xs font-semibold text-muted-foreground">Καθαρή αξία</p>
            <p className="text-lg font-bold">{formatMoney(doc.net)}</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-muted-foreground">Φ.Π.Α.</p>
            <p className="text-lg font-bold">{formatMoney(doc.vat)}</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-muted-foreground">Τελική αξία</p>
            <p className="text-lg font-extrabold">{formatMoney(doc.total)}</p>
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          {doc.rawRef.kind === "delivery" && (
            <Btn
              variant="outline"
              onClick={() => {
                if (doc.rawRef.kind === "delivery") onEditDelivery(doc.rawRef.item);
              }}
            >
              <Pencil className="size-4" /> Διόρθωση
            </Btn>
          )}
          {doc.rawRef.kind === "supplyDoc" && !doc.isVoided && (
            <Btn
              variant="outline"
              onClick={() => {
                if (doc.rawRef.kind === "supplyDoc") onEditSupplyDoc(doc.rawRef.item);
              }}
            >
              <Pencil className="size-4" /> Διόρθωση
            </Btn>
          )}
          <Btn onClick={onClose}>Κλείσιμο</Btn>
        </div>
      </div>
    </Modal>
  );
}

/**
 * Corrects a Quick Receive written in a hurry at the till: supplier, invoice number,
 * amount and note. Its date, time and shift stay as they were. The amount cannot change
 * once the shift has closed, because the drawer count for that shift is already filed.
 * Saving asks for a confirmation first.
 */
function DeliveryEditModal({ delivery, onClose }: { delivery: Delivery; onClose: () => void }) {
  const state = usePos();
  const payment = state.movements.find((m) => m.id === `${delivery.id}-pay`);
  const amountLocked = !payment || payment.voidedAt !== undefined || payment.closedAt !== undefined;

  const [supplier, setSupplier] = useState(delivery.supplier);
  const [docNumber, setDocNumber] = useState(delivery.docNumber ?? "");
  const [amount, setAmount] = useState(String(delivery.paid).replace(".", ","));
  const [note, setNote] = useState(delivery.note ?? "");
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);

  const options = useMemo(() => supplierOptions(state), [state]);

  /** Checks what was typed; returns the clean values, or null after showing the problem. */
  const check = (): { name: string; paid: number } | null => {
    const name = supplier.trim();
    if (!name) {
      setError("Γράψτε τον προμηθευτή.");
      return null;
    }
    let paid = delivery.paid;
    if (!amountLocked) {
      const parsed = parseAmountText(amount);
      if (parsed === null || !(parsed > 0)) {
        setError("Γράψτε ένα έγκυρο ποσό, π.χ. 12,50.");
        return null;
      }
      paid = round2(parsed);
    }
    return { name, paid };
  };

  const askToSave = () => {
    if (check()) setConfirming(true);
  };

  const commit = () => {
    const checked = check();
    if (!checked) {
      setConfirming(false);
      return;
    }
    const { name, paid } = checked;
    const number = docNumber.trim();
    const comment = note.trim();
    const reason = ["Παραλαβή", number && `παρ. ${number}`, comment].filter(Boolean).join(" · ");

    updatePos((s) => {
      const payId = `${delivery.id}-pay`;
      return {
        ...s,
        deliveries: s.deliveries.map((d) => {
          if (d.id !== delivery.id) return d;
          const { docNumber: _number, note: _note, ...rest } = d;
          return {
            ...rest,
            supplier: name,
            paid,
            ...(number ? { docNumber: number } : {}),
            ...(comment ? { note: comment } : {}),
          };
        }),
        movements: s.movements.map((m) =>
          m.id === payId
            ? { ...m, party: name, note: reason, ...(amountLocked ? {} : { amount: paid }) }
            : m,
        ),
        parties: s.parties.some((p) => normalizeText(p) === normalizeText(name))
          ? s.parties
          : [...s.parties, name],
      };
    });
    toast.success("Η Γρήγορη Παραλαβή διορθώθηκε.");
    onClose();
  };

  return (
    <>
      <Modal title="Διόρθωση Γρήγορης Παραλαβής" onClose={onClose}>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Η ημερομηνία, η ώρα και η βάρδια ({formatDate(delivery.createdAt)}{" "}
            {formatTime(delivery.createdAt)}) δεν αλλάζουν.
          </p>

          <Field label="Προμηθευτής">
            <input
              type="text"
              list="accounting-suppliers"
              value={supplier}
              onChange={(e) => {
                setSupplier(e.target.value);
                setError("");
              }}
              className={inputClass}
            />
            <datalist id="accounting-suppliers">
              {options.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </Field>

          <Field label="Αριθμός τιμολογίου">
            <input
              type="text"
              value={docNumber}
              onChange={(e) => setDocNumber(e.target.value)}
              className={inputClass}
            />
          </Field>

          <Field label="Ποσό που πληρώθηκε (€)">
            <input
              type="text"
              inputMode="decimal"
              value={amount}
              disabled={amountLocked}
              onChange={(e) => {
                setAmount(e.target.value);
                setError("");
              }}
              className={cn(inputClass, amountLocked && "opacity-60")}
            />
          </Field>
          {amountLocked && (
            <p className="-mt-2 text-xs text-muted-foreground">
              {delivery.paid > 0
                ? "Το ποσό δεν αλλάζει, γιατί η βάρδια έχει κλείσει ή η πληρωμή έχει ακυρωθεί."
                : "Δεν έγινε πληρωμή από το ταμείο, άρα δεν υπάρχει ποσό να διορθωθεί."}
            </p>
          )}

          <Field label="Σχόλια">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className={inputClass}
            />
          </Field>

          {error && <p className="text-sm font-semibold text-destructive">{error}</p>}

          <div className="flex justify-end gap-2">
            <Btn variant="outline" onClick={onClose}>
              Άκυρο
            </Btn>
            <Btn onClick={askToSave}>Αποθήκευση αλλαγών</Btn>
          </div>
        </div>
      </Modal>

      {confirming && (
        <ConfirmSaveModal
          message="Είστε σίγουροι για την αποθήκευση των αλλαγών στη Γρήγορη Παραλαβή;"
          onConfirm={commit}
          onCancel={() => setConfirming(false)}
        />
      )}
    </>
  );
}

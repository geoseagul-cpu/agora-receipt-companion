import { ChevronRight, Download, FolderTree } from "lucide-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import {
  formatDate,
  formatMoney,
  formatSignedCount,
  formatTime,
  stockByCategory,
  stockMargin,
  stockReportToCsv,
  stockTakeList,
  stockTakeToCsv,
  stockTakeTotals,
} from "@/lib/pos/logic";
import { usePos } from "@/lib/pos/store";
import type { StockTake } from "@/lib/pos/types";
import { CategoriesModal } from "./CategoriesModal";
import { Btn, Modal, downloadCsv } from "./ui";

const VIEWS = [
  { id: "stock", label: "Απόθεμα καταστήματος" },
  { id: "takes", label: "Απογραφές" },
] as const;
type ViewId = (typeof VIEWS)[number]["id"];

const TH = "px-3 py-2.5 text-xs font-bold uppercase tracking-wide";
const TD = "px-3 py-3";
const NUM = "text-right tabular-nums";
const TABLE_BOX = "overflow-x-auto rounded-2xl border border-border bg-card";

export function StockTab() {
  const [view, setView] = useState<ViewId>("stock");
  return (
    <div className="space-y-3">
      <nav aria-label="Αποθήκη" className="flex gap-2">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            aria-current={view === v.id ? "page" : undefined}
            onClick={() => setView(v.id)}
            className={cn(
              "h-12 rounded-xl px-4 font-semibold transition",
              view === v.id
                ? "bg-primary text-primary-foreground"
                : "border border-border bg-card hover:bg-accent",
            )}
          >
            {v.label}
          </button>
        ))}
      </nav>
      {view === "stock" ? <StockView /> : <TakesView />}
    </div>
  );
}

function StockView() {
  const state = usePos();
  const report = useMemo(() => stockByCategory(state), [state]);
  const { rows, total } = report;
  const margin = stockMargin(total);
  const [managingCategories, setManagingCategories] = useState(false);

  const exportFile = () => {
    const now = new Date().toISOString();
    downloadCsv(`Apothema-${now.slice(0, 10)}.csv`, stockReportToCsv(report, now));
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-extrabold">Απόθεμα καταστήματος</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Btn variant="outline" size="lg" onClick={() => setManagingCategories(true)}>
            <FolderTree className="size-5" /> Διαχείριση Κατηγοριών
          </Btn>
          <Btn variant="outline" size="lg" onClick={exportFile} disabled={rows.length === 0}>
            <Download className="size-5" /> Εξαγωγή σε Excel
          </Btn>
        </div>
      </div>

      <div className={TABLE_BOX}>
        <table className="w-full">
          <thead className="bg-panel text-panel-foreground">
            <tr>
              <th scope="col" className={cn(TH, "text-left")}>
                Κατηγορία
              </th>
              <th scope="col" className={cn(TH, "text-right")}>
                Στοκ (τεμάχια)
              </th>
              <th scope="col" className={cn(TH, "text-right")}>
                Αξία αγοράς
              </th>
              <th scope="col" className={cn(TH, "text-right")}>
                Αξία λιανικής
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => (
              <tr key={r.name}>
                <th scope="row" className={cn(TD, "text-left font-semibold")}>
                  {r.name}
                </th>
                <td className={cn(TD, NUM, "font-semibold")}>{r.units}</td>
                <td className={cn(TD, NUM, "text-muted-foreground")}>{formatMoney(r.cost)}</td>
                <td className={cn(TD, NUM, "font-bold")}>{formatMoney(r.retail)}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={4} className="p-8 text-center text-muted-foreground">
                  Δεν υπάρχουν προϊόντα ακόμη.
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot className="border-t-2 border-border bg-muted font-extrabold">
              <tr>
                <th scope="row" className={cn(TD, "text-left")}>
                  Σύνολο
                </th>
                <td className={cn(TD, NUM)}>{total.units}</td>
                <td className={cn(TD, NUM)}>{formatMoney(total.cost)}</td>
                <td className={cn(TD, NUM)}>{formatMoney(total.retail)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <section
        aria-label="Σύνοψη καταστήματος"
        className="grid gap-3 rounded-2xl border border-panel-border bg-panel p-4 text-panel-foreground sm:grid-cols-3"
      >
        <Figure label="Συνολικό κεφάλαιο αγοράς" value={formatMoney(total.cost)} />
        <Figure label="Συνολική αξία λιανικής" value={formatMoney(total.retail)} />
        <Figure
          label="Αναμενόμενο μικτό κέρδος"
          value={formatMoney(margin.profit)}
          note={`${margin.percent.toLocaleString("el-GR")}% της λιανικής`}
          strong
        />
      </section>
      <p className="text-sm text-muted-foreground">
        Τα προϊόντα με αρνητικό στοκ μετράνε ως μηδέν. Η αξία λιανικής είναι με ΦΠΑ.
      </p>
      {managingCategories && <CategoriesModal onClose={() => setManagingCategories(false)} />}
    </>
  );
}

function Figure({
  label,
  value,
  note,
  strong = false,
}: {
  label: string;
  value: string;
  note?: string;
  strong?: boolean;
}) {
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-wide text-panel-muted">{label}</p>
      <p className={cn("text-2xl font-extrabold tabular-nums", strong && "text-primary")}>
        {value}
      </p>
      {note && <p className="text-sm text-panel-muted">{note}</p>}
    </div>
  );
}

const takeMoment = (t: StockTake) => `${formatDate(t.finishedAt)} · ${formatTime(t.finishedAt)}`;

function TakesView() {
  const state = usePos();
  const takes = stockTakeList(state);
  const [viewId, setViewId] = useState<string | null>(null);
  const viewed = takes.find((t) => t.id === viewId);

  return (
    <>
      <h1 className="text-xl font-extrabold">Απογραφές</h1>
      <div className={TABLE_BOX}>
        <table className="w-full">
          <thead className="bg-panel text-panel-foreground">
            <tr>
              <th scope="col" className={cn(TH, "text-left")}>
                Ημερομηνία &amp; ώρα
              </th>
              <th scope="col" className={cn(TH, "text-left")}>
                Χειριστής
              </th>
              <th scope="col" className={cn(TH, "text-right")}>
                Είδη
              </th>
              <th scope="col" className={cn(TH, "text-right")}>
                Τεμάχια
              </th>
              <th scope="col" className={cn(TH, "text-left")}>
                Σταθμός
              </th>
              <th scope="col" className={TH}>
                <span className="sr-only">Άνοιγμα</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {takes.map((t) => {
              const totals = stockTakeTotals(t);
              return (
                <tr
                  key={t.id}
                  onClick={() => setViewId(t.id)}
                  className="cursor-pointer hover:bg-accent"
                >
                  <th scope="row" className={cn(TD, "text-left font-semibold")}>
                    {takeMoment(t)}
                  </th>
                  <td className={TD}>{t.operator ?? "—"}</td>
                  <td className={cn(TD, NUM, "font-semibold")}>{totals.items}</td>
                  <td className={cn(TD, NUM, "font-semibold")}>{totals.pieces}</td>
                  <td className={cn(TD, "text-muted-foreground")}>Ταμείο</td>
                  <td className={cn(TD, "text-right")}>
                    <button
                      type="button"
                      aria-label={`Απογραφή ${takeMoment(t)}`}
                      className="inline-flex size-10 items-center justify-center rounded-lg"
                    >
                      <ChevronRight className="size-5 text-muted-foreground" />
                    </button>
                  </td>
                </tr>
              );
            })}
            {takes.length === 0 && (
              <tr>
                <td colSpan={6} className="p-8 text-center text-muted-foreground">
                  Δεν έχει γίνει ακόμη καμία απογραφή. Ξεκινήστε μία από το μενού του ταμείου.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {viewed && <TakeModal take={viewed} onClose={() => setViewId(null)} />}
    </>
  );
}

function TakeModal({ take, onClose }: { take: StockTake; onClose: () => void }) {
  const { products } = usePos();
  const barcode = useMemo(() => new Map(products.map((p) => [p.id, p.barcode])), [products]);
  const totals = stockTakeTotals(take);

  return (
    <Modal title={`Απογραφή ${takeMoment(take)}`} onClose={onClose} wide>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {take.operator ? `${take.operator} · ` : ""}
          {totals.items} είδη · {totals.pieces} τεμάχια
        </p>
        <Btn
          variant="outline"
          onClick={() =>
            downloadCsv(
              `Apografi-${take.finishedAt.slice(0, 10)}.csv`,
              stockTakeToCsv(take, products),
            )
          }
        >
          <Download className="size-5" /> Εξαγωγή απογραφής σε Excel
        </Btn>
      </div>
      <div className={TABLE_BOX}>
        <table className="w-full">
          <thead className="bg-panel text-panel-foreground">
            <tr>
              <th scope="col" className={cn(TH, "text-left")}>
                Προϊόν
              </th>
              <th scope="col" className={cn(TH, "text-right")}>
                Προηγ. στοκ
              </th>
              <th scope="col" className={cn(TH, "text-right")}>
                Καταμέτρηση
              </th>
              <th scope="col" className={cn(TH, "text-right")}>
                Διαφορά
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {take.lines.map((l) => {
              const diff = l.after - l.before;
              return (
                <tr key={l.productId}>
                  <th scope="row" className={cn(TD, "text-left font-normal")}>
                    <span className="block font-semibold">{l.name}</span>
                    <span className="block text-sm text-muted-foreground">
                      {barcode.get(l.productId) || "Χωρίς barcode"}
                    </span>
                  </th>
                  <td className={cn(TD, NUM, "text-muted-foreground")}>{l.before}</td>
                  <td className={cn(TD, NUM, "font-semibold")}>{l.after}</td>
                  <td
                    className={cn(
                      TD,
                      NUM,
                      "font-bold",
                      diff < 0 && "text-destructive",
                      diff === 0 && "text-muted-foreground",
                    )}
                  >
                    {formatSignedCount(diff)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}

import { FileDown, Printer } from "lucide-react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  SHOP_NAME,
  formatDate,
  formatMoney,
  formatSigned,
  formatTime,
  zReportToCsv,
} from "@/lib/pos/logic";
import type { Receipt, ZReport } from "@/lib/pos/types";
import { Btn, Modal } from "./ui";

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <p className={strong ? "flex justify-between gap-3 font-bold" : "flex justify-between gap-3"}>
      <span>{label}</span>
      <span className="shrink-0 tabular-nums">{value}</span>
    </p>
  );
}

const Rule = () => <hr className="my-2 border-t border-dashed border-paper-ink" />;

/** The shift report as an 80mm till slip. */
export function ZSlip({ report }: { report: ZReport }) {
  return (
    <div
      data-testid="z-slip"
      className="mx-auto w-[80mm] max-w-full bg-paper px-[4mm] py-[5mm] font-mono text-[13px] leading-snug text-paper-ink"
    >
      <p className="text-center text-base font-bold">{SHOP_NAME}</p>
      <p className="text-center">ΑΝΑΦΟΡΑ ΚΛΕΙΣΙΜΑΤΟΣ ΒΑΡΔΙΑΣ</p>
      <Rule />
      <Row label="Βάρδια #" value={String(report.shift)} />
      {report.operator && <Row label="Χειριστής" value={report.operator} />}
      {report.openedAt && (
        <Row
          label="Έναρξη"
          value={`${formatDate(report.openedAt)} ${formatTime(report.openedAt)}`}
        />
      )}
      <Row
        label="Κλείσιμο"
        value={`${formatDate(report.closedAt)} ${formatTime(report.closedAt)}`}
      />
      <Rule />
      <p className="font-bold">ΤΖΙΡΟΣ</p>
      <Row label="Σύνολο πωλήσεων" value={formatMoney(report.total)} strong />
      <Row label="Αποδείξεις" value={String(report.count)} />
      <Rule />
      <p className="font-bold">ΑΝΑΛΥΣΗ ΕΙΣΠΡΑΞΕΩΝ</p>
      <Row label="Μετρητά" value={formatMoney(report.cash)} />
      <Row label="Κάρτα (POS)" value={formatMoney(report.card)} />
      {report.credit !== 0 && <Row label="Πίστωση" value={formatMoney(report.credit)} />}
      <Rule />
      <p className="font-bold">ΜΕΤΡΗΤΑ ΣΥΡΤΑΡΙΟΥ</p>
      <Row label="Αρχική μαγιά" value={formatMoney(report.float ?? 0)} />
      <Row label="Πωλήσεις μετρητών" value={formatMoney(report.cash)} />
      <Row label="Πληρωμές" value={formatMoney(-report.payments)} />
      <Row label="Εισπράξεις" value={formatMoney(report.collections)} />
      <Row label="Αναλήψεις" value={formatMoney(-report.withdrawals)} />
      <Row label="Καταθέσεις" value={formatMoney(report.deposits)} />
      <Row label="Αναμενόμενα μετρητά" value={formatMoney(report.expectedCash)} strong />
      {report.counted !== undefined && (
        <Row label="Καταμετρημένα" value={formatMoney(report.counted)} strong />
      )}
      {report.variance !== undefined && (
        <Row label="ΔΙΑΦΟΡΑ" value={formatSigned(report.variance)} strong />
      )}
      <Rule />
      <p className="font-bold">ΛΟΙΠΕΣ ΚΙΝΗΣΕΙΣ</p>
      <Row label="Αποδείξεις καταστροφής" value={String(report.waste)} />
      <Row label="Αξία καταστροφής" value={formatMoney(report.wasteValue)} />
      <Rule />
      <p className="text-center">* * *</p>
    </div>
  );
}

function downloadCsv(report: ZReport, receipts: Receipt[]) {
  const blob = new Blob([zReportToCsv(report, receipts)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Vardia-${String(report.number).padStart(4, "0")}-${report.closedAt.slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** The slip with its print and export buttons; `children` go under them. */
export function ZReportModal({
  title,
  report,
  receipts,
  onClose,
  children,
}: {
  title: string;
  report: ZReport;
  receipts: Receipt[];
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <div className="rounded-xl bg-muted p-3">
        <div className="shadow-soft">
          <ZSlip report={report} />
        </div>
      </div>
      <div className="mt-4 grid gap-2">
        <Btn variant="primary" size="lg" onClick={() => window.print()}>
          <Printer className="size-5" /> Εκτύπωση / Αποθήκευση σε PDF
        </Btn>
        <Btn variant="outline" size="lg" onClick={() => downloadCsv(report, receipts)}>
          <FileDown className="size-5" /> Εξαγωγή CSV
        </Btn>
        {children}
      </div>
      {createPortal(
        <div className="print-slip">
          <ZSlip report={report} />
        </div>,
        document.body,
      )}
    </Modal>
  );
}

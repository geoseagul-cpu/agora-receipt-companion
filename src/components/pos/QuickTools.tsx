import React, { useRef } from 'react';
import { ScanLine, Upload, Download, FileSpreadsheet, AlertCircle, CheckCircle2 } from 'lucide-react';
import { parseScannerJson, ScannerExportData } from '../utils/scannerUtils';

interface QuickToolsProps {
  onOpenMobileScanner: () => void;
  onImportScannerData: (data: ScannerExportData) => void;
  onExportInventoryTemplate?: () => void;
  statusMessage?: { type: 'success' | 'error'; text: string } | null;
}

export const QuickTools: React.FC<QuickToolsProps> = ({
  onOpenMobileScanner,
  onImportScannerData,
  onExportInventoryTemplate,
  statusMessage,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const rawText = e.target?.result as string;
        const parsed = parseScannerJson(rawText);
        if (parsed) {
          onImportScannerData(parsed);
        }
      } catch (err) {
        console.error('Σφάλμα ανάγνωσης αρχείου Scanner JSON:', err);
      } finally {
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 mb-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold text-slate-800">
            Γρήγορα Εργαλεία Αποθήκης & Scanner
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Σαρώστε barcodes από κινητό ή εισάγετε έτοιμο αρχείο JSON απογραφής / παραλαβής.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenMobileScanner}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 transition-colors shadow-sm"
          >
            <ScanLine className="w-4 h-4" />
            <span>Mobile Scanner</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-100 text-slate-700 text-sm font-medium hover:bg-slate-200 transition-colors border border-slate-300"
          >
            <Upload className="w-4 h-4" />
            <span>Εισαγωγή JSON</span>
          </button>

          {onExportInventoryTemplate && (
            <button
              type="button"
              onClick={onExportInventoryTemplate}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-50 text-emerald-700 text-sm font-medium hover:bg-emerald-100 transition-colors border border-emerald-200"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Πρότυπο Απογραφής</span>
            </button>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileUpload}
            className="hidden"
          />
        </div>
      </div>

      {statusMessage && (
        <div
          className={`mt-3 flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              : 'bg-rose-50 text-rose-700 border border-rose-200'
          }`}
        >
          {statusMessage.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}
    </div>
  );
};

export default QuickTools;

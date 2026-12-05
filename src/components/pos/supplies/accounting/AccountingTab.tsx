import React, { useState } from "react";
import { DocumentsView } from "./DocumentsView";
import { ProvidersView } from "./ProvidersView";

type AccountingSubTab = "documents" | "providers";

export function AccountingTab() {
  const [activeTab, setActiveTab] = useState<AccountingSubTab>("documents");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="inline-flex rounded-xl border border-border bg-muted/50 p-1">
          <button
            type="button"
            onClick={() => setActiveTab("documents")}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition-all ${
              activeTab === "documents"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Όλα τα παραστατικά
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("providers")}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition-all ${
              activeTab === "providers"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Λογαριασμοί / Πάροχοι
          </button>
        </div>
      </div>

      <div>
        {activeTab === "documents" ? <DocumentsView /> : <ProvidersView />}
      </div>
    </div>
  );
}

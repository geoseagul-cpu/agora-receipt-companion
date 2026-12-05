import React, { useState } from "react";
import { SalesStatsView } from "./SalesStatsView";
import { PurchasesStatsView } from "./PurchasesStatsView";
import { FinancialsStatsView } from "./FinancialsStatsView";
import { DayTab } from "../DayTab";

type StatsSubTab = "sales" | "purchases" | "financials" | "staff" | "activity";

const STATS_TABS: { id: StatsSubTab; label: string }[] = [
  { id: "sales", label: "Πωλήσεων" },
  { id: "purchases", label: "Αγορών" },
  { id: "financials", label: "Οικονομικά" },
  { id: "staff", label: "Προσωπικού" },
  { id: "activity", label: "Δραστηριότητες" },
];

export function StatsTab() {
  const [activeTab, setActiveTab] = useState<StatsSubTab>("sales");

  return (
    <div className="flex flex-col gap-4">
      {/* Top Sub-Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="inline-flex flex-wrap rounded-xl border border-border bg-muted/50 p-1">
          {STATS_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-lg px-4 py-2 text-sm font-semibold transition-all ${
                  active
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Sub-View */}
      <div>
        {activeTab === "sales" && <SalesStatsView />}
        {activeTab === "purchases" && <PurchasesStatsView />}
        {activeTab === "financials" && <FinancialsStatsView />}
        {activeTab === "staff" && <DayTab />}
        {activeTab === "activity" && (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card p-12 text-center">
            <h3 className="text-base font-bold text-foreground">
              Ιστορικό Δραστηριοτήτων (Audit Log)
            </h3>
            <p className="mt-1 max-w-md text-xs text-muted-foreground">
              Η ενότητα καταγραφής κινήσεων χρηστών και δραστηριοτήτων θα ενεργοποιηθεί στο
              Μέρος 3.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

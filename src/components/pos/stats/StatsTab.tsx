import React, { useState } from "react";
import { SalesStatsView } from "./SalesStatsView";
import { PurchasesStatsView } from "./PurchasesStatsView";
import { FinancialsStatsView } from "./FinancialsStatsView";
import { StaffStatsView } from "./StaffStatsView";
import { ActivityStatsView } from "./ActivityStatsView";

type StatsSubTab = "sales" | "purchases" | "financials" | "staff" | "activity";

const TABS: { id: StatsSubTab; label: string }[] = [
  { id: "sales", label: "Πωλήσεων" },
  { id: "purchases", label: "Αγορών" },
  { id: "financials", label: "Οικονομικά" },
  { id: "staff", label: "Προσωπικού" },
  { id: "activity", label: "Δραστηριότητες" },
];

export function StatsTab() {
  const [activeTab, setActiveTab] = useState<StatsSubTab>("sales");
  const [shiftIdFilter, setShiftIdFilter] = useState<string | null>(null);

  const handleOpenShiftSales = (shiftId: string) => {
    setShiftIdFilter(shiftId);
    setActiveTab("sales");
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Top Sub-Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="inline-flex flex-wrap rounded-xl border border-border bg-muted/50 p-1">
          {TABS.map((tab) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id !== "sales") {
                    setShiftIdFilter(null);
                  }
                  setActiveTab(tab.id);
                }}
                className={`rounded-lg px-4 py-2 text-sm font-semibold transition-all ${
                  isSelected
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
        {activeTab === "sales" && (
          <SalesStatsView
            shiftIdFilter={shiftIdFilter}
            onClearShiftFilter={() => setShiftIdFilter(null)}
          />
        )}
        {activeTab === "purchases" && <PurchasesStatsView />}
        {activeTab === "financials" && <FinancialsStatsView />}
        {activeTab === "staff" && (
          <StaffStatsView onShowShiftSales={handleOpenShiftSales} />
        )}
        {activeTab === "activity" && <ActivityStatsView />}
      </div>
    </div>
  );
}

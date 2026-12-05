import { useState } from "react";
import { Btn } from "../ui";
import { DayTab } from "../DayTab";
import { SalesStatsView } from "./SalesStatsView";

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

  return (
    <div className="flex flex-col gap-4">
      {/* Top Sub-Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-muted/50 p-1">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <Btn
                size="sm"
                variant="ghost"
                disabled={tab.id !== "sales" && tab.id !== "staff"}
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-lg px-4 py-2 text-sm font-semibold transition-all ${
                  isActive
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab.label}
              </Btn>
            );
          })}
        </div>
      </div>

      {/* Active Sub-View */}
      <div>
        {activeTab === "sales" && <SalesStatsView />}

        {activeTab === "staff" && <DayTab />}
      </div>
    </div>
  );
}

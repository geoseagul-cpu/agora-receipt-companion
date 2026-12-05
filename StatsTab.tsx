import React, { useState } from "react";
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
              <button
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
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Sub-View */}
      <div>
        {activeTab === "sales" && <SalesStatsView />}

        {activeTab === "purchases" && (
          <div className="rounded-xl border border-border bg-card p-8 text-center shadow-xs">
            <h3 className="text-base font-bold text-foreground">Στατιστικά Αγορών</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Η ενότητα δαπανών ανά προμηθευτή και μελλοντικών παραγγελιών θα προστεθεί στο Μέρος 2.
            </p>
          </div>
        )}

        {activeTab === "financials" && (
          <div className="rounded-xl border border-border bg-card p-8 text-center shadow-xs">
            <h3 className="text-base font-bold text-foreground">Οικονομικά Στατιστικά</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Η ανάλυση κινήσεων και το ισοζύγιο εισροών/εκροών θα προστεθούν στο Μέρος 2.
            </p>
          </div>
        )}

        {activeTab === "staff" && <DayTab />}

        {activeTab === "activity" && (
          <div className="rounded-xl border border-border bg-card p-8 text-center shadow-xs">
            <h3 className="text-base font-bold text-foreground">Δραστηριότητες & Ιστορικό</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Το αρχείο καταγραφής ενεργειών (audit log) θα προστεθεί στο Μέρος 3.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { IndicatorKey, SandboxParameters } from "@/lib/economics/sandbox/types";

const briefs = {
  inflation: {
    title: "Inflation Crisis",
    objective: "Bring inflation toward 2% while limiting output and employment losses.",
    parameters: { interestRate: 6, moneySupplyGrowth: 6, governmentSpending: 112 },
    priorities: { inflationRate: "Price stability", unemploymentRate: "Employment", gdpIndex: "Output" },
  },
  carbon: {
    title: "Carbon Transition",
    objective: "Reduce emissions while protecting households and the public budget.",
    parameters: { carbonTax: 40, greenSubsidy: 12, governmentSpending: 104 },
    priorities: { carbonEmissions: "Emissions", consumerWelfare: "Consumer welfare", fiscalBalance: "Fiscal balance" },
  },
  climate: {
    title: "Climate Cooperation",
    objective: "Examine the domestic trade-offs of a shared climate effort.",
    parameters: { carbonTax: 30, greenSubsidy: 20, governmentSpending: 105, subsidyRate: 7 },
    priorities: { carbonEmissions: "Emissions", consumerWelfare: "Consumer welfare", firmProfit: "Firm profit" },
  },
} satisfies Record<string, {
  title: string;
  objective: string;
  parameters: Partial<SandboxParameters>;
  priorities: Partial<Record<IndicatorKey, string>>;
}>;

export type SandboxPrediction = { objective: string; indicator: IndicatorKey; text: string };

export function PersonalPolicyLab({ onApply, onPredict, prediction }: {
  onApply: (name: string, parameters: Partial<SandboxParameters>, overlay: boolean) => void;
  onPredict: (prediction: SandboxPrediction) => void;
  prediction: SandboxPrediction | null;
}) {
  const [focus, setFocus] = useState<keyof typeof briefs>("inflation");
  const [priority, setPriority] = useState<IndicatorKey>("inflationRate");
  const [draft, setDraft] = useState("");
  const brief = briefs[focus];

  function selectBrief(next: keyof typeof briefs) {
    setFocus(next);
    setPriority(Object.keys(briefs[next].priorities)[0] as IndicatorKey);
    setDraft("");
  }

  return (
    <section className="mx-auto max-w-[1600px] px-4 pt-5 sm:px-6" aria-labelledby="sandbox-brief-title">
      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-5">
        <h2 id="sandbox-brief-title" className="text-xl font-bold">Policy briefs</h2>
        <div className="mt-4 grid gap-2 sm:grid-cols-3" role="group" aria-label="Choose a policy brief">
          {Object.entries(briefs).map(([key, item]) => (
            <button key={key} type="button" aria-pressed={focus === key} onClick={() => selectBrief(key as keyof typeof briefs)}
              className="rounded-lg border border-[var(--line)] p-3 text-left aria-pressed:border-[var(--accent)] aria-pressed:bg-[var(--accent-soft)]">
              <span className="block text-sm font-bold">{item.title}</span>
              <span className="mt-1 block text-xs leading-5 text-[var(--ink-muted)]">{item.objective}</span>
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => onApply(brief.title, brief.parameters, false)}>Start brief from defaults</Button>
          <Button variant="ghost" size="sm" onClick={() => onApply(brief.title, brief.parameters, true)}>Apply settings to B</Button>
        </div>
        <div className="mt-4 grid items-end gap-3 border-t border-[var(--line)] pt-4 sm:grid-cols-[minmax(9rem,1fr)_3fr_auto]">
          <label className="text-xs font-bold">
            Priority indicator
            <select value={priority} onChange={(event) => setPriority(event.target.value as IndicatorKey)}
              className="mt-2 h-10 w-full rounded-lg border border-[var(--line)] bg-[var(--canvas)] px-2 text-sm">
              {Object.entries(brief.priorities).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label className="text-xs font-bold">
            Prediction relative to A
            <input value={draft} maxLength={220} onChange={(event) => setDraft(event.target.value)} placeholder="What will change, by how much, and why?"
              className="mt-2 h-10 w-full rounded-lg border border-[var(--line)] bg-[var(--canvas)] px-3 text-sm font-normal" />
          </label>
          <Button size="sm" disabled={!draft.trim()} onClick={() => onPredict({ objective: brief.title, indicator: priority, text: draft.trim() })}>
            {prediction ? "Replace prediction and A" : "Lock prediction and A"}
          </Button>
        </div>
        <p className="mt-2 text-xs text-[var(--ink-muted)]">Locking a prediction makes the current settings your fixed reference. Edit B to test it.</p>
      </div>
    </section>
  );
}

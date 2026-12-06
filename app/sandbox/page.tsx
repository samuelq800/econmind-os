"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CheckCircle2, CloudUpload, FlaskConical, LoaderCircle, RotateCcw, TriangleAlert } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { FavoriteModelButton } from "@/components/models/favorite-model-button";
import { ParameterControl } from "@/components/models/parameter-control";
import { PolicyTransmissionMap } from "@/components/models/policy-transmission-map";
import { ExpandableAnalysisPanel } from "@/components/models/expandable-analysis-panel";
import { ModelIntroduction } from "@/components/models/model-introduction";
import { MechanismChain } from "@/components/models/mechanism-chain";
import { PersonalPolicyLab, type SandboxPrediction } from "@/components/sandbox/personal-policy-lab";
import { Button } from "@/components/ui/button";
import { BASELINE_PARAMETERS, POLICY_DEFINITIONS, SANDBOX_FORMULA_VERSION } from "@/lib/economics/sandbox/defaults";
import { interpretSandbox, sandboxImpact } from "@/lib/economics/sandbox/interpretation";
import { SANDBOX_PRESETS } from "@/lib/economics/sandbox/presets";
import { sanitizeParameters, simulateSandbox } from "@/lib/economics/sandbox/simulation";
import type { IndicatorKey, PolicyCategory, SandboxParameters, SandboxResult } from "@/lib/economics/sandbox/types";
import type { ModelParameter } from "@/lib/economics/types";
import { usePersistentState } from "@/lib/hooks/use-persistent-state";
import { useParameterChange } from "@/lib/hooks/use-recent-parameter";
import { parameterLabel } from "@/lib/models/change-tracking";
import { getModelRun, saveModelRun } from "@/lib/supabase/data";

const categories: PolicyCategory[] = ["Fiscal Policy", "Monetary Policy", "Market Regulation", "Environmental Policy", "Trade Policy"];
const indicatorLabels: Record<IndicatorKey, string> = {
  gdpIndex: "GDP index",
  inflationRate: "Inflation Rate",
  unemploymentRate: "Unemployment Rate",
  governmentRevenue: "Public receipts",
  governmentExpenditure: "Public expenditure",
  fiscalBalance: "Fiscal balance",
  consumerWelfare: "Consumer Welfare",
  firmProfit: "Firm Profit",
  carbonEmissions: "Carbon Emissions",
  marketOutput: "Market Output",
};
const percentIndicators = new Set<IndicatorKey>(["inflationRate", "unemploymentRate"]);
const format = (value: number) => new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(value);
const indicatorKeys = Object.keys(indicatorLabels) as IndicatorKey[];
const defaultReference = { name: "Standard baseline", parameters: BASELINE_PARAMETERS };
type SandboxReference = typeof defaultReference;

function indicatorValue(key: IndicatorKey, value: number) {
  return percentIndicators.has(key) ? `${format(value)}%` : format(value);
}

function indicatorDelta(key: IndicatorKey, value: number) {
  return `${signed(value)} ${percentIndicators.has(key) ? "pp" : "pts"}`;
}

export default function SandboxPage() {
  const { user, openAuth } = useAuth();
  const [draft, setDraft] = usePersistentState<SandboxParameters>("econmind:sandbox:draft", BASELINE_PARAMETERS);
  const [reference, setReference] = usePersistentState<SandboxReference>("econmind:sandbox:reference", defaultReference);
  const [prediction, setPrediction] = usePersistentState<SandboxPrediction | null>("econmind:sandbox:prediction", null);
  const [selectedIndicator, setSelectedIndicator] = useState<IndicatorKey>("inflationRate");
  const [legacyResults, setLegacyResults] = useState<Record<string, unknown> | null>(null);
  const [scenarioName, setScenarioName] = useState("");
  const [activePreset, setActivePreset] = useState("custom");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const result = useMemo(() => simulateSandbox(draft), [draft]);
  const a = useMemo(() => simulateSandbox(reference.parameters), [reference]);
  const changes = POLICY_DEFINITIONS.filter(({ key }) => a.parameters[key] !== result.parameters[key]);
  const impactData = sandboxImpact(result, selectedIndicator, a);
  const interpretation = useMemo(() => interpretSandbox(result), [result]);
  const latestChange = useParameterChange(draft, "sandbox");
  const mechanism = latestChange
    ? [{ stage: "Latest policy change", text: `${parameterLabel("sandbox", latestChange.parameterKey)} ${latestChange.direction} from ${String(latestChange.previousValue)} to ${String(latestChange.currentValue)}.` }, { stage: "Contribution ledger", text: `The local Sandbox recalculates ${latestChange.affectedEquations.join(", ")}.` }, { stage: "Transmission", text: `${latestChange.affectedCurves.join(", ") || "The relevant policy channel"} updates before direct and interaction effects are combined.` }, { stage: "Indicators", text: `Affected outputs include ${latestChange.affectedOutputs.join(", ")}.` }, { stage: "Reconciliation", text: "Direct effects, interaction effects, and any safety-bound adjustment reconcile to the displayed indicators." }, { stage: "Interpretation", text: "The indicators are standardised teaching values, not an empirical forecast." }]
    : [{ stage: "Baseline", text: "The Sandbox starts from its declared baseline indicator set." }, { stage: "Contribution ledger", text: "Policy controls add deterministic direct and interaction contributions." }, { stage: "Indicators", text: "Each indicator remains in its own declared scale." }, { stage: "Reconciliation", text: "The displayed calculation table reconciles all contributions." }, { stage: "Interpretation", text: "This is a stylised educational system, not a forecast." }];

  useEffect(() => {
    if (!user) return;
    const runId = new URLSearchParams(window.location.search).get("run");
    if (!runId) return;
    let active = true;
    void getModelRun(user.id, runId)
      .then((run) => {
        if (!active || !run || run.model_key !== "sandbox") return;
        const parameters = sanitizeParameters(run.parameters as Partial<SandboxParameters>);
        setDraft(parameters);
        setScenarioName(run.name);
        const savedReference = run.metadata.reference as Partial<SandboxReference> | undefined;
        setReference(savedReference?.parameters && typeof savedReference.name === "string"
          ? { name: savedReference.name, parameters: sanitizeParameters(savedReference.parameters) }
          : defaultReference);
        const savedPrediction = run.metadata.prediction as Partial<SandboxPrediction> | undefined;
        setPrediction(savedPrediction?.indicator && indicatorKeys.includes(savedPrediction.indicator)
          && typeof savedPrediction.text === "string" && typeof savedPrediction.objective === "string"
          ? { indicator: savedPrediction.indicator, text: savedPrediction.text, objective: savedPrediction.objective }
          : null);
        setLegacyResults(run.metadata.formula_version === SANDBOX_FORMULA_VERSION ? null : run.results);
        setMessage(`Loaded “${run.name}”.`);
      })
      .catch((caught) => { if (active) setError(caught instanceof Error ? caught.message : "Could not load the scenario."); });
    return () => { active = false; };
  }, [user, setDraft, setPrediction, setReference]);

  const radarData = [
    ["Output", a.radar.growth, result.radar.growth],
    ["Employment", a.radar.employment, result.radar.employment],
    ["Price stability", a.radar.priceStability, result.radar.priceStability],
    ["Consumer welfare", a.radar.consumerWelfare, result.radar.consumerWelfare],
    ["Firm profit", a.radar.firmProfit, result.radar.firmProfit],
    ["Environment", a.radar.environmentalPerformance, result.radar.environmentalPerformance],
  ].map(([dimension, baseline, current]) => ({ dimension, baseline, current }));

  function setBaseline(name: string, parameters: SandboxParameters) {
    setReference({ name, parameters });
    setPrediction(null);
  }

  function loadBrief(name: string, parameters: Partial<SandboxParameters>, overlay: boolean) {
    const next = sanitizeParameters({ ...(overlay ? result.parameters : BASELINE_PARAMETERS), ...parameters });
    setDraft(next);
    setActivePreset("custom");
    if (!overlay) setBaseline(name, next);
    setMessage(overlay ? `${name} settings applied to B.` : `${name} is now the starting point for A and B.`);
  }

  function update(key: keyof SandboxParameters, value: number) {
    setDraft((current) => sanitizeParameters({ ...current, [key]: value }));
    setActivePreset("custom");
    setMessage("");
  }

  function loadPreset(id: string) {
    const preset = SANDBOX_PRESETS.find((item) => item.id === id);
    if (!preset) return;
    setDraft({ ...preset.parameters });
    setActivePreset(id);
    setMessage(`${preset.name} loaded. Results updated live.`);
  }

  async function saveScenario() {
    if (!user) {
      openAuth("sign-in");
      return;
    }
    if (!scenarioName.trim()) {
      setError("Give the scenario a name before saving.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await saveModelRun({
        userId: user.id,
        modelKey: "sandbox",
        name: scenarioName.trim(),
        parameters: result.parameters,
        results: result.indicators,
        metadata: {
          scenario_type: activePreset,
          formula_version: SANDBOX_FORMULA_VERSION,
          reference,
          prediction,
          interpretation_summary: interpretation.summary,
        },
      });
      setMessage(`“${scenarioName.trim()}” was saved to your workspace.`);
      setScenarioName("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the scenario.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen">
      <header className="border-b border-[var(--line)] bg-[var(--surface)] px-5 py-8 sm:px-8 lg:px-10">
        <div className="mx-auto flex max-w-[1500px] flex-col justify-between gap-5 sm:flex-row sm:items-start">
          <div className="max-w-3xl">
            <p className="text-[10px] font-extrabold uppercase tracking-[.18em] text-[var(--accent)]">Policy mix laboratory</p>
            <h1 className="mt-3 text-4xl font-bold tracking-[-.05em] sm:text-5xl">Economic Sandbox &amp; Policy Lab</h1>
            <p className="mt-3 text-sm leading-6 text-[var(--ink-muted)] sm:text-base">Combine live policy controls with guided economic briefs, then observe how simplified indicators respond.</p>
            <p className="mt-4 rounded-lg border border-[var(--amber)] bg-[var(--amber-soft)] p-3 text-xs leading-5 text-[var(--amber)]"><TriangleAlert className="mr-2 inline" size={14} />This sandbox uses simplified economic relationships for educational simulation. It should not be interpreted as a real-world forecast.</p>
          </div>
          <FavoriteModelButton modelKey="sandbox" />
        </div>
        <div className="mx-auto mt-7 max-w-[1500px]"><ModelIntroduction modelKey="sandbox" modelLabel="Economic Sandbox" /></div>
      </header>

      <PersonalPolicyLab prediction={prediction} onApply={loadBrief} onPredict={(next) => {
        setReference({ name: next.objective, parameters: result.parameters });
        setPrediction(next);
        setSelectedIndicator(next.indicator);
      }} />

      <div className="mx-auto grid max-w-[1600px] gap-5 p-4 sm:p-6 xl:grid-cols-[320px_minmax(0,1fr)_340px] xl:items-start">
        <aside className="scroll-slim rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:overflow-y-auto">
          <div className="flex items-center justify-between border-b border-[var(--line)] pb-3"><div><h2 className="text-sm font-bold">Policy controls</h2><p className="text-[10px] text-[var(--ink-muted)]">Every change calculates instantly</p></div><Button variant="ghost" size="sm" onClick={() => { setDraft(BASELINE_PARAMETERS); setActivePreset("custom"); setMessage("Baseline restored. Results updated live."); }}><RotateCcw size={13} />Reset</Button></div>
          <div className="mt-4"><p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-[var(--ink-faint)]">Presets</p><div className="grid grid-cols-2 gap-2">{SANDBOX_PRESETS.map((preset) => <button key={preset.id} type="button" onClick={() => loadPreset(preset.id)} className={`rounded-lg border p-2 text-left text-[10px] font-bold ${activePreset === preset.id ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]" : "border-[var(--line)] bg-[var(--canvas)]"}`}><span>{preset.name}</span><span className="mt-1 block font-normal leading-4 text-[var(--ink-muted)]">{preset.description}</span></button>)}</div></div>
          {categories.map((category) => <section key={category} className="mt-5"><h3 className="sticky top-0 z-10 border-b border-[var(--line)] bg-[var(--surface)] py-2 text-[10px] font-extrabold uppercase tracking-wider text-[var(--accent)]">{category}</h3>{POLICY_DEFINITIONS.filter((definition) => definition.category === category).map((definition) => <ParameterControl key={definition.key} parameter={{ id: definition.key, label: definition.label, symbol: definition.unit.trim() || "index", description: definition.description, min: definition.min, max: definition.max, step: definition.step, defaultValue: BASELINE_PARAMETERS[definition.key] } satisfies ModelParameter} value={draft[definition.key]} onChange={(value) => update(definition.key, value)} />)}</section>)}
        </aside>

        <section className="min-w-0 space-y-5">
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold">Scenario comparison</h2>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">A · {reference.name} <span aria-hidden="true">/</span> B · Live scenario</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={() => setBaseline("Custom reference", result.parameters)}>Set B as A</Button>
                <Button variant="ghost" size="sm" onClick={() => { setDraft(a.parameters); setActivePreset("custom"); }} disabled={!changes.length}>Restore B from A</Button>
                <Button variant="ghost" size="sm" onClick={() => setBaseline(defaultReference.name, defaultReference.parameters)}>Use standard A</Button>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-3 2xl:grid-cols-4">
              {indicatorKeys.map((key) => (
                <button key={key} type="button" aria-pressed={selectedIndicator === key} onClick={() => setSelectedIndicator(key)}
                  className="rounded-lg border border-[var(--line)] p-3 text-left aria-pressed:border-[var(--accent)] aria-pressed:bg-[var(--accent-soft)]">
                  <span className="block text-[11px] font-semibold text-[var(--ink-muted)]">{indicatorLabels[key]}</span>
                  <span className="mt-1 block text-xs tabular-nums">A {indicatorValue(key, a.indicators[key])}</span>
                  <span className="block text-sm font-bold tabular-nums">B {indicatorValue(key, result.indicators[key])}</span>
                  <span className="block text-xs tabular-nums">Δ {indicatorDelta(key, result.indicators[key] - a.indicators[key])}</span>
                  {result.clampAdjustments[key] !== undefined && <span className="mt-1 block text-xs text-[var(--amber)]">Bound applied</span>}
                </button>
              ))}
            </div>
            {changes.length > 0 ? (
              <details className="mt-4 text-xs">
                <summary className="cursor-pointer font-semibold">{changes.length} policy {changes.length === 1 ? "change" : "changes"} from A</summary>
                <ul className="mt-2 space-y-1 text-[var(--ink-muted)]">{changes.map(({ key, label, unit }) => (
                  <li key={key}>{label} · {format(a.parameters[key])}{unit} → {format(result.parameters[key])}{unit}</li>
                ))}</ul>
              </details>
            ) : <p className="mt-4 text-xs text-[var(--ink-muted)]">A and B have the same policy settings.</p>}
          </div>

          {prediction && (
            <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
              <h2 className="text-sm font-bold">Prediction check · {prediction.objective}</h2>
              <blockquote className="mt-2 text-sm text-[var(--ink-muted)]">{prediction.text}</blockquote>
              <p className="mt-2 text-xs">Observed {indicatorLabels[prediction.indicator].toLowerCase()} change · <strong>{indicatorDelta(prediction.indicator, result.indicators[prediction.indicator] - a.indicators[prediction.indicator])}</strong></p>
            </section>
          )}

          <ChartPanel title={`${indicatorLabels[selectedIndicator]} · contribution breakdown`} subtitle="Each bar shows the change in a policy's contribution from A to B.">
            {impactData.length ? (
              <>
                <div style={{ height: Math.max(210, impactData.length * 30 + 44) }} aria-hidden="true">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={impactData} layout="vertical" margin={{ top: 8, right: 20, bottom: 8, left: 12 }}>
                      <CartesianGrid stroke="var(--line)" strokeDasharray="3 4" horizontal={false} />
                      <XAxis type="number" tick={{ fill: "var(--ink-muted)", fontSize: 10 }} />
                      <YAxis dataKey="label" type="category" width={120} tick={{ fill: "var(--ink-muted)", fontSize: 10 }} />
                      <Tooltip formatter={(value) => indicatorDelta(selectedIndicator, Number(value))} />
                      <Bar dataKey="value" name="Contribution" fill="var(--accent)" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <ul className="grid gap-1 text-xs sm:grid-cols-2" aria-label="Numerical contributions">
                  {impactData.map(({ label, kind, value }) => (
                    <li key={label} className="flex justify-between gap-2 rounded-md bg-[var(--canvas)] px-2 py-1">
                      <span>{label}{kind === "interaction" ? " (interaction)" : ""}</span>
                      <strong className="whitespace-nowrap tabular-nums">{indicatorDelta(selectedIndicator, value)}</strong>
                    </li>
                  ))}
                </ul>
              </>
            ) : <p className="py-3 text-sm text-[var(--ink-muted)]">No contributions changed for this indicator.</p>}
            {result.clampAdjustments[selectedIndicator] !== undefined && (
              <p className="mt-3 text-xs text-[var(--amber)]">B before bounds · {indicatorValue(selectedIndicator, result.unclampedIndicators[selectedIndicator])}</p>
            )}
            {["governmentRevenue", "governmentExpenditure", "fiscalBalance"].includes(selectedIndicator) && (
              <p className="mt-3 text-xs text-[var(--ink-muted)]">Fiscal points use a shared scale. Receipts minus expenditure equals the fiscal balance.</p>
            )}
          </ChartPanel>

          <ChartPanel title="Scenario profiles" subtitle="Teaching scores on a fixed scale, relative to the standard baseline.">
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radarData} outerRadius="70%">
                  <PolarGrid stroke="var(--line)" />
                  <PolarRadiusAxis domain={[0, 140]} tick={false} />
                  <PolarAngleAxis dataKey="dimension" tick={{ fill: "var(--ink-muted)", fontSize: 10 }} />
                  <Radar name="Scenario A" dataKey="baseline" stroke="var(--ink-faint)" fillOpacity={0} strokeDasharray="4 4" />
                  <Radar name="Scenario B" dataKey="current" stroke="var(--accent)" fill="var(--accent)" fillOpacity={0.16} />
                  <Legend />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </ChartPanel>
          {legacyResults && (
            <details className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 text-xs">
              <summary className="cursor-pointer font-bold">Recorded results · legacy formula</summary>
              <p className="mt-2 text-[var(--ink-muted)]">B uses the current formula. These are the original saved values.</p>
              <dl className="mt-2 grid gap-1 sm:grid-cols-2">{indicatorKeys.filter((key) => typeof legacyResults[key] === "number").map((key) => (
                <div key={key} className="flex justify-between gap-2"><dt>{indicatorLabels[key]}</dt><dd>{indicatorValue(key, Number(legacyResults[key]))}</dd></div>
              ))}</dl>
            </details>
          )}
          <PolicyTransmissionMap result={result} />
          <ContributionBreakdown result={result} />
          <MechanismChain modelKey="sandbox" parameters={draft} steps={mechanism} modelLabel="Economic Sandbox" />

        </section>

        <aside className="space-y-5 xl:sticky xl:top-20">
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-5"><h2 className="text-sm font-bold">Changes from standard settings</h2><InterpretationGroup title="Main effects" items={interpretation.mainEffects} /><InterpretationGroup title="Trade-offs" items={interpretation.tradeOffs} /><InterpretationGroup title="Warnings" items={interpretation.warnings} warning /></div>
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-5"><div className="flex items-center gap-2"><CloudUpload size={15} className="text-[var(--accent)]" /><h2 className="text-sm font-bold">Save scenario</h2></div><p className="mt-2 text-[11px] leading-5 text-[var(--ink-muted)]">Only this deliberate save writes a scenario row to Supabase.</p><input value={scenarioName} onChange={(event) => { setScenarioName(event.target.value); setError(""); }} maxLength={120} placeholder={user ? "Scenario name" : "Sign in to save"} disabled={!user || busy} className="mt-3 h-10 w-full rounded-lg border border-[var(--line-strong)] bg-[var(--canvas)] px-3 text-sm outline-none focus:border-[var(--accent)] disabled:opacity-60" /><Button className="mt-2 w-full" onClick={() => void saveScenario()} disabled={busy}>{busy ? <LoaderCircle className="animate-spin" size={14} /> : <CloudUpload size={14} />}{user ? "Save to workspace" : "Sign in to save"}</Button>{message && <p className="mt-3 flex gap-2 text-[11px] leading-5 text-[var(--accent)]"><CheckCircle2 className="mt-0.5 shrink-0" size={13} />{message}</p>}{error && <p role="alert" className="mt-3 text-[11px] leading-5 text-[var(--red)]">{error}</p>}</div>
          <div className="rounded-xl border border-[var(--line)] bg-[var(--canvas)] p-4"><div className="flex gap-3"><FlaskConical className="shrink-0 text-[var(--accent)]" size={17} /><p className="text-[10px] leading-5 text-[var(--ink-muted)]">Every coefficient is standardized and deterministic. The model communicates direction and trade-offs, not empirical causal estimates.</p></div></div>
        </aside>
      </div>
    </main>
  );
}

function ChartPanel({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return <ExpandableAnalysisPanel title={title} subtitle={subtitle} modelLabel="Economic Sandbox"><div>{children}</div></ExpandableAnalysisPanel>;
}

function InterpretationGroup({ title, items, warning = false }: { title: string; items: string[]; warning?: boolean }) {
  return <section className="mt-5"><h3 className={`text-[10px] font-extrabold uppercase tracking-wider ${warning ? "text-[var(--amber)]" : "text-[var(--ink-faint)]"}`}>{title}</h3><ul className="mt-2 space-y-2">{items.map((item) => <li key={item} className="flex gap-2 text-[11px] leading-5 text-[var(--ink-muted)]"><span aria-hidden="true">{warning ? "!" : "→"}</span><span>{item}</span></li>)}</ul></section>;
}

function ContributionBreakdown({ result }: { result: SandboxResult }) {
  const totals = (key: IndicatorKey, source: SandboxResult["contributions"]) => source.reduce((sum, item) => sum + (item.values[key] ?? 0), 0);
  return <ChartPanel title="Transparent calculation breakdown" subtitle="Standardized teaching coefficients — direct and interaction effects reconcile to the final result, including a labelled safety-bound adjustment when needed."><div className="grid gap-5 lg:grid-cols-2"><ContributionList title="Direct effects" items={result.directContributions} /><ContributionList title="Interaction effects" items={result.interactionContributions} /></div><div className="scroll-slim mt-5 overflow-x-auto"><table className="w-full min-w-[720px] border-collapse text-xs"><thead><tr className="border-b border-[var(--line)] text-left text-[9px] uppercase tracking-wider text-[var(--ink-faint)]"><th className="p-2">Indicator</th><th className="p-2 text-right">Baseline</th><th className="p-2 text-right">Direct</th><th className="p-2 text-right">Interaction</th><th className="p-2 text-right">Safety bound</th><th className="p-2 text-right">Final total</th></tr></thead><tbody>{(Object.keys(result.indicators) as IndicatorKey[]).map((key) => <tr key={key} className="border-b border-[var(--line)] last:border-0"><td className="p-2 font-bold">{indicatorLabels[key]}</td><td className="p-2 text-right font-mono">{format(result.baseline[key])}</td><td className="p-2 text-right font-mono">{signed(totals(key, result.directContributions))}</td><td className="p-2 text-right font-mono text-[var(--amber)]">{signed(totals(key, result.interactionContributions))}</td><td className="p-2 text-right font-mono text-[var(--red)]">{signed(result.clampAdjustments[key] ?? 0)}</td><td className="p-2 text-right font-mono font-bold text-[var(--accent)]">{format(result.indicators[key])}</td></tr>)}</tbody></table></div></ChartPanel>;
}

function ContributionList({ title, items }: { title: string; items: SandboxResult["contributions"] }) { return <section><h3 className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--accent)]">{title}</h3><div className="mt-2 space-y-2">{items.length === 0 && <p className="rounded-lg bg-[var(--canvas)] p-3 text-[10px] text-[var(--ink-muted)]">No active contribution at the current baseline.</p>}{items.map((item) => <details key={item.label} className="rounded-lg border border-[var(--line)] bg-[var(--canvas)] p-3"><summary className="cursor-pointer text-xs font-bold">{item.label}</summary><p className="mt-2 font-mono text-[10px] text-[var(--accent)]">{item.formula ?? "Deterministic standardized coefficient rule"}</p><p className="mt-2 text-[10px] leading-5 text-[var(--ink-muted)]">{item.rule ?? "The displayed contributions are added to the baseline before the indicator safety bounds are applied."}</p><p className="mt-2 text-[9px] leading-4 text-[var(--ink-faint)]">Current contribution: {Object.entries(item.values).map(([key, value]) => `${key} ${signed(value ?? 0)}`).join(" · ")}</p></details>)}</div></section>; }
function signed(value: number) { const rounded = Math.round(value * 100) / 100; return `${rounded > 0 ? "+" : ""}${format(rounded)}`; }

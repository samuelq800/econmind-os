import { BASELINE_INDICATORS, BASELINE_PARAMETERS } from "@/lib/economics/sandbox/defaults";
import type { IndicatorKey, SandboxInterpretation, SandboxResult } from "@/lib/economics/sandbox/types";

const indicatorNames: Record<IndicatorKey, string> = {
  gdpIndex: "GDP index",
  inflationRate: "inflation",
  unemploymentRate: "unemployment",
  governmentRevenue: "public revenue",
  governmentExpenditure: "public expenditure",
  fiscalBalance: "the fiscal balance",
  consumerWelfare: "consumer welfare",
  firmProfit: "firm profit",
  carbonEmissions: "carbon emissions",
  marketOutput: "market output",
};

export function sandboxImpact(result: SandboxResult, key: IndicatorKey, reference?: SandboxResult) {
  const from = new Map(reference?.contributions.map((entry) => [entry.label, entry]));
  const to = new Map(result.contributions.map((entry) => [entry.label, entry]));
  const labels = new Set([...from.keys(), ...to.keys()]);
  const rows = Array.from(labels, (label) => {
    const previous = from.get(label);
    const current = to.get(label);
    return {
      label,
      kind: (current ?? previous)?.kind === "interaction" ? "interaction" : "direct",
      value: (current?.values[key] ?? 0) - (previous?.values[key] ?? 0),
    } as const;
  });
  const adjustment = (result.clampAdjustments[key] ?? 0) - (reference?.clampAdjustments[key] ?? 0);
  return [...rows, { label: "Indicator bound", kind: "bound", value: adjustment } as const]
    .filter(({ value }) => Math.abs(value) > 0.00001)
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
}

export function interpretSandbox(result: SandboxResult): SandboxInterpretation {
  const { indicators, parameters } = result;
  const mainEffects: string[] = [];
  for (const key of ["gdpIndex", "inflationRate", "unemploymentRate", "carbonEmissions", "fiscalBalance"] as const) {
    const delta = indicators[key] - result.baseline[key];
    const effects = sandboxImpact(result, key);
    const pushingUp = effects.filter(({ value }) => value > 0).slice(0, 2).map(({ label }) => label);
    const pushingDown = effects.filter(({ value }) => value < 0).slice(0, 2).map(({ label }) => label);
    if (Math.abs(delta) < 0.15 || effects.length === 0) continue;
    const name = indicatorNames[key][0].toUpperCase() + indicatorNames[key].slice(1);
    const drivers = [
      pushingUp.length ? `upward pressure: ${pushingUp.join(", ")}` : "",
      pushingDown.length ? `downward pressure: ${pushingDown.join(", ")}` : "",
    ].filter(Boolean);
    mainEffects.push(`${name} ${delta > 0 ? "increased" : "decreased"}. ${drivers.join(" · ")}.`);
  }
  if (mainEffects.length === 0) mainEffects.push("The main indicators stay close to the standard baseline.");

  const tradeOffs: string[] = [];
  if (indicators.unemploymentRate < BASELINE_INDICATORS.unemploymentRate && indicators.inflationRate > BASELINE_INDICATORS.inflationRate) tradeOffs.push("The policy mix improves employment but increases inflation pressure.");
  if (indicators.carbonEmissions < BASELINE_INDICATORS.carbonEmissions && indicators.firmProfit < BASELINE_INDICATORS.firmProfit) tradeOffs.push("Environmental performance improves at the cost of lower short-run firm profit.");
  if (indicators.governmentRevenue > BASELINE_INDICATORS.governmentRevenue && indicators.consumerWelfare < BASELINE_INDICATORS.consumerWelfare) tradeOffs.push("Public revenue rises while the simplified consumer welfare index declines.");
  if (tradeOffs.length === 0) tradeOffs.push("No large two-indicator trade-off is triggered under the current standardized thresholds.");

  const warnings: string[] = [];
  if (parameters.priceCeiling >= 20) warnings.push("A restrictive price ceiling may create a shortage and non-price rationing.");
  if (parameters.priceFloor >= 20) warnings.push("A restrictive price floor may create unsold output.");
  if (parameters.tariffRate >= 30 || parameters.importQuotaIntensity >= 45) warnings.push("Strong trade restrictions may reduce choice, output, and consumer welfare.");
  if (parameters.moneySupplyGrowth >= 10) warnings.push("Strong monetary expansion may increase inflation substantially.");
  if (parameters.interestRate >= 10) warnings.push("A very high interest rate may weaken investment, output, and employment.");
  if (parameters.governmentSpending >= BASELINE_PARAMETERS.governmentSpending + 35) warnings.push("High public spending puts pressure on the simulated fiscal balance.");
  if (parameters.priceCeiling >= 20 && parameters.demandStimulus >= 15) warnings.push("Demand stimulus under a restrictive price ceiling intensifies the modeled shortage interaction.");
  if (parameters.tariffRate >= 30 && parameters.domesticProductionSubsidy >= 20) warnings.push("Combining border protection and large domestic subsidies creates a high-cost industrial policy mix.");
  if (warnings.length === 0) warnings.push("No extreme policy threshold is active.");

  return { mainEffects, tradeOffs, warnings, summary: [...mainEffects, ...tradeOffs].join(" ") };
}

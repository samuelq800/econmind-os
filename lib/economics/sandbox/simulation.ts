import { BASELINE_INDICATORS, BASELINE_PARAMETERS, INDICATOR_LIMITS, POLICY_DEFINITIONS } from "@/lib/economics/sandbox/defaults";
import { environmentalContributions } from "@/lib/economics/sandbox/environment";
import { fiscalContributions } from "@/lib/economics/sandbox/fiscal";
import { laborContributions } from "@/lib/economics/sandbox/labor";
import { interactionContributions as calculateInteractions } from "@/lib/economics/sandbox/interactions";
import { monetaryContributions } from "@/lib/economics/sandbox/monetary";
import { tradeContributions } from "@/lib/economics/sandbox/trade";
import type { IndicatorKey, PolicyContribution, RadarScores, SandboxIndicators, SandboxParameters, SandboxResult } from "@/lib/economics/sandbox/types";

export const clampValue = (value: number, minimum: number, maximum: number) => Math.min(maximum, Math.max(minimum, Number.isFinite(value) ? value : minimum));
const round = (value: number, digits = 2) => Math.round((value + Number.EPSILON) * 10 ** digits) / 10 ** digits;

export function sanitizeParameters(input: Partial<SandboxParameters>): SandboxParameters {
  const output = { ...BASELINE_PARAMETERS };
  for (const definition of POLICY_DEFINITIONS) {
    const value = input[definition.key];
    const supportedValue = typeof value === "number" && Number.isFinite(value)
      ? value
      : BASELINE_PARAMETERS[definition.key];
    output[definition.key] = round(clampValue(supportedValue, definition.min, definition.max));
  }
  return output;
}

function radarScores(indicators: SandboxIndicators): RadarScores {
  return {
    growth: round(clampValue(indicators.gdpIndex, 0, 140)),
    employment: round(clampValue(100 - (indicators.unemploymentRate - BASELINE_INDICATORS.unemploymentRate) * 6, 0, 140)),
    priceStability: round(clampValue(100 - Math.abs(indicators.inflationRate - BASELINE_INDICATORS.inflationRate) * 8, 0, 140)),
    consumerWelfare: round(clampValue(indicators.consumerWelfare, 0, 140)),
    firmProfit: round(clampValue(indicators.firmProfit, 0, 140)),
    environmentalPerformance: round(clampValue(200 - indicators.carbonEmissions, 0, 140)),
  };
}

function withFiscalBalance(contribution: PolicyContribution): PolicyContribution {
  const { governmentRevenue, governmentExpenditure } = contribution.values;
  if (governmentRevenue === undefined && governmentExpenditure === undefined) return contribution;
  return {
    ...contribution,
    values: { ...contribution.values, fiscalBalance: (governmentRevenue ?? 0) - (governmentExpenditure ?? 0) },
  };
}

export function simulateSandbox(input: Partial<SandboxParameters>): SandboxResult {
  const parameters = sanitizeParameters(input);
  const directContributions: PolicyContribution[] = [
    ...fiscalContributions(parameters),
    ...monetaryContributions(parameters),
    ...laborContributions(parameters),
    ...environmentalContributions(parameters),
    ...tradeContributions(parameters),
  ].map(withFiscalBalance).filter((contribution) => Object.values(contribution.values).some((value) => Math.abs(value ?? 0) > 0.001));
  const interactionContributions = calculateInteractions(parameters).map(withFiscalBalance).filter((contribution) => Object.values(contribution.values).some((value) => Math.abs(value ?? 0) > 0.001));
  const contributions: PolicyContribution[] = [...directContributions, ...interactionContributions];

  const indicators = { ...BASELINE_INDICATORS };
  for (const contribution of contributions) {
    for (const [key, value] of Object.entries(contribution.values) as Array<[IndicatorKey, number]>) {
      indicators[key] += Number.isFinite(value) ? value : 0;
    }
  }

  const unclampedIndicators = { ...indicators };
  const clampAdjustments: Partial<SandboxIndicators> = {};
  for (const key of Object.keys(indicators) as IndicatorKey[]) {
    const bounded = clampValue(indicators[key], ...INDICATOR_LIMITS[key]);
    const adjustment = round(bounded - indicators[key]);
    if (adjustment !== 0) clampAdjustments[key] = adjustment;
    indicators[key] = round(bounded);
  }
  indicators.fiscalBalance = round(indicators.governmentRevenue - indicators.governmentExpenditure);
  const fiscalAdjustment = round((clampAdjustments.governmentRevenue ?? 0) - (clampAdjustments.governmentExpenditure ?? 0));
  if (fiscalAdjustment !== 0) clampAdjustments.fiscalBalance = fiscalAdjustment;

  return {
    parameters,
    baseline: { ...BASELINE_INDICATORS },
    indicators,
    unclampedIndicators,
    clampAdjustments,
    directContributions,
    interactionContributions,
    contributions,
    radar: radarScores(indicators),
  };
}

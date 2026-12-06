import { describe, expect, it } from "vitest";
import { getExtendedModelDefinition, EXTENDED_MODEL_DEFINITIONS } from "@/lib/economics/extended-models";
import { calculateCournot, cournotChartData, DEFAULT_COURNOT } from "@/lib/economics/cournot";
import { calculateElasticity } from "@/lib/economics/elasticity";
import { analyzePrisonersDilemma, DEFAULT_PRISONERS_DILEMMA } from "@/lib/economics/game-theory";
import { calculateLorenz, DEFAULT_LORENZ } from "@/lib/economics/lorenz";
import { calculateMonopoly, monopolyExplanation } from "@/lib/economics/monopoly";
import { calculatePhillips, DEFAULT_PHILLIPS } from "@/lib/economics/phillips";
import { calculatePolicyOutcome } from "@/lib/economics/policy";
import { calculatePriceControl } from "@/lib/economics/price-controls";
import { interpretSandbox, sandboxImpact } from "@/lib/economics/sandbox/interpretation";
import { simulateSandbox } from "@/lib/economics/sandbox/simulation";
import { calculateSolow, DEFAULT_SOLOW } from "@/lib/economics/solow";
import { calculateMarketEquilibrium } from "@/lib/economics/supply-demand";
import { FOCUSED_MODEL_KEYS, MODEL_PARAMETER_DEFINITIONS, runFocusedModel } from "@/lib/experiments/model-runtime";
import { settleAuction } from "@/lib/mechanism-arena/auction-engine";
import { defaultModelResults } from "@/lib/models/default-results";
import { DEFAULT_MACRO_WORKSPACE, mapWorkspaceToISLM } from "@/lib/models/model-mapping";
import { AVAILABLE_MODELS } from "@/lib/models/registry";
import { DEFAULT_IS_LM } from "@/lib/economics/is-lm";

function corners(controls: Array<{ id: string; min: number; max: number }>) {
  return controls.reduce<Record<string, number>[]>((cases, control) =>
    cases.flatMap((values) => [{ ...values, [control.id]: control.min }, { ...values, [control.id]: control.max }]), [{}]);
}

describe("model library formula coverage", () => {
  it.each(AVAILABLE_MODELS.map(({ slug }) => slug))("%s has finite default results", (slug) => {
    const results = Object.values(defaultModelResults(slug));
    expect(results.length).toBeGreaterThan(0);
    expect(results.every(Number.isFinite)).toBe(true);
  });

  it.each(Object.values(EXTENDED_MODEL_DEFINITIONS))("$slug is finite at advertised parameter corners", (model) => {
    for (const values of corners(model.controls)) {
      expect(Object.values(model.calculate(values).results).every(Number.isFinite)).toBe(true);
    }
  });

  it.each(FOCUSED_MODEL_KEYS)("%s is finite at classroom parameter corners", (slug) => {
    const controls = MODEL_PARAMETER_DEFINITIONS[slug].map(({ key, min, max }) => ({ id: key, min, max }));
    for (const values of corners(controls)) {
      expect(Object.values(runFocusedModel(slug, values)).every(Number.isFinite)).toBe(true);
    }
  });
});

describe("economically meaningful boundary results", () => {
  it("accepts the same zero-price market in the benchmark and price-control model", () => {
    const input = { demandIntercept: 60, supplyIntercept: 60, demandSlope: 2, supplySlope: 2 };
    expect(calculateMarketEquilibrium(input)).toMatchObject({ valid: true, price: 0, quantity: 60 });
    expect(calculatePriceControl({ ...input, controlType: "floor", controlPrice: 15 })).toMatchObject({
      valid: true, binding: true, quantityTraded: 30, surplus: 60,
    });
  });

  it("finds incidence shares from unrounded values even at a small wedge", () => {
    const input = { demandIntercept: 110, supplyIntercept: 20, demandSlope: 2, supplySlope: 5, wedge: 0.01 };
    const result = calculatePolicyOutcome(input);
    expect(result.valid).toBe(true);
    expect(result.consumerShare).toBeCloseTo(71.4);
    expect(result.producerShare).toBeCloseTo(28.6);
  });

  it("withholds point elasticity at zero demand and distinguishes nearby price directions", () => {
    expect(calculateElasticity({ demandIntercept: 60, demandSlope: 5, price: 12 })).toMatchObject({
      valid: false, quantity: 0, totalRevenue: 0,
    });
    expect(calculateElasticity({ demandIntercept: 100, demandSlope: 2, price: 25.5 }).classification).toBe("Elastic");
    expect(calculateElasticity({ demandIntercept: 100, demandSlope: 2, price: 24.5 }).classification).toBe("Inelastic");
  });

  it("explains zero monopoly output without inventing a transaction price", () => {
    const input = { demandIntercept: 60, demandSlope: 5, marginalCost: 40, fixedCost: 100 };
    expect(calculateMonopoly(input)).toMatchObject({ monopolyQuantity: 0, profit: -100 });
    expect(monopolyExplanation(input)).toContain("No transaction price");
  });

  it("solves the labour-market short side at a zero-wage corner", () => {
    const model = getExtendedModelDefinition("labour-market")!;
    expect(model.calculate({ demandIntercept: 20, supplyIntercept: 80, demandSlope: 2, supplySlope: 1 }).results)
      .toMatchObject({ wage: 0, employment: 20, excessSupply: 60 });
  });

  it("enforces the public-goods budget and distinguishes private from group returns", () => {
    const publicGoods = getExtendedModelDefinition("public-goods")!;
    const inputs = { endowment: 3, players: 4, contribution: 40 };
    expect(publicGoods.calculate({ ...inputs, multiplier: 1.6 }).results)
      .toMatchObject({ effectiveContribution: 3, totalContribution: 12, payoffEach: 4.8, freeRiderIncentive: 1 });
    expect(publicGoods.calculate({ ...inputs, multiplier: 0.5 }).results.freeRiderIncentive).toBe(0);
  });

  it("balances the common-pool stock equation when requested harvest exceeds availability", () => {
    const model = getExtendedModelDefinition("common-pool-resources")!;
    expect(model.calculate({ stock: 10, capacity: 20, growthRate: 0.2, harvest: 100 }).results)
      .toMatchObject({ naturalGrowth: 1, harvest: 11, unmetHarvest: 89, nextStock: 0 });
  });

  it("includes current inflation when turning the neutral real rate into a nominal policy rate", () => {
    const model = getExtendedModelDefinition("monetary-policy")!;
    const result = model.calculate({ neutralRate: 1, inflation: 4, targetInflation: 2, inflationResponse: 0.5, outputResponse: 0.5, outputGap: -1 });
    expect(result.results.policyRate).toBe(5.5);
    expect(result.equations[0].expression).toContain("1 + 4");
  });

  it("keeps the observable Phillips unemployment rate in its feasible range", () => {
    const result = calculatePhillips({ ...DEFAULT_PHILLIPS, unemployment: 2, demandPressure: 8 });
    expect(result).toMatchObject({ effectiveUnemployment: 0, unemploymentGap: -5, inflation: 7 });
    expect(result.validationMessage).toContain("bound");
  });

  it("starts the Solow trajectory at the declared capital stock", () => {
    const result = calculateSolow({ ...DEFAULT_SOLOW, initialCapital: 0 });
    expect(result.steadyCapital).toBeGreaterThan(0);
    expect(result.transition.every(({ capital, investment }) => capital === 0 && investment === 0)).toBe(true);
  });

  it("ranks quintiles before reporting the lowest and highest income groups", () => {
    const result = calculateLorenz({ ...DEFAULT_LORENZ, quintile1: 50, quintile5: 1 });
    expect(result.preTax[0]).toBe(1);
    expect(result.preTax).toEqual([...result.preTax].sort((a, b) => a - b));
  });

  it("requires both players to prefer mutual cooperation in a strict Prisoner's Dilemma", () => {
    const game = analyzePrisonersDilemma({ ...DEFAULT_PRISONERS_DILEMMA, ccA: 4, ccB: 0 });
    expect(game.nash).toEqual(["DD"]);
    expect(game.socialDilemma).toBe(false);
  });

  it("draws Cournot's positive-output best response only on its economic domain", () => {
    const out = calculateCournot(DEFAULT_COURNOT);
    const curves = cournotChartData(DEFAULT_COURNOT);
    const { from, to } = curves.firm1ZeroOutput;
    expect(curves.data.find(({ quantity1 }) => quantity1 === from / 2)?.responseOfFirm1).toBe(0);
    expect(curves.data.filter(({ quantity1 }) => quantity1 > from / 2).every(({ responseOfFirm1 }) => responseOfFirm1 === null)).toBe(true);
    expect(to).toBeGreaterThan(from);
    expect(out.equilibrium1).toBeGreaterThan(0);
    expect(out.equilibrium2).toBeGreaterThan(0);
  });

  it("counts either top-valued bidder as an efficient winner", () => {
    const result = settleAuction({ rule: "second-price", values: [30, 30, 15], bids: [20, 25, 10] });
    expect(result).toMatchObject({ winnerId: 2, payment: 20, allocativeEfficiency: 1 });
  });

  it("sends the undisplaced tax baseline into IS–LM", () => {
    expect(mapWorkspaceToISLM(DEFAULT_MACRO_WORKSPACE)).toEqual(DEFAULT_IS_LM);
  });

  it("separates upward and downward effects and reconciles the A/B contribution ledger", () => {
    const a = simulateSandbox({ interestRate: 5 });
    const b = simulateSandbox({ interestRate: 8, governmentSpending: 124, demandStimulus: 20 });
    expect(b.indicators.inflationRate).toBe(2.3);
    const row = interpretSandbox(b).mainEffects.find((entry) => entry.startsWith("Inflation"))!;
    expect(row).toContain("upward pressure: Demand stimulus, Government spending");
    expect(row).toContain("downward pressure: Interest rate");
    expect(sandboxImpact(b, "inflationRate", a).reduce((sum, item) => sum + item.value, 0))
      .toBeCloseTo(b.indicators.inflationRate - a.indicators.inflationRate, 2);
  });

  it("reports fiscal receipts, expenditure and balance on the same scale", () => {
    const result = simulateSandbox({ governmentSpending: 140, demandStimulus: 20, carbonTax: 40 });
    expect(result.indicators).toMatchObject({ governmentRevenue: 110, governmentExpenditure: 142, fiscalBalance: -32 });
    expect(result.contributions.reduce((sum, item) => sum + (item.values.fiscalBalance ?? 0), 0)).toBe(-32);
    expect(simulateSandbox({ interestRate: NaN }).parameters.interestRate).toBe(4);
  });
});

import { describe, expect, it } from "vitest";
import {
  EXTENDED_MODEL_SOURCE_TESTS,
  getExtendedModelDefinitionBySourceId,
} from "@/lib/economics/extended-models";
import {
  getPracticeMiniModel,
  miniModelDefaults,
} from "@/lib/models/practice-mini-models";

describe("Model Practice mini calculators", () => {
  it("gives every practice model a browser-side interactive calculator", () => {
    for (const source of EXTENDED_MODEL_SOURCE_TESTS) {
      const extended = getExtendedModelDefinitionBySourceId(source.id);
      const fallback = getPracticeMiniModel(source.id);
      expect(extended ?? fallback, source.id).not.toBeNull();

      if (extended) {
        const values = Object.fromEntries(
          extended.controls.map((control) => [
            control.id,
            control.defaultValue,
          ]),
        );
        const outcome = extended.calculate(values);
        expect(outcome.results[outcome.primaryKey], source.id).toBeTypeOf(
          "number",
        );
      } else if (fallback) {
        const outcome = fallback.calculate(miniModelDefaults(fallback));
        expect(outcome.results[outcome.primaryKey], source.id).toBeTypeOf(
          "number",
        );
      }
    }
  });

  it("keeps selected compact calculators faithful to their teaching equations", () => {
    const quota = getPracticeMiniModel("quotas")!;
    expect(quota.calculate(miniModelDefaults(quota)).results.quotaRent).toBe(
      200,
    );

    const did = getPracticeMiniModel("difference_in_differences")!;
    expect(did.calculate(miniModelDefaults(did)).results.did).toBe(3);

    const interval = getPracticeMiniModel("confidence_intervals")!;
    expect(
      interval.calculate(miniModelDefaults(interval)).results,
    ).toMatchObject({
      lowerBound: 1.02,
      upperBound: 2.98,
    });
  });
});

const practiceBenchmarks = [
  ["quotas", ["quotaRent"], ["rent"]],
  ["exchange_rates", ["depreciation"], ["depreciation_pct"]],
  ["balance_of_payments", ["reserveChange"], ["dR"]],
  ["marshall_lerner", ["conditionMet", "elasticitySum"], ["condition", "sum"]],
  ["j_curve", ["tradeBalance"], ["TB_3"]],
  ["ppp", ["predictedDepreciation"], ["predicted_depreciation_pct"]],
  ["newsvendor", ["criticalRatio", "orderQuantity"], ["critical_ratio", "Q_approx"]],
  ["inventory_optimisation", ["eoq"], ["EOQ"]],
  ["demand_forecasting", ["nextForecast"], ["F_next"]],
  ["insurance_risk_pooling", ["expectedClaims"], ["expected_claims"]],
  ["expected_value", ["expectedValue"], ["EV"]],
  ["ols", ["slope", "intercept"], ["slope", "intercept"]],
  ["multiple_regression", ["intercept", "coefficientOne", "coefficientTwo"], ["beta"]],
  ["fixed_effects", ["withinSlope"], ["within_slope"]],
  ["difference_in_differences", ["did"], ["DiD"]],
  ["logit", ["probability", "comparisonProbability"], ["p"]],
  ["rdd", ["discontinuity"], ["tau"]],
  ["iv", ["ivEstimate"], ["beta_IV"]],
  ["confidence_intervals", ["lowerBound", "upperBound"], ["lower", "upper"]],
] as const;

describe("Practice-only formula calibration", () => {
  it.each(practiceBenchmarks)("%s reproduces the fixed question at default inputs", (id, resultKeys, sourceKeys) => {
    const model = getPracticeMiniModel(id)!;
    const source = EXTENDED_MODEL_SOURCE_TESTS.find((item) => item.id === id)!;
    const expected = sourceKeys.flatMap((key) => {
      const value = source.expected[key];
      return Array.isArray(value) ? value.map(Number) : [Number(value)];
    });
    const actual = model.calculate(miniModelDefaults(model)).results;
    expect(resultKeys).toHaveLength(expected.length);
    expect(resultKeys.every((key, index) => Math.abs(actual[key] - expected[index]) <= source.tolerance)).toBe(true);
  });

  it("reports undefined within slope and no finite newsvendor optimum explicitly", () => {
    const fixedEffects = getPracticeMiniModel("fixed_effects")!;
    const within = fixedEffects.calculate({ ...miniModelDefaults(fixedEffects), xBefore: 3, xAfter: 3 });
    expect(within.results.withinSlope).toBeUndefined();
    expect(within.interpretation).toContain("undefined");

    const newsvendor = getPracticeMiniModel("newsvendor")!;
    const unbounded = newsvendor.calculate({ ...miniModelDefaults(newsvendor), salvageValue: 10 });
    expect(unbounded.results.orderQuantity).toBeUndefined();
    expect(unbounded.interpretation).toContain("no finite");
  });

  it("gives the stated pre-adjustment trade balance before the J-curve lag", () => {
    const jCurve = getPracticeMiniModel("j_curve")!;
    expect(jCurve.calculate({ ...miniModelDefaults(jCurve), period: 0 }).results.tradeBalance).toBe(-2);
  });
});

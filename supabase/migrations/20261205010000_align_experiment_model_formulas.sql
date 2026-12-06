-- Align formal experiment settlement with the browser's eight focused models.
-- Existing attempts keep their recorded results.
create or replace function public.calculate_experiment_model(p_model text, p jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  a numeric := coalesce((p->>'demandIntercept')::numeric, 0);
  b numeric := coalesce((p->>'demandSlope')::numeric, 0);
  c numeric := coalesce((p->>'supplyIntercept')::numeric, 0);
  d numeric := coalesce((p->>'supplySlope')::numeric, 0);
  pe numeric;
  qe numeric;
  q numeric;
  pc numeric;
  pp numeric;
  wedge numeric;
  cs numeric;
  ps numeric;
  qd numeric;
  qs numeric;
  traded numeric;
  controlled numeric;
  floor_control boolean;
  binding boolean;
  efficient_welfare numeric;
  market_welfare numeric;
  mc numeric;
  markup numeric;
  fc numeric;
  x numeric;
  y numeric;
  curvature numeric;
  allocation numeric;
  capacity_use numeric;
  growth numeric;
  sx numeric;
  sy numeric;
  output_y numeric;
  gap numeric;
  tolerance_x numeric;
  tolerance_y numeric;
  demand_base numeric;
  supply_base numeric;
  price_level numeric;
  output_gap numeric;
begin
  if p_model in ('supply-demand', 'policy', 'price-controls', 'externalities') then
    pe := (a - c) / (b + d);
    qe := a - b * pe;
  end if;

  if p_model = 'supply-demand' then
    cs := greatest(0, .5 * (a/b - pe) * qe);
    ps := greatest(0, .5 * (pe + c/d) * qe);
    return jsonb_build_object(
      'price', round(pe, 2), 'quantity', round(qe, 2),
      'consumerSurplus', round(cs, 2), 'producerSurplus', round(ps, 2),
      'totalSurplus', round(cs + ps, 2), 'valid', 1
    );
  elsif p_model = 'policy' then
    wedge := (p->>'wedge')::numeric;
    pc := (a - c + d * wedge) / (b + d);
    pp := pc - wedge;
    q := a - b * pc;
    if least(pc, pp, q) < 0 then
      return jsonb_build_object(
        'consumerPrice', 0, 'producerPrice', 0, 'quantity', 0,
        'governmentBalance', 0, 'consumerShare', 0, 'producerShare', 0,
        'deadweightLoss', 0, 'valid', 0
      );
    end if;
    return jsonb_build_object(
      'consumerPrice', round(pc, 2), 'producerPrice', round(pp, 2),
      'quantity', round(q, 2), 'governmentBalance', round(wedge * q, 2),
      'consumerShare', case when wedge = 0 then 0 else round(d / (b + d) * 100, 1) end,
      'producerShare', case when wedge = 0 then 0 else round(b / (b + d) * 100, 1) end,
      'deadweightLoss', round(.5 * abs(wedge) * abs(q - qe), 2), 'valid', 1
    );
  elsif p_model = 'price-controls' then
    controlled := (p->>'controlPrice')::numeric;
    floor_control := (p->>'controlType')::numeric = 1;
    binding := case when floor_control then controlled > pe else controlled < pe end;
    pc := case when binding then controlled else pe end;
    qd := greatest(0, a - b * pc);
    qs := greatest(0, c + d * pc);
    traded := case when binding then least(qd, qs) else qe end;
    cs := greatest(0, a/b * traded - traded^2 / (2*b) - pc * traded);
    ps := greatest(0, pc * traded - (traded^2 / (2*d) - c/d * traded));
    market_welfare := .5 * (a/b - pe) * qe + .5 * (pe + c/d) * qe;
    return jsonb_build_object(
      'equilibriumPrice', round(pe, 2), 'controlledPrice', round(pc, 2),
      'quantityTraded', round(traded, 2),
      'shortage', case when binding and not floor_control then round(greatest(0, qd - qs), 2) else 0 end,
      'surplus', case when binding and floor_control then round(greatest(0, qs - qd), 2) else 0 end,
      'totalSurplus', round(cs + ps, 2),
      'deadweightLoss', round(greatest(0, market_welfare - cs - ps), 2),
      'binding', binding::integer, 'valid', 1
    );
  elsif p_model = 'elasticity' then
    pc := (p->>'price')::numeric;
    q := greatest(0, a - b * pc);
    return jsonb_build_object(
      'price', pc, 'quantity', round(q, 2),
      'elasticity', case when q > 0 then round(abs(b * pc / q), 2) else 0 end,
      'totalRevenue', round(pc * q, 2), 'revenueMaximizingPrice', round(a/(2*b), 2),
      'valid', (q > 0)::integer
    );
  elsif p_model = 'externalities' then
    wedge := (p->>'externalCost')::numeric;
    q := greatest(0, (d*a + b*c - b*d*wedge) / (b + d));
    market_welfare := (a/b + c/d - wedge)*qe - .5*(1/b + 1/d)*qe^2;
    efficient_welfare := (a/b + c/d - wedge)*q - .5*(1/b + 1/d)*q^2;
    return jsonb_build_object(
      'marketPrice', round(pe, 2), 'marketQuantity', round(qe, 2),
      'efficientQuantity', round(q, 2), 'correctivePolicy', round(wedge, 2),
      'externalImpact', round(wedge * qe, 2),
      'welfareGain', round(efficient_welfare - market_welfare, 2),
      'socialWelfare', round(efficient_welfare, 2), 'valid', 1
    );
  elsif p_model = 'monopoly' then
    mc := (p->>'marginalCost')::numeric;
    fc := (p->>'fixedCost')::numeric;
    q := greatest(0, (a - b*mc) / 2);
    pc := (a - q) / b;
    qe := greatest(0, a - b*mc);
    pp := case when qe > 0 then mc else a/b end;
    markup := greatest(0, pc - mc);
    market_welfare := .5 * greatest(0, a/b - pc) * q + markup * q;
    efficient_welfare := .5 * greatest(0, a/b - mc) * qe;
    return jsonb_build_object(
      'monopolyPrice', round(pc, 2), 'monopolyQuantity', round(q, 2),
      'competitivePrice', round(pp, 2), 'competitiveQuantity', round(qe, 2),
      'profit', round(markup * q - fc, 2), 'markup', round(markup, 2),
      'lernerIndex', round(coalesce(markup/nullif(pc, 0), 0), 3),
      'deadweightLoss', round(greatest(0, efficient_welfare - market_welfare), 2),
      'valid', 1
    );
  elsif p_model = 'ppf' then
    x := (p->>'capacityX')::numeric;
    y := (p->>'capacityY')::numeric;
    curvature := (p->>'curvature')::numeric;
    allocation := (p->>'allocation')::numeric / 100;
    capacity_use := (p->>'capacityUse')::numeric / 100;
    growth := greatest(.1, 1 + (p->>'growthRate')::numeric/100);
    sx := x * growth;
    sy := y * growth;
    q := sx * allocation * capacity_use;
    output_y := sy * (1 - power(allocation, curvature)) * capacity_use;
    gap := case when q between 0 and sx then sy*(1 - power(q/sx, curvature)) - output_y else -output_y end;
    tolerance_x := greatest(sx*.005, .05);
    tolerance_y := greatest(sy*.005, .05);
    return jsonb_build_object(
      'outputX', round(q, 2), 'outputY', round(output_y, 2),
      'opportunityCost', round(sy*curvature/sx*power(allocation, curvature - 1), 2),
      'capacityGap', round(gap, 2), 'shiftedCapacityX', round(sx, 2),
      'shiftedCapacityY', round(sy, 2),
      'statusCode', case when q > sx + tolerance_x or gap < -tolerance_y then -1 when abs(gap) <= tolerance_y then 1 else 0 end,
      'valid', 1
    );
  elsif p_model = 'ad-as' then
    pe := (p->>'potentialOutput')::numeric;
    a := (p->>'demandSensitivity')::numeric;
    b := (p->>'supplySensitivity')::numeric;
    demand_base := pe + (p->>'demandShock')::numeric;
    supply_base := pe + (p->>'supplyShock')::numeric;
    price_level := 100 + (demand_base - supply_base)/(a + b);
    q := demand_base - a*(price_level - 100);
    output_gap := (q - pe)/pe * 100;
    return jsonb_build_object(
      'output', round(q, 2), 'priceLevel', round(price_level, 2),
      'outputGap', round(output_gap, 2), 'inflationPressure', round(price_level - 100, 2),
      'unemploymentGap', round(-.5 * output_gap, 2), 'valid', 1
    );
  end if;

  raise exception 'Unsupported model';
end;
$$;

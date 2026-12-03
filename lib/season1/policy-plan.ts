export const planningBudget = 10;
export const tracks = ["产业", "民生", "流通"] as const;
export const indicators = ["供能", "服务", "运力"] as const;

export interface Policy {
  id: string;
  title: string;
  detail: string;
  track: number;
  tier: number;
  cost: number;
  requires: string[];
  effects: [number, number, number];
}

export const policies: Policy[] = [
  {
    id: "grid",
    title: "配电普查",
    detail: "绘制馈线和停电点，优先修复影响最大的支线。",
    track: 0,
    tier: 0,
    cost: 1,
    requires: [],
    effects: [2, 0, 0],
  },
  {
    id: "clinics",
    title: "社区诊所",
    detail: "恢复基层诊疗点，为居民提供就近服务。",
    track: 1,
    tier: 0,
    cost: 1,
    requires: [],
    effects: [0, 2, 0],
  },
  {
    id: "depots",
    title: "物资集散站",
    detail: "把分散货源集中装运，减少车辆空驶。",
    track: 2,
    tier: 0,
    cost: 1,
    requires: [],
    effects: [0, 0, 2],
  },
  {
    id: "microgrid",
    title: "区域微电网",
    detail: "让关键设施在主网中断时仍能获得电力。",
    track: 0,
    tier: 1,
    cost: 2,
    requires: ["grid"],
    effects: [4, 1, 0],
  },
  {
    id: "coldchain",
    title: "疫苗冷链",
    detail: "把诊所接上可靠电源，扩大药品配送范围。",
    track: 1,
    tier: 1,
    cost: 2,
    requires: ["grid", "clinics"],
    effects: [0, 4, 1],
  },
  {
    id: "dispatch",
    title: "联运调度",
    detail: "统一集散站班次，为急需物资预留运力。",
    track: 2,
    tier: 1,
    cost: 2,
    requires: ["depots"],
    effects: [0, 1, 4],
  },
  {
    id: "reserve",
    title: "电网互济",
    detail: "跨区调配备用容量，保障高峰时段供电。",
    track: 0,
    tier: 2,
    cost: 3,
    requires: ["microgrid"],
    effects: [5, 1, 0],
  },
  {
    id: "mobile",
    title: "流动医疗网",
    detail: "将冷链车辆和医疗队编入联运班次，服务偏远地区。",
    track: 1,
    tier: 2,
    cost: 3,
    requires: ["coldchain", "dispatch"],
    effects: [0, 5, 2],
  },
  {
    id: "corridor",
    title: "夜间货运走廊",
    detail: "依托稳定供电和统一调度，为货运增开夜间窗口。",
    track: 2,
    tier: 2,
    cost: 3,
    requires: ["microgrid", "dispatch"],
    effects: [1, 0, 5],
  },
];

export function pointsLeft(plan: string[]) {
  return (
    planningBudget -
    policies.reduce((sum, p) => sum + (plan.includes(p.id) ? p.cost : 0), 0)
  );
}

export function canInvest(plan: string[], policy: Policy) {
  return (
    !plan.includes(policy.id) &&
    policy.cost <= pointsLeft(plan) &&
    policy.requires.every((id) => plan.includes(id))
  );
}

export function restorePlan(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const plan: string[] = [];
  for (const id of value) {
    const policy = policies.find((p) => p.id === id);
    if (policy && canInvest(plan, policy)) plan.push(policy.id);
  }
  return plan;
}

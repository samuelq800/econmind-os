export const planningBudget = 10;
export const tracks = ["Industry", "Public Services", "Transport"] as const;
export const indicators = ["Power supply", "Service access", "Transport capacity"] as const;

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
    title: "Grid Survey",
    detail: "Map distribution lines and outages, then prioritize repairs where they will help most.",
    track: 0,
    tier: 0,
    cost: 1,
    requires: [],
    effects: [2, 0, 0],
  },
  {
    id: "clinics",
    title: "Community Clinics",
    detail: "Reopen local clinics so residents can get basic care close to home.",
    track: 1,
    tier: 0,
    cost: 1,
    requires: [],
    effects: [0, 2, 0],
  },
  {
    id: "depots",
    title: "Freight Depots",
    detail: "Consolidate shipments at shared depots to reduce empty return trips.",
    track: 2,
    tier: 0,
    cost: 1,
    requires: [],
    effects: [0, 0, 2],
  },
  {
    id: "microgrid",
    title: "Regional Microgrids",
    detail: "Keep critical facilities powered when the main grid goes down.",
    track: 0,
    tier: 1,
    cost: 2,
    requires: ["grid"],
    effects: [4, 1, 0],
  },
  {
    id: "coldchain",
    title: "Vaccine Cold Chain",
    detail: "Give clinics reliable power for refrigeration and extend the reach of medical deliveries.",
    track: 1,
    tier: 1,
    cost: 2,
    requires: ["grid", "clinics"],
    effects: [0, 4, 1],
  },
  {
    id: "dispatch",
    title: "Intermodal Dispatch",
    detail: "Coordinate depot schedules and reserve freight capacity for urgent supplies.",
    track: 2,
    tier: 1,
    cost: 2,
    requires: ["depots"],
    effects: [0, 1, 4],
  },
  {
    id: "reserve",
    title: "Shared Grid Reserves",
    detail: "Share spare power across regions to keep supply steady at peak times.",
    track: 0,
    tier: 2,
    cost: 3,
    requires: ["microgrid"],
    effects: [5, 1, 0],
  },
  {
    id: "mobile",
    title: "Mobile Health Network",
    detail: "Coordinate refrigerated vehicles and medical teams to reach remote communities.",
    track: 1,
    tier: 2,
    cost: 3,
    requires: ["coldchain", "dispatch"],
    effects: [0, 5, 2],
  },
  {
    id: "corridor",
    title: "Night Freight Corridor",
    detail: "Use reliable power and coordinated dispatch to open overnight freight slots.",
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

"use client";

import { type ReactNode, useState, useSyncExternalStore } from "react";
import {
  ArrowDown,
  Check,
  Factory,
  HeartPulse,
  LockKeyhole,
  Network,
  ShieldCheck,
  Truck,
  Undo2,
} from "lucide-react";
import {
  canInvest,
  indicators,
  planningBudget,
  pointsLeft,
  policies,
  restorePlan,
  tracks,
} from "@/lib/season1/policy-plan";
import s from "./policy-desk.module.css";

const icons = [Factory, HeartPulse, Truck];
const tiers = ["Foundation", "Expansion", "Integration"];
const byId = new Map(policies.map((policy) => [policy.id, policy]));

function subscribeStorage(update: () => void) {
  window.addEventListener("storage", update);
  return () => window.removeEventListener("storage", update);
}

function readSavedPlan(saved: string | null) {
  try {
    return restorePlan(JSON.parse(saved ?? "[]"));
  } catch {
    return [];
  }
}

export function PolicyDesk({
  storageKey,
  officialOfficeLink,
  pageHeading = false,
}: {
  storageKey: string;
  officialOfficeLink: ReactNode;
  pageHeading?: boolean;
}) {
  const saved = useSyncExternalStore(
    subscribeStorage,
    () => {
      try {
        return sessionStorage.getItem(storageKey) ?? "[]";
      } catch {
        return "[]";
      }
    },
    () => null,
  );
  const [draft, setDraft] = useState<{ key: string; plan: string[] } | null>(
    null,
  );
  const [selected, select] = useState("grid");
  const [notice, announce] = useState("");
  const ready = saved !== null;
  const plan = draft?.key === storageKey ? draft.plan : readSavedPlan(saved);

  function update(next: string[], message: string) {
    setDraft({ key: storageKey, plan: next });
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      message += " Your progress will stay on this page only.";
    }
    announce(message);
  }

  const policy = byId.get(selected)!;
  const remaining = pointsLeft(plan);
  const totals = indicators.map((_, i) =>
    plan.reduce((sum, id) => sum + byId.get(id)!.effects[i], 0),
  );
  const missing = policy.requires.filter((id) => !plan.includes(id));
  const installed = plan.includes(selected);
  const reason = installed
    ? "Funded"
    : missing.length
      ? "Fund prerequisites first"
      : policy.cost > remaining
        ? "Not enough points"
        : `Spend ${policy.cost} ${policy.cost === 1 ? "point" : "points"}`;
  const Heading = pageHeading ? "h1" : "h2";
  const TrackIcon = icons[policy.track];
  return (
    <section lang="en" className={s.desk} aria-label="Policy Desk">
      <header className={s.head}>
        <div className={s.heading}>
          <small>ECONMIND WORLD / SEASON 1</small>
          <Heading>Policy Desk</Heading>
          <p>
            Spend {planningBudget} points to compare energy, public service and
            transport policies.
          </p>
        </div>
        <div className={s.budget}>
          <span>Points left</span>
          <strong>
            {remaining}
            <em> / {planningBudget}</em>
          </strong>
        </div>
      </header>
      <div className={s.boundary}>
        <div>
          <strong>
            <ShieldCheck size={18} aria-hidden="true" /> Practice mode
          </strong>
          <p>
            Practice uses no season funds, changes no World state and produces
            no official receipts.
          </p>
        </div>
        {officialOfficeLink}
      </div>
      <div className={s.metrics} role="group" aria-label="Projected gains">
        {indicators.map((name, i) => (
          <div key={name}>
            <span>{name}</span>
            <strong>+{totals[i]}</strong>
          </div>
        ))}
      </div>
      <div className={s.layout}>
        <div className={s.chart}>
          <div className={s.title}>
            <h3>
              <Network size={19} aria-hidden="true" /> Policy tree
            </h3>
            <span>
              {plan.length} / {policies.length} funded
            </span>
          </div>
          <div className={s.lanes}>
            {tracks.map((track, i) => {
              const Icon = icons[i];
              return (
                <span key={track}>
                  <Icon size={16} aria-hidden="true" />
                  {track}
                </span>
              );
            })}
          </div>
          <div className={s.grid}>
            <svg
              className={s.links}
              viewBox="0 0 6 6"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {policies.flatMap((to) =>
                to.requires.map((id) => {
                  const from = byId.get(id)!;
                  const x = from.track * 2 + 1,
                    y = from.tier * 2 + 1,
                    endX = to.track * 2 + 1,
                    endY = to.tier * 2 + 1;
                  return (
                    <path
                      key={id + to.id}
                      d={`M${x} ${y} C${x} ${y + 1.2} ${endX} ${endY - 1.2} ${endX} ${endY}`}
                      fill="none"
                      vectorEffect="non-scaling-stroke"
                      stroke={
                        plan.includes(id)
                          ? "var(--accent)"
                          : "var(--line-strong)"
                      }
                      strokeDasharray={plan.includes(id) ? undefined : "4 3"}
                    />
                  );
                }),
              )}
            </svg>
            {policies.map((p) => {
              const done = plan.includes(p.id),
                locked = !done && !canInvest(plan, p);
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={selected === p.id}
                  data-done={done}
                  className={s.node}
                  onClick={() => {
                    select(p.id);
                    announce("");
                  }}
                  aria-label={`${p.title}, ${done ? "funded" : locked ? "locked" : "available"}`}
                >
                  <span>
                    {done ? (
                      <Check size={13} aria-hidden="true" />
                    ) : locked ? (
                      <LockKeyhole size={12} aria-hidden="true" />
                    ) : (
                      <span className={s.dot} />
                    )}{" "}
                    {tiers[p.tier]}
                  </span>
                  <b>{p.title}</b>
                  <small>
                    {done
                      ? "Funded"
                      : `${p.cost} ${p.cost === 1 ? "pt" : "pts"}`}
                  </small>
                </button>
              );
            })}
          </div>
        </div>
        <aside className={s.detail} aria-label="Selected policy">
          <div className={s.track}>
            <TrackIcon size={19} aria-hidden="true" />
            {tracks[policy.track]} / {tiers[policy.tier]}
          </div>
          <h3>{policy.title}</h3>
          <p>{policy.detail}</p>
          <div className={s.effects}>
            {policy.effects.map(
              (amount, i) =>
                amount > 0 && (
                  <span key={i}>
                    {indicators[i]} <b>+{amount}</b>
                  </span>
                ),
            )}
          </div>
          <h4>Prerequisites</h4>
          {policy.requires.length ? (
            <ul>
              {policy.requires.map((id) => (
                <li key={id}>
                  <button type="button" onClick={() => select(id)}>
                    {plan.includes(id) ? (
                      <Check size={14} aria-hidden="true" />
                    ) : (
                      <ArrowDown size={14} aria-hidden="true" />
                    )}{" "}
                    {byId.get(id)!.title}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p>No prerequisites.</p>
          )}
          <button
            type="button"
            className={s.invest}
            disabled={!ready || !canInvest(plan, policy)}
            onClick={() =>
              update([...plan, selected], `${policy.title} funded.`)
            }
          >
            {reason}
          </button>
          <button
            type="button"
            className={s.undo}
            disabled={!ready || !plan.length}
            onClick={() =>
              update(
                plan.slice(0, -1),
                `Undid funding for ${byId.get(plan.at(-1)!)!.title}.`,
              )
            }
          >
            <Undo2 size={15} aria-hidden="true" /> Undo last step
          </button>
          <p className={s.note}>
            Your plan is saved in this tab only. Submit official orders from
            your office.
          </p>
          <span role="status" className="sr-only">
            {notice}
          </span>
        </aside>
      </div>
    </section>
  );
}

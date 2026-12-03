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
import { withBasePath } from "@/lib/base-path";
import s from "./policy-desk.module.css";

const icons = [Factory, HeartPulse, Truck];
const tiers = ["基础", "扩展", "协同"];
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
}: {
  storageKey: string;
  officialOfficeLink: ReactNode;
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
      message += "。当前浏览器仅保留本页进度";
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
    ? "已投入"
    : missing.length
      ? "先完成前置政策"
      : policy.cost > remaining
        ? "推演点不足"
        : "试投 " + policy.cost + " 个推演点";
  const TrackIcon = icons[policy.track];
  return (
    <section lang="zh-CN" className={s.desk} aria-label="政策推演台">
      <header
        className={s.head}
        style={{
          backgroundImage: `url("${withBasePath("/league/maps/world-land.svg")}")`,
        }}
      >
        <div className={s.heading}>
          <small>ECONMIND WORLD　/　SEASON 1</small>
          <h2>政策推演台</h2>
          <p>用 {planningBudget} 个推演点比较供能、公共服务和运输方案。</p>
        </div>
        <div className={s.budget}>
          <span>剩余推演点</span>
          <strong>
            {remaining}
            <em> / {planningBudget}</em>
          </strong>
        </div>
      </header>
      <div className={s.boundary}>
        <div>
          <strong>
            <ShieldCheck size={18} aria-hidden="true" /> 仅本地推演
          </strong>
          <p>这里不扣赛季资金、不改变世界状态，也不会生成正式回执。</p>
        </div>
        {officialOfficeLink}
      </div>
      <div className={s.metrics}>
        {indicators.map((name, i) => (
          <div key={name}>
            <span>{name}预估增益</span>
            <strong>+{totals[i]}</strong>
          </div>
        ))}
      </div>
      <div className={s.layout}>
        <div className={s.chart}>
          <div className={s.title}>
            <h3>
              <Network size={19} /> 政策树
            </h3>
            <span>
              {plan.length} / {policies.length} 已投入
            </span>
          </div>
          <div className={s.lanes}>
            {tracks.map((track, i) => {
              const Icon = icons[i];
              return (
                <span key={track}>
                  <Icon size={16} />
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
                      stroke={plan.includes(id) ? "#298173" : "#a0ada3"}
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
                  aria-label={
                    p.title +
                    "，" +
                    (done ? "已投入" : locked ? "待解锁" : "可投入")
                  }
                >
                  <span>
                    {done ? (
                      <Check size={13} />
                    ) : locked ? (
                      <LockKeyhole size={12} />
                    ) : (
                      <span className={s.dot} />
                    )}{" "}
                    {tiers[p.tier]}
                  </span>
                  <b>{p.title}</b>
                  <small>{done ? "已投入" : p.cost + " 点"}</small>
                </button>
              );
            })}
          </div>
        </div>
        <aside className={s.detail} aria-label="选中政策">
          <div className={s.track}>
            <TrackIcon size={19} />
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
          <h4>前置政策</h4>
          {policy.requires.length ? (
            <ul>
              {policy.requires.map((id) => (
                <li key={id}>
                  <button onClick={() => select(id)}>
                    {plan.includes(id) ? (
                      <Check size={14} />
                    ) : (
                      <ArrowDown size={14} />
                    )}{" "}
                    {byId.get(id)!.title}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p>可以直接投入</p>
          )}
          <button
            type="button"
            className={s.invest}
            disabled={!ready || !canInvest(plan, policy)}
            onClick={() => update([...plan, selected], policy.title + "已投入")}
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
                "已撤销" + byId.get(plan.at(-1)!)!.title,
              )
            }
          >
            <Undo2 size={15} /> 撤销上一步
          </button>
          <p className={s.note}>方案仅保存在当前标签页，不会转成正式指令。</p>
          <span role="status" className="sr-only">
            {notice}
          </span>
        </aside>
      </div>
    </section>
  );
}

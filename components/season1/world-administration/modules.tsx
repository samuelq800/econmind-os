"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { readPlayerSeats } from "@/lib/season1/player-seats";
import { buildOrganizationHandoff } from "@/lib/season1/world-administration-handoff";
import { requireSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  getWorldAdministrationAudit,
  type Administration,
  type AuditRow,
  type Change,
} from "@/lib/supabase/season1-world-administration";
import { Season1WorldLaunchPanel } from "../season1-world-launch-panel";
import { actions, explainActionError } from "./actions";
import {
  Badge,
  ChangeValues,
  DefinitionList,
  Modal,
  countries,
  countryNames,
  formatDate,
  human,
  offices,
  officeNames,
  roleNames,
  type GridRow,
} from "./controls";
import s from "./administration.module.css";

export type Section =
  | "overview"
  | "participants"
  | "teams"
  | "countries"
  | "seats"
  | "permissions"
  | "settings"
  | "access"
  | "audit"
  | "runtime";
export type Prepare = (change: Change) => void;
export type Position = { section: Section; filter: string; query: string };
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const countryLabel = (code: string | null | undefined) =>
  code
    ? `${code} · ${countryNames.get(code) ?? "Unknown country"}`
    : "Unallocated";
const statusLabels: Record<string, string> = {
  prospective: "Prospective",
  registered: "Registered",
  withdrawn: "Withdrawn",
  suspended: "Suspended",
  nominated: "Pending binding",
  vacant: "Vacant",
  invalid: "Needs review",
};
const status = (value: string) => statusLabels[value] ?? human(value);
const isTeamActive = (status: string) => status !== "dissolved";
const isTeamReady = (
  data: Administration,
  team: Administration["teams"][number],
) =>
  isTeamActive(team.status) &&
  team.status !== "frozen" &&
  team.memberCount >= data.season.minimumTeamSize &&
  team.readyCount === team.memberCount;
const canWrite = (data: Administration) => data.role !== "observer";
const dataRole = (row: Administration["permissions"][number]) =>
  row.accountStatus === "active" ? roleNames[row.role] : "Account inactive";

type Directory = {
  columns: string[];
  filters: [string, string][];
  rows: GridRow[];
};
export function directory(
  data: Administration,
  section: Section,
): Directory | null {
  const teamById = new Map(data.teams.map((team) => [team.id, team]));
  const personById = new Map(
    data.participants.map((person) => [person.id, person]),
  );
  const byAllocation = new Map(
    data.countries.map((allocation) => [allocation.code, allocation]),
  );
  const bySeat = new Map(
    data.seats.map((seat) => [`${seat.code}.${seat.office}`, seat]),
  );
  switch (section) {
    case "participants":
    case "access": {
      const filters: Directory["filters"] = [
        ["registered", "Registered"],
        ["participating", "Eligible team members"],
        ["suspended", "Suspended"],
        ["withdrawn", "Withdrawn"],
        ["prospective", "Prospective"],
        ["tester", "Approved testers"],
        ["nominated", "Office nominations"],
        ["restricted", "Restricted at OS entry"],
        ["allowed", "Allowed at OS entry"],
      ];
      if (section === "participants") {
        filters.push(
          ...[
            ...new Set(
              data.participants.map((row) => row.school).filter(Boolean),
            ),
          ]
            .sort()
            .map(
              (school) =>
                [`school:${school}`, `School · ${school}`] as [string, string],
            ),
        );
        filters.push(
          ...data.teams
            .filter((team) => isTeamActive(team.status))
            .map(
              (team) =>
                [`team:${team.id}`, `Team · ${team.name}`] as [string, string],
            ),
        );
        filters.push(
          ...countries.map(
            (c) =>
              [`country:${c.code}`, `Country · ${c.name}`] as [string, string],
          ),
        );
        filters.push(
          ...offices.map(
            (o) => [`office:${o.id}`, `Office · ${o.name}`] as [string, string],
          ),
        );
      }
      return {
        columns: [
          "Participant",
          "School",
          "Team",
          "Country",
          "Season status",
          "Pilot access",
          "Nominations",
          "OS entry",
        ],
        filters,
        rows: data.participants.map((row) => {
          const allowed =
            row.eligible && row.tester && data.entry?.state === "open";
          const tags = [
            row.status,
            allowed ? "allowed" : "restricted",
            row.tester ? "tester" : "",
            row.offices.length ? "nominated" : "",
            row.teamId && row.eligible ? "participating" : "",
            `school:${row.school}`,
            `team:${row.teamId}`,
            `country:${row.country}`,
            ...row.offices.map((o) => `office:${o}`),
          ];
          return {
            id: row.id,
            label: row.name ?? "Unnamed account",
            tags,
            search: [
              row.id,
              row.email,
              ...row.offices.map((o) => officeNames.get(o)),
            ].join(" "),
            values: [
              row.school ?? "—",
              teamById.get(row.teamId ?? "")?.name ?? "Unattached",
              countryLabel(row.country),
              status(row.status),
              row.tester ? "Tester" : "—",
              row.offices.length,
              allowed
                ? "Eligible · World check required"
                : !row.eligible
                  ? "Account or season restricted"
                  : !data.entry
                    ? "Entry unavailable"
                    : data.entry.state !== "open"
                      ? human(data.entry.state)
                      : "Tester approval required",
            ],
          };
        }),
      };
    }
    case "teams":
      return {
        columns: [
          "Team",
          "Status",
          "Members",
          "Ready",
          "School",
          "Language",
          "Preference",
          "Assigned country",
          "Applications",
        ],
        filters: [
          ["active", "Current teams"],
          ["ready", "Ready"],
          ["unassigned", "Without a country"],
          ["conflict", "Needs review"],
          ["locked", "Recruitment locked"],
          ["dissolved", "Dissolved"],
          ["pending", "Applications pending"],
        ],
        rows: data.teams.map((team) => {
          const conflict =
            !!team.country &&
            (team.status === "dissolved" ||
              team.memberCount === 0 ||
              !data.participants.some(
                (p) =>
                  p.id === team.captainId &&
                  p.teamId === team.id &&
                  p.teamRole === "captain" &&
                  p.eligible,
              ));
          return {
            id: team.id,
            label: team.name,
            search: [
              team.id,
              team.description,
              personById.get(team.captainId)?.name,
            ].join(" "),
            tags: [
              team.status,
              isTeamActive(team.status) ? "active" : "",
              isTeamReady(data, team) ? "ready" : "",
              isTeamActive(team.status) && !team.country ? "unassigned" : "",
              team.locked ? "locked" : "",
              conflict ? "conflict" : "",
              team.pendingCount ? "pending" : "",
            ],
            values: [
              conflict ? "Needs review" : human(team.status),
              team.memberCount,
              team.readyCount,
              team.school ?? "—",
              team.language,
              team.preference ? countryLabel(team.preference) : "—",
              countryLabel(team.country),
              team.pendingCount,
            ],
          };
        }),
      };
    case "countries":
      return {
        columns: [
          "Country",
          "Regions",
          "Assigned team",
          "Members",
          "Nominated",
          "Vacant",
          "Allocation",
          "Runtime binding",
        ],
        filters: [
          ["assigned", "Allocated"],
          ["unassigned", "Unallocated"],
          ["locked", "Allocation locked"],
          ["conflict", "Needs review"],
        ],
        rows: countries.map((c) => {
          const a = byAllocation.get(c.code),
            team = teamById.get(a?.teamId ?? "");
          const seats = data.seats.filter((seat) => seat.code === c.code);
          const conflict =
            !!a &&
            (!team ||
              team.status === "dissolved" ||
              team.memberCount === 0 ||
              seats.some((seat) => !seat.valid));
          return {
            id: c.code,
            label: countryLabel(c.code),
            tags: [
              a ? "assigned" : "unassigned",
              a?.locked ? "locked" : "",
              conflict ? "conflict" : "",
            ],
            search: [c.id, ...c.regions].join(" "),
            values: [
              c.regions.length,
              team?.name ?? "—",
              team?.memberCount ?? 0,
              seats.length,
              offices.length - seats.length,
              conflict
                ? "Needs review"
                : a
                  ? a.locked
                    ? "Locked"
                    : "Allocated"
                  : "Unallocated",
              seats.length ? "Unverified" : "—",
            ],
          };
        }),
      };
    case "seats":
      return {
        columns: [
          "Office",
          "Country",
          "Team",
          "Nominee",
          "Organization",
          "Runtime binding",
        ],
        filters: [
          ["nominated", "Nominated"],
          ["vacant", "Vacant"],
          ["invalid", "Needs review"],
          ...offices.map((o) => [o.id, o.name] as [string, string]),
        ],
        rows: countries.flatMap((c) =>
          offices.map((o) => {
            const key = `${c.code}.${o.id}`,
              seat = bySeat.get(key),
              allocation = byAllocation.get(c.code);
            return {
              id: key,
              label: o.name,
              search: [c.id, o.id, seat?.userId].join(" "),
              tags: [
                o.id,
                seat ? "nominated" : "vacant",
                seat && !seat.valid ? "invalid" : "",
              ],
              values: [
                countryLabel(c.code),
                teamById.get(allocation?.teamId ?? "")?.name ?? "—",
                personById.get(seat?.userId ?? "")?.name ?? "—",
                seat ? (seat.valid ? "Nominated" : "Needs review") : "Vacant",
                seat ? "Unverified" : "—",
              ],
            };
          }),
        ),
      };
    case "permissions":
      return {
        columns: ["Account", "Management role", "Authority", "Account status"],
        filters: [
          ["supreme", "Supreme administrators"],
          ["administrator", "World administrators"],
          ["observer", "World observers"],
        ],
        rows: data.permissions.map((row) => ({
          id: row.id,
          label: row.name ?? "Unnamed account",
          search: row.id,
          tags: [row.role],
          values: [
            dataRole(row),
            row.platformAuthority ? "Platform governance" : "Season 1 grant",
            human(row.accountStatus),
          ],
        })),
      };
    default:
      return null;
  }
}

export function Overview({
  data,
  go,
}: {
  data: Administration;
  go: (section: Section, filter?: string) => void;
}) {
  const teamTotal = data.teams.filter((team) =>
    isTeamActive(team.status),
  ).length;
  const ready = data.teams.filter((team) => isTeamReady(data, team)).length;
  const participating = data.participants.filter(
    (row) => row.eligible && row.teamId,
  ).length;
  const registered = data.participants.filter(
    (row) => row.status === "registered",
  ).length;
  const teamsWithoutCountry = data.teams.filter(
    (team) => isTeamActive(team.status) && !team.country,
  ).length;
  const testers = data.participants.filter((row) => row.tester).length;
  const conflictSeats = data.seats.filter((seat) => !seat.valid).length;
  const conflictCountries =
    directory(data, "countries")?.rows.filter((row) =>
      row.tags.includes("conflict"),
    ).length ?? 0;
  const stats: [string, number | string, Section, string?][] = [
    ["Registered participants", registered, "participants", "registered"],
    ["Eligible team members", participating, "participants", "participating"],
    ["Current teams", teamTotal, "teams", "active"],
    ["Ready teams", ready, "teams", "ready"],
    ["Teams without a country", teamsWithoutCountry, "teams", "unassigned"],
    ["Allocated countries", data.countries.length, "countries", "assigned"],
    [
      "Unallocated countries",
      countries.length - data.countries.length,
      "countries",
      "unassigned",
    ],
    ["Office nominations", data.seats.length, "seats", "nominated"],
    [
      "Vacant offices",
      countries.length * offices.length - data.seats.length,
      "seats",
      "vacant",
    ],
    ["Allocation issues", conflictCountries, "countries", "conflict"],
    ["Nomination issues", conflictSeats, "seats", "invalid"],
    ["Approved testers", testers, "access", "tester"],
  ];
  const progress: [string, string, Section][] = [
    [
      "Participant Registration",
      count(registered, "registration"),
      "participants",
    ],
    ["Team Formation", `${ready} / ${teamTotal} ready`, "teams"],
    [
      "Country Assignment",
      `${data.countries.length} / ${countries.length} allocated`,
      "countries",
    ],
    [
      "Office Assignment",
      `${data.seats.length} / ${countries.length * offices.length} nominated`,
      "seats",
    ],
    [
      "Permission Validation",
      count(
        data.permissions.filter((p) => p.accountStatus === "active").length,
        "active grant",
      ),
      "permissions",
    ],
    ["Runtime Binding", "Awaiting World readback", "runtime"],
  ];
  return (
    <>
      <div className={`${s.panel} ${s.metrics}`}>
        {stats.map(([label, value, section, filter]) => (
          <button
            key={label}
            type="button"
            className={s.metric}
            onClick={() => go(section, filter)}
          >
            <strong>{value}</strong>
            {label}
          </button>
        ))}
      </div>
      <section className={`${s.panel} ${s.pad}`}>
        <h3 className="font-bold">Season Preparation Progress</h3>
        <div className={`${s.progress} mt-2`}>
          {progress.map(([label, value, section]) => (
            <div key={label}>
              <button
                type="button"
                onClick={() => go(section)}
                className="text-left font-semibold text-[var(--accent-strong)]"
              >
                {label}
              </button>
              <p className={s.muted}>{value}</p>
            </div>
          ))}
        </div>
        <p className={`${s.muted} mt-3`}>
          {conflictSeats + conflictCountries
            ? `${count(conflictCountries, "allocation issue")} and ${count(conflictSeats, "nomination issue")} need review.`
            : "No allocation or nomination issues detected in this snapshot."}
        </p>
        <p className={s.muted}>
          Runtime:{" "}
          {data.runtime
            ? "A launch check is on record. Review its age and result under Runtime Connection."
            : "No verified launch check on record."}
        </p>
      </section>
      <AuditLog data={data} compact />
    </>
  );
}

export function RecordDetails({
  data,
  section,
  id,
  close,
  prepare,
}: {
  data: Administration;
  section: Section;
  id: string;
  close: () => void;
  prepare: Prepare;
}) {
  const action = (change: Change, label?: string) =>
    canWrite(data) &&
    (!actions[change.action]?.supreme || data.role === "supreme") && (
      <Button variant="secondary" onClick={() => prepare(change)}>
        {label ?? actions[change.action]?.label}
      </Button>
    );
  const teamName = (id: string | null | undefined) =>
    data.teams.find((t) => t.id === id)?.name ?? "Unattached";
  const personName = (id: string | null | undefined) =>
    data.participants.find((p) => p.id === id)?.name ?? "Unnamed account";
  let title = "",
    details: [string, ReactNode][] = [];
  let extra: ReactNode = null;
  if (section === "participants" || section === "access") {
    const member = data.participants.find((p) => p.id === id);
    if (!member) return null;
    title = member.name ?? "Participant";
    details = [
      ["Account ID", member.id],
      ["Account status", human(member.accountStatus)],
      ["School", member.school],
      ["Season membership", status(member.status)],
      ["Team", teamName(member.teamId)],
      ["Team role", human(member.teamRole)],
      ["Country", countryLabel(member.country)],
      [
        "Office nominations",
        member.offices.map((o) => officeNames.get(o)).join(", ") || "None",
      ],
      ["Pilot", member.tester ? "Approved tester" : "Outside pilot"],
      ["Season eligibility", member.eligible ? "Eligible" : "Restricted"],
      [
        "Runtime authorization",
        "Unverified. World confirms it with the player’s verified session.",
      ],
    ];
    if (member.email) details.splice(1, 0, ["Account email", member.email]);
    extra = (
      <div className="mt-4 flex flex-wrap gap-2">
        {action({
          action: "participant.set",
          user: id,
          value: member.status === "suspended" ? "registered" : "suspended",
        })}
        {action({ action: "team.move", user: id, target: member.teamId ?? "" })}
        {action({
          action: "tester.set",
          user: id,
          value: String(!member.tester),
        })}
      </div>
    );
  } else if (section === "teams") {
    const team = data.teams.find((t) => t.id === id);
    if (!team) return null;
    const roster = data.participants.filter((p) => p.teamId === id);
    title = team.name;
    details = [
      ["Team ID", id],
      ["School", team.school],
      ["Captain", personName(team.captainId)],
      ["Status", human(team.status)],
      ["Roster", `${team.memberCount} of ${team.capacity}`],
      ["Recruitment", team.locked ? "Locked" : human(team.recruitment)],
      ["Ready", team.readyCount],
      ["Language", team.language],
      [
        "Country preference",
        team.preference ? countryLabel(team.preference) : "None",
      ],
      ["Allocated country", countryLabel(team.country)],
      ["Description", team.description || "None"],
      ["Team style", human(team.style)],
    ];
    extra = (
      <>
        <h4 className="mt-4 font-bold">Team members</h4>
        <ul className="mt-2 space-y-2">
          {roster.map((p) => (
            <li className="flex flex-wrap items-center gap-2" key={p.id}>
              <span>
                {p.name ?? "Unnamed account"} · {human(p.teamRole)}
              </span>
              <Badge tone={p.ready ? "good" : undefined}>
                {p.ready ? "Ready" : "Not ready"}
              </Badge>
              {p.teamRole !== "captain" &&
                action(
                  { action: "team.captain", team: id, user: p.id },
                  "Appoint captain",
                )}
            </li>
          ))}
        </ul>
        <h4 className="mt-4 font-bold">Pending applications</h4>
        {team.pendingCount ? (
          <ul className="mt-2 space-y-2">
            {data.applications
              .filter((a) => a.teamId === id)
              .map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-2">
                  <span>
                    {personName(a.userId)} · {formatDate(a.createdAt)}
                  </span>
                  {action(
                    {
                      action: "team.application",
                      application: a.id,
                      value: "accepted",
                    },
                    "Accept",
                  )}
                  {action(
                    {
                      action: "team.application",
                      application: a.id,
                      value: "rejected",
                    },
                    "Reject",
                  )}
                </li>
              ))}
          </ul>
        ) : (
          <p className={s.muted}>No pending applications.</p>
        )}
        {isTeamActive(team.status) && (
          <div className="mt-4 flex flex-wrap gap-2">
            {action({
              action: "team.update",
              team: id,
              name: team.name,
              description: team.description,
              language: team.language,
              recruitment: team.recruitment,
              style: team.style,
            })}
            {action({
              action: "team.lock",
              team: id,
              value: String(!team.locked),
            })}
            {action({ action: "team.merge", team: id })}
            {action({ action: "team.dissolve", team: id })}
          </div>
        )}
      </>
    );
  } else if (section === "countries") {
    const country = countries.find((c) => c.code === id);
    if (!country) return null;
    const a = data.countries.find((x) => x.code === id),
      nominations = data.seats.filter((x) => x.code === id);
    const preferred = data.teams.find(
      (t) => t.preference === id && isTeamActive(t.status),
    );
    title = countryLabel(id);
    details = [
      ["Country ID", country.id],
      ["Registry regions", country.regions.join(", ")],
      ["Assigned team", a ? teamName(a.teamId) : "Unallocated"],
      [
        "Team members",
        data.participants
          .filter((p) => p.teamId && p.teamId === a?.teamId)
          .map((p) => p.name ?? "Unnamed")
          .join(", ") || "None",
      ],
      ["Captain selection", preferred?.name ?? "None"],
      ["Nominated offices", nominations.length],
      ["Vacant offices", offices.length - nominations.length],
      ["Allocation lock", a ? (a.locked ? "Locked" : "Unlocked") : "—"],
      ["Assignment method", a ? human(a.method) : "—"],
      [
        "Runtime binding",
        nominations.length
          ? "Awaiting independent World readback"
          : "No OS nominations",
      ],
    ];
    extra = (
      <div className="mt-4 flex flex-wrap gap-2">
        <a
          className="self-center text-sm font-semibold text-[var(--accent-strong)] underline"
          href={`https://world.econmind.group/?atlas=explorer&country=${id}`}
          target="_blank"
          rel="noreferrer"
        >
          Open country map ↗
        </a>
        {preferred &&
          !a &&
          action({ action: "country.assign", country: id, team: preferred.id })}
        {a &&
          (!a.locked || data.role === "supreme") &&
          action({
            action: "country.lock",
            team: a.teamId,
            value: String(!a.locked),
          })}
        {a && !a.locked && action({ action: "country.remove", team: a.teamId })}
      </div>
    );
  } else if (section === "seats") {
    const [code, key] = id.split("."),
      office = offices.find((o) => o.id === key);
    if (!office) return null;
    const nomination = data.seats.find(
      (o) => o.code === code && o.office === key,
    );
    const allocation = data.countries.find((c) => c.code === code);
    title = office.name;
    details = [
      ["Country", countryLabel(code)],
      [
        "Assigned team",
        allocation ? teamName(allocation.teamId) : "Unallocated",
      ],
      [
        "Office nomination",
        nomination ? personName(nomination.userId) : "Vacant",
      ],
      [
        "Organization status",
        nomination
          ? nomination.valid
            ? "Nominated"
            : "Needs review"
          : "Vacant",
      ],
      ["Runtime binding", nomination ? "Unverified" : "No OS nomination"],
      ["Actual operation rights", "World authorizes operations per request."],
    ];
    extra = (
      <>
        <h4 className="mt-4 font-bold">Office capabilities</h4>
        <ul className="mt-1 list-disc pl-5 text-sm">
          {office.capabilities.map((c) => (
            <li key={c}>{human(c)}</li>
          ))}
        </ul>
        {allocation && (
          <div className="mt-4 flex flex-wrap gap-2">
            {nomination ? (
              <>
                {action({
                  action: "seat.replace",
                  country: code,
                  office: key,
                  user: nomination.userId,
                })}
                {action({
                  action: "seat.transfer",
                  country: code,
                  office: key,
                })}
                {action({ action: "seat.revoke", country: code, office: key })}
              </>
            ) : (
              action({ action: "seat.assign", country: code, office: key })
            )}
          </div>
        )}
      </>
    );
  } else if (section === "permissions") {
    const grant = data.permissions.find((p) => p.id === id);
    if (!grant) return null;
    title = grant.name ?? "Administrator";
    details = [
      ["Account ID", id],
      ["Management role", roleNames[grant.role]],
      ["Account status", human(grant.accountStatus)],
      [
        "Scope",
        grant.platformAuthority ? "Platform governance" : "Season 1 management",
      ],
    ];
    if (!grant.platformAuthority)
      extra = (
        <div className="mt-4">
          {action({ action: "permission.set", user: id, value: grant.role })}
        </div>
      );
  }
  return (
    <Modal title={title} drawer close={close}>
      <DefinitionList data={details} />
      {extra}
    </Modal>
  );
}

export function AuditLog({
  data,
  compact = false,
  initialSearch = "",
}: {
  data: Administration;
  compact?: boolean;
  initialSearch?: string;
}) {
  const [rows, setRows] = useState<AuditRow[]>();
  const [error, setError] = useState(false);
  const [search, setSearch] = useState(initialSearch);
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [cursor, setCursor] = useState<(number | undefined)[]>([undefined]);
  const [selected, setSelected] = useState<AuditRow>();
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let current = true;
    const timer = window.setTimeout(() => {
      const countryMatch = countries.find(
        (country) => country.name.toLowerCase() === search.trim().toLowerCase(),
      );
      void getWorldAdministrationAudit({
        before: cursor.at(-1),
        search: countryMatch?.code ?? search,
        action,
        from: from ? from + "T00:00:00Z" : "",
        to: to
          ? new Date(Date.parse(to + "T00:00:00Z") + 86400000).toISOString()
          : "",
      }).then(
        (value) => {
          if (current) {
            setRows(value);
            setError(false);
          }
        },
        () => {
          if (current) {
            setRows(undefined);
            setError(true);
          }
        },
      );
    }, 150);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [data.readAt, cursor, search, action, from, to, refresh]);
  function start() {
    setRows(undefined);
    setError(false);
    setCursor([undefined]);
  }
  const visible = rows?.slice(0, compact ? 5 : 50);
  return (
    <section
      className={`${s.panel} ${s.pad}`}
      aria-label={
        compact ? "Recent administrator activity" : "Administrator audit log"
      }
    >
      {compact ? (
        <h3 className="font-bold">Recent administrator activity</h3>
      ) : (
        <div className={s.toolbar}>
          <label>
            Actor, country, team or user
            <input
              type="search"
              value={search}
              onChange={(event) => {
                start();
                setSearch(event.target.value);
              }}
            />
          </label>
          <label>
            Action type
            <select
              value={action}
              onChange={(event) => {
                start();
                setAction(event.target.value);
              }}
            >
              <option value="">All actions</option>
              {[
                ...Object.keys(actions),
                "entry.changed",
                "tester.changed",
                "season.lobby_schedule",
                "launch.decision",
                "seat.roster_departure",
                "batch.rejected",
              ].map((value) => (
                <option key={value} value={value}>
                  {actions[value]?.label ?? human(value)}
                </option>
              ))}
            </select>
          </label>
          <label>
            From (UTC)
            <input
              type="date"
              value={from}
              onChange={(event) => {
                start();
                setFrom(event.target.value);
              }}
            />
          </label>
          <label>
            Through (UTC)
            <input
              type="date"
              value={to}
              onChange={(event) => {
                start();
                setTo(event.target.value);
              }}
            />
          </label>
        </div>
      )}
      {error ? (
        <div role="alert">
          <p className={s.error}>The audit log could not be read.</p>
          <Button
            variant="secondary"
            onClick={() => {
              setRows(undefined);
              setError(false);
              setRefresh((x) => x + 1);
            }}
          >
            Retry audit
          </Button>
        </div>
      ) : !visible ? (
        <p className={s.muted} role="status">
          Loading the audit log…
        </p>
      ) : visible.length === 0 ? (
        <p className={s.muted} role="status">
          No administrator operations match this view.
        </p>
      ) : (
        <div
          className={`${s.scroll} mt-2`}
          tabIndex={0}
          role="region"
          aria-label="Audit entries"
        >
          <table className={s.table}>
            <thead>
              <tr>
                <th>Time</th>
                <th>Action</th>
                <th>Actor</th>
                <th>Object</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.id}>
                  <td>
                    <time dateTime={row.created_at}>
                      {formatDate(row.created_at)}
                    </time>
                  </td>
                  <td>
                    <button type="button" onClick={() => setSelected(row)}>
                      {actions[row.action]?.label ?? human(row.action)}
                    </button>
                  </td>
                  <td>{row.actor_name ?? "System"}</td>
                  <td>
                    {row.country_code
                      ? countryLabel(row.country_code)
                      : (data.teams.find((t) => t.id === row.team_id)?.name ??
                        data.participants.find((p) => p.id === row.user_id)
                          ?.name ??
                        (row.subject === row.user_id ||
                        row.subject === row.team_id
                          ? "Account or team"
                          : row.subject))}
                  </td>
                  <td>
                    <Badge tone={row.result === "applied" ? "good" : "issue"}>
                      {human(row.result)}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!compact && (
        <div className="mt-3 flex gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={cursor.length === 1}
            onClick={() => {
              setRows(undefined);
              setCursor(cursor.slice(0, -1));
            }}
          >
            Newer
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={(rows?.length ?? 0) <= 50}
            onClick={() => {
              const id = rows?.[49]?.id;
              if (id) {
                setRows(undefined);
                setCursor([...cursor, id]);
              }
            }}
          >
            Older
          </Button>
        </div>
      )}
      {selected && (
        <Modal
          title={actions[selected.action]?.label ?? human(selected.action)}
          close={() => setSelected(undefined)}
        >
          <DefinitionList
            data={[
              ["Audit ID", selected.id],
              ["Time", formatDate(selected.created_at)],
              ["Actor", selected.actor_name ?? "System"],
              ["Result", human(selected.result)],
              ["Batch reference", selected.batch_id],
              [
                "Failure",
                selected.failure_reason
                  ? explainActionError(selected.failure_reason)
                  : "—",
              ],
            ]}
          />
          <div className={`${s.fields} mt-4 text-sm`}>
            <div>
              <h4 className="font-bold">Before</h4>
              <ChangeValues state={selected.before_state} data={data} />
            </div>
            <div>
              <h4 className="font-bold">After</h4>
              <ChangeValues state={selected.after_state} data={data} />
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}

export function Settings({
  data,
  prepare,
}: {
  data: Administration;
  prepare: Prepare;
}) {
  const season = data.season;
  const fields: [string, string, string | null][] = [
    ["name", "Season name", season.name],
    ["lobbyOpensAt", "Team Lobby opening", season.lobbyOpensAt],
    ["registrationStartsAt", "Registration opens", season.registrationStartsAt],
    ["registrationEndsAt", "Registration closes", season.registrationEndsAt],
    ["countryStartsAt", "Country selection opens", season.countryStartsAt],
    ["countryEndsAt", "Country selection closes", season.countryEndsAt],
  ];
  return (
    <>
      <section className={`${s.panel} ${s.pad}`}>
        <h3 className="font-bold">Season calendar</h3>
        <dl className={s.detailList}>
          {fields.map(([key, label, value]) => (
            <div key={key}>
              <dt>{label}</dt>
              <dd className="flex flex-wrap items-center justify-between gap-2">
                {key === "name" ? value : formatDate(value)}
                {canWrite(data) && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      prepare({
                        action: "season.set",
                        field: key,
                        ...(key === "name"
                          ? { name: value ?? "" }
                          : {
                              value: value
                                ? new Date(value).toISOString().slice(0, 16)
                                : "",
                            }),
                      })
                    }
                  >
                    Edit {label.toLowerCase()}
                  </Button>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section className={`${s.panel} ${s.pad}`}>
        <h3 className="mb-3 font-bold">Preparation rules</h3>
        <DefinitionList
          data={[
            ["Season phase", human(season.phase)],
            [
              "Team sizes",
              `${season.minimumTeamSize}–${season.maximumTeamSize} members`,
            ],
            [
              "Country selection",
              "Locked recruitment and at least 3 team members",
            ],
            [
              "Allocation locks",
              count(
                data.countries.filter((c) => c.locked).length,
                "locked allocation",
              ),
            ],
            [
              "Office nominations",
              "An eligible member of the assigned team. A country may have one nominee per office.",
            ],
            [
              "Simulation clock",
              "Managed separately in World. Its current runtime state has not been verified.",
            ],
          ]}
        />
      </section>
    </>
  );
}

export function AccessStatus({
  data,
  platformAdmin,
  prepare,
}: {
  data: Administration;
  platformAdmin: boolean;
  prepare: Prepare;
}) {
  const opening = Date.parse(data.season.lobbyOpensAt),
    snapshot = Date.parse(data.readAt);
  return (
    <>
      <section className={`${s.panel} ${s.pad}`}>
        <DefinitionList
          data={[
            [
              "Team Lobby",
              Number.isFinite(opening)
                ? opening <= snapshot
                  ? "Open"
                  : "Scheduled"
                : "Unavailable",
            ],
            [
              "Player entry",
              data.entry
                ? data.entry.state === "open"
                  ? "Pilot access"
                  : human(data.entry.state)
                : "Unavailable",
            ],
            [
              "Season eligibility",
              count(
                data.participants.filter(
                  (p) => p.eligible && p.status === "registered",
                ).length,
                "registered eligible player",
              ),
            ],
            [
              "Office nomination",
              count(
                data.seats.filter((p) => p.valid).length,
                "valid nomination",
              ),
            ],
            [
              "Actual World authority",
              "Requires individual World verification",
            ],
            ["Simulation clock", "Not verified in this workspace"],
          ]}
        />
        {data.entry && canWrite(data) && (
          <div className="mt-3 flex gap-2">
            <Button
              variant="secondary"
              disabled={data.entry.state === "open"}
              onClick={() => prepare({ action: "entry.set", value: "open" })}
            >
              Open player entry
            </Button>
            <Button
              variant="secondary"
              disabled={data.entry.state === "paused"}
              onClick={() => prepare({ action: "entry.set", value: "paused" })}
            >
              Pause player entry
            </Button>
            <Button
              variant="secondary"
              onClick={() => prepare({ action: "tester.set", value: "true" })}
            >
              Manage testers
            </Button>
          </div>
        )}
      </section>
      {platformAdmin && canWrite(data) && (
        <Season1WorldLaunchPanel refreshKey={Date.parse(data.readAt)} />
      )}
    </>
  );
}

type Probe =
  | { state: "checking" }
  | { state: "not-run" | "unavailable" | "no-seat" }
  | { state: "reachable"; worldId: string; seats: number };
export function RuntimeConnection({ data }: { data: Administration }) {
  const [probe, setProbe] = useState<Probe>({ state: "not-run" });
  async function verify() {
    setProbe({ state: "checking" });
    try {
      const { data: session, error } =
        await requireSupabaseBrowserClient().auth.getSession();
      if (error || !session.session) throw new Error("Sign in again.");
      const response = await readPlayerSeats(
        session.session.user.id,
        session.session.access_token,
        AbortSignal.timeout(6000),
      );
      setProbe(
        response.seats.length
          ? {
              state: "reachable",
              worldId: response.seats[0].worldId,
              seats: response.seats.length,
            }
          : { state: "no-seat" },
      );
    } catch {
      setProbe({ state: "unavailable" });
    }
  }
  const [handoffError, setHandoffError] = useState(false);
  function exportPreparation() {
    try {
      const file = new Blob(
        [JSON.stringify(buildOrganizationHandoff(data), null, 2) + "\n"],
        { type: "application/json" },
      );
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = "season-1-organization-preparation.json";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 500);
      setHandoffError(false);
    } catch {
      setHandoffError(true);
    }
  }
  const launch = data.runtime;
  return (
    <>
      <section className={`${s.panel} ${s.pad}`}>
        <h3 className="mb-2 font-bold">World readback</h3>
        <DefinitionList
          data={[
            [
              "World ID",
              probe.state === "reachable"
                ? probe.worldId
                : (launch?.worldId ?? "Not verified"),
            ],
            [
              "Current-seat endpoint",
              probe.state === "reachable" || probe.state === "no-seat"
                ? "Responded"
                : probe.state === "unavailable"
                  ? "Unavailable"
                  : probe.state === "checking"
                    ? "Checking"
                    : "Not checked",
            ],
            [
              "Identity verification",
              probe.state === "reachable"
                ? "Verified for your session"
                : probe.state === "no-seat"
                  ? "World returned no current seat"
                  : "Unverified",
            ],
            [
              "Your readable seats",
              probe.state === "reachable"
                ? probe.seats
                : probe.state === "no-seat"
                  ? "0"
                  : "Unknown",
            ],
            [
              "Admin binding endpoint",
              "No trusted administrative readback configured",
            ],
            [
              "Pending OS nominations",
              data.seats.filter((seat) => seat.valid).length,
            ],
            [
              "Nominations needing review",
              data.seats.filter((seat) => !seat.valid).length,
            ],
            [
              "World binding totals",
              "Unknown without authenticated administrative readback",
            ],
          ]}
        />
        <Button
          type="button"
          className="mt-4"
          variant="secondary"
          disabled={probe.state === "checking"}
          onClick={() => void verify()}
        >
          Check my World connection
        </Button>
        {data.role === "supreme" && (
          <Button
            type="button"
            className="mt-4 ml-2"
            variant="secondary"
            onClick={exportPreparation}
          >
            Export preparation manifest
          </Button>
        )}
        {handoffError && (
          <p role="alert" className={s.error}>
            Check the country registry and refresh the workspace before
            exporting.
          </p>
        )}
        {probe.state === "unavailable" && (
          <p role="status" className={`${s.error} mt-3`}>
            The current-seat endpoint could not be verified. Season preparation
            is still available.
          </p>
        )}
      </section>
      <section className={`${s.panel} ${s.pad}`}>
        <h3 className="mb-2 font-bold">Last trusted launch check</h3>
        {launch ? (
          <DefinitionList
            data={[
              ["Last confirmed", formatDate(launch.checkedAt)],
              [
                "Database connected",
                launch.databaseConnected ? "Verified" : "Not verified",
              ],
              [
                "Opening evidence",
                launch.openingVerified ? "Verified" : "Not verified",
              ],
              [
                "Runtime authorized",
                launch.runtimeAuthorized
                  ? "Verified by release chain"
                  : "Not verified",
              ],
            ]}
          />
        ) : (
          <p className={s.muted}>
            No verified launch check has been published.
          </p>
        )}
      </section>
    </>
  );
}

export function CountryProposal({
  data,
  close,
  review,
}: {
  data: Administration;
  close: () => void;
  review: (changes: Change[]) => void;
}) {
  const selectedCountries = new Set(
    data.countries.map((allocation) => allocation.code),
  );
  const teams = data.teams.filter(
    (team) =>
      !team.country &&
      team.preference &&
      team.locked &&
      team.memberCount >= 3 &&
      team.memberCount <= data.season.maximumTeamSize &&
      team.capacity === data.season.maximumTeamSize &&
      !selectedCountries.has(team.preference) &&
      !["dissolved", "frozen"].includes(team.status) &&
      data.participants.filter(
        (player) => player.teamId === team.id && player.eligible,
      ).length === team.memberCount &&
      data.participants.some(
        (player) =>
          player.id === team.captainId &&
          player.teamId === team.id &&
          player.teamRole === "captain",
      ),
  );
  const [ignored, setIgnored] = useState<string[]>([]);
  const [reference, setReference] = useState("");
  const changes = teams.filter((team) => !ignored.includes(team.id));
  return (
    <Modal title="Country assignment proposal" close={close}>
      <p className={s.muted}>
        Review eligible captain selections. Existing allocations are excluded.
      </p>
      {!changes.length && !teams.length ? (
        <p className="mt-4">
          No eligible, unallocated captain selections were found.
        </p>
      ) : (
        <form
          className={s.form}
          onSubmit={(event) => {
            event.preventDefault();
            review(
              changes.map((team) => ({
                action: "country.assign",
                team: team.id,
                country: team.preference!,
                reference: reference.trim(),
              })),
            );
          }}
        >
          <ul className="my-3 divide-y divide-[var(--line)]">
            {teams.map((team) => (
              <li key={team.id} className="py-2">
                <label className="!flex !flex-row items-center">
                  <input
                    type="checkbox"
                    className="!h-auto"
                    checked={!ignored.includes(team.id)}
                    onChange={() =>
                      setIgnored(
                        ignored.includes(team.id)
                          ? ignored.filter((id) => id !== team.id)
                          : [...ignored, team.id],
                      )
                    }
                  />
                  {team.name} → {countryLabel(team.preference)}
                </label>
              </li>
            ))}
          </ul>
          <label>
            Owner confirmation reference
            <input
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              required
              maxLength={256}
            />
          </label>
          <Button type="submit" disabled={!changes.length || !reference.trim()}>
            Preview {changes.length} allocations
          </Button>
        </form>
      )}
    </Modal>
  );
}

type CsvRows = (string | number | boolean | null)[][];
export function exportDirectory(
  data: Administration,
  section: Section,
  ids: string[],
): CsvRows | null {
  const include = new Set(ids);
  if (section === "teams") {
    const records: CsvRows = [
      [
        "team_id",
        "team",
        "capacity",
        "school",
        "language",
        "status",
        "captain_id",
        "country",
        "preferred_country",
        "participant_id",
        "participant",
        "participant_school",
        "team_role",
        "ready",
      ],
    ];
    for (const team of data.teams) {
      if (!include.has(team.id)) continue;
      const prefix = [
        team.id,
        team.name,
        team.capacity,
        team.school,
        team.language,
        team.status,
        team.captainId,
        team.country,
        team.preference,
      ];
      const members = data.participants.filter(
        (member) => member.teamId === team.id,
      );
      if (!members.length)
        records.push([...prefix, null, null, null, null, null]);
      for (const member of members)
        records.push([
          ...prefix,
          member.id,
          member.name,
          member.school,
          member.teamRole,
          member.ready,
        ]);
    }
    return records;
  }
  if (section === "participants" || section === "access")
    return [
      [
        "user_id",
        "name",
        "school",
        "team_id",
        "team_role",
        "season_status",
        "account_status",
        "eligible",
        "tester",
        "country_code",
        "office_nominations",
      ],
      ...data.participants
        .filter((player) => include.has(player.id))
        .map((p) => [
          p.id,
          p.name,
          p.school,
          p.teamId,
          p.teamRole,
          p.status,
          p.accountStatus,
          p.eligible,
          p.tester,
          p.country,
          p.offices.join("|"),
        ]),
    ];
  if (section === "countries")
    return [
      [
        "country_code",
        "country_id",
        "country",
        "regions",
        "team_id",
        "preference_team_id",
        "locked",
        "method",
        "confirmed_at",
      ],
      ...countries
        .filter((country) => include.has(country.code))
        .map((c) => {
          const a = data.countries.find((x) => x.code === c.code);
          return [
            c.code,
            c.id,
            c.name,
            c.regions.join("|"),
            a?.teamId ?? null,
            data.teams.find((t) => t.preference === c.code)?.id ?? null,
            a?.locked ?? null,
            a?.method ?? null,
            a?.confirmedAt ?? null,
          ];
        }),
    ];
  if (section === "seats")
    return [
      [
        "country_code",
        "country_id",
        "office_id",
        "office",
        "team_id",
        "user_id",
        "nomination",
        "runtime_binding",
      ],
      ...countries.flatMap((c) =>
        offices.flatMap((o) => {
          if (!include.has(c.code + "." + o.id)) return [];
          const seat = data.seats.find(
            (n) => n.code === c.code && n.office === o.id,
          );
          return [
            [
              c.code,
              c.id,
              o.id,
              o.name,
              data.countries.find((a) => a.code === c.code)?.teamId ?? null,
              seat?.userId ?? null,
              seat ? (seat.valid ? "nominated" : "needs_review") : "vacant",
              seat ? "unverified" : null,
            ],
          ];
        }),
      ),
    ];
  return null;
}

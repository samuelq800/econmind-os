"use client";

import {
  ClipboardList,
  Flag,
  Globe2,
  History,
  LayoutDashboard,
  LockKeyhole,
  Network,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Users,
  UsersRound,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import {
  getWorldAdministration,
  getWorldAdministrationRole,
  type Administration,
  type AdminRole,
  type Change,
} from "@/lib/supabase/season1-world-administration";
import { actions, templates } from "./world-administration/actions";
import {
  Badge,
  BatchReview,
  ChangeEditor,
  DataGrid,
  ImportDialog,
  formatDate,
  human,
  roleNames,
} from "./world-administration/controls";
import {
  AccessStatus,
  AuditLog,
  CountryProposal,
  Overview,
  RecordDetails,
  RuntimeConnection,
  Settings,
  directory,
  exportDirectory,
  type Position,
  type Section,
} from "./world-administration/modules";
import s from "./world-administration/administration.module.css";

const sections = {
  overview: {
    title: "Overview",
    icon: LayoutDashboard,
    text: "Track participation, allocation and readiness for the season.",
  },
  participants: {
    title: "Participants",
    icon: Users,
    text: "Manage Season 1 eligibility and follow each account from its team to its nominated office.",
  },
  teams: {
    title: "Teams",
    icon: UsersRound,
    text: "Manage the same rosters and applications used by the Team Lobby.",
  },
  countries: {
    title: "Countries",
    icon: Globe2,
    text: "Review captain selections, confirmed allocations and allocation locks.",
  },
  seats: {
    title: "Office Seats",
    icon: Flag,
    text: "Nominate players to the official office registry and prepare assignments for World binding.",
  },
  permissions: {
    title: "Permissions",
    icon: ShieldCheck,
    text: "Review management access separately from player eligibility and operational authority.",
  },
  settings: {
    title: "Season Settings",
    icon: Settings2,
    text: "Manage the preparation calendar and review the current season rules.",
  },
  access: {
    title: "Access Control",
    icon: LockKeyhole,
    text: "Manage pilot entry and tester eligibility. Review launch evidence and player access separately.",
  },
  audit: {
    title: "Audit Log",
    icon: History,
    text: "Review administrator changes, before and after values, and batch outcomes.",
  },
  runtime: {
    title: "Runtime Connection",
    icon: Network,
    text: "Check World readback and review the latest verified launch evidence.",
  },
} satisfies Record<
  Section,
  { title: string; icon: typeof Globe2; text: string }
>;

const groups: [string, Section[]][] = [
  ["General", ["overview"]],
  ["Participation", ["participants", "teams", "countries", "seats"]],
  ["Administration", ["permissions", "settings", "access", "audit"]],
  ["System", ["runtime"]],
];
const sectionActions: Partial<Record<Section, string[]>> = {
  participants: ["participant.set"],
  teams: [
    "team.create",
    "team.update",
    "team.captain",
    "team.move",
    "team.lock",
    "team.application",
    "team.merge",
    "team.dissolve",
  ],
  countries: ["country.assign", "country.lock", "country.remove"],
  seats: ["seat.assign", "seat.replace", "seat.transfer", "seat.revoke"],
  permissions: ["permission.set"],
  settings: ["season.set"],
  access: ["tester.set", "entry.set", "participant.set"],
};
const initialPosition: Position = {
  section: "overview",
  query: "",
  filter: "",
};

function currentPosition(): Position {
  const q = new URLSearchParams(location.search);
  const section = q.get("section");
  return {
    section:
      section && Object.hasOwn(sections, section)
        ? (section as Section)
        : "overview",
    query: q.get("q") ?? "",
    filter: q.get("filter") ?? "",
  };
}

function relativeHref(position: Position) {
  const params = new URLSearchParams();
  if (position.section !== "overview") params.set("section", position.section);
  if (position.filter) params.set("filter", position.filter);
  if (position.query) params.set("q", position.query);
  return params.size ? `?${params}` : "?";
}

export function Season1WorldAdmin() {
  const { user, loading, roleLoading, worldSupervisor, openAuth } = useAuth();
  if (loading || roleLoading)
    return (
      <p className={s.shell} role="status">
        Checking administrator access…
      </p>
    );
  if (!user)
    return (
      <main className={s.shell}>
        <h1 className="text-2xl font-bold">World Administration Center</h1>
        <p className={s.muted}>
          Sign in to verify your Season 1 management access.
        </p>
        <Button className="mt-4" onClick={() => openAuth("sign-in")}>
          Sign in
        </Button>
      </main>
    );
  return <WorldWorkspace key={user.id} platformAdmin={worldSupervisor} />;
}

type Dialog =
  | { kind: "editor"; initial?: Change }
  | { kind: "import" }
  | { kind: "review"; changes: Change[] }
  | { kind: "detail"; id: string }
  | { kind: "countryProposal" };
function WorldWorkspace({ platformAdmin }: { platformAdmin: boolean }) {
  const [position, setPosition] = useState(initialPosition);
  const [role, setRole] = useState<AdminRole | null>();
  const [data, setData] = useState<Administration>();
  const [loadState, setLoadState] = useState<"loading" | "error" | "ready">(
    "loading",
  );
  const [dialog, setDialog] = useState<Dialog>();
  const [notice, setNotice] = useState("");
  const lifecycle = useRef({ generation: 0 });
  const refresh = useCallback(async () => {
    const request = ++lifecycle.current.generation;
    setLoadState("loading");
    try {
      const role = await getWorldAdministrationRole();
      if (request !== lifecycle.current.generation) return;
      setRole(role);
      if (!role) {
        setData(undefined);
        setLoadState("ready");
        return;
      }
      const snapshot = await getWorldAdministration();
      if (request === lifecycle.current.generation) {
        setData(snapshot);
        setRole(snapshot.role);
        setLoadState("ready");
      }
    } catch {
      if (request === lifecycle.current.generation) {
        setData(undefined);
        setRole(undefined);
        setLoadState("error");
      }
    }
  }, []);
  useEffect(() => {
    const read = () => {
      setPosition(currentPosition());
      setDialog(undefined);
    };
    const session = lifecycle.current;
    const initialize = window.setTimeout(() => {
      read();
      void refresh();
    }, 0);
    window.addEventListener("popstate", read);
    return () => {
      window.clearTimeout(initialize);
      session.generation++;
      window.removeEventListener("popstate", read);
    };
  }, [refresh]);

  function navigate(next: Position, replace = false) {
    if (replace) history.replaceState(null, "", relativeHref(next));
    else history.pushState(null, "", relativeHref(next));
    setPosition(next);
    setDialog(undefined);
  }
  function go(section: Section, filter = "") {
    navigate({ section, filter, query: "" });
  }
  function selectNav(event: MouseEvent<HTMLAnchorElement>, section: Section) {
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    )
      return;
    event.preventDefault();
    go(section);
  }
  const section = sections[position.section];
  const grid = data ? directory(data, position.section) : null;
  const editChoices = (sectionActions[position.section] ?? []).filter(
    (key) =>
      role !== "observer" && (!actions[key].supreme || role === "supreme"),
  );
  const prepare = (initial: Change) => setDialog({ kind: "editor", initial });
  // A record-specific action may open its own form even when reached from a related section.
  const choices =
    dialog?.kind === "editor" &&
    dialog.initial &&
    !editChoices.includes(dialog.initial.action)
      ? [dialog.initial.action, ...editChoices]
      : editChoices;
  const close = () => setDialog(undefined);
  const review = (changes: Change[]) => setDialog({ kind: "review", changes });
  const canEdit = !!role && role !== "observer";
  const bulk =
    position.section === "countries" && canEdit
      ? (ids: string[]) => {
          const changes = (data?.countries ?? [])
            .filter((c) => ids.includes(c.code) && !c.locked)
            .map((c) => ({
              action: "country.lock",
              team: c.teamId,
              value: "true",
            }));
          if (changes.length) review(changes);
          else
            setNotice(
              "Select one or more allocated countries that are unlocked.",
            );
        }
      : undefined;

  return (
    <main className={s.shell}>
      <header className={s.header}>
        <div>
          <p className={s.eyebrow}>EconMind World · Season 1</p>
          <h1>Administration Center</h1>
        </div>
        <div className={s.statusbar}>
          {role && <Badge>{roleNames[role]}</Badge>}
          {data && (
            <Badge tone={data.entry?.state === "open" ? "good" : undefined}>
              Entry:{" "}
              {data.entry?.state === "open"
                ? "Pilot"
                : human(data.entry?.state)}
            </Badge>
          )}
          {data && <Badge>Snapshot {formatDate(data.readAt)}</Badge>}
          <Button
            variant="secondary"
            disabled={loadState === "loading"}
            onClick={() => void refresh()}
          >
            <RefreshCw aria-hidden="true" size={15} />
            {loadState === "loading" ? "Refreshing…" : "Refresh"}
          </Button>
        </div>
      </header>
      {loadState === "error" ? (
        <p className={s.error} role="alert">
          Season records could not be loaded. Refresh to check your access and
          try again.
        </p>
      ) : role === null ? (
        <div className={`${s.panel} ${s.pad}`}>
          <h2 className={s.sectionTitle}>Management access required</h2>
          <p className={s.muted}>
            This account does not have a Season 1 management role.
          </p>
        </div>
      ) : !data ? (
        <p className={s.muted} role="status">
          Checking your role and loading Season 1 records…
        </p>
      ) : (
        <div className={s.layout}>
          <nav className={s.sidebar} aria-label="World administration modules">
            {groups.map(([group, items]) => (
              <div className={s.navGroup} key={group}>
                <h2>{group}</h2>
                {items.map((id) => {
                  const Icon = sections[id].icon;
                  return (
                    <a
                      key={id}
                      href={relativeHref({
                        section: id,
                        filter: "",
                        query: "",
                      })}
                      aria-current={
                        id === position.section ? "page" : undefined
                      }
                      onClick={(event) => selectNav(event, id)}
                    >
                      <Icon size={16} aria-hidden="true" />
                      {sections[id].title}
                    </a>
                  );
                })}
              </div>
            ))}
          </nav>
          <section className="min-w-0" aria-label={section.title}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className={s.sectionTitle}>{section.title}</h2>
                <p className={`${s.muted} mt-1`}>{section.text}</p>
              </div>
              {canEdit && (
                <div className="flex flex-wrap gap-2">
                  {templates[section.title] && editChoices.length > 0 && (
                    <Button
                      variant="secondary"
                      onClick={() => setDialog({ kind: "import" })}
                    >
                      Import CSV
                    </Button>
                  )}
                  {editChoices.length > 0 &&
                    position.section !== "settings" &&
                    position.section !== "access" && (
                      <Button onClick={() => setDialog({ kind: "editor" })}>
                        <ClipboardList size={15} aria-hidden="true" /> Prepare
                        change
                      </Button>
                    )}
                </div>
              )}
            </div>
            {notice && (
              <p className={`${s.ok} mt-3`} role="status">
                {notice}
              </p>
            )}
            {position.section === "overview" && (
              <Overview data={data} go={go} />
            )}
            {position.section === "settings" && (
              <Settings data={data} prepare={prepare} />
            )}
            {position.section === "access" && (
              <AccessStatus
                key={data.readAt}
                data={data}
                platformAdmin={platformAdmin && loadState === "ready"}
                prepare={prepare}
              />
            )}
            {position.section === "runtime" && (
              <RuntimeConnection data={data} />
            )}
            {position.section === "audit" && (
              <AuditLog data={data} initialSearch={position.query} />
            )}
            {position.section === "permissions" && (
              <p className={`${s.muted} mt-3`}>
                Supreme Administrators manage scoped roles. World Administrators
                manage preparation. World Observers have read-only access.
                Players operate only through their World-authorized seats.
              </p>
            )}
            {position.section === "countries" && role === "supreme" && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  onClick={() => setDialog({ kind: "countryProposal" })}
                >
                  Generate assignment proposal
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => go("teams", "unassigned")}
                >
                  Unassigned teams
                </Button>
              </div>
            )}
            {grid && (
              <DataGrid
                key={position.section}
                type={section.title}
                columns={grid.columns}
                rows={grid.rows}
                filters={grid.filters}
                query={position.query}
                filter={position.filter}
                changeQuery={(query) => navigate({ ...position, query }, true)}
                changeFilter={(filter) => navigate({ ...position, filter })}
                open={(id) => setDialog({ kind: "detail", id })}
                canExport={position.section !== "permissions" || canEdit}
                exportRecords={(ids) =>
                  exportDirectory(data, position.section, ids)
                }
                onBatch={bulk}
              />
            )}
          </section>
        </div>
      )}
      {data && dialog?.kind === "detail" && (
        <RecordDetails
          data={data}
          section={position.section}
          id={dialog.id}
          close={close}
          prepare={prepare}
        />
      )}
      {data && canEdit && dialog?.kind === "editor" && (
        <ChangeEditor
          data={data}
          choices={choices}
          initial={dialog.initial}
          close={close}
          prepare={review}
        />
      )}
      {data && canEdit && dialog?.kind === "import" && (
        <ImportDialog
          section={section.title}
          choices={editChoices}
          close={close}
          prepare={review}
        />
      )}
      {data && role === "supreme" && dialog?.kind === "countryProposal" && (
        <CountryProposal data={data} close={close} review={review} />
      )}
      {data && canEdit && dialog?.kind === "review" && (
        <BatchReview
          data={data}
          changes={dialog.changes}
          close={close}
          completed={(count) => {
            close();
            setNotice(
              `${count} ${count === 1 ? "change" : "changes"} applied. See Audit Log for details.`,
            );
            void refresh();
          }}
        />
      )}
    </main>
  );
}

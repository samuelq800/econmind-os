"use client";

import Link from "next/link";
import {
  ArrowRight,
  Award,
  BookOpen,
  ClipboardCheck,
  FileSearch,
  Gavel,
  KeyRound,
  Lamp,
  Mail,
  Search,
  ShieldCheck,
  TreePine,
  Trophy,
  UserLock,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { useMemorialMode } from "@/components/layout/memorial-mode-provider";
import { canHostLiveSession } from "@/lib/platform/live-session-access";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { AccountAccessConsole } from "./account-access-console";

const DESIGNATED_ACCOUNT_MODERATOR_ID = "ffc87a95-f535-4781-9c2d-c2fac962ea9e";

type Tool = {
  title: string;
  detail: string;
  icon: LucideIcon;
  visible: boolean;
} & ({ href: string } | { action: "moderation" | "memorial" | "christmas" });

type DirectoryProps = Pick<
  ReturnType<typeof useAuth>,
  "role" | "platformRole"
> & { userId: string };

type Section = { title: string; tools: Tool[] };

export function ManagementCenter() {
  const { user, role, platformRole, viewerAccess } = useAuth();
  if (!user || viewerAccess) return null;
  // A change of identity or role must discard the previous observer check and dialog.
  return (
    <Directory
      key={[user.id, role, platformRole].join("/")}
      userId={user.id}
      role={role}
      platformRole={platformRole}
    />
  );
}

function Directory({ userId, role, platformRole }: DirectoryProps) {
  const admin = platformRole === "platform_admin";
  const teacher = role === "teacher";
  const host = canHostLiveSession(role, platformRole);
  const [verifiedObserver, setVerifiedObserver] = useState(false);
  const [query, setQuery] = useState("");
  const [moderating, setModerating] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  function clearSearch() {
    setQuery("");
    input.current?.focus();
  }

  useEffect(() => {
    if (!admin) return;
    const client = getSupabaseBrowserClient();
    if (!client) return;
    const request = new AbortController();
    const checkObserver = async () => {
      try {
        const { data, error } = await client
          .rpc("is_credential_source_observer")
          .abortSignal(request.signal);
        if (!request.signal.aborted && !error && data === true)
          setVerifiedObserver(true);
      } catch {
        // Extra controls stay hidden unless the server confirms this account.
      }
    };
    void checkObserver();
    return () => request.abort();
  }, [admin]);

  const observer = admin && verifiedObserver;
  const designatedAccountModerator =
    admin && userId === DESIGNATED_ACCOUNT_MODERATOR_ID;
  const roles = [
    admin && "Platform administrator",
    platformRole === "school_leader" && "School leader",
    teacher && "Teacher",
  ].filter(Boolean);
  const sections: Section[] = [
    {
      title: "Access & governance",
      tools: [
        {
          title: "Governance requests",
          detail: "Review support requests and update their status.",
          icon: ShieldCheck,
          href: "/admin/governance",
          visible: admin,
        },
        {
          title: "Viewing invitations",
          detail: "Issue view-only codes and manage group registration.",
          icon: KeyRound,
          href: "/admin/viewer-invitations",
          visible: admin,
        },
        {
          title: "Account access control",
          detail: "Check, suspend or restore the designated account.",
          icon: UserLock,
          action: "moderation",
          visible: designatedAccountModerator,
        },
      ],
    },
    {
      title: "Publishing",
      tools: [
        {
          title: "Research submissions",
          detail: "Review papers submitted to the research archive.",
          icon: FileSearch,
          href: "/learn/research/admin",
          visible: admin,
        },
        {
          title: "Daily Brief",
          detail: "Review news sources and publish selected stories.",
          icon: ClipboardCheck,
          href: "/admin/daily-brief",
          visible: teacher,
        },
        {
          title: "Cases",
          detail: "Publish or archive teaching cases.",
          icon: BookOpen,
          href: "/admin/cases",
          visible: teacher,
        },
      ],
    },
    {
      title: "Events & competitions",
      tools: [
        {
          title: "Competition matching",
          detail: "Manage divisions, recruitment posts and reports.",
          icon: Trophy,
          href: "/competition/admin",
          visible: admin,
        },
        {
          title: "Live Auction rooms",
          detail: "Create an auction or manage a room you host.",
          icon: Gavel,
          href: "/admin/live-auction",
          visible: host,
        },
      ],
    },
    {
      title: "Platform",
      tools: [
        {
          title: "Mail Terminal",
          detail: "Send mail to individual recipients or groups.",
          icon: Mail,
          href: "/admin/mail",
          visible: admin,
        },
        {
          title: "Credential management",
          detail: "Edit certificate templates and manage issued credentials.",
          icon: Award,
          href: "/admin/credentials",
          visible: observer,
        },
        {
          title: "Christmas mode",
          detail:
            "Holiday television and published wishes, December 19 – January 1 (UTC+8). Memorial mode takes priority.",
          icon: TreePine,
          action: "christmas",
          visible: observer,
        },
        {
          title: "Memorial mode",
          detail: "Switch the entire site to its memorial theme.",
          icon: Lamp,
          action: "memorial",
          visible: observer,
        },
      ],
    },
  ];
  const search = query.trim().toLowerCase();
  const matches = sections
    .map(({ title, tools }) => ({
      title,
      tools: tools.filter(
        (tool) =>
          tool.visible &&
          [title, tool.title, tool.detail]
            .join(" ")
            .toLowerCase()
            .includes(search),
      ),
    }))
    .filter((section) => section.tools.length);
  const count = matches.reduce(
    (total, section) => total + section.tools.length,
    0,
  );

  return (
    <main className="mx-auto min-h-[75vh] max-w-6xl px-5 py-9 sm:px-9 sm:py-14">
      <header className="flex flex-wrap items-end justify-between gap-6 border-b border-[var(--line-strong)] pb-7">
        <div>
          <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[.15em] text-[var(--pilot-gold)]">
            <ShieldCheck size={16} aria-hidden />
            {roles.join(" · ")}
          </p>
          <h1 className="mt-3 font-[Georgia,serif] text-[clamp(2rem,5vw,3.6rem)] leading-[1.06] tracking-[-.045em]">
            Management Center
          </h1>
        </div>
        {admin && (
          <div className="flex w-full items-center gap-3 rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] px-4 focus-within:border-[var(--accent)] focus-within:ring-1 focus-within:ring-[var(--accent)] sm:w-80">
            <Search
              size={17}
              className="shrink-0 text-[var(--ink-muted)]"
              aria-hidden
            />
            <input
              ref={input}
              type="search"
              aria-label="Search management tools"
              placeholder="Search tools"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="h-11 min-w-0 flex-1 bg-transparent focus-visible:outline-none! placeholder:text-[var(--ink-muted)] [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={clearSearch}
                className="grid size-8 place-items-center rounded hover:bg-[var(--surface-subtle)]"
              >
                <X size={16} />
              </button>
            )}
          </div>
        )}
      </header>
      <p className="sr-only" role="status">
        {count} {count === 1 ? "tool" : "tools"}
      </p>
      <div
        className={`mt-8 grid items-start gap-8 ${matches.length > 1 ? "lg:grid-cols-2 lg:gap-x-10" : "max-w-2xl"}`}
      >
        {matches.map(({ title, tools }) => (
          <section key={title}>
            <h2 className="mb-3 flex items-center gap-3 text-lg font-bold tracking-tight">
              {title}
              <span
                aria-hidden
                className="font-mono text-xs font-normal text-[var(--ink-muted)]"
              >
                {String(tools.length).padStart(2, "0")}
              </span>
            </h2>
            <ul className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface)] shadow-sm">
              {tools.map((tool) => (
                <li key={tool.title}>
                  <ToolRow tool={tool} onModerate={() => setModerating(true)} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {!count && (
        <div className="py-14 text-center">
          <p className="text-lg font-semibold">No matching tools</p>
          <button
            type="button"
            onClick={clearSearch}
            className="mt-3 text-sm font-bold text-[var(--accent)] underline underline-offset-4"
          >
            Show all tools
          </button>
        </div>
      )}
      {designatedAccountModerator && moderating && (
        <AccountAccessConsole onClose={() => setModerating(false)} />
      )}
    </main>
  );
}

function ToolRow({ tool, onModerate }: { tool: Tool; onModerate: () => void }) {
  const Icon = tool.icon;
  const label = (
    <>
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
        <Icon size={19} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-bold leading-5">
          {tool.title}
        </span>
        <span className="mt-1 block text-[13px] leading-5 text-[var(--ink-muted)]">
          {tool.detail}
        </span>
      </span>
    </>
  );
  const row =
    "flex w-full items-center gap-3 rounded-xl p-4 text-left sm:gap-4 sm:px-5";
  const interactive =
    row + " group transition-colors hover:bg-[var(--surface-subtle)]";
  const arrow = (
    <ArrowRight
      size={17}
      aria-hidden
      className="shrink-0 text-[var(--ink-faint)] group-hover:text-[var(--accent)] motion-safe:transition-transform motion-safe:group-hover:translate-x-1"
    />
  );

  if ("href" in tool)
    return (
      <Link href={tool.href} prefetch={false} className={interactive}>
        {label}
        {arrow}
      </Link>
    );
  if (tool.action === "moderation")
    return (
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={onModerate}
        className={interactive}
      >
        {label}
        {arrow}
      </button>
    );
  return (
    <>
      <div className={row}>
        {label}
        <ThemeSwitch theme={tool.action} title={tool.title} />
      </div>
      {tool.action === "christmas" && <PublishedWishes />}
    </>
  );
}

function ThemeSwitch({
  theme,
  title,
}: {
  theme: "memorial" | "christmas";
  title: string;
}) {
  const memorial = useMemorialMode();
  const active = theme === "memorial" ? memorial.enabled : memorial.christmas;
  if (theme === "christmas" && (!memorial.seasonal || !memorial.shared))
    return <small>Unavailable</small>;
  return (
    <div>
      <button
        type="button"
        role="switch"
        aria-checked={active}
        aria-label={title}
        disabled={memorial.busy}
        onClick={() => void memorial.toggle(theme)}
        className="flex min-h-11 items-center gap-2 text-xs font-semibold disabled:opacity-50"
      >
        <span>{active ? "On" : "Off"}</span>
        <span
          className={`flex h-6 w-11 items-center rounded-full p-1 ${active ? "justify-end bg-[var(--accent)]" : "bg-[var(--ink-muted)]"}`}
        >
          <span className="size-4 rounded-full bg-[var(--on-accent)]" />
        </span>
      </button>
      {memorial.error && (
        <p role="alert" className="max-w-28 text-xs text-[var(--red)]">
          {memorial.error}
        </p>
      )}
    </div>
  );
}

function PublishedWishes() {
  const [rows, setRows] = useState<{ id: string; content: string }[]>([]);
  const [more, setMore] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  async function manage(action: "list" | "next" | "delete", id?: string) {
    const client = getSupabaseBrowserClient();
    if (!client || busy) return;
    if (action === "delete" && !window.confirm("Delete this published wish?"))
      return;
    setBusy(true);
    setStatus("");
    try {
      if (action === "delete") {
        const { error } = await client.rpc("delete_christmas_wish", {
          p_id: id,
        });
        if (error) throw error;
        setRows((prev) => prev.filter((row) => row.id !== id));
        setStatus("Wish deleted.");
        return;
      }
      const cursor = action === "next" ? rows[rows.length - 1]?.id : null;
      const { data, error } = await client.rpc("admin_list_christmas_wishes", {
        p_after: cursor ?? null,
      });
      if (error || !Array.isArray(data)) throw error;
      setRows((prev) => (action === "next" ? [...prev, ...data] : data));
      setMore(data.length === 50);
      if (!data.length) setStatus("No more published wishes.");
    } catch {
      setStatus("Could not confirm the operation. Refresh the list.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="px-5 pb-4 text-sm">
      <button
        className="font-semibold underline"
        disabled={busy}
        onClick={() => void manage("list")}
      >
        Manage published wishes
      </button>
      <span role="status" className="ml-2">
        {status}
      </span>
      {rows.map((w) => (
        <div key={w.id} className="flex items-center gap-4 py-3">
          <p dir="auto" className="min-w-0 flex-1 break-all">
            {w.content}
          </p>
          <button disabled={busy} onClick={() => void manage("delete", w.id)}>
            Delete wish
          </button>
        </div>
      ))}
      {more && (
        <button disabled={busy} onClick={() => void manage("next")}>
          Load more
        </button>
      )}
    </div>
  );
}

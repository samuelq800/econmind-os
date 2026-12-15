"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { Award, BookOpen, ChevronDown, ClipboardCheck, Cloud, Eye, Gamepad2, Gavel, GraduationCap, KeyRound, LoaderCircle, LogIn, LogOut, Mail, Menu, Moon, ShieldCheck, Sun, UserRound, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { GlobalSearch } from "@/components/layout/global-search";
import { getDesignatedAccountAccessStatus, setDesignatedAccountAccess } from "@/lib/supabase/account-moderation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { availableNavigationSections, isNavigationSectionActive } from "@/lib/platform/feature-flags";
import { canHostLiveSession } from "@/lib/platform/live-session-access";
import { withBasePath } from "@/lib/base-path";
import { useMemorialMode } from "@/components/layout/memorial-mode-provider";
import { BetaEditionSwitch, useBetaEdition } from "./beta-edition-switch";
import { BetaEntry } from "./beta-entry";
import { useTheme } from "./theme-provider";
import { getWorldAdministrationRole } from "@/lib/supabase/season1-world-administration";

const navigationSections = availableNavigationSections();
const compactDesktopSectionIds = new Set(["home", "explore", "learn", "lab", "simulation", "league", "world", "season1", "competition", "activity-archive"]);
const DESIGNATED_ACCOUNT_MODERATOR_ID = "ffc87a95-f535-4781-9c2d-c2fac962ea9e";

export function Navbar() {
  const path = usePathname() ?? "/";
  const { theme, toggleTheme, ready } = useTheme();
  const memorial = useMemorialMode();
  const { user, profileDisplayName, role, platformRole, worldSupervisor, viewerAccess, viewerLoading, loading, roleLoading, profileError, openAuth, signOut, endViewerSession } = useAuth();
  const [open, setOpen] = useState(false);
  const [mobileSection, setMobileSection] = useState<string | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [worldAdministrationUser, setWorldAdministrationUser] = useState<string | null>(null);
  const [credentialAdminUserId, setCredentialAdminUserId] = useState<string | null>(null);
  const [openSection, setOpenSection] = useState<string | null>(null);
  const [moderationOpen, setModerationOpen] = useState(false);
  const [moderationLoading, setModerationLoading] = useState(false);
  const [moderationBusy, setModerationBusy] = useState(false);
  const [targetSuspended, setTargetSuspended] = useState(false);
  const [moderationMessage, setModerationMessage] = useState("");
  const links = navigationSections;
  const compactDesktopLinks = links.filter((section) => compactDesktopSectionIds.has(section.id));
  const compactOverflowLinks = links.filter((section) => !compactDesktopSectionIds.has(section.id));
  const designatedAccountModerator = user?.id === DESIGNATED_ACCOUNT_MODERATOR_ID && worldSupervisor;
  const liveSessionHost = canHostLiveSession(role, platformRole);
  const accountName = profileDisplayName || "My account";
  const mayOpenWorldAdministration = !!user && !roleLoading && !profileError &&
    (worldSupervisor || worldAdministrationUser === user.id);

  useEffect(() => {
    if ((!open && !accountOpen) || !user || roleLoading || profileError || worldSupervisor) return;
    let active = true;
    const id = user.id;
    void getWorldAdministrationRole().then(
      (role) => { if (active) setWorldAdministrationUser(role ? id : null); },
      () => { if (active) setWorldAdministrationUser(null); },
    );
    return () => { active = false; };
  }, [user, roleLoading, profileError, worldSupervisor, open, accountOpen]);
  const betaCandidateId = !loading && !viewerLoading && !viewerAccess && !roleLoading && !profileError &&
    platformRole === "platform_admin" ? user?.id : undefined;
  const betaEdition = useBetaEdition(betaCandidateId, accountOpen || open);

  useEffect(() => {
    const id = user?.id;
    if (!accountOpen || !id || !worldSupervisor) return;
    const client = getSupabaseBrowserClient();
    if (!client) return;
    let active = true;
    void Promise.resolve(client.rpc("is_credential_source_observer")).then(({ data, error }) => {
      if (active) setCredentialAdminUserId(!error && data === true ? id : null);
    }).catch(() => { if (active) setCredentialAdminUserId(null); });
    return () => { active = false; };
  }, [accountOpen, user?.id, worldSupervisor]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const closeOnDesktop = () => {
      if (window.innerWidth >= 1280) setOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    window.addEventListener("resize", closeOnDesktop);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("resize", closeOnDesktop);
    };
  }, [open]);

  useEffect(() => {
    if (!moderationOpen) return;
    let active = true;
    void getDesignatedAccountAccessStatus()
      .then((state) => { if (active) setTargetSuspended(state.suspended); })
      .catch((caught) => { if (active) setModerationMessage(caught instanceof Error ? caught.message : "Account access control is unavailable."); })
      .finally(() => { if (active) setModerationLoading(false); });
    return () => { active = false; };
  }, [moderationOpen]);

  const openAccountAccessControl = () => {
    setAccountOpen(false);
    setModerationLoading(true);
    setModerationMessage("");
    setModerationOpen(true);
  };

  const updateTargetAccess = async (suspended: boolean) => {
    if (moderationBusy) return;
    setModerationBusy(true);
    setModerationMessage("");
    try {
      const state = await setDesignatedAccountAccess(suspended);
      setTargetSuspended(state.suspended);
      setModerationMessage(state.suspended ? "Account access is suspended." : "Account access has been restored.");
    } catch (caught) {
      setModerationMessage(caught instanceof Error ? caught.message : "Account access could not be updated.");
    } finally {
      setModerationBusy(false);
    }
  };

  // Live World and Live Auction are event-only surfaces. They deliberately have no bridge back
  // into the normal application navigation or account controls.
  if (path === "/live-world" || path.startsWith("/live-world/") || path === "/live-auction" || path.startsWith("/live-auction/")) return null;

  return (
    <>
    <header className={`sticky top-0 border-b border-[var(--line)] bg-[color-mix(in_srgb,var(--canvas)_88%,transparent)] backdrop-blur-xl ${open ? "z-[90]" : "z-50"}`}>
      <div className="mx-auto flex h-16 max-w-[1720px] items-center gap-3 px-5 lg:px-8">
        <Link href="/" className="brand-home-link flex shrink-0 items-center gap-3" onClick={() => setOpen(false)} draggable={false}>
          <span className="brand-badge-mini">
            <Image
              src={withBasePath("/brand/econmind-badge-96.png")}
              alt=""
              width={36}
              height={36}
              priority
              draggable={false}
              className="brand-badge-mini-image"
            />
          </span>
          <span className="text-sm font-extrabold">EconMind OS</span>
          {betaEdition.enabled && <span className="brand-beta hidden shrink-0 rounded border border-[var(--line)] px-1.5 py-.5 text-[9px] font-bold uppercase tracking-widest sm:inline">Beta</span>}
        </Link>
        <nav className="relative hidden min-w-0 flex-1 flex-nowrap items-center justify-center gap-0.5 xl:flex 2xl:flex" aria-label="Primary navigation">
          {compactDesktopLinks.map((section) => {
            const active = isNavigationSectionActive(section, path);
            const hasChildren = section.children.length > 0;
            return (
              <div key={section.id} className="relative shrink-0" onMouseEnter={() => hasChildren && setOpenSection(section.id)} onMouseLeave={() => setOpenSection(null)}>
                <div className={`flex items-center rounded-lg ${active ? "bg-[var(--surface-strong)]" : "text-[var(--ink-muted)] hover:text-[var(--ink)]"}`}>
                  <Link href={section.href} aria-current={active ? "page" : undefined} className="whitespace-nowrap px-2.5 py-2 text-xs font-semibold" onClick={() => setOpenSection(null)}>{section.label}</Link>
                  {hasChildren && <button type="button" aria-label={`Open ${section.label} navigation`} aria-expanded={openSection === section.id} onClick={() => setOpenSection((current) => current === section.id ? null : section.id)} className="-ml-1 grid size-6 place-items-center rounded-md hover:bg-[var(--surface-subtle)]"><ChevronDown size={13} /></button>}
                </div>
                {hasChildren && openSection === section.id && (
                  <div className="absolute left-0 top-full z-50 w-[19rem] pt-2">
                    <div className="max-h-[calc(100dvh-96px)] overflow-y-auto rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2 shadow-xl">
                      <p className="px-3 pb-2 pt-1 text-[10px] font-extrabold uppercase tracking-[.14em] text-[var(--ink-faint)]">{section.description}</p>
                      {section.children.map((item) => <Link key={item.href} href={item.href} onClick={() => setOpenSection(null)} className="block rounded-lg px-3 py-2.5 hover:bg-[var(--surface-subtle)]"><span className="block text-xs font-bold">{item.label}</span></Link>)}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          <div className="relative shrink-0" onMouseLeave={() => setOpenSection(null)} onKeyDown={(event) => { if (event.key === "Escape") setOpenSection(null); }}>
            <button type="button" aria-label="Open more navigation" aria-expanded={openSection === "desktop-more"} onClick={() => setOpenSection((current) => current === "desktop-more" ? null : "desktop-more")} className={`flex items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-2 ${compactOverflowLinks.some((section) => isNavigationSectionActive(section, path)) ? "bg-[var(--surface-strong)]" : "text-[var(--ink-muted)] hover:text-[var(--ink)]"}`} style={{ fontSize: "0.75rem", fontWeight: 600, lineHeight: "1rem" }}><span style={{ fontSize: "0.75rem", fontWeight: 600, lineHeight: "1rem" }}>More</span><ChevronDown size={13} /></button>
            {openSection === "desktop-more" && (
              <div className="absolute right-0 top-full z-50 w-[18rem] pt-2">
                <div className="max-h-[calc(100dvh-96px)] overflow-y-auto rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2 shadow-xl">
                  {compactOverflowLinks.map((section) => (
                    <div key={section.id} className="border-b border-[var(--line)] py-1 last:border-b-0">
                      <Link href={section.href} onClick={() => setOpenSection(null)} className="block rounded-lg px-3 py-2 text-xs font-extrabold hover:bg-[var(--surface-subtle)]">{section.label}</Link>
                      {section.children.map((item) => <Link key={item.href} href={item.href} onClick={() => setOpenSection(null)} className="block rounded-lg px-5 py-1.5 text-[11px] text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]">{item.label}</Link>)}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <GlobalSearch className="xl:max-2xl:hidden" />
          <button
            aria-label="Toggle color theme"
            onClick={toggleTheme}
            className="grid size-9 place-items-center rounded-lg border border-[var(--line)] bg-[var(--surface)]"
          >
            {ready && theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          <div className="relative hidden sm:block">
            {user ? (
              <button
                type="button"
                aria-label={`Open account menu for ${accountName}`}
                onClick={() => { setCredentialAdminUserId(null); setAccountOpen((current) => !current); }}
                className="flex h-9 max-w-48 items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold"
              >
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]"><UserRound size={12} /></span>
                <span className="truncate">{accountName}</span>
              </button>
            ) : viewerAccess ? (
              <button
                type="button"
                onClick={() => setAccountOpen((current) => !current)}
                className="flex h-9 items-center gap-2 rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] px-3 text-xs font-bold text-[var(--accent)]"
              >
                <Eye size={14} /> View-only
              </button>
            ) : (
              <button
                type="button"
                disabled={loading || viewerLoading}
                onClick={() => openAuth("sign-in")}
                className="flex h-9 items-center gap-2 rounded-lg bg-[var(--ink)] px-3 text-xs font-bold text-[var(--surface)] disabled:opacity-50"
              >
                <LogIn size={14} /> {loading ? "Loading" : "Sign in"}
              </button>
            )}
            {(user || viewerAccess) && accountOpen && (
              <div className="absolute right-0 top-11 max-h-[calc(100dvh-5rem)] w-64 overflow-y-auto rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2 shadow-xl">
                <div className="border-b border-[var(--line)] px-3 py-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--ink-faint)]">{viewerAccess ? "Invitation viewer" : "Signed in"}</p>
                  <p className="mt-1 truncate text-xs font-semibold">{viewerAccess ? viewerAccess.label ?? "Read-only access" : accountName}</p>
                </div>
                <BetaEditionSwitch {...betaEdition} />
                {process.env.NEXT_PUBLIC_ECONMIND_BETA_ENTRY === "true" && user && !loading && !viewerLoading && !roleLoading && !profileError && !viewerAccess && <BetaEntry key={user.id} userId={user.id} />}
                {user && <Link href="/dashboard" onClick={() => setAccountOpen(false)} className="mt-1 flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold hover:bg-[var(--surface-subtle)]">
                  <Cloud size={14} /> Workspace dashboard
                </Link>}
                {user && <Link href="/library" onClick={() => setAccountOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold hover:bg-[var(--surface-subtle)]">
                  <Cloud size={14} /> My cloud library
                </Link>}
                {user && <Link href="/learn/research/my" onClick={() => setAccountOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold hover:bg-[var(--surface-subtle)]">
                  <BookOpen size={14} /> My Research
                </Link>}
                {user && <Link href="/season1/my-team" onClick={() => setAccountOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold hover:bg-[var(--surface-subtle)]">
                  <UserRound size={14} /> My Team · Season 1
                </Link>}
                {user && <Link href="/profile" onClick={() => setAccountOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold hover:bg-[var(--surface-subtle)]">
                  <UserRound size={14} /> Profile & privacy
                </Link>}
                {role === "professor" && <Link href="/professor" onClick={() => setAccountOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]">
                  <GraduationCap size={14} /> Professor Studio
                </Link>}
                {role === "teacher" && (
                  <Link href="/admin/daily-brief" onClick={() => setAccountOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]">
                    <ClipboardCheck size={14} /> Review Daily Brief
                  </Link>
                )}
                {worldSupervisor && <Link href="/admin/viewer-invitations" onClick={() => setAccountOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"><KeyRound size={14} /> Viewing invitations</Link>}
                {worldSupervisor && <Link href="/admin/governance" onClick={() => setAccountOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"><ShieldCheck size={14} /> Governance requests</Link>}
                {worldSupervisor && <Link href="/admin/mail" onClick={() => setAccountOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"><Mail size={14} /> Mail Terminal</Link>}
                {worldSupervisor && user?.id === credentialAdminUserId && <div className="px-3 py-2">
                  <button type="button" disabled={memorial.busy} aria-pressed={memorial.enabled} onClick={() => void memorial.toggle()} className="flex w-full items-center justify-between gap-2 rounded-lg py-1 text-left text-xs font-semibold text-[var(--accent)] disabled:opacity-50">
                    <span>Memorial mode</span><span>{memorial.enabled ? "On" : "Off"}</span>
                  </button>
                  {memorial.error && <p role="alert" className="mt-1 text-xs text-[var(--red)]">{memorial.error}</p>}
                </div>}
                {worldSupervisor && user?.id === credentialAdminUserId && <Link href="/admin/credentials" onClick={() => setAccountOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"><Award size={14} /> Credential Management</Link>}
                {mayOpenWorldAdministration && <Link href="/admin/world" onClick={() => setAccountOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"><Gamepad2 size={14} /> World Administration Center</Link>}
                {liveSessionHost && <Link href="/admin/live-world" onClick={() => setAccountOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"><Gamepad2 size={14} /> Live World rooms</Link>}
                {liveSessionHost && <Link href="/admin/live-auction" onClick={() => setAccountOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"><Gavel size={14} /> Live Auction rooms</Link>}
                {worldSupervisor && <Link href="/learn/research/admin" onClick={() => setAccountOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"><ShieldCheck size={14} /> Research Submissions</Link>}
                {worldSupervisor && <Link href="/competition/admin" onClick={() => setAccountOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"><ShieldCheck size={14} /> Competition Matching</Link>}
                {designatedAccountModerator && <button type="button" onClick={openAccountAccessControl} className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-xs font-semibold text-[#2f6dff] hover:bg-[#e7efff]"><ShieldCheck size={14} /> Account access control</button>}
                <button
                  type="button"
                  onClick={() => { setAccountOpen(false); if (viewerAccess) endViewerSession(); else void signOut(); }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold text-[var(--red)] hover:bg-[var(--red-soft)]"
                >
                  <LogOut size={14} /> {viewerAccess ? "Leave viewing mode" : "Sign out"}
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            aria-label="Toggle navigation"
            aria-expanded={open}
            aria-controls="mobile-navigation"
            onClick={() => { setMobileSection(links.find((section) => isNavigationSectionActive(section, path) && section.children.length > 0)?.id ?? null); setOpen((current) => !current); }}
            className="grid size-10 place-items-center rounded-lg border border-[var(--line)] bg-[var(--surface)] xl:hidden"
          >
            {open ? <X size={17} /> : <Menu size={17} />}
          </button>
        </div>
      </div>
    </header>
    {open && (
      <div id="mobile-navigation" className="fixed inset-x-0 bottom-0 top-16 z-[80] flex xl:hidden">
        <nav className="relative flex h-full w-full flex-col overflow-hidden border-t border-[var(--line)] bg-[var(--canvas)] shadow-2xl sm:max-w-[28rem] sm:border-r" aria-label="Mobile navigation">
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-7 pt-6 sm:px-6" style={{ paddingBottom: "max(1.75rem, env(safe-area-inset-bottom))" }}>
            <p className="px-2 text-[11px] font-extrabold uppercase tracking-[.18em] text-[var(--ink-faint)]">Navigate EconMind</p>
            <div className="mt-4 space-y-1">
              {links.map((section) => {
                const active = isNavigationSectionActive(section, path);
                const children = section.children.filter((item) => item.href !== section.href);
                const expanded = mobileSection === section.id;
                return <div key={section.id} className={`overflow-hidden rounded-xl border ${active ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-transparent"}`}>
                  <div className="flex min-h-12 items-center">
                    <Link href={section.href} onClick={() => setOpen(false)} aria-current={active ? "page" : undefined} className={`flex min-h-12 min-w-0 flex-1 items-center px-4 text-sm font-bold ${active ? "text-[var(--accent)]" : "text-[var(--ink)]"}`}>{section.label}</Link>
                    {children.length > 0 && <button type="button" aria-label={`${expanded ? "Hide" : "Show"} ${section.label} pages`} aria-expanded={expanded} aria-controls={`mobile-section-${section.id}`} onClick={() => setMobileSection(expanded ? null : section.id)} className="mr-1 grid size-11 shrink-0 place-items-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)]"><ChevronDown size={17} className={`transition-transform ${expanded ? "rotate-180" : ""}`} /></button>}
                  </div>
                  {children.length > 0 && expanded && <div id={`mobile-section-${section.id}`} className="grid gap-0.5 border-t border-[var(--line)] px-2 py-2">
                    {children.map((item) => <Link key={item.href} href={item.href} onClick={() => setOpen(false)} aria-current={path === item.href ? "page" : undefined} className={`flex min-h-11 items-center rounded-lg px-3 text-sm ${path === item.href ? "font-bold text-[var(--accent)]" : "font-medium text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"}`}>{item.label}</Link>)}
                  </div>}
                </div>;
              })}
            </div>
            <div className="mt-7 border-t border-[var(--line)] pt-4">
              <p className="px-2 pb-2 text-[11px] font-extrabold uppercase tracking-[.18em] text-[var(--ink-faint)]">Account</p>
              <BetaEditionSwitch {...betaEdition} />
              {role === "teacher" && (
                <Link href="/admin/daily-brief" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-3 text-sm font-semibold text-[var(--accent)]">
                  <ClipboardCheck size={15} /> Review Daily Brief
                </Link>
              )}
              {role === "professor" && (
                <Link href="/professor" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-3 text-sm font-semibold text-[var(--accent)]">
                  <GraduationCap size={15} /> Professor Studio
                </Link>
              )}
              {mayOpenWorldAdministration && <Link href="/admin/world" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-3 text-sm font-semibold text-[var(--accent)]"><Gamepad2 size={15} /> World Administration Center</Link>}
              {process.env.NEXT_PUBLIC_ECONMIND_BETA_ENTRY === "true" && user && !loading && !viewerLoading && !roleLoading && !profileError && !viewerAccess && <BetaEntry key={user.id} userId={user.id} />}
              {user ? (
                <button type="button" onClick={() => { setOpen(false); void signOut(); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-3 text-sm font-semibold text-[var(--red)]">
                  <LogOut size={15} /> Sign out
                </button>
              ) : viewerAccess ? (
                <button type="button" onClick={() => { setOpen(false); endViewerSession(); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-3 text-sm font-semibold text-[var(--red)]">
                  <LogOut size={15} /> Leave viewing mode
                </button>
              ) : (
                <button type="button" onClick={() => { setOpen(false); openAuth("sign-in"); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-3 text-sm font-semibold text-[var(--accent)]">
                  <LogIn size={15} /> Sign in
                </button>
              )}
            </div>
          </div>
        </nav>
        <button type="button" aria-label="Close navigation" onClick={() => setOpen(false)} className="hidden flex-1 bg-black/55 sm:block" />
      </div>
    )}
    {moderationOpen && <AccountAccessConsole suspended={targetSuspended} loading={moderationLoading} busy={moderationBusy} message={moderationMessage} onClose={() => setModerationOpen(false)} onChange={updateTargetAccess} />}
    </>
  );
}

function AccountAccessConsole({ suspended, loading, busy, message, onClose, onChange }: { suspended: boolean; loading: boolean; busy: boolean; message: string; onClose: () => void; onChange: (suspended: boolean) => Promise<void> }) {
  const stream = ["01001000 01100001 01110010 01101101 01101111 01101110 01101001 01111010 01100101", "ACCESS::CONTROL  AUTH::VERIFIED  POLICY::REVERSIBLE", "01100001 01100011 01100011 01100101 01110011 01110011 00101101 01101100 01101111 01100011 01101011", "SUPABASE::AUTH  SESSION::REVOKE  AUDIT::WRITE"];
  return <div className="fixed inset-0 z-[100] grid place-items-center bg-[#020617]/95 p-5 text-blue-100" role="dialog" aria-modal="true" aria-label="Account access control">
    <div className="account-access-code-rain" aria-hidden="true">{Array.from({ length: 11 }, (_, index) => <span key={index} className="account-access-code-stream" style={{ left: `${index * 10 + 2}%`, animationDelay: `${-index * 1.15}s` }}>{stream[index % stream.length]}<br />{stream[(index + 1) % stream.length]}<br />{stream[(index + 2) % stream.length]}</span>)}</div>
    <section className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-blue-400/45 bg-[#06112b]/95 shadow-[0_0_80px_rgba(37,99,235,.32)]">
      <div className="flex items-center justify-between border-b border-blue-300/25 bg-blue-500/10 px-5 py-3 font-mono text-[10px] font-bold tracking-[.2em] text-blue-200"><span>ECONMIND // ACCOUNT ACCESS CONSOLE</span><button type="button" onClick={onClose} className="rounded p-1 text-blue-100 hover:bg-blue-300/15" aria-label="Close account access control"><X size={16} /></button></div>
      <div className="p-6 sm:p-8">
        <p className="font-mono text-[10px] font-bold tracking-[.22em] text-cyan-300">DESIGNATED ACCOUNT · REVERSIBLE CONTROL</p>
        <h2 className="mt-3 text-3xl font-bold tracking-[-.04em] text-white">{loading ? "Checking access state…" : suspended ? "Access suspended" : "Access active"}</h2>
        <p className="mt-3 max-w-lg text-sm leading-6 text-blue-100/75">This control affects the designated account only. Every change is recorded and can be reversed here.</p>
        <div className="mt-6 rounded-xl border border-blue-300/25 bg-black/30 p-4 font-mono text-xs leading-6 text-blue-200"><p>&gt; identity: designated account</p><p>&gt; status: {loading ? "QUERYING" : suspended ? "SUSPENDED" : "ACTIVE"}</p><p>&gt; audit trail: ENABLED</p></div>
        {message && <p role="status" className="mt-4 rounded-lg border border-blue-300/25 bg-blue-400/10 px-4 py-3 text-sm text-blue-100">{message}</p>}
        <div className="mt-7 flex flex-wrap gap-3">
          {loading ? <span className="inline-flex items-center gap-2 rounded-lg border border-blue-300/30 px-4 py-2.5 text-sm font-semibold text-blue-100"><LoaderCircle className="animate-spin" size={16} /> Checking…</span> : suspended ? <button type="button" disabled={busy} onClick={() => void onChange(false)} className="rounded-lg bg-cyan-300 px-4 py-2.5 text-sm font-bold text-[#06112b] hover:bg-cyan-200 disabled:opacity-50">{busy ? "Restoring…" : "Restore account access"}</button> : <button type="button" disabled={busy} onClick={() => void onChange(true)} className="rounded-lg border border-blue-300/45 bg-blue-500/20 px-4 py-2.5 text-sm font-bold text-blue-50 hover:bg-blue-500/30 disabled:opacity-50">{busy ? "Suspending…" : "Suspend account access"}</button>}
          <button type="button" disabled={busy} onClick={onClose} className="rounded-lg border border-blue-300/25 px-4 py-2.5 text-sm font-semibold text-blue-100 hover:bg-blue-300/10">Close</button>
        </div>
      </div>
    </section>
  </div>;
}

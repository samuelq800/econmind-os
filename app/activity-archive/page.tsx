import type { Metadata } from "next";

const archiveBetaUrl = "https://econmind-activity-archive-beta.sweet-bow-0694.chatgpt.site";

export const metadata: Metadata = {
  title: "Activity Archive",
  robots: { index: false, follow: false },
  description: "Open the protected EconMind Activity Archive Beta.",
};

export default function ActivityArchivePage() {
  return (
    <main className="mx-auto max-w-4xl px-5 py-16 sm:px-8 sm:py-24">
      <p className="text-xs font-semibold uppercase tracking-widest text-[var(--ink-muted)]">EconMind OS · Private Beta</p>
      <h1 className="mt-4 text-4xl font-semibold tracking-tight text-[var(--ink)] sm:text-5xl">Activity Archive</h1>
      <p className="mt-5 max-w-xl text-base leading-7 text-[var(--ink-muted)]">
        Keep activity notes, photos, videos, and documents together. This Beta is for sample uploads only.
      </p>
      <a
        href={archiveBetaUrl}
        className="mt-8 inline-flex min-h-11 items-center rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-4 py-2 text-sm font-semibold text-[var(--ink)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-4"
      >
        Open Activity Archive Beta
      </a>
      <p className="mt-3 text-sm text-[var(--ink-muted)]">Approved account required.</p>
    </main>
  );
}

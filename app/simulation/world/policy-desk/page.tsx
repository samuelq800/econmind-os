import Link from "next/link";
import { PolicyDesk } from "@/components/season1/policy-desk";

export const metadata = {
  title: "Policy Desk · World Season 1",
  description:
    "Build and compare industry, public service and transport policies in a 10-point practice plan for EconMind World Season 1.",
};

export default function PolicyDeskPage() {
  return (
    <main className="mx-auto max-w-7xl px-3 py-6 sm:px-6">
      <PolicyDesk
        storageKey="world-policy-v1:practice"
        pageHeading
        officialOfficeLink={
          <Link href="/season1/my-team/#world-office">
            Open Official Office →
          </Link>
        }
      />
    </main>
  );
}

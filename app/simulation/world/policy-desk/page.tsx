import Link from "next/link";
import { PolicyDesk } from "@/components/season1/policy-desk";

export const metadata = { title: "政策推演台 · World Season 1" };

export default function PolicyDeskPage() {
  return (
    <main className="mx-auto max-w-7xl px-3 py-6 sm:px-6">
      <PolicyDesk
        storageKey="world-policy-v1:practice"
        officialOfficeLink={
          <Link href="/season1/my-team/#world-office">前往我的正式席位 →</Link>
        }
      />
    </main>
  );
}

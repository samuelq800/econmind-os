import Link from "next/link";
import { PolicyDesk } from "@/components/season1/policy-desk";

export const metadata = { title: "政策推演台 · World Season 1" };

export default function PolicyDeskPage() {
  return (
    <main className="mx-auto max-w-7xl px-3 py-6 sm:px-6">
      <PolicyDesk storageKey="world-policy-v1:practice" />
      <Link
        href="/season1/my-team/#world-office"
        className="mt-5 inline-block underline"
      >
        进入我的 World 席位 →
      </Link>
    </main>
  );
}

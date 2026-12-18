import type { Metadata } from "next";
import { ActivityArchive } from "@/components/activity-archive/archive";

export const metadata: Metadata = {
  title: "Activity Archive",
  robots: { index: false, follow: false },
  description:
    "Keep activity notes, photos, videos and documents together in your EconMind account.",
};

export default function ActivityArchivePage() {
  return <ActivityArchive />;
}

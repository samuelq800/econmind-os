import { Season1WorldAdmin } from "@/components/season1/season1-world-admin";

export const metadata = {
  title: "World Administration Center",
  robots: { index: false, follow: false },
};

export default function WorldAdminPage() {
  return <Season1WorldAdmin />;
}

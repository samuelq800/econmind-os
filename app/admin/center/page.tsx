import { ManagementCenter } from "@/components/admin/management-center";

export const metadata = {
  title: "Management Center",
  robots: { index: false, follow: false },
};

export default function ManagementCenterPage() {
  return <ManagementCenter />;
}

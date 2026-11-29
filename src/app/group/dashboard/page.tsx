import { getSession } from "@/lib/session";
import { redirect } from "next/navigation";
import GroupDashboardClient from "@/app/group-dashboard/GroupDashboardClient";
import { loadGroupDashboard } from "@/lib/dashboard/load-group-dashboard";

export default async function GroupDashboardSubRoutePage() {
  const session = await getSession();
  if (!session) redirect("/");

  const data = await loadGroupDashboard(session.parentGroup);
  return <GroupDashboardClient initialData={data} />;
}

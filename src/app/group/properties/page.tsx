import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { loadGroupDashboard } from "@/lib/dashboard/load-group-dashboard";
import GroupPropertiesClient from "./GroupPropertiesClient";

export default async function GroupPropertiesPage() {
  const session = await getSession();
  if (!session) redirect("/");

  const { hotels, summary } = await loadGroupDashboard(session.parentGroup);
  return <GroupPropertiesClient properties={hotels} groupName={summary.parentGroup} />;
}

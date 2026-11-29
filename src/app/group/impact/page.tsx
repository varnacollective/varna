import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { loadGroupDashboard } from "@/lib/dashboard/load-group-dashboard";
import GroupImpactClient from "./GroupImpactClient";

export default async function GroupImpactPage() {
  const session = await getSession();
  if (!session) redirect("/");

  const { summary } = await loadGroupDashboard(session.parentGroup);
  return <GroupImpactClient summary={summary} />;
}

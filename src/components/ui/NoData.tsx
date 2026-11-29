import { NO_DATA } from "@/lib/dashboard-values";

/** Shown in place of a value the database doesn't have yet. */
export default function NoData({ className = "" }: { className?: string }) {
  return <span className={`text-sm font-normal text-[#6F6A61] dark:text-[#9A948A] ${className}`}>{NO_DATA}</span>;
}

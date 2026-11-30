import type { ChatSessionRow } from "@/lib/chat/types";

/** Past chats grouped by when they were last used: Today, Yesterday, Last 7 days, then by month. */

export interface ChatGroup {
  label: string;
  sessions: ChatSessionRow[];
}

const DAY = 86_400_000;

export function groupByDate(sessions: readonly ChatSessionRow[], now: Date): ChatGroup[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const groups: ChatGroup[] = [];
  for (const s of sessions) {
    const label = labelFor(new Date(s.updated_at), today);
    const last = groups.at(-1);
    if (last?.label === label) last.sessions.push(s);
    else groups.push({ label, sessions: [s] });
  }
  return groups;
}

function labelFor(when: Date, today: number): string {
  const t = when.getTime();
  if (t >= today) return "Today";
  if (t >= today - DAY) return "Yesterday";
  if (t >= today - 6 * DAY) return "Last 7 days";
  return when.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

/** A dashboard note as the user reads it (without the marker the assistant gets). */
export function noteText(text: string): string {
  return text.replace(/^\[Note from the dashboard, not typed by the user\]\s*/, "").replace(/\s*Tell the user[^.]*\.$/, "");
}

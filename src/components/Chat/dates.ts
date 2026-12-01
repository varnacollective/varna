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

/**
 * A dashboard note as the user reads it: one short line. The full note
 * (counts, ids, instructions) is for the assistant, which explains it.
 */
export function noteText(text: string): string {
  const note = text.replace(/^\[Note from the dashboard, not typed by the user\]\s*/, "");
  const read = /^The list (.+?) \(list_id [^)]*\) finished reading/.exec(note);
  if (read) return `${read[1] ?? "The list"} has been read.`;
  const failed = /^The list (.+?) \(list_id [^)]*\) could not be read: (.*)$/.exec(note);
  if (failed) return `${failed[1] ?? "The list"} could not be read: ${failed[2] ?? ""}`;
  const confirmed = /^The user confirmed "(.+?)"\. (.*)$/.exec(note);
  if (confirmed) return `You confirmed: ${confirmed[1] ?? ""}. ${confirmed[2] ?? ""}`;
  const cancelled = /^The user cancelled "(.+?)"\./.exec(note);
  if (cancelled) return `You cancelled: ${cancelled[1] ?? ""}. Nothing was sent.`;
  const undone = /^The user pressed Undo on "(.+?)"/.exec(note);
  if (undone) return `Undone: ${undone[1] ?? ""}.`;
  return note.replace(/\s*(Tell the user|Sum it up)[\s\S]*$/, "");
}

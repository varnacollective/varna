import type { ChatActionRow } from "../types";

/** What every chat tool runs with: who is asking, in which chat. */
export interface ChatContext {
  userId: string;
  sessionId: string;
  /** The site's address, for invitation links. */
  origin: string;
  /** Run work after the reply (reading a list, sending emails). */
  background: (task: () => Promise<unknown>) => void;
  /** Tell the panel about an action as soon as it is recorded. */
  onAction: (action: ChatActionRow) => void;
}

/** The most rows any tool hands the model; the rest are counted and linked. */
export const MAX_ROWS = 50;

export const LIST_PAGE = "/superadmin/partners/invitations/upload";
export const listLink = (id: string) => `${LIST_PAGE}/${id}`;

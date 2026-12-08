/**
 * Supplier login: the invitation link alone does not open the form. The
 * supplier asks for a 6-digit code, which is emailed to the invited address
 * only, and entering it starts a session on that device.
 *
 * Only hashes of codes and session tokens are stored. Limits (code lifetime,
 * tries per code, codes per hour and per day) are enforced here and counted
 * in the database, so they hold across server instances.
 */
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export interface LoginLimits {
  /** How long a code works. */
  codeMinutes: number;
  /** Wrong tries allowed per code before it stops working. */
  triesPerCode: number;
  /** Wait between two code emails. */
  resendSeconds: number;
  codesPerHour: number;
  codesPerDay: number;
  /** Wrong tries allowed per invitation in 24 hours, over all codes. */
  triesPerDay: number;
  /** Session length; never past the invitation's expiry. */
  sessionDays: number;
}

export const DEFAULT_LIMITS: LoginLimits = {
  codeMinutes: 10,
  triesPerCode: 5,
  resendSeconds: 60,
  codesPerHour: 5,
  codesPerDay: 10,
  triesPerDay: 15,
  sessionDays: 30,
};

export interface LoginInvitation {
  id: string;
  contactEmail: string;
  expiresAt: Date | null;
}

export interface StoredCode {
  id: string;
  codeHash: string;
  salt: string;
  createdAt: Date;
  expiresAt: Date;
  usedAt: Date | null;
}

/** The database side (swappable, faked in tests). */
export interface SupplierLoginStore {
  countCodesSince(invitationId: string, since: Date): Promise<number>;
  latestCode(invitationId: string): Promise<StoredCode | null>;
  /** Tries made on this invitation's codes created since `since`. */
  countTriesSince(invitationId: string, since: Date): Promise<number>;
  insertCode(code: { invitationId: string; codeHash: string; salt: string; expiresAt: Date }): Promise<void>;
  /**
   * Counts one try on the code, atomically. False when the code has no tries
   * left, is used or has expired.
   */
  useTry(codeId: string, maxTries: number, now: Date): Promise<boolean>;
  /** Marks the code used. False if it was already used (a race). */
  markUsed(codeId: string, now: Date): Promise<boolean>;
  insertSession(session: { invitationId: string; tokenHash: string; expiresAt: Date }): Promise<void>;
  hasSession(invitationId: string, tokenHash: string, now: Date): Promise<boolean>;
  deleteSession(invitationId: string, tokenHash: string): Promise<void>;
}

export type CodeRequest =
  | { ok: true; code: string; expiresAt: Date }
  | { ok: false; reason: "expired" }
  | { ok: false; reason: "wait" | "too_many"; retryAt: Date };

export type CodeCheck =
  | { ok: true; token: string; expiresAt: Date }
  | { ok: false; reason: "expired" | "no_code" | "wrong" | "code_expired" | "too_many_tries" };

const HOUR = 3_600_000;
const CODE_PATTERN = /^\d{6}$/;

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function hashCode(code: string, salt: string): string {
  return sha256(`${salt}:${code}`);
}

function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
}

function invitationOpen(invitation: LoginInvitation, now: Date): boolean {
  return invitation.expiresAt === null || invitation.expiresAt > now;
}

/** Makes a new code if the limits allow. The caller emails it. */
export async function requestCode(
  store: SupplierLoginStore,
  invitation: LoginInvitation,
  now: Date,
  limits: LoginLimits = DEFAULT_LIMITS,
): Promise<CodeRequest> {
  if (!invitationOpen(invitation, now)) return { ok: false, reason: "expired" };

  const dayAgo = new Date(now.getTime() - 24 * HOUR);
  if ((await store.countTriesSince(invitation.id, dayAgo)) >= limits.triesPerDay) {
    return { ok: false, reason: "too_many", retryAt: new Date(now.getTime() + 24 * HOUR) };
  }

  const latest = await store.latestCode(invitation.id);
  if (latest) {
    const nextAllowed = new Date(latest.createdAt.getTime() + limits.resendSeconds * 1000);
    if (nextAllowed > now) return { ok: false, reason: "wait", retryAt: nextAllowed };
  }

  const lastHour = await store.countCodesSince(invitation.id, new Date(now.getTime() - HOUR));
  const lastDay = await store.countCodesSince(invitation.id, new Date(now.getTime() - 24 * HOUR));
  if (lastHour >= limits.codesPerHour || lastDay >= limits.codesPerDay) {
    const windowMs = lastDay >= limits.codesPerDay ? 24 * HOUR : HOUR;
    return { ok: false, reason: "too_many", retryAt: new Date(now.getTime() + windowMs) };
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const salt = randomBytes(16).toString("hex");
  const expiresAt = new Date(now.getTime() + limits.codeMinutes * 60_000);
  await store.insertCode({ invitationId: invitation.id, codeHash: hashCode(code, salt), salt, expiresAt });
  return { ok: true, code, expiresAt };
}

/** Checks a typed code against the latest one and starts a session. */
export async function checkCode(
  store: SupplierLoginStore,
  invitation: LoginInvitation,
  typed: string,
  now: Date,
  limits: LoginLimits = DEFAULT_LIMITS,
): Promise<CodeCheck> {
  if (!invitationOpen(invitation, now)) return { ok: false, reason: "expired" };

  const code = await store.latestCode(invitation.id);
  if (!code || code.usedAt) return { ok: false, reason: "no_code" };
  if (code.expiresAt <= now) return { ok: false, reason: "code_expired" };

  const dayAgo = new Date(now.getTime() - 24 * HOUR);
  if ((await store.countTriesSince(invitation.id, dayAgo)) >= limits.triesPerDay) {
    return { ok: false, reason: "too_many_tries" };
  }

  // The try is counted before comparing, so parallel guesses can't skip the limit.
  if (!(await store.useTry(code.id, limits.triesPerCode, now))) return { ok: false, reason: "too_many_tries" };

  const cleaned = typed.replace(/\s/g, "");
  if (!CODE_PATTERN.test(cleaned) || !sameHash(hashCode(cleaned, code.salt), code.codeHash)) {
    return { ok: false, reason: "wrong" };
  }
  if (!(await store.markUsed(code.id, now))) return { ok: false, reason: "no_code" };

  const token = randomBytes(32).toString("base64url");
  const sessionEnd = new Date(now.getTime() + limits.sessionDays * 24 * HOUR);
  const expiresAt = invitation.expiresAt && invitation.expiresAt < sessionEnd ? invitation.expiresAt : sessionEnd;
  await store.insertSession({ invitationId: invitation.id, tokenHash: sha256(token), expiresAt });
  return { ok: true, token, expiresAt };
}

/** Whether a session token (from the cookie) is valid for this invitation. */
export async function checkSession(
  store: SupplierLoginStore,
  invitation: LoginInvitation,
  token: string | undefined,
  now: Date,
): Promise<boolean> {
  if (!token || token.length < 20 || !invitationOpen(invitation, now)) return false;
  return store.hasSession(invitation.id, sha256(token), now);
}

/** Ends a session on the server, so the token can't be used again. */
export async function endSession(store: SupplierLoginStore, invitationId: string, token: string | undefined): Promise<void> {
  if (!token) return;
  await store.deleteSession(invitationId, sha256(token));
}

/**
 * "sh****z@example.com": enough for the supplier to recognise their address,
 * without showing all of it to anyone who has the link. Short names show
 * less, so most of the name always stays hidden.
 */
export function maskAddress(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return "your email address";
  const name = email.slice(0, at);
  const domain = email.slice(at);
  if (name.length <= 3) return `${name.slice(0, 1)}****${domain}`;
  if (name.length <= 5) return `${name.slice(0, 2)}****${domain}`;
  return `${name.slice(0, 2)}****${name.slice(-1)}${domain}`;
}

/** The code email. Plain and short; the code is the only variable part (and the page it is for). */
export function codeEmail(code: string, minutes: number, page = "the assessment page"): { subject: string; text: string; html: string } {
  const subject = `Your Varna sign-in code: ${code}`;
  const text = [
    `Your sign-in code is ${code}.`,
    `Enter it on ${page} to continue. It expires in ${String(minutes)} minutes.`,
    "Never share this code with anyone. Varna will never ask you for it.",
    "If you didn't ask for this code, you can ignore this email.",
    "Varna Collective",
  ].join("\n\n");
  const html = `<p>Your sign-in code is:</p>
<p style="font-size:28px;font-weight:600;letter-spacing:6px;margin:16px 0">${code}</p>
<p>Enter it on ${page} to continue. It expires in ${String(minutes)} minutes.</p>
<p><strong>Never share this code with anyone.</strong> Varna will never ask you for it.</p>
<p>If you didn't ask for this code, you can ignore this email.</p>
<p>Varna Collective</p>`;
  return { subject, text, html };
}

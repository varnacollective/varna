import { describe, expect, it } from "vitest";
import {
  checkCode,
  checkSession,
  codeEmail,
  DEFAULT_LIMITS,
  endSession,
  maskAddress,
  requestCode,
  sha256,
  type LoginInvitation,
  type StoredCode,
  type SupplierLoginStore,
} from "@/lib/supplier-login/login";

interface FakeCode extends StoredCode {
  invitationId: string;
  tries: number;
}

class FakeStore implements SupplierLoginStore {
  codes: FakeCode[] = [];
  sessions: { invitationId: string; tokenHash: string; expiresAt: Date }[] = [];
  constructor(private readonly clock: () => Date) {}

  countCodesSince(invitationId: string, since: Date): Promise<number> {
    return Promise.resolve(this.codes.filter((c) => c.invitationId === invitationId && c.createdAt >= since).length);
  }
  latestCode(invitationId: string): Promise<StoredCode | null> {
    const mine = this.codes.filter((c) => c.invitationId === invitationId);
    return Promise.resolve(mine.at(-1) ?? null);
  }
  countTriesSince(invitationId: string, since: Date): Promise<number> {
    return Promise.resolve(
      this.codes
        .filter((c) => c.invitationId === invitationId && c.createdAt >= since)
        .reduce((sum, c) => sum + c.tries, 0),
    );
  }
  insertCode(code: { invitationId: string; codeHash: string; salt: string; expiresAt: Date }): Promise<void> {
    this.codes.push({ ...code, id: `c${String(this.codes.length)}`, createdAt: this.clock(), usedAt: null, tries: 0 });
    return Promise.resolve();
  }
  useTry(codeId: string, maxTries: number, now: Date): Promise<boolean> {
    const code = this.codes.find((c) => c.id === codeId);
    if (!code || code.usedAt || code.expiresAt <= now || code.tries >= maxTries) return Promise.resolve(false);
    code.tries += 1;
    return Promise.resolve(true);
  }
  markUsed(codeId: string, now: Date): Promise<boolean> {
    const code = this.codes.find((c) => c.id === codeId);
    if (!code || code.usedAt) return Promise.resolve(false);
    code.usedAt = now;
    return Promise.resolve(true);
  }
  insertSession(session: { invitationId: string; tokenHash: string; expiresAt: Date }): Promise<void> {
    this.sessions.push(session);
    return Promise.resolve();
  }
  deleteSession(invitationId: string, tokenHash: string): Promise<void> {
    this.sessions = this.sessions.filter((s) => !(s.invitationId === invitationId && s.tokenHash === tokenHash));
    return Promise.resolve();
  }
  hasSession(invitationId: string, tokenHash: string, now: Date): Promise<boolean> {
    return Promise.resolve(
      this.sessions.some((s) => s.invitationId === invitationId && s.tokenHash === tokenHash && s.expiresAt > now),
    );
  }
}

const start = new Date("2026-12-02T10:00:00Z");
const later = (ms: number) => new Date(start.getTime() + ms);
const MIN = 60_000;

function setup(expiresAt: Date | null = later(7 * 24 * 60 * MIN)) {
  let now = start;
  const store = new FakeStore(() => now);
  const invitation: LoginInvitation = { id: "inv-1", contactEmail: "owner@example.com", expiresAt };
  return { store, invitation, setNow: (d: Date) => (now = d) };
}

async function newCode(store: FakeStore, invitation: LoginInvitation, now = start): Promise<string> {
  const result = await requestCode(store, invitation, now);
  if (!result.ok) throw new Error(`expected a code, got ${result.reason}`);
  return result.code;
}

describe("requestCode", () => {
  it("makes a 6-digit code and stores only its hash", async () => {
    const { store, invitation } = setup();
    const code = await newCode(store, invitation);
    expect(code).toMatch(/^\d{6}$/);
    expect(JSON.stringify(store.codes)).not.toContain(`"${code}"`);
    expect(store.codes[0]?.expiresAt).toEqual(later(10 * MIN));
  });

  it("refuses an expired invitation", async () => {
    const { store, invitation } = setup(later(-1));
    expect(await requestCode(store, invitation, start)).toEqual({ ok: false, reason: "expired" });
  });

  it("makes the supplier wait a minute between emails", async () => {
    const { store, invitation, setNow } = setup();
    await newCode(store, invitation);
    setNow(later(30_000));
    expect(await requestCode(store, invitation, later(30_000))).toMatchObject({ ok: false, reason: "wait" });
    setNow(later(MIN));
    expect((await requestCode(store, invitation, later(MIN))).ok).toBe(true);
  });

  it("stops after the hourly and daily limits", async () => {
    const { store, invitation, setNow } = setup();
    let t = 0;
    for (let i = 0; i < DEFAULT_LIMITS.codesPerHour; i++) {
      setNow(later(t));
      await newCode(store, invitation, later(t));
      t += MIN;
    }
    expect(await requestCode(store, invitation, later(t))).toMatchObject({ ok: false, reason: "too_many" });

    t = 61 * MIN;
    for (let i = DEFAULT_LIMITS.codesPerHour; i < DEFAULT_LIMITS.codesPerDay; i++) {
      setNow(later(t));
      await newCode(store, invitation, later(t));
      t += MIN;
    }
    const tomorrowish = later(t + 2 * 60 * MIN);
    expect(await requestCode(store, invitation, tomorrowish)).toMatchObject({ ok: false, reason: "too_many" });
  });
});

describe("checkCode", () => {
  it("accepts the right code once and starts a session", async () => {
    const { store, invitation } = setup();
    const code = await newCode(store, invitation);
    const result = await checkCode(store, invitation, code, later(MIN));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(await checkSession(store, invitation, result.token, later(2 * MIN))).toBe(true);
    expect(store.sessions[0]?.tokenHash).toBe(sha256(result.token));
    expect(JSON.stringify(store.sessions)).not.toContain(result.token);

    expect(await checkCode(store, invitation, code, later(2 * MIN))).toEqual({ ok: false, reason: "no_code" });
  });

  it("accepts spaces in the typed code", async () => {
    const { store, invitation } = setup();
    const code = await newCode(store, invitation);
    const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
    expect((await checkCode(store, invitation, spaced, later(MIN))).ok).toBe(true);
  });

  it("refuses a wrong code and locks the code after 5 tries", async () => {
    const { store, invitation } = setup();
    const code = await newCode(store, invitation);
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < DEFAULT_LIMITS.triesPerCode; i++) {
      expect(await checkCode(store, invitation, wrong, later(MIN))).toEqual({ ok: false, reason: "wrong" });
    }
    expect(await checkCode(store, invitation, code, later(MIN))).toEqual({ ok: false, reason: "too_many_tries" });
  });

  it("locks the invitation for a day after 15 wrong tries over several codes", async () => {
    const { store, invitation, setNow } = setup();
    let t = 0;
    for (let round = 0; round < 3; round++) {
      setNow(later(t));
      const code = await newCode(store, invitation, later(t));
      const wrong = code === "000000" ? "111111" : "000000";
      for (let i = 0; i < DEFAULT_LIMITS.triesPerCode; i++) await checkCode(store, invitation, wrong, later(t));
      t += 2 * MIN;
    }
    setNow(later(t));
    expect(await requestCode(store, invitation, later(t))).toMatchObject({ ok: false, reason: "too_many" });
    expect(await checkCode(store, invitation, "123456", later(t))).toEqual({ ok: false, reason: "too_many_tries" });

    const nextDay = later(25 * 60 * MIN);
    setNow(nextDay);
    expect((await requestCode(store, invitation, nextDay)).ok).toBe(true);
  });

  it("counts junk input as a try", async () => {
    const { store, invitation } = setup();
    await newCode(store, invitation);
    expect(await checkCode(store, invitation, "abc", later(MIN))).toEqual({ ok: false, reason: "wrong" });
    expect(store.codes[0]?.tries).toBe(1);
  });

  it("refuses an expired code", async () => {
    const { store, invitation } = setup();
    const code = await newCode(store, invitation);
    expect(await checkCode(store, invitation, code, later(11 * MIN))).toEqual({ ok: false, reason: "code_expired" });
  });

  it("only the latest code works", async () => {
    const { store, invitation, setNow } = setup();
    const first = await newCode(store, invitation);
    setNow(later(2 * MIN));
    const second = await newCode(store, invitation, later(2 * MIN));
    if (first !== second) {
      expect(await checkCode(store, invitation, first, later(3 * MIN))).toEqual({ ok: false, reason: "wrong" });
    }
    expect((await checkCode(store, invitation, second, later(3 * MIN))).ok).toBe(true);
  });

  it("refuses when there is no code", async () => {
    const { store, invitation } = setup();
    expect(await checkCode(store, invitation, "123456", start)).toEqual({ ok: false, reason: "no_code" });
  });

  it("ends the session when the invitation expires", async () => {
    const expiry = later(60 * MIN);
    const { store, invitation } = setup(expiry);
    const code = await newCode(store, invitation);
    const result = await checkCode(store, invitation, code, later(MIN));
    if (!result.ok) throw new Error("expected ok");
    expect(result.expiresAt).toEqual(expiry);
    expect(await checkSession(store, invitation, result.token, later(61 * MIN))).toBe(false);
  });
});

describe("checkSession", () => {
  it("refuses a missing, short or unknown token", async () => {
    const { store, invitation } = setup();
    expect(await checkSession(store, invitation, undefined, start)).toBe(false);
    expect(await checkSession(store, invitation, "short", start)).toBe(false);
    expect(await checkSession(store, invitation, "x".repeat(43), start)).toBe(false);
  });

  it("a session for one invitation doesn't open another", async () => {
    const { store, invitation } = setup();
    const code = await newCode(store, invitation);
    const result = await checkCode(store, invitation, code, later(MIN));
    if (!result.ok) throw new Error("expected ok");
    const other: LoginInvitation = { ...invitation, id: "inv-2" };
    expect(await checkSession(store, other, result.token, later(MIN))).toBe(false);
  });
});

describe("endSession", () => {
  it("signing out stops the token working, and only that session", async () => {
    const { store, invitation, setNow } = setup();
    const first = await checkCode(store, invitation, await newCode(store, invitation), later(MIN));
    setNow(later(3 * MIN));
    const second = await checkCode(store, invitation, await newCode(store, invitation, later(3 * MIN)), later(4 * MIN));
    if (!first.ok || !second.ok) throw new Error("expected ok");

    await endSession(store, invitation.id, first.token);
    expect(await checkSession(store, invitation, first.token, later(5 * MIN))).toBe(false);
    expect(await checkSession(store, invitation, second.token, later(5 * MIN))).toBe(true);
  });

  it("does nothing without a token", async () => {
    const { store, invitation } = setup();
    await expect(endSession(store, invitation.id, undefined)).resolves.toBeUndefined();
  });
});

describe("maskAddress and codeEmail", () => {
  it("masks the address", () => {
    expect(maskAddress("shawnexample@gmail.com")).toBe("sh****e@gmail.com");
    expect(maskAddress("owner@example.com")).toBe("ow****@example.com");
    expect(maskAddress("ab@x.com")).toBe("a****@x.com");
    expect(maskAddress("broken")).toBe("your email address");
  });

  it("puts the code and lifetime in the email", () => {
    const email = codeEmail("042517", 10);
    expect(email.subject).toContain("042517");
    expect(email.text).toContain("It expires in 10 minutes.");
    expect(email.html).toContain("042517");
    expect(email.text).toContain("Never share this code");
  });
});

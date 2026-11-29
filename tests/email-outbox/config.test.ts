import { afterEach, describe, expect, it, vi } from "vitest";
import { emailSender, outboxLimits, OutboxConfigError, workerSecret } from "@/lib/email-outbox/config";
import { maskEmail } from "@/lib/email-outbox/mask";
import { SmtpSender } from "@/lib/email-outbox/smtp-sender";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const noSmtp = () => {
  vi.stubEnv("SMTP_HOST", "");
  vi.stubEnv("SMTP_USER", "");
  vi.stubEnv("SMTP_PASS", "");
};

describe("outboxLimits", () => {
  it("defaults to 30 a minute and 400 a day", () => {
    vi.stubEnv("EMAIL_PER_MINUTE", "");
    vi.stubEnv("EMAIL_DAILY_LIMIT", "");
    expect(outboxLimits()).toEqual({ perMinute: 30, dailyLimit: 400 });
  });

  it("reads the settings", () => {
    vi.stubEnv("EMAIL_PER_MINUTE", "60");
    vi.stubEnv("EMAIL_DAILY_LIMIT", "1800");
    expect(outboxLimits()).toEqual({ perMinute: 60, dailyLimit: 1800 });
  });

  it.each(["0", "abc", "2.5", "500"])("refuses EMAIL_PER_MINUTE=%s", (value) => {
    vi.stubEnv("EMAIL_PER_MINUTE", value);
    expect(() => outboxLimits()).toThrow(OutboxConfigError);
  });
});

describe("emailSender", () => {
  it("uses SMTP when it is set up", () => {
    vi.stubEnv("SMTP_HOST", "smtp.example.com");
    vi.stubEnv("SMTP_USER", "sender@example.com");
    vi.stubEnv("SMTP_PASS", "not-a-real-password");
    expect(emailSender()).toBeInstanceOf(SmtpSender);
  });

  it("refuses to pretend in production without SMTP settings", () => {
    noSmtp();
    vi.stubEnv("NODE_ENV", "production");
    expect(() => emailSender()).toThrow(OutboxConfigError);
  });

  it("only logs outside production, with the address masked", async () => {
    noSmtp();
    vi.stubEnv("NODE_ENV", "development");
    const log = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const result = await emailSender().send({ to: "asha@example.com", subject: "Hi", html: "", text: "" });
    expect(result.ok).toBe(true);
    expect(log.mock.calls[0]?.[0]).toContain("a***@example.com");
    expect(log.mock.calls[0]?.[0]).not.toContain("asha@");
  });
});

describe("workerSecret", () => {
  it("is missing when empty", () => {
    vi.stubEnv("EMAIL_WORKER_SECRET", " ");
    expect(workerSecret()).toBeUndefined();
  });
});

describe("maskEmail", () => {
  it.each([
    ["asha.rao@example.com", "a***@example.com"],
    ["@example.com", "***"],
    ["not-an-email", "***"],
  ])("%s → %s", (email, masked) => {
    expect(maskEmail(email)).toBe(masked);
  });
});

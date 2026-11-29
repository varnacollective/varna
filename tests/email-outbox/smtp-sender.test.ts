import { describe, expect, it } from "vitest";
import { classifySmtpError } from "@/lib/email-outbox/smtp-sender";

describe("classifySmtpError", () => {
  it.each([
    ["a login failure", { code: "EAUTH", responseCode: 535, response: "535 5.7.8 Username and Password not accepted" }, "halt"],
    ["Google's daily limit", { responseCode: 550, response: "550 5.4.5 Daily user sending limit exceeded" }, "halt"],
    ["Google's rate warning", { responseCode: 421, response: "421 4.7.28 Our system has detected an unusual rate" }, "halt"],
    ["an unknown address", { responseCode: 550, command: "RCPT TO", response: "550 5.1.1 The email account does not exist" }, "permanent"],
    ["a busy server", { responseCode: 421, response: "421 4.3.0 Temporary System Problem" }, "temporary"],
    ["no connection", { code: "ECONNECTION", command: "CONN", message: "connect ECONNREFUSED" }, "temporary"],
    ["a lost connection after the message was handed over", { code: "ETIMEDOUT", command: "DATA", message: "Timeout" }, "unknown"],
    ["something that isn't an error object", "boom", "temporary"],
  ])("%s → %s", (_label, error, kind) => {
    expect(classifySmtpError(error).kind).toBe(kind);
  });

  it("keeps the server's reply as the reason", () => {
    expect(classifySmtpError({ responseCode: 550, response: "550 5.1.1 No such user" }).error).toBe("550 5.1.1 No such user");
  });
});

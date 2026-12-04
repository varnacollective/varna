import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CANT_OPEN, uploadFile } from "@/components/invitation/upload-file";

type Outcome = { kind: "load"; status: number; body?: string } | { kind: "error" };

/** Stand-in for the browser's XMLHttpRequest: each send plays the next outcome. */
class FakeXhr {
  static outcomes: Outcome[] = [];
  static sent: unknown[] = [];
  status = 0;
  responseText = "";
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  open(): void {}
  setRequestHeader(): void {}
  send(body: unknown): void {
    FakeXhr.sent.push(body);
    const next = FakeXhr.outcomes.shift() ?? { kind: "load", status: 200 };
    queueMicrotask(() => {
      if (next.kind === "error") {
        this.onerror?.();
        return;
      }
      this.status = next.status;
      this.responseText = next.body ?? "";
      this.onload?.();
    });
  }
}

const DOC = { id: "doc-1", file_name: "gst.pdf" };
let calls: { url: string; body: unknown }[] = [];

function mockServer(finish: { status: number; body: unknown } = { status: 200, body: { document: DOC } }) {
  vi.stubGlobal("fetch", (url: string, init: { body: string }) => {
    const body: unknown = JSON.parse(init.body);
    calls.push({ url, body });
    const reply = url.endsWith("/start")
      ? { status: 200, body: { signedUrl: "https://storage.example/upload", path: "inv-1/abc_gst.pdf" } }
      : url.endsWith("/finish")
        ? finish
        : { status: 200, body: { ok: true } };
    return Promise.resolve(new Response(JSON.stringify(reply.body), { status: reply.status }));
  });
}

const pdf = () => new File(["%PDF-1.4 example"], "gst.pdf", { type: "application/pdf" });
const endpoints = () => calls.map((c) => c.url.split("/").pop());

beforeEach(() => {
  calls = [];
  FakeXhr.outcomes = [];
  FakeXhr.sent = [];
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
});
afterEach(() => vi.unstubAllGlobals());

describe("uploadFile", () => {
  it("sends a copy of the file read into memory, with its name", async () => {
    mockServer();
    await expect(uploadFile("s", "ref", pdf(), () => undefined)).resolves.toEqual(DOC);
    const sent = FakeXhr.sent[0] as FormData;
    const part = sent.get("") as File;
    expect(part.name).toBe("gst.pdf");
    expect(await part.text()).toBe("%PDF-1.4 example");
    expect(endpoints()).toEqual(["start", "finish"]);
  });

  it("says plainly when the device won't open the file, and starts nothing", async () => {
    mockServer();
    const file = pdf();
    vi.spyOn(file, "arrayBuffer").mockRejectedValue(new DOMException("changed", "NotReadableError"));
    await expect(uploadFile("s", "ref", file, () => undefined)).rejects.toThrow(CANT_OPEN);
    expect(calls).toEqual([]);
  });

  it("tries once more when the connection drops", async () => {
    mockServer();
    FakeXhr.outcomes = [{ kind: "error" }, { kind: "load", status: 200 }];
    await expect(uploadFile("s", "ref", pdf(), () => undefined)).resolves.toEqual(DOC);
    expect(FakeXhr.sent).toHaveLength(2);
  });

  it("treats 'already exists' on the retry as arrived (only the first answer was lost)", async () => {
    mockServer();
    FakeXhr.outcomes = [{ kind: "error" }, { kind: "load", status: 400, body: '{"error":"Duplicate"}' }];
    await expect(uploadFile("s", "ref", pdf(), () => undefined)).resolves.toEqual(DOC);
  });

  it("cancels the upload on the server when both tries fail", async () => {
    mockServer();
    FakeXhr.outcomes = [{ kind: "error" }, { kind: "error" }];
    await expect(uploadFile("s", "ref", pdf(), () => undefined)).rejects.toThrow("The upload stopped");
    expect(endpoints()).toEqual(["start", "cancel"]);
    expect(calls[1]?.body).toEqual({ path: "inv-1/abc_gst.pdf" });
  });

  it("doesn't retry a refusal from storage, and cancels it", async () => {
    mockServer();
    FakeXhr.outcomes = [{ kind: "load", status: 403 }];
    await expect(uploadFile("s", "ref", pdf(), () => undefined)).rejects.toThrow("The upload failed");
    expect(FakeXhr.sent).toHaveLength(1);
    expect(endpoints()).toEqual(["start", "cancel"]);
  });

  it("cancels when recording the file fails, and shows the server's reason", async () => {
    mockServer({ status: 400, body: { error: "The file didn't arrive. Please upload it again." } });
    await expect(uploadFile("s", "ref", pdf(), () => undefined)).rejects.toThrow("didn't arrive");
    expect(endpoints()).toEqual(["start", "finish", "cancel"]);
  });
});

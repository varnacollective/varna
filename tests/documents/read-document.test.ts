import { describe, expect, it } from "vitest";
import { ApiExecutor } from "@/agents/list/ai/api-executor";
import { MockProvider } from "@/agents/list/ai/mock-provider";
import {
  appearsIn,
  checkAnswer,
  combine,
  proposalsFrom,
  stateOf,
  validGstin,
  validUdyam,
  yearOf,
  GstAnswer,
} from "@/agents/documents/read-document";
import { mediaTypeOf, readDocuments, type EarlierRead, type ReadRecord, type ReadStore } from "@/agents/documents/read-documents";
import { GST_YES, GI_YES, UDYAM_YES } from "@/lib/assessment/questions";

const NOW = new Date("2026-12-04T10:00:00Z");
// Made-up identifiers with valid check characters.
const GSTIN = "08AABCE1234F1Z5";
const fact = (value: string, quote = value) => ({ value, quote });

/** A GST certificate answer for a made-up business. */
function gstAnswer(over: Partial<GstAnswer> = {}): GstAnswer {
  return {
    is_gst_certificate: true,
    legal_name: fact("EXAMPLE CRAFTS PRIVATE LIMITED", "Legal Name EXAMPLE CRAFTS PRIVATE LIMITED"),
    trade_name: fact("Example Crafts", "Trade Name, if any Example Crafts"),
    gstin: fact(GSTIN, `Registration Number :${GSTIN}`),
    district: fact("Jaipur", "Plot 12, Bagru, District- Jaipur, Rajasthan, 303007"),
    state: fact("Rajasthan", "Plot 12, Bagru, Jaipur, Rajasthan, 303007"),
    ...over,
  };
}

describe("code checks on what the AI read", () => {
  it("takes a written-out missing value as missing, without a retry", () => {
    const parsed = GstAnswer.safeParse({ ...gstAnswer(), district: { value: null, quote: "Plot 12" }, state: { value: "", quote: "" } });
    expect(parsed.success && parsed.data.district).toBeNull();
    expect(parsed.success && parsed.data.state).toBeNull();
  });

  it("checks GSTIN format and check character", () => {
    expect(validGstin(GSTIN)).toBe(GSTIN);
    expect(validGstin("08 aabce1234f1z5")).toBe(GSTIN);
    expect(validGstin("08AABCE1234F1Z6")).toBeNull(); // wrong check character
    expect(validGstin("08AABCE1234F1Y5")).toBeNull(); // 14th must be Z
  });

  it("checks the Udyam number format", () => {
    expect(validUdyam("udyam-rj-17-0012345")).toBe("UDYAM-RJ-17-0012345");
    expect(validUdyam("UDYAM-RJ-17-001234")).toBeNull();
  });

  it("matches states to the form's list, with common other spellings", () => {
    expect(stateOf("RAJASTHAN")).toBe("Rajasthan");
    expect(stateOf("Jammu & Kashmir")).toBe("Jammu and Kashmir");
    expect(stateOf("NCT of Delhi")).toBe("Delhi (NCT)");
    expect(stateOf("Bagru")).toBeNull();
  });

  it("takes one clear, past year from a date", () => {
    expect(yearOf("01/07/2017", NOW)).toBe("2017");
    expect(yearOf("2031-01-01", NOW)).toBeNull();
    expect(yearOf("2015 to 2017", NOW)).toBeNull();
  });

  it("a value must appear in its quote as whole words", () => {
    expect(appearsIn("Example Crafts", "Trade Name, if any Example Crafts")).toBe(true);
    expect(appearsIn("Kutch", "Jaipur, Rajasthan")).toBe(false);
    expect(appearsIn("Jaipur", "Jaipurwala Road")).toBe(false);
  });

  it("sends back a name cut off at the end of a line", () => {
    const cut = gstAnswer({ legal_name: fact("INDIAN INSTITUTE OF SCIENCE EDUCATION AND") });
    expect(checkAnswer("gst", cut, NOW).some((p) => p.includes("stops mid-way"))).toBe(true);
  });

  it("uses a GST district only when the document labels it", () => {
    const unlabelled = gstAnswer({ district: fact("JAMMU", "ADMINISTRATIVE BLOCK, CENTRAL UNIVERSITY OF JAMMU, BAGLA") });
    expect(proposalsFrom("gst", unlabelled, { id: "d", name: "g.pdf" }, NOW).some((p) => p.key === "q1_4_district")).toBe(false);
  });

  it("sends back invented values, bad identifiers and unknown states", () => {
    const problems = checkAnswer(
      "gst",
      gstAnswer({ district: fact("Kutch", "Jaipur, Rajasthan"), gstin: fact("08AABCE1234F1Z6", "08AABCE1234F1Z6"), state: fact("Bagru", "Bagru") }),
      NOW,
    );
    expect(problems.some((p) => p.includes('"district"'))).toBe(true);
    expect(problems.some((p) => p.includes("valid GSTIN"))).toBe(true);
    expect(problems.some((p) => p.includes("isn't an Indian state"))).toBe(true);
    expect(checkAnswer("gst", gstAnswer(), NOW)).toEqual([]);
  });

  it("a certificate must show the kind it's filed as", () => {
    const answer = { certificates: [{ kind: "gots" as const, name: fact("Fair Trade certificate"), gi_tag_name: null, pehchaan_number: null }] };
    expect(checkAnswer("certificates", answer, NOW)).toHaveLength(1);
  });
});

describe("answers from a checked document", () => {
  const doc = { id: "d1", name: "gst.pdf" };

  it("a GST certificate fills name, trade name, GSTIN, district and state; never the founding year", () => {
    const byKey = Object.fromEntries(proposalsFrom("gst", gstAnswer(), doc, NOW).map((p) => [p.key, p.value]));
    expect(byKey).toEqual({
      q1_1_legal_name: "EXAMPLE CRAFTS PRIVATE LIMITED",
      q1_2_brand_name: "Example Crafts",
      q5_1_gst_registered: GST_YES,
      q1_9_gstin: GSTIN,
      q1_4_district: "Jaipur",
      q1_5_state: "Rajasthan",
    });
  });

  it("skips a trade name that is the legal name, and fills nothing from the wrong document", () => {
    const same = gstAnswer({ trade_name: fact("Example Crafts Private Limited") });
    expect(proposalsFrom("gst", same, doc, NOW).some((p) => p.key === "q1_2_brand_name")).toBe(false);
    expect(proposalsFrom("gst", gstAnswer({ is_gst_certificate: false }), doc, NOW)).toEqual([]);
  });

  it("maps certificates to the form's options", () => {
    const answer = {
      certificates: [
        { kind: "gots" as const, name: fact("GOTS scope certificate"), gi_tag_name: null, pehchaan_number: null },
        { kind: "gi_tag" as const, name: fact("Geographical Indication authorised user"), gi_tag_name: fact("Bagru Hand Block Print"), pehchaan_number: null },
        { kind: "fssai" as const, name: fact("FSSAI licence"), gi_tag_name: null, pehchaan_number: null },
      ],
    };
    const proposals = proposalsFrom("certificates", answer, doc, NOW);
    expect(proposals.map((p) => [p.key, p.value])).toEqual([
      ["q3_6_environmental_certs", ["GOTS (Global Organic Textile Standard)"]],
      ["q6_4_gi_tag_held", GI_YES],
      ["q6_5_gi_tag_name", "Bagru Hand Block Print"],
    ]);
  });

  it("GST's name wins, Udyam's year wins, and certificate lists from several files are joined", () => {
    const p = (key: string, value: string | string[], documentId: string) => ({ key, value, documentId, documentName: documentId, quote: "q" });
    const combined = combine([
      { kind: "certificates", proposals: [p("q3_6_environmental_certs", ["GOTS"], "c1")] },
      { kind: "gst", proposals: [p("q1_1_legal_name", "EXAMPLE PVT LTD", "g"), p("q1_3_year_founded", "2017", "g")] },
      { kind: "udyam", proposals: [p("q1_1_legal_name", "M/S EXAMPLE", "u"), p("q1_3_year_founded", "2015", "u"), p("q5_2_udyam_registered", UDYAM_YES, "u")] },
      { kind: "certificates", proposals: [p("q3_6_environmental_certs", ["OEKO-TEX", "GOTS"], "c2")] },
    ]);
    const first = (key: string) => combined.find((c) => c.key === key)?.value;
    expect(first("q1_3_year_founded")).toBe("2015");
    expect(first("q1_1_legal_name")).toBe("EXAMPLE PVT LTD");
    expect(combined.find((c) => c.key === "q3_6_environmental_certs")?.value).toEqual(["GOTS", "OEKO-TEX"]);
    expect(combined.find((c) => c.key === "q3_6_environmental_certs")?.parts?.map((p) => p.values)).toHaveLength(2);
  });
});

class MemoryStore implements ReadStore {
  saved: ReadRecord[] = [];
  latest(ids: readonly string[], version: string) {
    const found = new Map<string, EarlierRead>();
    for (const r of [...this.saved].reverse()) {
      if (!ids.includes(r.documentId) || r.promptVersion !== version) continue;
      const earlier = found.get(r.documentId) ?? { status: r.status, proposals: r.proposals, failedReads: 0 };
      found.set(r.documentId, { ...earlier, failedReads: earlier.failedReads + (r.status === "failed" ? 1 : 0) });
    }
    return Promise.resolve(found);
  }
  save(record: ReadRecord) {
    this.saved.push(record);
    return Promise.resolve();
  }
}

const files = { load: () => Promise.resolve(new Uint8Array([37, 80, 68, 70])) };

describe("reading a supplier's documents", () => {
  it("reads each file once, retries an invented value, records every try", async () => {
    const provider = new MockProvider([
      JSON.stringify(gstAnswer({ district: fact("Kutch", "Jaipur, Rajasthan") })), // invented: sent back
      JSON.stringify(gstAnswer()),
    ]);
    const store = new MemoryStore();
    const deps = { executor: new ApiExecutor(provider), store, files, now: NOW, concurrency: 2, aiAllowed: true };
    const first = await readDocuments([{ id: "d1", name: "gst.pdf", kind: "gst" }], deps);
    expect(first.proposals.find((p) => p.key === "q1_4_district")?.value).toBe("Jaipur");
    expect(store.saved).toHaveLength(1);
    expect(store.saved[0]?.attempts).toHaveLength(2);
    expect(provider.requests[0]?.messages[0]?.files?.[0]?.mimeType).toBe("application/pdf");

    // Again: no new AI call, same answers.
    const again = await readDocuments([{ id: "d1", name: "gst.pdf", kind: "gst" }], deps);
    expect(provider.requests).toHaveLength(2);
    expect(again.proposals).toEqual(first.proposals);
  });

  it("reports files it couldn't read or that are the wrong kind, and tries failed ones again later", async () => {
    const store = new MemoryStore();
    const provider = new MockProvider([JSON.stringify({ ...gstAnswer(), is_gst_certificate: false }), "not json", "not json", "not json"]);
    const deps = { executor: new ApiExecutor(provider), store, files, now: NOW, concurrency: 1, aiAllowed: true };
    const result = await readDocuments(
      [
        { id: "a", name: "bank-letter.pdf", kind: "gst" },
        { id: "b", name: "udyam.jpg", kind: "udyam" },
        { id: "c", name: "gst.docx", kind: "gst" },
      ],
      deps,
    );
    expect(result.proposals).toEqual([]);
    expect(result.notes).toEqual([
      '"bank-letter.pdf" doesn\'t look like a GST certificate.',
      '"udyam.jpg" couldn\'t be read clearly.',
      '"gst.docx" can\'t be read: we read PDFs and photos.',
    ]);
    expect(store.saved.map((r) => r.status)).toEqual(["wrong_kind", "failed"]);
    expect(mediaTypeOf("gst.docx")).toBeNull();
  });

  it("stops sending a file to the AI after it failed twice", async () => {
    const store = new MemoryStore();
    const provider = new MockProvider(Array.from({ length: 6 }, () => "not json"));
    const deps = { executor: new ApiExecutor(provider), store, files, now: NOW, concurrency: 1, aiAllowed: true };
    const doc = [{ id: "u", name: "udyam.pdf", kind: "udyam" as const }];
    await readDocuments(doc, deps);
    await readDocuments(doc, deps);
    expect(provider.requests).toHaveLength(6);
    const third = await readDocuments(doc, deps);
    expect(provider.requests).toHaveLength(6);
    expect(store.saved).toHaveLength(2);
    expect(third.notes).toEqual(['"udyam.pdf" couldn\'t be read clearly.']);
  });

  it("when the AI budget is used up, gives what was read before and reads nothing new", async () => {
    const store = new MemoryStore();
    const provider = new MockProvider([JSON.stringify(gstAnswer())]);
    const deps = { executor: new ApiExecutor(provider), store, files, now: NOW, concurrency: 1, aiAllowed: true };
    const first = await readDocuments([{ id: "d1", name: "gst.pdf", kind: "gst" }], deps);
    const paused = await readDocuments(
      [
        { id: "d1", name: "gst.pdf", kind: "gst" },
        { id: "d2", name: "udyam.pdf", kind: "udyam" },
      ],
      { ...deps, aiAllowed: false },
    );
    expect(provider.requests).toHaveLength(1);
    expect(paused.proposals).toEqual(first.proposals);
    expect(paused.notes).toEqual(['"udyam.pdf" wasn\'t read: reading documents is paused for now. Please fill in its answers yourself.']);
  });

  it("treats the file as data: its text reaches the model only as a file, never as instructions", async () => {
    const provider = new MockProvider([JSON.stringify(gstAnswer())]);
    await readDocuments([{ id: "d1", name: "gst.pdf", kind: "gst" }], { executor: new ApiExecutor(provider), store: new MemoryStore(), files, now: NOW, concurrency: 1, aiAllowed: true });
    expect(provider.requests[0]?.system).toContain("untrusted data");
    expect(provider.requests[0]?.messages[0]?.content).toBe("Read the attached file.");
  });
});

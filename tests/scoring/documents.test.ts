import { emptyProduct } from "@/lib/assessment/products";
import { describe, expect, it } from "vitest";
import { checkExamined, type ExaminedDocument } from "@/agents/documents/examine-document";
import { GST_YES, UDYAM_YES, type Answers } from "@/lib/assessment/questions";
import { applyDocuments } from "@/lib/scoring/apply-documents";
import { parseDate } from "@/lib/scoring/dates";
import { proposeFromAnswers } from "@/lib/scoring/from-answers";
import { gradeDocument, namesMatch, registerRows, type EnterpriseFacts } from "@/lib/scoring/register";

// Made-up businesses, numbers and documents only.
const NOW = new Date("2026-12-05T00:00:00Z");
const GSTIN = "27ABCDE1234F1Z0";
const facts: EnterpriseFacts = { legalName: "Example Crafts Private Limited", brandName: "Example Crafts", gstin: GSTIN, udyam: "UDYAM-MH-01-0000001" };

const f = (value: string) => ({ value, quote: `… ${value} …` });

function doc(over: Partial<ExaminedDocument> = {}): ExaminedDocument {
  return {
    type: "iso_14001",
    title: f("Certificate of Registration"),
    issuer: f("Example Certification Pvt Ltd"),
    issuer_kind: "certification_body",
    holder: f("EXAMPLE CRAFTS PVT. LTD."),
    numbers: [],
    issued_on: f("05/01/2025"),
    valid_until: f("04/01/2028"),
    scope: null,
    standards: [f("ISO 14001:2015")],
    accreditation: f("Accredited by NABCB"),
    results: [],
    ...over,
  };
}

const grade = (over: Partial<ExaminedDocument>) => gradeDocument(doc(over), facts, NOW);

describe("gradeDocument", () => {
  it("gives A to an accredited, in-date certificate in the business's name", () => {
    expect(grade({})).toEqual({ grade: "A", issues: [] });
  });

  it("drops to B when expired, issued to someone else, unaccredited or nameless", () => {
    expect(grade({ issued_on: f("22 Jul 2020"), valid_until: f("22 Jul 2023") })).toEqual({ grade: "B", issues: ["Expired on 22 Jul 2023."] });
    const other = grade({ holder: f("Partner Converters LLP") });
    expect(other.grade).toBe("B");
    expect(other.issues[0]).toContain('Issued to "Partner Converters LLP"');
    expect(grade({ accreditation: null }).grade).toBe("B");
    expect(grade({ issuer_kind: "laboratory", accreditation: f("This report is not NABL accredited") })).toEqual({
      grade: "B",
      issues: ['Marked "This report is not NABL accredited".'],
    });
    expect(grade({ holder: null }).grade).toBe("B");
  });

  it("grades registrations by issuer and own documents as C", () => {
    expect(grade({ type: "gst_registration", issuer_kind: "government", valid_until: null, accreditation: null }).grade).toBe("A");
    expect(grade({ type: "gst_registration", issuer_kind: "other", valid_until: null }).grade).toBe("B");
    expect(grade({ type: "ethics_policy", issuer_kind: "the_business", accreditation: null }).grade).toBe("C");
    expect(grade({ type: "iso_14001", issuer_kind: "the_business" }).grade).toBe("C");
    expect(grade({ type: "carbon_consultant_report", issuer_kind: "consultant_or_ngo" }).grade).toBe("B");
  });

  it("reads a lab's test report as a test, with no expiry, even when it names OEKO-TEX", () => {
    const report = doc({ type: "chemical_certificate", issuer_kind: "laboratory", title: f("TEST REPORT"), valid_until: null, standards: [f("OEKO-TEX Standard 100 product class II")] });
    const [row] = registerRows([{ fileId: "t", fileName: "lab.pdf", documents: [report] }], facts, NOW);
    expect(row?.type).toBe("product_safety_test");
    expect(row?.issues).not.toContain("No expiry date shown.");
    const cert = doc({ type: "chemical_certificate", issuer_kind: "certification_body", title: f("OEKO-TEX Standard 100 Certificate"), valid_until: null });
    expect(registerRows([{ fileId: "c", fileName: "oeko.pdf", documents: [cert] }], facts, NOW)[0]?.issues).toContain("No expiry date shown.");
  });

  it("reads \"Not Applicable\" validity as no expiry", () => {
    const gst = doc({ type: "gst_registration", issuer_kind: "government", accreditation: null, valid_until: f("Not Applicable") });
    const [row] = registerRows([{ fileId: "g", fileName: "gst.pdf", documents: [gst] }], facts, NOW);
    expect(row?.validUntil).toBeNull();
    expect(row?.issues.some((i) => i.includes("unclear"))).toBe(false);
  });

  it("is valid through its expiry day", () => {
    expect(grade({ valid_until: f("05/12/2026") }).grade).toBe("A");
    expect(grade({ valid_until: f("03/12/2026") }).grade).toBe("B");
  });

  it("flags signs a document may not be genuine or doesn't match the answers", () => {
    expect(grade({ issued_on: f("01/01/2027") }).issues.join(" ")).toContain("in the future");
    expect(grade({ issued_on: f("01/01/2025"), valid_until: f("01/01/2024") }).issues.join(" ")).toContain("Expires before it was issued");
    const otherGstin = "29ABCDE1234F1ZW";
    const g = grade({ type: "gst_registration", issuer_kind: "government", valid_until: null, numbers: [{ kind: "gstin", value: otherGstin, quote: otherGstin }] });
    expect(g.issues.some((i) => i.includes("differs from the answer"))).toBe(true);
    expect(grade({ numbers: [{ kind: "udyam", value: "UDYAM-12345", quote: "UDYAM-12345" }] }).issues.join(" ")).toContain("Udyam number format");
    expect(grade({ numbers: [{ kind: "cin", value: "U12345", quote: "U12345" }] }).issues.join(" ")).toContain("CIN format");
  });

  it("notes a missing expiry only on documents that run out", () => {
    expect(grade({ valid_until: null }).issues).toEqual(["No expiry date shown."]);
    expect(grade({ type: "compostability_test", issuer_kind: "laboratory", valid_until: null }).issues).toEqual([]);
  });
});

describe("namesMatch", () => {
  it("ignores Pvt Ltd, M/s and punctuation, and accepts the brand name", () => {
    expect(namesMatch("M/S. EXAMPLE CRAFTS PRIVATE LTD", "Example Crafts Private Limited")).toBe(true);
    expect(namesMatch("Example Crafts", "", "Example Crafts")).toBe(true);
    expect(namesMatch("Rajasthan State Handicrafts Corporation", "Example Crafts Private Limited", "Example Crafts")).toBe(false);
    expect(namesMatch("", "Example Crafts")).toBe(false);
  });
});

describe("parseDate", () => {
  it("reads Indian date formats day first", () => {
    const iso = (s: string) => parseDate(s)?.toISOString().slice(0, 10) ?? null;
    expect(iso("05/01/2025")).toBe("2025-01-05");
    expect(iso("5-1-25")).toBe("2025-01-05");
    expect(iso("2025-01-05")).toBe("2025-01-05");
    expect(iso("22nd July, 2023")).toBe("2023-07-22");
    expect(iso("22-Jul-2023")).toBe("2023-07-22");
    expect(iso("July 22, 2023")).toBe("2023-07-22");
    expect(iso("Jul 2023")).toBe("2023-07-31");
    expect(iso("31/02/2025")).toBeNull();
    expect(iso("next year")).toBeNull();
  });
});

describe("registerRows", () => {
  it("marks unreadable files and empty files as grade D", () => {
    const rows = registerRows(
      [
        { fileId: "1", fileName: "scan.pdf", documents: null },
        { fileId: "2", fileName: "photo.jpg", documents: [] },
        { fileId: "3", fileName: "iso.pdf", documents: [doc(), doc({ type: "iso_45001" })] },
      ],
      facts,
      NOW,
    );
    expect(rows.map((r) => [r.fileName, r.grade, r.status])).toEqual([
      ["scan.pdf", "D", "Unreadable"],
      ["photo.jpg", "D", "Seen and read"],
      ["iso.pdf", "A", "Seen and read"],
      ["iso.pdf", "A", "Seen and read"],
    ]);
    expect(rows[3]?.supports).toEqual(["S4", "R2", "R4"]);
  });
});

describe("applyDocuments", () => {
  const answers: Answers = {
    q1_14_turnover: "₹3 crore to ₹10 crore per year",
    q1_3_year_founded: 2021,
    q1_15_workers_count: 30,
    q4_1_women_workers_count: 12,
    q1_9_gstin: GSTIN,
    q1_8_udyam: "UDYAM-MH-01-0000001",
    q5_1_gst_registered: GST_YES,
    q5_2_udyam_registered: UDYAM_YES,
    q5_3_legal_cases: "No",
    q4_4_esi_enrolled: "Yes: all our workers are enrolled in ESI",
    q4_5_worker_terms: "Yes: written contracts or HR policies that everyone gets when they join",
    q4_6_health_safety: "We have a strong safety system: documented, workers are trained, and we review it regularly",
    q3_6_environmental_certs: ["ISO 14001 Environmental Management System"],
    q5_7_sourcing_practice: "Our ethics or sourcing practices are independently verified",
  };
  const proposals = proposeFromAnswers(answers, NOW);
  const gst = doc({ type: "gst_registration", issuer_kind: "government", valid_until: null, accreditation: null, numbers: [{ kind: "gstin", value: GSTIN, quote: GSTIN }] });

  it("raises evidence from documents that directly support an indicator", () => {
    const register = registerRows([{ fileId: "g", fileName: "gst.pdf", documents: [gst] }, { fileId: "h", fileName: "safety.pdf", documents: [doc({ type: "iso_45001" })] }], facts, NOW);
    const r = applyDocuments(answers, proposals, register);
    expect(r.proposals.indicators.S4?.evidence).toBe("Third-Party Verified");
    expect(r.proposals.indicators.S4?.reason).toContain("safety.pdf (grade A)");
    // ISO 45001 says nothing about water or chemicals.
    expect(r.proposals.indicators.E4?.evidence).toBe("None/Proxy");
    expect(r.evidence.R2.evidence).toBe("Third-Party Verified");
  });

  it("counts a GOTS certificate as proof of 70% organic, not the supplier's higher %", () => {
    const withProduct: Answers = { ...answers, q2_products: [{ ...emptyProduct(), name: "Tablecloth", sustainable_pct: "90" }] };
    const gots = doc({ type: "material_certificate", title: f("Scope Certificate: Global Organic Textile Standard (GOTS)"), standards: [f("GOTS Version 6.0")] });
    const register = registerRows([{ fileId: "o", fileName: "scope.pdf", documents: [gots] }], facts, NOW);
    const r = applyDocuments(withProduct, proposeFromAnswers(withProduct, NOW), register);
    expect(r.proposals.indicators.E2).toMatchObject({ input: 70, evidence: "Third-Party Verified" });
    expect(r.proposals.flags.some((x) => x.startsWith("E2: the supplier says 90%"))).toBe(true);

    const lower: Answers = { ...answers, q2_products: [{ ...emptyProduct(), name: "Tablecloth", sustainable_pct: "60" }] };
    expect(applyDocuments(lower, proposeFromAnswers(lower, NOW), register).proposals.indicators.E2).toMatchObject({ input: 60, evidence: "Third-Party Verified" });
  });

  it("lifts the non-toxic cap when a grade A lab test is seen", () => {
    const chem: Answers = { ...answers, q3_3_uses_chemicals: "Yes", q3_5_chemical_approach: "Everything we use is non-toxic and safe: we have completely moved away from harmful chemicals", q3_4_chemicals_list: ["Preservatives or stabilisers"] };
    const capped = proposeFromAnswers(chem, NOW);
    expect(capped.indicators.E5?.input).toBe("Mostly safe inputs");
    const test = doc({ type: "product_safety_test", issuer_kind: "laboratory", title: f("TEST REPORT"), valid_until: null, standards: [f("ISO 14184-1")] });
    const register = registerRows([{ fileId: "t", fileName: "lab.pdf", documents: [test] }], facts, NOW);
    expect(applyDocuments(chem, capped, register).proposals.indicators.E5).toMatchObject({ input: "Non-toxic production", evidence: "Third-Party Verified" });
    expect(applyDocuments(chem, capped, []).proposals.indicators.E5?.input).toBe("Mostly safe inputs");
  });

  it("withholds G1 points for a registration not seen, and lists claims with no document", () => {
    const register = registerRows([{ fileId: "g", fileName: "gst.pdf", documents: [gst] }], facts, NOW);
    const r = applyDocuments(answers, proposals, register);
    // GST 25 (seen) + Udyam 0 (not seen) + no cases 25 + labour 15
    expect(r.proposals.indicators.G1?.input).toBe(65);
    const claimed = r.register.filter((row) => row.status === "Claimed, not received").map((row) => row.type);
    expect(claimed).toEqual(["udyam_registration", "iso_14001", "independent_audit"]);
    expect(r.proposals.flags.some((fl) => fl.startsWith("Claimed, not received: ISO 14001"))).toBe(true);
  });

  it("scores claimed audits at what the ethics policy supports", () => {
    const policy = doc({ type: "ethics_policy", issuer_kind: "the_business", accreditation: null, valid_until: null });
    const register = registerRows([{ fileId: "p", fileName: "policy.pdf", documents: [policy] }], facts, NOW);
    const r = applyDocuments(answers, proposals, register);
    expect(r.proposals.indicators.G2).toMatchObject({ input: "Documented ethics process", evidence: "None/Proxy" });
  });

  it("leaves grade B documents for a person to decide", () => {
    const expired = doc({ type: "iso_45001", valid_until: f("01/01/2024") });
    const register = registerRows([{ fileId: "x", fileName: "old.pdf", documents: [expired] }], facts, NOW);
    const r = applyDocuments(answers, proposals, register);
    expect(r.proposals.indicators.S4?.evidence).toBe("None/Proxy");
    expect(r.proposals.flags).toContain("S4: old.pdf (grade B) could support it. Decide: Third-Party Verified, Self-Reported or None/Proxy.");
  });
});

describe("checkExamined", () => {
  it("sends back values not in their quotes and invalid GSTINs", () => {
    const bad = doc({ holder: { value: "Other Name", quote: "Issued to Example Crafts" }, numbers: [{ kind: "gstin", value: "27ABCDE1234F1Z9", quote: "GSTIN 27ABCDE1234F1Z9" }] });
    const problems = checkExamined({ documents: [bad] });
    expect(problems).toHaveLength(2);
    expect(checkExamined({ documents: [doc()] })).toEqual([]);
  });
});

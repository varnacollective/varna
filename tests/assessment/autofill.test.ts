import { describe, expect, it } from "vitest";
import {
  SOURCES_KEY,
  SUGGESTIONS_KEY,
  acceptSuggestion,
  applyProposals,
  dismissSuggestion,
  documentSource,
  fromInvitation,
  suggestionsOf,
  type Proposal,
} from "@/lib/assessment/autofill";
import { NONE_YET } from "@/lib/assessment/questions";
import { REVIEW_STEP, DOCUMENTS_STEP, nextStep, stepOfSection, visibleSteps } from "@/lib/assessment/steps";

const gst = (key: string, value: string | string[]): Proposal => ({ key, value, documentId: "d1", documentName: "gst.pdf", quote: String(value) });

describe("filling answers from documents", () => {
  it("fills empty answers and marks where they came from", () => {
    const { updates, filled, suggested } = applyProposals({}, [gst("q1_9_gstin", "08AABCA1234B1Z5")]);
    expect(updates.q1_9_gstin).toBe("08AABCA1234B1Z5");
    expect(filled).toEqual(["q1_9_gstin"]);
    expect(suggested).toEqual([]);
    expect(documentSource(updates, "q1_9_gstin")?.documentName).toBe("gst.pdf");
  });

  it("never changes what the supplier typed: a different value becomes a suggestion", () => {
    const answers = { q1_4_district: "Jaipur" };
    const { updates, suggested } = applyProposals(answers, [gst("q1_4_district", "Kutch")]);
    expect(updates.q1_4_district).toBeUndefined();
    expect(suggested).toEqual(["q1_4_district"]);
    expect(suggestionsOf(updates).map((s) => s.value)).toEqual(["Kutch"]);
  });

  it("ignores a document that agrees with the supplier (case and spaces aside)", () => {
    const { updates, filled, suggested } = applyProposals({ q1_4_district: "kutch " }, [gst("q1_4_district", "Kutch")]);
    expect([filled, suggested]).toEqual([[], []]);
    expect(updates.q1_4_district).toBeUndefined();
  });

  it("replaces a value from the invitation the supplier hasn't changed", () => {
    const answers = fromInvitation({ q1_1_legal_name: "Bare Necessities" });
    const { updates } = applyProposals(answers, [gst("q1_1_legal_name", "Bare Necessities Zero Waste Pvt Ltd")]);
    expect(updates.q1_1_legal_name).toBe("Bare Necessities Zero Waste Pvt Ltd");
  });

  it("but not once the supplier has edited it", () => {
    const answers = { ...fromInvitation({ q1_1_legal_name: "Bare Necessities" }), q1_1_legal_name: "Bare Necessities LLP" };
    const { updates, suggested } = applyProposals(answers, [gst("q1_1_legal_name", "Bare Necessities Zero Waste Pvt Ltd")]);
    expect(updates.q1_1_legal_name).toBeUndefined();
    expect(suggested).toEqual(["q1_1_legal_name"]);
  });

  it("adds found certificates to an empty list; suggests adding them to a list the supplier picked", () => {
    expect(applyProposals({}, [gst("q3_6_environmental_certs", ["GOTS"])], NONE_YET).updates.q3_6_environmental_certs).toEqual(["GOTS"]);
    const picked = { q3_6_environmental_certs: [NONE_YET] };
    const { updates } = applyProposals(picked, [gst("q3_6_environmental_certs", ["GOTS"])], NONE_YET);
    expect(updates.q3_6_environmental_certs).toBeUndefined();
    expect(suggestionsOf(updates)[0]?.value).toEqual(["GOTS"]);
    const some = { q3_6_environmental_certs: ["OEKO-TEX"] };
    expect(suggestionsOf(applyProposals(some, [gst("q3_6_environmental_certs", ["GOTS"])], NONE_YET).updates)[0]?.value).toEqual(["OEKO-TEX", "GOTS"]);
  });

  it("takes the first value per question and never touches internal keys", () => {
    const { updates } = applyProposals({}, [gst("q1_4_district", "Kutch"), gst("q1_4_district", "Bhuj"), gst(SOURCES_KEY, "x")]);
    expect(updates.q1_4_district).toBe("Kutch");
    expect(typeof updates[SOURCES_KEY]).toBe("object");
  });

  it("a used suggestion fills the answer; a dismissed one just goes", () => {
    const { updates } = applyProposals({ q1_4_district: "Jaipur" }, [gst("q1_4_district", "Kutch")]);
    const answers = { q1_4_district: "Jaipur", ...updates };
    const used: Record<string, unknown> = { ...answers, ...acceptSuggestion(answers, "q1_4_district") };
    expect(used.q1_4_district).toBe("Kutch");
    expect(used[SUGGESTIONS_KEY]).toEqual([]);
    expect(documentSource(used, "q1_4_district")?.documentName).toBe("gst.pdf");
    expect(dismissSuggestion(answers, "q1_4_district")[SUGGESTIONS_KEY]).toEqual([]);
  });

  it("the 'from your document' mark goes once the supplier edits the answer", () => {
    const { updates } = applyProposals({}, [gst("q1_4_district", "Kutch")]);
    expect(documentSource({ ...updates, q1_4_district: "Bhuj" }, "q1_4_district")).toBeNull();
  });
});

describe("steps", () => {
  it("skips the craft section unless the business is craft-based", () => {
    expect(visibleSteps({})).not.toContain(stepOfSection(6));
    expect(nextStep(stepOfSection(5), {}, 1)).toBe(REVIEW_STEP);
    expect(nextStep(REVIEW_STEP, {}, -1)).toBe(stepOfSection(5));
    expect(nextStep(0, {}, 1)).toBe(DOCUMENTS_STEP);
  });
});

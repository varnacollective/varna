import { describe, expect, it } from "vitest";
import {
  SOURCES_KEY,
  SUGGESTIONS_KEY,
  acceptSuggestion,
  applyProposals,
  dismissSuggestion,
  documentSource,
  forgetDocument,
  fromInvitation,
  readDocumentIds,
  READ_KEY,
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

const cert = (id: string, name: string, values: string[]): Proposal => ({
  key: "q3_6_environmental_certs",
  value: values,
  documentId: id,
  documentName: name,
  quote: values.join(" "),
  parts: [{ documentId: id, documentName: name, values }],
});
const merge = (a: Record<string, unknown>, b: Record<string, unknown>) => ({ ...a, ...b });

describe("removing a file", () => {
  it("clears the answers it filled that the supplier didn't change, and drops their mark", () => {
    const filled = applyProposals({}, [gst("q1_9_gstin", "08AABCA1234B1Z5"), gst("q1_4_district", "Jaipur")]).updates;
    const { updates, cleared } = forgetDocument(filled, "d1");
    expect(cleared.sort()).toEqual(["q1_4_district", "q1_9_gstin"]);
    const after = merge(filled, updates);
    expect(after.q1_9_gstin).toBe("");
    expect(documentSource(after, "q1_9_gstin")).toBeNull();
  });

  it("keeps answers the supplier changed or took from a suggestion; only the mark goes", () => {
    const filled = applyProposals({}, [gst("q1_4_district", "Jaipur")]).updates;
    const edited = merge(filled, { q1_4_district: "Jaipur Rural" });
    const { updates, cleared } = forgetDocument(edited, "d1");
    expect(cleared).toEqual([]);
    expect(updates.q1_4_district).toBeUndefined();
    expect(Object.keys(updates[SOURCES_KEY] as object)).toEqual([]);
  });

  it("drops the file's open suggestions and forgets it was read", () => {
    const answers = { q1_4_district: "Kutch", [READ_KEY]: ["d1", "d2"] };
    const withSuggestion = merge(answers, applyProposals(answers, [gst("q1_4_district", "Jaipur")]).updates);
    const after = merge(withSuggestion, forgetDocument(withSuggestion, "d1").updates);
    expect(suggestionsOf(after)).toEqual([]);
    expect(after.q1_4_district).toBe("Kutch");
    expect(readDocumentIds(after)).toEqual(["d2"]);
  });

  it("in a list filled from two files, removes only what no other file also found", () => {
    const filled = applyProposals({}, [{ ...cert("a", "gots.pdf", ["GOTS", "Organic"]), parts: [
      { documentId: "a", documentName: "gots.pdf", values: ["GOTS", "Organic"] },
      { documentId: "b", documentName: "oeko.pdf", values: ["OEKO-TEX", "Organic"] },
    ], value: ["GOTS", "Organic", "OEKO-TEX"] }], NONE_YET).updates;
    const { updates, cleared } = forgetDocument(filled, "a");
    expect(cleared).toEqual(["q3_6_environmental_certs"]);
    const after = merge(filled, updates);
    expect(after.q3_6_environmental_certs).toEqual(["Organic", "OEKO-TEX"]);
    expect(documentSource(after, "q3_6_environmental_certs")?.documentName).toBe("oeko.pdf");
  });

  it("a list filled over two reads keeps both files' parts", () => {
    const first = applyProposals({}, [cert("a", "gots.pdf", ["GOTS"])], NONE_YET).updates;
    // The reader combines files into one list proposal, with each file's part.
    const both: Proposal = { ...cert("a", "gots.pdf", ["GOTS", "OEKO-TEX"]), parts: [
      { documentId: "a", documentName: "gots.pdf", values: ["GOTS"] },
      { documentId: "b", documentName: "oeko.pdf", values: ["OEKO-TEX"] },
    ] };
    const second = merge(first, applyProposals(first, [both], NONE_YET).updates);
    expect(second.q3_6_environmental_certs).toEqual(["GOTS", "OEKO-TEX"]);
    expect(merge(second, forgetDocument(second, "b").updates).q3_6_environmental_certs).toEqual(["GOTS"]);
  });

  it("a new copy of a file that says the same takes over the answers, so removing it clears them", () => {
    const first = applyProposals({}, [gst("q1_9_gstin", "08AABCA1234B1Z5")]).updates;
    const copy: Proposal = { ...gst("q1_9_gstin", "08AABCA1234B1Z5"), documentId: "d2" };
    const again = applyProposals(first, [copy]);
    expect(again.filled).toEqual([]);
    const after = merge(first, again.updates);
    expect(forgetDocument(after, "d2").cleared).toEqual(["q1_9_gstin"]);
  });

  it("reading the same files again changes and counts nothing", () => {
    const first = applyProposals({}, [cert("a", "gots.pdf", ["GOTS"]), gst("q1_9_gstin", "08AABCA1234B1Z5")], NONE_YET).updates;
    const again = applyProposals(first, [cert("a", "gots.pdf", ["GOTS"]), gst("q1_9_gstin", "08AABCA1234B1Z5")], NONE_YET);
    expect(again.filled).toEqual([]);
    expect(again.suggested).toEqual([]);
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

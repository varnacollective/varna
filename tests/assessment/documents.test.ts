import { describe, expect, it } from "vitest";
import { allSlots } from "@/lib/assessment/documents";
import { allQuestions } from "@/lib/assessment/questions";
import { missingRequired } from "@/lib/assessment/required";

describe("'not registered' on the documents page", () => {
  const slots = allSlots().filter((s) => s.notHeld);

  it("GST and Udyam offer it, and every choice is an answer of the same question in the sections", () => {
    expect(slots.map((s) => s.title)).toEqual(["GST registration certificate", "Udyam (MSME) certificate"]);
    for (const slot of slots) {
      const question = allQuestions().find((q) => q.question.key === slot.notHeld?.key)?.question;
      const values = question && "options" in question ? question.options.map((o) => (typeof o === "string" ? o : o.value)) : [];
      for (const option of slot.notHeld?.options ?? []) expect(values).toContain(option.value);
    }
  });

  it("choosing one means the certificate isn't required", () => {
    for (const slot of slots) {
      const key = slot.notHeld?.key ?? "";
      for (const option of slot.notHeld?.options ?? []) {
        expect(slot.requiredIf?.({ [key]: option.value })).toBe(false);
        expect(missingRequired({ [key]: option.value }, []).some((r) => r.label.includes(slot.title))).toBe(false);
      }
    }
  });
});

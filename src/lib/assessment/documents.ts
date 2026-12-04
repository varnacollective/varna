/**
 * The Documents step: the files a supplier is asked for, all on one page at
 * the start, so their answers can be filled in from them.
 *
 * Each slot uploads with its `ref` (saved as the file's `question_ref`).
 * `alsoRefs` are older refs for the same kind of file, so files uploaded or
 * copied from the earlier form still show up in the right slot.
 */
import { GST_APPLIED, GST_BELOW_LIMIT, GST_YES, UDYAM_APPLIED, UDYAM_NOT_YET, UDYAM_YES, type Answers } from "./questions";

/** How the AI reads a slot's files to fill in answers; absent = not read. */
export type ReadKind = "gst" | "udyam" | "certificates";

export interface DocumentSlot {
  ref: string;
  alsoRefs?: readonly string[];
  title: string;
  hint: string;
  /** Added to the hint while documents are read to fill in answers. */
  readHint?: string;
  read?: ReadKind;
  /** Required when this returns true. */
  requiredIf?: (answers: Answers) => boolean;
  /** For a registration: answers that mean the business doesn't have one, so it can say so here. */
  notHeld?: NotHeld;
}

export interface NotHeld {
  /** The question it answers (the same one as in the sections). */
  key: string;
  prompt: string;
  options: readonly { value: string; label: string }[];
}

export interface DocumentGroup {
  title: string;
  /** Folded away until opened (or a file is in it), to keep the page short. */
  folded?: boolean;
  /** For a folded group: what's in it. */
  summary?: string;
  slots: readonly DocumentSlot[];
}

export const GST_REF = "5.9_gst_certificate";
export const UDYAM_REF = "5.9_udyam_certificate";
export const PRODUCT_SHEET_REF = "2.1_product_sheet";

export const DOCUMENT_GROUPS: readonly DocumentGroup[] = [
  {
    title: "Registrations",
    slots: [
      {
        ref: GST_REF,
        title: "GST registration certificate",
        hint: "Form GST REG-06.",
        readHint: "We fill in your name, GSTIN and address from it.",
        read: "gst",
        requiredIf: (a) => a.q5_1_gst_registered === GST_YES,
        notHeld: {
          key: "q5_1_gst_registered",
          prompt: "Not registered for GST?",
          options: [
            { value: GST_BELOW_LIMIT, label: "Turnover below the GST limit" },
            { value: GST_APPLIED, label: "Applied, waiting" },
          ],
        },
      },
      {
        ref: UDYAM_REF,
        title: "Udyam (MSME) certificate",
        hint: "",
        readHint: "We fill in your Udyam number and year from it.",
        read: "udyam",
        requiredIf: (a) => a.q5_2_udyam_registered === UDYAM_YES,
        notHeld: {
          key: "q5_2_udyam_registered",
          prompt: "Not registered on Udyam?",
          options: [
            { value: UDYAM_NOT_YET, label: "Not registered yet" },
            { value: UDYAM_APPLIED, label: "Applied, waiting" },
          ],
        },
      },
      {
        ref: "7.8_gov_registrations",
        title: "Other registrations and schemes",
        hint: "FSSAI, BIS, export, state artisan or government schemes.",
        read: "certificates",
      },
    ],
  },
  {
    title: "Certificates",
    slots: [
      {
        ref: "3.7_env_certificates",
        alsoRefs: ["7.8_social_env_certifications"],
        title: "Environmental and quality certificates",
        hint: "GOTS, OEKO-TEX, organic, ISO 14001, test reports.",
        read: "certificates",
      },
      {
        ref: "4.8_social_and_esi_docs",
        title: "Social certificates and ESI",
        hint: "Fair Trade, SA8000, WFTO, ESI registration.",
        read: "certificates",
      },
      {
        ref: "6.13_craft_certificates",
        alsoRefs: ["7.8_craft_certifications"],
        title: "Craft certificates",
        hint: "GI tag, Pehchaan Card, Craftmark, artisan awards.",
        read: "certificates",
      },
    ],
  },
  {
    title: "Policies and reports",
    folded: true,
    summary: "If you have them: ethics policy, worker contracts, sustainability, carbon, water or LCA reports.",
    slots: [
      { ref: "5.8_ethics_policy", title: "Ethics or sourcing policy", hint: "Even one page counts." },
      { ref: "4.4_worker_policies", title: "Worker contracts or HR policies", hint: "Pay, hours, leave, complaints. A sample is enough." },
      { ref: "7.2b_sustainability_report", title: "Sustainability or impact report", hint: "Even a short yearly summary." },
      { ref: "3.2i_carbon_report", title: "Carbon footprint report", hint: "Even a one-page summary of the method and result." },
      { ref: "3.2e_water_report", title: "Water measurement report", hint: "An audit, or your own measurement sheet." },
      { ref: "3.6c_lca_report", title: "Life Cycle Assessment (LCA)", hint: "Full or screening study." },
    ],
  },
];

export function allSlots(): DocumentSlot[] {
  return DOCUMENT_GROUPS.flatMap((g) => g.slots);
}

/** Whether a file's question_ref belongs to this slot. */
export function inSlot(slot: DocumentSlot, questionRef: string | null | undefined): boolean {
  return questionRef === slot.ref || (questionRef != null && (slot.alsoRefs ?? []).includes(questionRef));
}

/** The slot a stored file belongs to, if any. */
export function slotOf(questionRef: string | null | undefined): DocumentSlot | undefined {
  return allSlots().find((s) => inSlot(s, questionRef));
}

import { describe, expect, it } from "vitest";
import { checkIds, parseCin, validFssai, validPan, type FoundNumber, type IdCheck, type IdFacts } from "@/lib/scoring/ids";
import type { RegisterRow } from "@/lib/scoring/register";
import {
  applyRegistryResults,
  certificateLookups,
  checkRegistries,
  compareRecord,
  foundNumbers,
  manualResult,
  registryLookups,
  registryMode,
  type RegistryProvider,
} from "@/lib/scoring/registry";

// Made-up businesses and numbers only (GSTIN check characters computed).
const NOW = new Date("2026-12-05T00:00:00Z");
const GSTIN = "27AAACE1234F1Z6"; // Maharashtra, PAN AAACE1234F (a company, E)
const GSTIN_KA = "29AAACE1234F1Z2"; // same PAN, Karnataka
const GSTIN_OTHER = "27AAACX5678Q1ZC"; // another company's PAN
const GSTIN_PROPRIETOR = "27AAAPZ9999K1ZF";
const CIN = "U17299MH2021PTC123456";
const UDYAM = "UDYAM-MH-01-0000001";
const facts: IdFacts = { legalName: "Example Crafts Private Limited", state: "Maharashtra", yearFounded: 2021 };

const n = (kind: FoundNumber["kind"], value: string, foundIn = "gst.pdf"): FoundNumber => ({ kind, value, foundIn });
const results = (checks: IdCheck[], result: IdCheck["result"]) => checks.filter((c) => c.result === result).map((c) => c.label);

describe("number formats", () => {
  it("reads PANs, FSSAI numbers and CINs", () => {
    expect(validPan("aaace 1234f")).toBe("AAACE1234F");
    expect(validPan("ABCDE1234F")).toBeNull(); // D is no holder kind
    expect(validFssai("1001 9022 0034 56")).toBe("10019022003456");
    expect(validFssai("30019022003456")).toBeNull();
    expect(parseCin(CIN)).toEqual({ value: CIN, stateLetters: "MH", year: 2021, kind: "PTC" });
    expect(parseCin("U12345")).toBeNull();
  });
});

describe("checkIds", () => {
  it("passes a consistent business", () => {
    const checks = checkIds([n("gstin", GSTIN, "the answers"), n("gstin", GSTIN), n("pan", "AAACE1234F", "pan.pdf"), n("udyam", UDYAM, "udyam.pdf"), n("cin", CIN, "coi.pdf")], facts, NOW);
    expect(results(checks, "failed")).toEqual([]);
    expect(results(checks, "check")).toEqual([]);
    expect(results(checks, "passed")).toEqual(expect.arrayContaining(["Same GSTIN", "One PAN", "PAN holder", "PAN and name", "State", "CIN year"]));
  });

  it("fails bad formats and a PAN that differs from the GSTIN's", () => {
    const checks = checkIds([n("gstin", "27AAACE1234F1Z9", "the answers"), n("gstin", GSTIN), n("pan", "AAACX5678Q", "pan.pdf")], facts, NOW);
    expect(results(checks, "failed")).toEqual(["GSTIN format", "One PAN"]);
  });

  it("fails two Udyam numbers or a CIN with a non-company PAN", () => {
    const checks = checkIds([n("udyam", UDYAM), n("udyam", "UDYAM-MH-01-0000002"), n("gstin", GSTIN_PROPRIETOR), n("cin", CIN)], { ...facts, legalName: "Zeta Crafts" }, NOW);
    expect(results(checks, "failed")).toEqual(["One Udyam number", "PAN holder"]);
  });

  it("asks a person about other states, other names and other years", () => {
    const checks = checkIds([n("gstin", GSTIN_KA), n("gstin", GSTIN), n("cin", "U17299KA2015PLC123456")], facts, NOW);
    expect(results(checks, "check")).toEqual(["One GSTIN", "State", "CIN state", "CIN year", "CIN kind"]);
    const other = checkIds([n("gstin", GSTIN_OTHER)], facts, NOW);
    expect(other.find((c) => c.label === "PAN and name")?.result).toBe("check");
    const llp = checkIds([n("gstin", GSTIN)], { ...facts, legalName: "Example Crafts LLP" }, NOW);
    expect(llp.find((c) => c.label === "PAN holder")?.result).toBe("check");
  });

  it("doesn't read a proprietor's PAN letter as the business's", () => {
    const checks = checkIds([n("gstin", GSTIN_PROPRIETOR)], { ...facts, legalName: "Example Handlooms" }, NOW);
    expect(checks.some((c) => c.label === "PAN and name")).toBe(false);
    expect(checks.find((c) => c.label === "PAN holder")?.result).toBe("passed");
  });

  it("fails a future CIN year and unknown state codes", () => {
    const checks = checkIds([n("cin", "U17299ZZ2030PTC123456"), n("udyam", "UDYAM-ZZ-01-0000001")], facts, NOW);
    expect(results(checks, "failed")).toEqual(["State code", "CIN state", "CIN year"]);
  });
});

const row = (fileName: string, numbers: RegisterRow["numbers"], grade: RegisterRow["grade"] = "A"): RegisterRow => ({
  fileId: fileName, fileName, type: "gst_registration", label: "GST registration", title: null, issuer: null, holder: null, validUntil: null,
  grade, status: "Seen and read", supports: ["G1", "R4"], numbers, issues: [],
});

describe("registry lookups", () => {
  const register = [row("gst.pdf", [{ kind: "gstin", value: GSTIN }, { kind: "pan", value: "AAACE1234F" }]), row("fssai.pdf", [{ kind: "fssai", value: "10019022003456" }])];
  const found = foundNumbers({ q1_9_gstin: GSTIN.toLowerCase(), q1_8_udyam: "", q1_1_legal_name: "x" }, register);
  const lookups = registryLookups(found, ["Example Crafts Private Limited", "Example Crafts", ""]);

  it("lists each valid registration number once, with where it was found and the portal", () => {
    expect(lookups.map((l) => [l.kind, l.number, l.foundIn])).toEqual([
      ["gstin", GSTIN, ["the answers", "gst.pdf"]],
      ["fssai", "10019022003456", ["fssai.pdf"]],
    ]);
    expect(lookups[0]?.portal.url).toBe("https://services.gst.gov.in/services/searchtp");
    expect(lookups[0]?.expectNames).toEqual(["Example Crafts Private Limited", "Example Crafts"]);
  });

  it("is manual unless switched on", async () => {
    expect(registryMode({})).toBe("manual");
    expect(registryMode({ SCORING_REGISTRY_CHECKS: " Automatic " })).toBe("automatic");
    const off = await checkRegistries(lookups, "manual", null, NOW);
    expect(off.results).toEqual([]);
    expect(off.manual.map((m) => m.reason)).toEqual(["Automatic checks are off.", "Automatic checks are off."]);
    const noProvider = await checkRegistries(lookups, "automatic", null, NOW);
    expect(noProvider.manual[0]?.reason).toContain("no verification service");
  });

  it("checks automatically when a provider is set up, and falls back to manual", async () => {
    const fake: RegistryProvider = {
      name: "Fake registry",
      supports: (kind) => kind === "gstin",
      lookUp: () => Promise.resolve({ names: ["EXAMPLE CRAFTS PVT LTD"], status: "Active", active: true, state: "Maharashtra" }),
    };
    const run = await checkRegistries(lookups, "automatic", fake, NOW);
    expect(run.results).toMatchObject([{ kind: "gstin", outcome: "matches", method: "automatic", checkedBy: "Fake registry" }]);
    expect(run.manual.map((m) => m.lookup.kind)).toEqual(["fssai"]);

    const broken: RegistryProvider = { name: "Fake registry", supports: () => true, lookUp: () => Promise.reject(new Error("timeout")) };
    const failed = await checkRegistries(lookups, "automatic", broken, NOW);
    expect(failed.manual[0]?.reason).toBe("Fake registry failed (timeout).");
  });

  it("compares the record in code", () => {
    const lookup = lookups[0];
    if (!lookup) throw new Error("no lookup");
    expect(compareRecord(lookup, null).outcome).toBe("not_found");
    expect(compareRecord(lookup, { names: ["Example Crafts"], status: "Cancelled", active: false, state: null }).outcome).toBe("cancelled");
    expect(compareRecord(lookup, { names: ["Partner Converters LLP"], status: "Active", active: true, state: null })).toEqual({
      outcome: "doesnt_match",
      note: "Registered to Partner Converters LLP, not Example Crafts Private Limited / Example Crafts.",
    });
  });

  it("sends documents with a failed number to grade D and notes unchecked ones", () => {
    const lookup = lookups[0];
    if (!lookup) throw new Error("no lookup");
    const earlier = manualResult(lookup, "matches", "reviewer-1", null, new Date("2026-12-01T00:00:00Z"));
    const later = manualResult(lookup, "doesnt_match", "reviewer-2", " Name on portal: Other Traders ", NOW);
    const applied = applyRegistryResults(register, [later, earlier]);
    expect(applied.register.map((r) => r.grade)).toEqual(["D", "A"]);
    expect(applied.register[0]?.issues[0]).toContain("Doesn't match for 27AAACE1234F1Z6 (Name on portal: Other Traders)");
    expect(applied.register[1]?.issues).toEqual(["10019022003456 not yet checked on the FSSAI FoSCoS."]);
    expect(applied.flags).toHaveLength(1);
    expect(applied.flags[0]).toMatch(/^Hard stop: GST portal says doesn't match/);

    const ok = applyRegistryResults(register, [earlier]);
    expect(ok.register[0]).toMatchObject({ grade: "A", issues: [] });
    expect(ok.flags).toEqual([]);
  });

  it("rejects a manual result with no reviewer", () => {
    const lookup = lookups[0];
    if (!lookup) throw new Error("no lookup");
    expect(() => manualResult(lookup, "matches", "", null, NOW)).toThrow();
  });
});

describe("certificate checks", () => {
  const cert = (fileName: string, type: RegisterRow["type"], title: string, numbers: RegisterRow["numbers"] = [], status: RegisterRow["status"] = "Seen and read"): RegisterRow => ({
    fileId: fileName, fileName, type, label: type, title, issuer: "Example Certifier", holder: "Example Crafts Private Limited", validUntil: "2027-03-31",
    grade: "A", status, supports: ["E2", "R4"], numbers, issues: [],
  });
  const register = [
    cert("gots.pdf", "material_certificate", "GOTS Scope Certificate", [{ kind: "certificate", value: "CU 123456" }]),
    cert("oeko.pdf", "chemical_certificate", "OEKO-TEX Standard 100", [{ kind: "certificate", value: "22.HIN.12345" }]),
    cert("iso.pdf", "iso_14001", "ISO 14001:2015 certificate"),
    cert("organic.pdf", "material_certificate", "Organic Content Standard"),
    cert("gst.pdf", "gst_registration", "Registration certificate"),
    cert("missing.pdf", "bis_certificate", "BIS", [], "Claimed, not received"),
  ];
  const lookups = certificateLookups(register, ["Example Crafts Private Limited", ""]);

  it("finds the public list for each independent certificate it read", () => {
    expect(lookups.map((l) => [l.kind, l.number])).toEqual([
      ["gots", "CU 123456"],
      ["oekotex", "22.HIN.12345"],
      ["iso", "file iso.pdf"],
      ["issuer", "file organic.pdf"],
    ]);
    expect(lookups[1]?.portal.url).toBe("https://www.oeko-tex.com/v/22.HIN.12345");
    expect(lookups[3]?.portal.url).toBeNull();
  });

  it("notes an unchecked certificate and sends a failed one to grade D", () => {
    const gots = lookups[0];
    const iso = lookups[2];
    if (!gots || !iso) throw new Error("no lookup");
    const applied = applyRegistryResults(register, [manualResult(gots, "not_found", "reviewer-1", null, NOW)]);
    expect(applied.register[0]?.grade).toBe("D");
    expect(applied.flags[0]).toMatch(/^Hard stop: GOTS database says not found for CU 123456/);
    expect(applied.register[2]?.issues).toEqual(["the certificate in iso.pdf not yet checked on the IAF CertSearch."]);
    const ok = applyRegistryResults(register, [manualResult(iso, "matches", "reviewer-1", null, NOW)]);
    expect(ok.register[2]).toMatchObject({ grade: "A", issues: [] });
  });
});

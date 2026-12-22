import { describe, expect, test } from "vitest";
import type { QCSamplingPlanApplicableDTO, QCSamplingPlanLiveDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { ApiClientError } from "@/lib/api";
import {
  decisionDefaultStandard,
  decisionLotPlan,
  isSamplingVersionGone,
  samplingVersionName,
  sameLotPlan,
  clearSpecialChoice,
  settleChoice,
  specialTestPlan,
} from "@/features/qc/incoming/incoming-decision-plans";

const applicable = (slug: string, version_number: number, plan_key: string, name?: string): QCSamplingPlanLiveDTO => ({
  state: "APPLICABLE", standard: { slug, version_number, document_code: "", revision: "", ...(name && { name, is_default: slug === "umum" }) },
  level: "II", lot_min: 501, lot_max: 1200, lot_qty: 1000, is_provisional: false, cell_sample_size: 80, cell_ac: 7,
  sample_size: 80, ac: 7, re: 8, full_inspection: null, plan_key,
});
const unitPlan: QCSamplingPlanLiveDTO = { state: "NOT_APPLICABLE", reason: "UNIT_NOT_PCS", unit: "ML", plan_key: "e".repeat(64) };
const umum = applicable("umum", 1, "c".repeat(64), "Umum AQL 4,0");
const kritis = applicable("kritis", 2, "d".repeat(64), "Kritis AQL 1,0");
const reads = {
  kritis: { standard: { slug: "kritis", version_number: 2, name: "Kritis AQL 1,0", is_default: false },
    lots: [{ lot_slug: "lot-a", sampling_plan: kritis }, { lot_slug: "lot-b", sampling_plan: { ...unitPlan, plan_key: "f".repeat(64) } }] },
};

describe("samplingVersionName", () => {
  test("T18 AC13 names the version, and a plan stored before the change by its number", () => {
    expect(samplingVersionName({ version_number: 1, name: "Umum AQL 4,0" })).toBe("Umum AQL 4,0");
    expect(samplingVersionName({ version_number: 3 })).toBe("Versi 3");
  });
});

describe("decisionDefaultStandard", () => {
  test("T18 BR11 takes the version of the first applicable plan of the dialog lots", () => {
    expect(decisionDefaultStandard([unitPlan, undefined, umum])).toEqual({ slug: "umum", name: "Umum AQL 4,0" });
  });
  test("T18 BR12 has no default when no lot of the dialog has a plan", () => {
    expect(decisionDefaultStandard([unitPlan, undefined])).toBeNull();
  });
});

describe("decisionLotPlan", () => {
  test("T18 BR12 keeps the default plan for a lot on the default", () => {
    expect(decisionLotPlan(umum, "", reads, "lot-a")).toEqual({ plan: umum, chosen: false });
  });
  test("T18 AC14 takes the confirmed plan of the chosen version for a lot with a plan", () => {
    expect(decisionLotPlan(umum, "kritis", reads, "lot-a")).toEqual({ plan: kritis, chosen: true });
  });
  test("T18 AC29 keeps a lot without a plan on its default plan, without a version", () => {
    expect(decisionLotPlan(unitPlan, "kritis", reads, "lot-b")).toEqual({ plan: unitPlan, chosen: false });
  });
  test("T18 BR12 leaves a lot without a confirmed plan of the chosen version without a plan", () => {
    expect(decisionLotPlan(umum, "kritis", reads, "lot-new")).toEqual({ plan: undefined, chosen: true });
    expect(decisionLotPlan(umum, "ketat", reads, "lot-a")).toEqual({ plan: undefined, chosen: true });
  });
});

describe("isSamplingVersionGone", () => {
  test.each([
    [new ApiClientError(409, "Tidak terbit", { code: "SAMPLING_STANDARD_NOT_PUBLISHED" }), true],
    [new ApiClientError(404, "Tidak ditemukan", { code: "SAMPLING_STANDARD_NOT_FOUND" }), true],
    [new ApiClientError(409, "Berubah", { code: "SAMPLING_PLAN_CHANGED" }), false],
    [new ApiClientError(503, "Unavailable"), false],
    [new TypeError("Lost"), false],
    [null, false],
  ])("T18 AC18 reads %o as a version that left PUBLISHED: %s", (error, gone) => {
    expect(isSamplingVersionGone(error)).toBe(gone);
  });
});

describe("sameLotPlan", () => {
  const moved = { ...reads.kritis, lots: [reads.kritis.lots[0]!, { lot_slug: "lot-b", sampling_plan: { ...unitPlan, plan_key: "a".repeat(64) } }] };
  test("T28 BR14 compares the key of the shown lot only, in any order of the read", () => {
    expect(sameLotPlan(reads.kritis, { ...moved, lots: [...moved.lots].reverse() }, "lot-a")).toBe(true);
    expect(sameLotPlan(reads.kritis, moved, "lot-b")).toBe(false);
  });
  test("T28 BR14 a lot that another user decided does not change the plan of the shown lot, and a shown lot that left does", () => {
    const left = { ...reads.kritis, lots: reads.kritis.lots.slice(0, 1) };
    expect(sameLotPlan(reads.kritis, left, "lot-a")).toBe(true);
    expect(sameLotPlan(reads.kritis, left, "lot-b")).toBe(false);
  });
});

// FE-fix-r3 F2: one normalization for every choice that a confirmed snapshot or a late choice read applies.
describe("settleChoice", () => {
  test.each([
    ["BR13 a choice equal to the confirmed default is the default", "kritis", "kritis", [], ""],
    ["AC18 a choice that left PUBLISHED falls back to the default", "ketat", "umum", ["ketat"], ""],
    ["BR12 the default stays the default", "", "kritis", ["kritis"], ""],
    ["BR13 another PUBLISHED version stays chosen", "ketat", "umum", ["kritis"], "ketat"],
    ["BR11 a dialog without a default keeps the choice", "ketat", undefined, [], "ketat"],
  ] as const)("%s", (_case, choice, defaultSlug, gone, settled) => {
    expect(settleChoice(choice, defaultSlug, new Set(gone))).toBe(settled);
  });
  test("BR13 settles against the default alone when no version left PUBLISHED", () => {
    expect(settleChoice("kritis", "kritis")).toBe("");
    expect(settleChoice("ketat", "kritis")).toBe("ketat");
  });
});

// special-test BR5, BR7, ui.md → States: each card keeps its own plan, cached per purpose and version.
describe("specialTestPlan", () => {
  // The special plan of a card is always an applicable plan (`special_plan`, a lot with a plan).
  const applicableOnly = (plan: QCSamplingPlanLiveDTO): QCSamplingPlanApplicableDTO => {
    if (plan.state !== "APPLICABLE") throw new Error("not applicable");
    return plan;
  };
  const uji = applicableOnly(applicable("uji-khusus", 3, "1".repeat(64), "Uji Khusus AQL 1,0"));
  const specialKritis = applicableOnly(applicable("kritis", 2, "2".repeat(64), "Kritis AQL 1,0"));
  // The SPECIAL read of a version: its own plan key, never the VISUAL key of the same version.
  const specialReads = { kritis: { ...reads.kritis, lots: [{ lot_slug: "lot-a", sampling_plan: specialKritis }, reads.kritis.lots[1]!] } };

  test("BR7 a card without a choice takes the Default Uji Khusus of the lot", () => {
    expect(specialTestPlan(uji, "", specialReads, "lot-a")).toEqual({ plan: uji, chosen: false });
  });
  test("BR7 without a Default Uji Khusus a card without a choice has no plan", () => {
    expect(specialTestPlan(null, "", specialReads, "lot-a")).toEqual({ plan: undefined, chosen: false });
    expect(specialTestPlan(undefined, "", specialReads, "lot-a")).toEqual({ plan: undefined, chosen: false });
  });
  test("BR5 a chosen version takes the plan of its SPECIAL read, not the VISUAL read of the same version", () => {
    expect(specialTestPlan(uji, "kritis", specialReads, "lot-a")).toEqual({ plan: specialKritis, chosen: true });
    expect(specialTestPlan(uji, "kritis", specialReads, "lot-a").plan?.plan_key).not.toBe(kritis.plan_key);
  });
  test("BR8 a chosen version without a confirmed applicable plan for the lot leaves the card without a plan", () => {
    expect(specialTestPlan(uji, "kritis", specialReads, "lot-b")).toEqual({ plan: undefined, chosen: true });
    expect(specialTestPlan(uji, "ketat", specialReads, "lot-a")).toEqual({ plan: undefined, chosen: true });
  });
});

describe("clearSpecialChoice", () => {
  const card = (sampling_standard_slug: string, sampling_reason: string) => ({ name: "Uji", sampling_standard_slug, sampling_reason });
  test("ui.md → States: a gone version clears the choice and the reason of its card only", () => {
    const cards = [card("kritis", "Botol kaca baru"), card("ketat", "Supplier baru"), card("", "")];
    expect(clearSpecialChoice(cards, 1)).toEqual([card("kritis", "Botol kaca baru"), card("", ""), card("", "")]);
    expect(cards[1]).toEqual(card("ketat", "Supplier baru"));
  });
});

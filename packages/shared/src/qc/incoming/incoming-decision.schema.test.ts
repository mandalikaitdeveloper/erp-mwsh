import { describe, expect, test } from "bun:test";
import { z } from "zod";
import {
  QC_DECISION_MAX_DEFECTS,
  QC_DECISION_MAX_PHOTOS,
  QC_DECISION_MAX_SAMPLES,
  QC_DECISION_MAX_SPECIAL_TESTS,
  QC_DECISION_PHOTO_LIMIT,
  QCDecisionItemInputSchema,
  qcDecisionHasIssue,
  QCSpecialTestFieldsSchema,
  ParamQCDecisionPhotosSchema,
  ParamQCDefectPhotoSchema,
  qcDecisionPhotoRuleIssues,
  RequestQCIncomingDecisionSchema,
  RequestQCIncomingFinalDecisionSchema,
  RequestQCIncomingFullInspectionSchema,
  ResponseQCDecisionPhotoLinksSchema,
  ResponseQCDefectPhotoLinkSchema,
} from "./incoming-decision.schema.js";

const KEY = "5d0a4b7e-3c2f-4a1b-8e9d-0f1e2d3c4b5a";
const photo = { file_position: 1 };
const line = { defect_qty: 2, reason: "Tutup bocor", photos: [photo] };
const item = { lot_slug: "lot-a", expected_lot_version: 2, result: "RELEASED", total_reject_qty: 2, defects: [line] };
const sample = { purpose: "SAMPLING", recipient_name: "Lab", qty: 5, purpose_detail: "Uji kebocoran" };

const paths = (result: z.ZodSafeParseResult<unknown>): string[] =>
  result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));
const itemPaths = (value: unknown): string[] => paths(QCDecisionItemInputSchema.safeParse(value));

describe("QCDecisionItemInputSchema", () => {
  test("accepts a check with baris reject, and one without a issue", () => {
    expect(itemPaths({ ...item, notes: "Cek ulang", deviation_reason: "Sudah disortir", sampling_plan_key: undefined })).toEqual([]);
    expect(itemPaths({ ...item, total_reject_qty: 0, defects: undefined })).toEqual([]);
  });

  test("refuses each value that the server computes (AB1)", () => {
    for (const extra of [
      { sample_size: 80 }, { ac: 7 }, { re: 8 }, { sample_defect_qty: 2 }, { defect_qty: 2 }, { recommendation: "ACCEPT" }, { held_qty: 1000 },
      { ba_number: "BAH-202612-00001" }, { quality_status: "RELEASE" }, { good_qty: 997 }, { reject_qty: 3 }, { samples: [] }, { no_defects: true },
    ]) expect(QCDecisionItemInputSchema.safeParse({ ...item, ...extra }).success).toBe(false);
    // The server knows which check this is, so a line does not name its source.
    expect(QCDecisionItemInputSchema.safeParse({ ...item, defects: [{ ...line, source: "SAMPLE" }] }).success).toBe(false);
  });

  test("the lines add up to Total Issue (final-decision BR11, AC9, AB7)", () => {
    const one = { ...line, defect_qty: 1 };
    const messageOf = (value: unknown) => QCDecisionItemInputSchema.safeParse(value).error?.issues[0]?.message;
    expect(itemPaths({ ...item, total_reject_qty: 3, defects: [one, one] })).toEqual(["defects"]);
    expect(messageOf({ ...item, total_reject_qty: 3, defects: [one, one] })).toBe("Jumlah baris 2 dari 3");
    expect(itemPaths({ ...item, total_reject_qty: 3, defects: [line, one] })).toEqual([]);
    expect(itemPaths({ ...item, total_reject_qty: 3, defects: undefined })).toEqual(["defects"]);
    expect(itemPaths({ ...item, total_reject_qty: 0 })).toEqual(["defects"]);
    expect(itemPaths({ ...item, total_reject_qty: undefined })).toEqual(["total_reject_qty"]);
    expect(itemPaths({ ...item, total_reject_qty: 0.3, defects: [{ ...line, defect_qty: 0.1 }, { ...line, defect_qty: 0.2 }] })).toEqual([]);
  });

  test("a line has a number above 0, a reason, and at most 5 photos (final-decision BR10, AC8)", () => {
    expect(itemPaths({ ...item, defects: [line, { ...line, defect_qty: 0 }] })).toEqual(["defects.1.defect_qty"]);
    expect(itemPaths({ ...item, defects: [{ ...line, reason: "  " }] })).toEqual(["defects.0.reason"]);
    expect(itemPaths({ ...item, defects: [{ ...line, reason: "a\u0000b" }] })).toEqual(["defects.0.reason"]);
    expect(itemPaths({ ...item, defects: [{ ...line, photos: [] }] })).toEqual([]);
    expect(QCDecisionItemInputSchema.parse({ ...item, defects: [{ defect_qty: 2, reason: "Penyok" }] }).defects).toEqual([{ defect_qty: 2, reason: "Penyok", photos: [] }]);
    const six = Array.from({ length: 6 }, (_value, index) => ({ file_position: index + 1 }));
    expect(itemPaths({ ...item, defects: [{ ...line, photos: six }] })).toEqual(["defects.0.photos"]);
    expect(itemPaths({ ...item, defects: Array.from({ length: QC_DECISION_MAX_DEFECTS + 1 }, () => line) })).toEqual(["defects"]);
  });

  test("a photo names a new file or an earlier photo, never both or none", () => {
    const withPhoto = (value: unknown) => QCDecisionItemInputSchema.safeParse({ ...item, defects: [{ ...line, photos: [value] }] }).success;
    expect(withPhoto({ file_position: QC_DECISION_MAX_PHOTOS })).toBe(true);
    expect(withPhoto({ photo_slug: "qdp-a" })).toBe(true);
    expect(withPhoto({ photo_slug: "qdp-a\u0000" })).toBe(false);
    expect(withPhoto({})).toBe(false);
    expect(withPhoto({ file_position: 1, photo_slug: "qdp-a" })).toBe(false);
    expect(withPhoto({ file_position: 0 })).toBe(false);
    expect(withPhoto({ file_position: QC_DECISION_MAX_PHOTOS + 1 })).toBe(false);
  });

  test("Cek ulang and Hold need a issue; the rejection of the lot has no lines (BR12, BR13)", () => {
    for (const result of ["RECHECK", "HOLD"]) {
      expect(itemPaths({ ...item, result })).toEqual([]);
      expect(itemPaths({ ...item, result, total_reject_qty: 0, defects: [] })).toEqual(["result"]);
    }
    expect(itemPaths({ lot_slug: "lot-a", expected_lot_version: 2, result: "REJECT_LOT" })).toEqual([]);
    expect(itemPaths({ ...item, result: "REJECT_LOT" })).toEqual(["total_reject_qty", "defects"]);
    for (const result of [undefined, "DECIDED"]) expect(itemPaths({ ...item, result })).toEqual(["result"]);
  });

  test("a chosen sampling version needs its reason and the plan key (sampling-standard-simplify BR13, BR14)", () => {
    const planKey = "a".repeat(64);
    expect(itemPaths({ ...item, sampling_standard_slug: "std", sampling_reason: "Permintaan QA", sampling_plan_key: planKey })).toEqual([]);
    expect(itemPaths({ ...item, sampling_standard_slug: "std" })).toEqual(["sampling_reason", "sampling_plan_key"]);
    expect(itemPaths({ ...item, sampling_reason: "Permintaan QA" })).toEqual(["sampling_reason"]);
    const chosen = { ...item, sampling_standard_slug: "std", sampling_plan_key: planKey };
    for (const reason of ["   ", "x".repeat(501), "Botol\u0000kaca"]) expect(itemPaths({ ...chosen, sampling_reason: reason })).toEqual(["sampling_reason"]);
    expect(QCDecisionItemInputSchema.parse({ ...chosen, sampling_reason: "  Botol kaca  " }).sampling_reason).toBe("Botol kaca");
    expect(itemPaths({ ...chosen, sampling_reason: "Botol kaca", sampling_standard_slug: "" })).toContain("sampling_standard_slug");
  });

  test("the plan key is a lower-case SHA-256, and a lot without a plan sends none (sampling-standard AB13)", () => {
    const digest = "0123456789abcdef".repeat(4);
    expect(itemPaths({ ...item, sampling_plan_key: digest })).toEqual([]);
    for (const key of [digest.slice(1), `${digest}0`, `A${digest.slice(1)}`, `F${digest.slice(1)}`, `g${digest.slice(1)}`]) {
      expect(itemPaths({ ...item, sampling_plan_key: key })).toEqual(["sampling_plan_key"]);
    }
  });
});

// special-test T6 (docs/modules/qc/special-test/api.md → Special test item; BR2–BR4, BR24).
describe("special tests of a check (special-test BR2–BR4, BR24)", () => {
  const PLAN_KEY = "b".repeat(64);
  const specialLine = { defect_qty: 1, reason: "Bocor", photos: [] };
  const special = (patch: Record<string, unknown> = {}): Record<string, unknown> => ({
    name: "Uji Bocor", sampling_plan_key: PLAN_KEY, total_issue_qty: 0, defects: [], ...patch,
  });
  const withTests = (tests: unknown, patch: Record<string, unknown> = {}): Record<string, unknown> =>
    ({ ...item, total_reject_qty: 0, defects: [], special_tests: tests, ...patch });
  const messages = (value: unknown): string[] => {
    const result = QCDecisionItemInputSchema.safeParse(value);
    return result.success ? [] : result.error.issues.map((issue) => issue.message);
  };

  test("absent means no special test; one to three tests parse (BR2)", () => {
    expect(itemPaths({ ...item })).toEqual([]);
    expect(itemPaths(withTests([special()]))).toEqual([]);
    expect(itemPaths(withTests([special(), special({ name: "Uji Tarik" }), special({ name: "Uji Jatuh" })]))).toEqual([]);
  });

  test("AC4: four tests are refused; AC5: an empty array is refused with its message", () => {
    const four = ["A", "B", "C", "D"].map((name) => special({ name: `Uji ${name}` }));
    expect(itemPaths(withTests(four))).toEqual(["special_tests"]);
    expect(messages(withTests(four))).toEqual(["Paling banyak 3 uji khusus"]);
    expect(itemPaths(withTests([]))).toEqual(["special_tests"]);
    expect(messages(withTests([]))).toEqual(["Tambahkan minimal satu uji khusus"]);
  });

  test("AC6: the name is unique in the check without case and outer spaces; the second one is refused", () => {
    const twice = withTests([special({ name: "Uji Bocor" }), special({ name: " uji bocor " })]);
    expect(itemPaths(twice)).toEqual(["special_tests.1.name"]);
    expect(messages(twice)).toEqual(["Nama uji sudah dipakai"]);
    expect(QCDecisionItemInputSchema.parse(withTests([special({ name: "  Uji Bocor  " })])).special_tests?.[0]?.name).toBe("Uji Bocor");
  });

  test("AC7: the name is required, at most 100 characters after the trim, and holds no NUL (BR3)", () => {
    for (const name of ["", "   "]) {
      expect(itemPaths(withTests([special({ name })]))).toEqual(["special_tests.0.name"]);
      expect(messages(withTests([special({ name })]))).toEqual(["Nama uji wajib diisi"]);
    }
    expect(itemPaths(withTests([special({ name: "x".repeat(100) })]))).toEqual([]);
    expect(itemPaths(withTests([special({ name: ` ${"x".repeat(100)} ` })]))).toEqual([]);
    expect(itemPaths(withTests([special({ name: "x".repeat(101) })]))).toEqual(["special_tests.0.name"]);
    expect(itemPaths(withTests([special({ name: "Uji\u0000Bocor" })]))).toEqual(["special_tests.0.name"]);
    const { name: _name, ...withoutName } = special();
    expect(itemPaths(withTests([withoutName]))).toEqual(["special_tests.0.name"]);
  });

  test("AC8: Total Issue is required and a whole number 0 or more; 0 without a line saves (BR4)", () => {
    const { total_issue_qty: _total, ...withoutTotal } = special();
    expect(itemPaths(withTests([withoutTotal]))).toEqual(["special_tests.0.total_issue_qty"]);
    expect(itemPaths(withTests([special({ total_issue_qty: 0, defects: [] })]))).toEqual([]);
    const { defects: _defects, ...withoutLines } = special();
    expect(itemPaths(withTests([withoutLines]))).toEqual([]);
    for (const total of [-1, 1.5, Number.NaN]) {
      expect(itemPaths(withTests([special({ total_issue_qty: total })]))).toContain("special_tests.0.total_issue_qty");
    }
  });

  test("BR4: the lines are whole numbers above 0 and add up to Total Issue; an issue needs at least one line", () => {
    const two = { ...specialLine, defect_qty: 2 };
    expect(itemPaths(withTests([special({ total_issue_qty: 3, defects: [specialLine, two] })]))).toEqual([]);
    expect(itemPaths(withTests([special({ total_issue_qty: 3, defects: [specialLine] })]))).toEqual(["special_tests.0.defects"]);
    expect(messages(withTests([special({ total_issue_qty: 3, defects: [specialLine] })]))).toEqual(["Jumlah baris 1 dari 3"]);
    expect(itemPaths(withTests([special({ total_issue_qty: 2, defects: [] })]))).toEqual(["special_tests.0.defects"]);
    expect(itemPaths(withTests([special({ total_issue_qty: 0, defects: [specialLine] })]))).toEqual(["special_tests.0.defects"]);
    expect(itemPaths(withTests([special({ total_issue_qty: 1, defects: [{ ...specialLine, defect_qty: 0 }] })])))
      .toContain("special_tests.0.defects.0.defect_qty");
    expect(itemPaths(withTests([special({ total_issue_qty: 1.5, defects: [{ ...specialLine, defect_qty: 1.5 }] })])))
      .toContain("special_tests.0.defects.0.defect_qty");
    expect(itemPaths(withTests([special({ total_issue_qty: 1, defects: [{ ...specialLine, reason: "  " }] })])))
      .toEqual(["special_tests.0.defects.0.reason"]);
    const sixPhotos = Array.from({ length: 6 }, (_value, index) => ({ file_position: index + 1 }));
    expect(itemPaths(withTests([special({ total_issue_qty: 1, defects: [{ ...specialLine, photos: sixPhotos }] })])))
      .toEqual(["special_tests.0.defects.0.photos"]);
    const manyLines = Array.from({ length: QC_DECISION_MAX_DEFECTS + 1 }, () => specialLine);
    expect(itemPaths(withTests([special({ total_issue_qty: QC_DECISION_MAX_DEFECTS + 1, defects: manyLines })])))
      .toEqual(["special_tests.0.defects"]);
  });

  test("BR5, BR7: the plan key is required; a reason only with a chosen version, and a chosen version needs one", () => {
    const { sampling_plan_key: _key, ...withoutKey } = special();
    expect(itemPaths(withTests([withoutKey]))).toEqual(["special_tests.0.sampling_plan_key"]);
    expect(itemPaths(withTests([special({ sampling_plan_key: "B".repeat(64) })]))).toEqual(["special_tests.0.sampling_plan_key"]);
    expect(itemPaths(withTests([special({ sampling_standard_slug: "std", sampling_reason: "Botol kaca" })]))).toEqual([]);
    expect(itemPaths(withTests([special({ sampling_standard_slug: "std" })]))).toEqual(["special_tests.0.sampling_reason"]);
    expect(itemPaths(withTests([special({ sampling_reason: "Botol kaca" })]))).toEqual(["special_tests.0.sampling_reason"]);
    for (const reason of ["   ", "x".repeat(501), "Botol\u0000kaca"]) {
      expect(itemPaths(withTests([special({ sampling_standard_slug: "std", sampling_reason: reason })]))).toEqual(["special_tests.0.sampling_reason"]);
    }
  });

  test("AC58, AB13: the old tick destructive, true or false, is an unknown key of the test (BR30, S10)", () => {
    for (const destructive of [true, false]) {
      expect(itemPaths(withTests([special({ destructive })]))).toEqual(["special_tests.0"]);
      expect(messages(withTests([special({ destructive })]))).toEqual(['Unrecognized key: "destructive"']);
    }
  });

  test("AB1: a test object is strict; a destroyed quantity or a Goods Issue line is refused (S10)", () => {
    for (const extra of [
      { destroyed_qty: 13 }, { issued_qty: 13 }, { sample_size: 13 }, { qty: 13 }, { ac: 0 }, { recommendation: "ACCEPT" }, { defect_qty: 0 },
      { issue: { qty: 13 } }, { goods_issue: { items: [{ lot_slug: "lot-a", qty: 13 }] } }, { items: [{ lot_slug: "lot-a", source_condition: "HOLD", qty: 13 }] },
      { position: 1 },
    ]) {
      expect(QCDecisionItemInputSchema.safeParse(withTests([special(extra)])).success).toBe(false);
    }
    expect(itemPaths(withTests([special({ defects: [{ ...specialLine, source: "SAMPLE" }], total_issue_qty: 1 })]))).toContain("special_tests.0.defects.0");
  });

  test("AC43, BR24: an issue in any test opens Cek ulang, Hold, and Release; without one only Release", () => {
    const withIssue = withTests([special({ total_issue_qty: 1, defects: [specialLine] })]);
    for (const result of ["RECHECK", "HOLD", "RELEASED"]) expect(itemPaths({ ...withIssue, result })).toEqual([]);
    const withoutIssue = withTests([special(), special({ name: "Uji Tarik" })]);
    expect(itemPaths({ ...withoutIssue, result: "RELEASED" })).toEqual([]);
    for (const result of ["RECHECK", "HOLD"]) {
      expect(itemPaths({ ...withoutIssue, result })).toEqual(["result"]);
      expect(messages({ ...withoutIssue, result })).toEqual(["Tanpa issue, lot hanya bisa di-release"]);
    }
    // The visual test alone keeps its rule (final-decision BR12).
    expect(itemPaths({ ...item, result: "HOLD", total_reject_qty: 0, defects: [] })).toEqual(["result"]);
    expect(qcDecisionHasIssue({ total_reject_qty: 0, special_tests: [{ total_issue_qty: 0 }, { total_issue_qty: 2 }] })).toBe(true);
    expect(qcDecisionHasIssue({ total_reject_qty: 0, special_tests: [{ total_issue_qty: 0 }] })).toBe(false);
    expect(qcDecisionHasIssue({ total_reject_qty: 1 })).toBe(true);
    expect(qcDecisionHasIssue({ total_reject_qty: undefined })).toBe(false);
  });

  test("a form can extend the unrefined test fields (FF02)", () => {
    const form = QCSpecialTestFieldsSchema.extend({ card_id: z.string() });
    expect(form.safeParse({ ...special({ total_issue_qty: 2, defects: [] }), card_id: "c1" }).success).toBe(true);
    expect(QC_DECISION_MAX_SPECIAL_TESTS).toBe(3);
  });

  test("the whole request carries the tests of its one item", () => {
    const request = { expected_version: 4, idempotency_key: KEY, decision_items: [withTests([special()])] };
    expect(paths(RequestQCIncomingDecisionSchema.safeParse(request))).toEqual([]);
    const four = ["A", "B", "C", "D"].map((name) => special({ name }));
    expect(paths(RequestQCIncomingDecisionSchema.safeParse({ ...request, decision_items: [withTests(four)] }))).toEqual(["decision_items.0.special_tests"]);
  });
});

describe("qcDecisionPhotoRuleIssues (final-decision BR50, BR53)", () => {
  const bare = { ...line, photos: [] };
  const photos = (count: number, from = 1) => Array.from({ length: count }, (_value, index) => ({ file_position: from + index }));

  test("a Hold line without a photo is refused at its photos (AC65); a new file or an earlier photo counts (AC67)", () => {
    expect(qcDecisionPhotoRuleIssues({ result: "HOLD", defects: [line, bare] })).toEqual([
      { code: "QC_HOLD_PHOTO_REQUIRED", path: ["defects", 1, "photos"], message: "Foto wajib untuk Hold" },
    ]);
    expect(qcDecisionPhotoRuleIssues({ result: "HOLD", defects: [line, { ...line, photos: [{ photo_slug: "qdp-a" }] }] })).toEqual([]);
  });

  test("Cek ulang and Release keep the photo optional (AC66)", () => {
    for (const result of ["RECHECK", "RELEASED"] as const) expect(qcDecisionPhotoRuleIssues({ result, defects: [bare, bare] })).toEqual([]);
  });

  test("a decision has at most 5 photos together: new files, earlier photos, and a mix (AC71, AC72)", () => {
    expect(QC_DECISION_PHOTO_LIMIT).toBe(5);
    // special-test BR10, AC22: the visual test has its own 5 photos, as each special test.
    const limit = { code: "QC_DEFECT_PHOTO_LIMIT" as const, path: ["defects"], message: "Paling banyak 5 foto per uji" };
    expect(qcDecisionPhotoRuleIssues({ result: "RELEASED", defects: [{ ...line, photos: photos(5) }] })).toEqual([]);
    expect(qcDecisionPhotoRuleIssues({ result: "RELEASED", defects: [{ ...line, photos: photos(3) }, { ...line, photos: photos(3, 4) }] })).toEqual([limit]);
    const slugs = Array.from({ length: 6 }, (_value, index) => ({ photo_slug: `qdp-${index}` }));
    expect(qcDecisionPhotoRuleIssues({ result: "RECHECK", defects: [{ ...line, photos: slugs.slice(0, 3) }, { ...line, photos: slugs.slice(3) }] })).toEqual([limit]);
    expect(qcDecisionPhotoRuleIssues({ result: "HOLD", defects: [{ ...line, photos: [...photos(3), ...slugs.slice(0, 2)] }, { ...line, photos: [{ photo_slug: "qdp-x" }] }] })).toEqual([limit]);
    expect(qcDecisionPhotoRuleIssues({ result: "HOLD", defects: Array.from({ length: 6 }, (_value, index) => ({ ...line, photos: [{ file_position: index + 1 }] })) })).toEqual([limit]);
  });

  test("the rejection of the lot and a check without lines have nothing to check", () => {
    expect(qcDecisionPhotoRuleIssues({ result: "REJECT_LOT" })).toEqual([]);
    expect(qcDecisionPhotoRuleIssues({ result: "HOLD", defects: [] })).toEqual([]);
  });

  test("the parse schema keeps the structural limits, so an older request still parses and replays (AB26)", () => {
    expect(itemPaths({ ...item, result: "HOLD", defects: [bare] })).toEqual([]);
    const sixLines = Array.from({ length: 6 }, (_value, index) => ({ ...line, defect_qty: 1, photos: [{ file_position: index + 1 }] }));
    expect(itemPaths({ ...item, total_reject_qty: 6, defects: sixLines })).toEqual([]);
  });
});

describe("photo links of one decision (final-decision BR52)", () => {
  test("the param names the Incoming and the decision", () => {
    expect(ParamQCDecisionPhotosSchema.safeParse({ slug: "qci-a", decisionSlug: "qcd-a" }).success).toBe(true);
    expect(ParamQCDecisionPhotosSchema.safeParse({ slug: "qci-a" }).success).toBe(false);
    // Hono decodes the path, so an encoded NUL reaches the schema (BE-SEC-01).
    expect(ParamQCDecisionPhotosSchema.safeParse({ slug: "qci-a\u0000", decisionSlug: "qcd-a" }).success).toBe(false);
    expect(ParamQCDecisionPhotosSchema.safeParse({ slug: "qci-a", decisionSlug: "qcd-a\u0000" }).success).toBe(false);
  });

  test("the response holds one link per photo with its slug", () => {
    const link = { slug: "qdp-a", url: "https://files.example/a.jpg", expires_at: "2026-12-19T03:00:00.000Z" };
    expect(ResponseQCDecisionPhotoLinksSchema.safeParse({ photos: [link] }).success).toBe(true);
    expect(ResponseQCDecisionPhotoLinksSchema.safeParse({ photos: [] }).success).toBe(true);
    expect(ResponseQCDecisionPhotoLinksSchema.safeParse({ photos: [{ ...link, slug: undefined }] }).success).toBe(false);
    expect(ResponseQCDecisionPhotoLinksSchema.safeParse({ photos: [link], extra: 1 }).success).toBe(false);
  });
});

describe("RequestQCIncomingDecisionSchema", () => {
  const request = { expected_version: 4, idempotency_key: KEY, decision_items: [item] };
  test("holds exactly one lot and the versions", () => {
    expect(paths(RequestQCIncomingDecisionSchema.safeParse(request))).toEqual([]);
    expect(paths(RequestQCIncomingDecisionSchema.safeParse({ ...request, decision_items: [] }))).toEqual(["decision_items"]);
    expect(paths(RequestQCIncomingDecisionSchema.safeParse({ ...request, decision_items: [item, { ...item, lot_slug: "lot-b" }] }))).toEqual(["decision_items"]);
    expect(RequestQCIncomingDecisionSchema.safeParse({ ...request, notes: "x" }).success).toBe(false);
  });
});

describe("RequestQCIncomingFinalDecisionSchema (final-decision BR16, BR18)", () => {
  const request = { expected_version: 4, idempotency_key: KEY, lot_slug: "lot-a", expected_lot_version: 3, samples: [sample] };
  const finalPaths = (value: unknown): string[] => paths(RequestQCIncomingFinalDecisionSchema.safeParse(value));
  test("samples for QC, Prodev, and others", () => {
    expect(finalPaths({ ...request, samples: [sample, { ...sample, purpose: "PRODEV" }, { ...sample, purpose: "OTHER" }], notes: "x" })).toEqual([]);
    expect(finalPaths({ ...request, samples: undefined })).toEqual([]);
    expect(finalPaths({ ...request, samples: [{ ...sample, purpose: "CUSTOMS" }] })).toEqual(["samples.0.purpose"]);
    expect(finalPaths({ ...request, samples: [{ ...sample, recipient_name: "" }] })).toEqual(["samples.0.recipient_name"]);
    expect(finalPaths({ ...request, samples: [{ ...sample, purpose_detail: " " }] })).toEqual(["samples.0.purpose_detail"]);
    expect(finalPaths({ ...request, samples: [{ ...sample, qty: 0 }] })).toEqual(["samples.0.qty"]);
    expect(finalPaths({ ...request, samples: Array.from({ length: QC_DECISION_MAX_SAMPLES + 1 }, () => sample) })).toEqual(["samples"]);
  });

  test("takes the chosen warehouse, and refuses an empty one (BR26)", () => {
    expect(RequestQCIncomingFinalDecisionSchema.safeParse({ ...request, destination_warehouse_slug: "rm" }).success).toBe(true);
    expect(finalPaths({ ...request, destination_warehouse_slug: "" })).toEqual(["destination_warehouse_slug"]);
  });

  test("refuses each total (AB1)", () => {
    for (const extra of [{ good_qty: 1 }, { reject_qty: 0 }, { total_good_qty: 1 }]) {
      expect(RequestQCIncomingFinalDecisionSchema.safeParse({ ...request, ...extra }).success).toBe(false);
    }
  });
});

test("the photo link holds only the link and its end time", () => {
  expect(ParamQCDefectPhotoSchema.safeParse({ slug: "qci-a", photoSlug: "qdp-a" }).success).toBe(true);
  expect(ParamQCDefectPhotoSchema.safeParse({ slug: "qci-a" }).success).toBe(false);
  const link = { url: "https://s3.test/a?sig=1", expires_at: "2026-12-16T02:05:00.000Z" };
  expect(ResponseQCDefectPhotoLinkSchema.safeParse(link).success).toBe(true);
  expect(ResponseQCDefectPhotoLinkSchema.safeParse({ ...link, file_key: "qc/a" }).success).toBe(false);
});

describe("full inspection fields of a check (full-inspection BR2, BR6, BR9, BR16, AB10)", () => {
  const { sampling_plan_key: _none, ...plain } = { ...item, sampling_plan_key: undefined };
  const PLAN_KEY = "a".repeat(64);
  const held = { ...plain, result: "HOLD", full_inspection: true };
  const result = { ...plain, result: "RELEASED", checked_qty: 991 };

  test("Sortir 100% is a HOLD with the flag, and only true", () => {
    expect(itemPaths(held)).toEqual([]);
    for (const other of ["RELEASED", "RECHECK"]) expect(itemPaths({ ...held, result: other })).toEqual(["full_inspection"]);
    expect(itemPaths({ ...held, result: "REJECT_LOT", total_reject_qty: undefined, defects: undefined })).toEqual(["full_inspection"]);
    expect(itemPaths({ ...held, full_inspection: false })).toEqual(["full_inspection"]);
    expect(itemPaths({ ...held, total_reject_qty: 0, defects: [] })).toEqual(["result"]);
  });

  test("a sort result is a Release with a checked quantity above 0, also without an issue", () => {
    expect(itemPaths(result)).toEqual([]);
    expect(itemPaths({ ...result, total_reject_qty: 0, defects: undefined })).toEqual([]);
    for (const other of ["HOLD", "RECHECK"]) expect(itemPaths({ ...result, result: other })).toEqual(["checked_qty"]);
    for (const wrong of [0, -1, 1.001, "991"]) expect(itemPaths({ ...result, checked_qty: wrong })).toEqual(["checked_qty"]);
  });

  test("AB10: a sort result takes no new sample", () => {
    const parsed = QCDecisionItemInputSchema.safeParse({ ...result, sampling_plan_key: PLAN_KEY });
    expect(paths(parsed).filter((path) => path !== "sampling_plan_key")).toEqual(["checked_qty"]);
    const tests = [{ name: "Uji A", sampling_plan_key: PLAN_KEY, total_issue_qty: 0 }];
    expect(itemPaths({ ...result, special_tests: tests }).filter((path) => !path.endsWith("sampling_plan_key"))).toEqual(["checked_qty"]);
  });

  test("recheck_reason is trimmed text; the server knows when it is required", () => {
    expect(QCDecisionItemInputSchema.parse({ ...plain, recheck_reason: " Diganti supplier " }).recheck_reason).toBe("Diganti supplier");
    for (const wrong of ["", "  ", "x".repeat(501), "a\u0000b"]) expect(itemPaths({ ...plain, recheck_reason: wrong })).toEqual(["recheck_reason"]);
    expect(itemPaths(plain)).toEqual([]);
  });

  test("no field has a default, so the hash of an older request stays (H06)", () => {
    const parsed = QCDecisionItemInputSchema.parse(plain);
    for (const key of ["full_inspection", "checked_qty", "recheck_reason"]) expect(parsed).not.toHaveProperty(key);
  });
});

describe("RequestQCIncomingFullInspectionSchema (full-inspection BR13, S10, S11)", () => {
  const move = { expected_version: 3, idempotency_key: KEY, lot_slug: "lot-a", expected_lot_version: 2, check: "QUALITY" };
  const movePaths = (value: unknown) => paths(RequestQCIncomingFullInspectionSchema.safeParse(value));

  test("names the check; a reason is an unknown key, also a blank one (special-test BR31)", () => {
    expect(movePaths(move)).toEqual([]);
    expect(movePaths({ ...move, check: "COUNT" })).toEqual([]);
    expect(movePaths({ ...move, check: "SORT" })).toEqual(["check"]);
    for (const reason of ["Diminta produksi", "", "a\u0000b"]) expect(movePaths({ ...move, reason })).toEqual([""]);
  });

  test("needs both versions and the key, and refuses a value that the server computes", () => {
    for (const key of ["expected_version", "expected_lot_version", "idempotency_key", "lot_slug", "check"] as const) {
      const { [key]: _removed, ...rest } = move;
      expect(movePaths(rest)).toEqual([key]);
    }
    expect(movePaths({ ...move, lot_slug: "lot-a\u0000" })).toEqual(["lot_slug"]);
    for (const extra of [{ checked_qty: 991 }, { at_check: true }, { ba_number: "BAH-202612-00001" }, { created_by: "qc" }]) {
      expect(RequestQCIncomingFullInspectionSchema.safeParse({ ...move, ...extra }).success).toBe(false);
    }
  });
});

import { describe, expect, test } from "bun:test";
import type { z } from "zod";
import {
  QC_DECISION_MAX_DEFECTS,
  QC_DECISION_MAX_PHOTOS,
  QC_DECISION_MAX_SAMPLES,
  QCDecisionItemInputSchema,
  ParamQCDefectPhotoSchema,
  RequestQCIncomingDecisionSchema,
  RequestQCIncomingFinalDecisionSchema,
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
  test("accepts a check with baris reject, and one without a reject", () => {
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

  test("the lines add up to Total Reject (final-decision BR11, AC9, AB7)", () => {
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
    expect(withPhoto({})).toBe(false);
    expect(withPhoto({ file_position: 1, photo_slug: "qdp-a" })).toBe(false);
    expect(withPhoto({ file_position: 0 })).toBe(false);
    expect(withPhoto({ file_position: QC_DECISION_MAX_PHOTOS + 1 })).toBe(false);
  });

  test("Cek ulang and Hold need a reject; the rejection of the lot has no lines (BR12, BR13)", () => {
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

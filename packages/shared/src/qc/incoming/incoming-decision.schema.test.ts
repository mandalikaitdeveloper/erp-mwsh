import { describe, expect, test } from "bun:test";
import type { z } from "zod";
import {
  QC_DECISION_MAX_DEFECTS,
  QC_DECISION_MAX_PHOTOS,
  QC_DECISION_MAX_SAMPLES,
  QCDecisionItemInputSchema,
  ParamQCDefectPhotoSchema,
  RequestQCIncomingDecisionSchema,
  ResponseQCDefectPhotoLinkSchema,
} from "./incoming-decision.schema.js";

const KEY = "5d0a4b7e-3c2f-4a1b-8e9d-0f1e2d3c4b5a";
const photo = { file_position: 1 };
const line = { source: "SAMPLE", defect_qty: 2, reason: "Tutup bocor", photos: [photo] };
const item = { lot_slug: "lot-a", expected_lot_version: 2, result: "DECIDED", good_qty: 997, reject_qty: 3, defects: [line] };
const hold = { lot_slug: "lot-a", expected_lot_version: 2, result: "HOLD", defects: [line] };
const sample = { purpose: "SAMPLING", recipient_name: "Lab", qty: 5, purpose_detail: "Uji kebocoran" };

const paths = (result: z.ZodSafeParseResult<unknown>): string[] =>
  result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));
const itemPaths = (value: unknown): string[] => paths(QCDecisionItemInputSchema.safeParse(value));

describe("QCDecisionItemInputSchema", () => {
  test("accepts a decision with baris cacat, and one with the tick (AC44, AC50)", () => {
    expect(itemPaths({ ...item, notes: "Cek ulang", deviation_reason: "Sudah disortir", sampling_plan_key: undefined })).toEqual([]);
    expect(itemPaths({ ...item, good_qty: 1000, reject_qty: 0, defects: undefined, no_defects: true })).toEqual([]);
    // A later decision sends neither (BR44). The server knows whether it is a later one.
    expect(itemPaths({ ...item, defects: undefined })).toEqual([]);
  });

  test("refuses each value that the server computes (AB5)", () => {
    for (const extra of [
      { sample_size: 80 }, { ac: 7 }, { re: 8 }, { sample_defect_qty: 2 }, { defect_qty: 2 }, { recommendation: "ACCEPT" }, { held_qty: 1000 },
      { ba_number: "BAH-202612-00001" }, { quality_status: "RELEASE" },
    ]) expect(QCDecisionItemInputSchema.safeParse({ ...item, ...extra }).success).toBe(false);
    // BR38: the baris cacat are the reject reason, so the typed one left the item.
    expect(QCDecisionItemInputSchema.safeParse({ ...item, reason: "Rusak" }).success).toBe(false);
  });

  test("the tick and a baris cacat never come together (BR36, AC50)", () => {
    expect(itemPaths({ ...item, no_defects: true })).toEqual(["no_defects"]);
    expect(itemPaths({ ...item, no_defects: true, defects: [] })).toEqual([]);
  });

  test("a baris cacat has a number above 0, a reason, and 1 to 5 photos (BR45, AC51)", () => {
    expect(itemPaths({ ...item, defects: [{ ...line, defect_qty: 0 }] })).toEqual(["defects.0.defect_qty"]);
    expect(itemPaths({ ...item, defects: [{ ...line, reason: "  " }] })).toEqual(["defects.0.reason"]);
    expect(itemPaths({ ...item, defects: [{ ...line, reason: "a\u0000b" }] })).toEqual(["defects.0.reason"]);
    expect(itemPaths({ ...item, defects: [{ ...line, photos: [] }] })).toEqual(["defects.0.photos"]);
    const six = Array.from({ length: 6 }, (_value, index) => ({ file_position: index + 1 }));
    expect(itemPaths({ ...item, defects: [{ ...line, photos: six }] })).toEqual(["defects.0.photos"]);
    expect(itemPaths({ ...item, defects: [{ ...line, source: "OTHER" }] })).toEqual(["defects.0.source"]);
    expect(itemPaths({ ...item, defects: [{ ...line, defect_qty: 0.1 }] })).toEqual([]);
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

  test("a decided result needs GOOD and REJECT with a sum above 0", () => {
    expect(itemPaths({ ...item, good_qty: undefined, reject_qty: undefined })).toEqual(["good_qty", "reject_qty"]);
    expect(itemPaths({ ...item, good_qty: 0, reject_qty: 0 })).toEqual(["good_qty"]);
    expect(itemPaths({ ...item, result: undefined })).toEqual(["result"]);
  });

  test("a HOLD has no GOOD, REJECT, or samples (BR39)", () => {
    expect(itemPaths(hold)).toEqual([]);
    expect(itemPaths({ ...hold, good_qty: 0, reject_qty: 0, samples: [sample] })).toEqual(["good_qty", "reject_qty", "samples"]);
    expect(itemPaths({ ...hold, samples: [] })).toEqual([]);
  });

  test("a sample names the peminta QC or Prodev, and the samples are at most GOOD (BR54, BR55, AC63)", () => {
    expect(itemPaths({ ...item, samples: [sample, { ...sample, purpose: "PRODEV", qty: 10 }] })).toEqual([]);
    expect(itemPaths({ ...item, samples: [{ ...sample, qty: 997 }] })).toEqual([]);
    expect(itemPaths({ ...item, samples: [{ ...sample, qty: 500 }, { ...sample, qty: 498 }] })).toEqual(["samples"]);
    expect(itemPaths({ ...item, samples: [{ ...sample, purpose: "CUSTOMS" }] })).toEqual(["samples.0.purpose"]);
    expect(itemPaths({ ...item, samples: [{ ...sample, recipient_name: "" }] })).toEqual(["samples.0.recipient_name"]);
    expect(itemPaths({ ...item, samples: [{ ...sample, purpose_detail: " " }] })).toEqual(["samples.0.purpose_detail"]);
    expect(itemPaths({ ...item, samples: [{ ...sample, qty: 0 }] })).toEqual(["samples.0.qty"]);
    expect(itemPaths({ ...item, samples: Array.from({ length: QC_DECISION_MAX_SAMPLES + 1 }, () => sample) })).toEqual(["samples"]);
  });

  test("the samples are added as exact decimals (D07)", () => {
    expect(itemPaths({ ...item, good_qty: 0.3, samples: [{ ...sample, qty: 0.1 }, { ...sample, qty: 0.2 }] })).toEqual([]);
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

test("the photo link holds only the link and its end time", () => {
  expect(ParamQCDefectPhotoSchema.safeParse({ slug: "qci-a", photoSlug: "qdp-a" }).success).toBe(true);
  expect(ParamQCDefectPhotoSchema.safeParse({ slug: "qci-a" }).success).toBe(false);
  const link = { url: "https://s3.test/a?sig=1", expires_at: "2026-12-16T02:05:00.000Z" };
  expect(ResponseQCDefectPhotoLinkSchema.safeParse(link).success).toBe(true);
  expect(ResponseQCDefectPhotoLinkSchema.safeParse({ ...link, file_key: "qc/a" }).success).toBe(false);
});

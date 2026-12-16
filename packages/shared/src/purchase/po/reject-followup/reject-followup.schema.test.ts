import { describe, expect, test } from "bun:test";
import {
  PurchaseReceiptQuantityCorrectionSourceKind,
  PurchaseRejectFollowupOutcome,
  PurchaseRejectFollowupOutcomeEnumSchema,
  PurchaseRejectFollowupStatus,
  PurchaseRejectFollowupStatusEnumSchema,
} from "../../../enums.js";
import {
  ParamPurchaseRejectFollowupSchema,
  RequestPurchaseRejectFollowupSchema,
  ResponsePurchaseRejectFollowupDecisionSchema,
  ResponsePurchaseRejectFollowupSchema,
} from "./reject-followup.schema.js";

const KEY = "4f42e875-6912-4239-a98e-e589e9240564";
const messages = (result: { success: boolean; error?: { issues: { message: string }[] } }): string[] =>
  result.success ? [] : (result.error?.issues.map((issue) => issue.message) ?? []);

describe("reject follow-up enums", () => {
  test("values match the Prisma enums", () => {
    expect([...PurchaseRejectFollowupStatus]).toEqual(["PENDING", "DONE", "VOIDED"]);
    expect([...PurchaseRejectFollowupOutcome]).toEqual(["REPLACE", "CLOSE_SHORT"]);
    expect([...PurchaseReceiptQuantityCorrectionSourceKind]).toEqual(["COUNT", "REJECT_REPLACE", "REJECT_REPLACE_REVERSAL"]);
    expect(PurchaseRejectFollowupStatusEnumSchema.safeParse("VOIDED").success).toBe(true);
    expect(PurchaseRejectFollowupOutcomeEnumSchema.safeParse("PENDING").success).toBe(false);
  });
});

describe("RequestPurchaseRejectFollowupSchema", () => {
  const body = { idempotency_key: KEY, expected_version: 3, outcome: "REPLACE", reason: "Supplier kirim ganti" };

  test("accepts REPLACE and CLOSE_SHORT with a trimmed reason", () => {
    expect(RequestPurchaseRejectFollowupSchema.parse({ ...body, reason: "  Supplier kirim ganti " }).reason).toBe("Supplier kirim ganti");
    expect(RequestPurchaseRejectFollowupSchema.safeParse({ ...body, outcome: "CLOSE_SHORT" }).success).toBe(true);
  });

  test("rejects an unknown outcome, a missing or blank reason, and a reason over 500 characters", () => {
    expect(RequestPurchaseRejectFollowupSchema.safeParse({ ...body, outcome: "CANCEL" }).success).toBe(false);
    expect(RequestPurchaseRejectFollowupSchema.safeParse({ ...body, reason: undefined }).success).toBe(false);
    expect(RequestPurchaseRejectFollowupSchema.safeParse({ ...body, reason: "   " }).success).toBe(false);
    expect(RequestPurchaseRejectFollowupSchema.safeParse({ ...body, reason: "x".repeat(501) }).success).toBe(false);
    expect(RequestPurchaseRejectFollowupSchema.safeParse({ ...body, reason: "x".repeat(500) }).success).toBe(true);
  });

  test("requires a uuid key and a positive integer version, and refuses server fields", () => {
    expect(RequestPurchaseRejectFollowupSchema.safeParse({ ...body, idempotency_key: "abc" }).success).toBe(false);
    expect(RequestPurchaseRejectFollowupSchema.safeParse({ ...body, expected_version: 0 }).success).toBe(false);
    expect(RequestPurchaseRejectFollowupSchema.safeParse({ ...body, expected_version: 1.5 }).success).toBe(false);
    expect(messages(RequestPurchaseRejectFollowupSchema.safeParse({ ...body, status: "DONE" }))).not.toEqual([]);
  });
});

describe("ParamPurchaseRejectFollowupSchema", () => {
  test("needs the PO slug and the follow-up slug", () => {
    expect(ParamPurchaseRejectFollowupSchema.safeParse({ slug: "po-a", followupSlug: "rf-a" }).success).toBe(true);
    expect(ParamPurchaseRejectFollowupSchema.safeParse({ slug: "po-a" }).success).toBe(false);
  });
});

describe("reject follow-up responses", () => {
  const pending = {
    slug: "rf-a", po_item_slug: "poi-a", lot_code: "LOT-202611-0001", qc_incoming_code: "QCI-202611-0001",
    reject_qty: 10, qc_reason: "Kemasan rusak", defects: [], status: "PENDING", outcome: null, reason: null,
    decided_by: null, decided_at: null, voided_by: null, voided_at: null, voided_reason: null,
    viewer_can_follow_up: true,
  };

  test("a pending row has no decision and no void fields", () => {
    const parsed = ResponsePurchaseRejectFollowupSchema.parse(pending);
    expect(parsed.status).toBe("PENDING");
    expect(parsed.outcome).toBeNull();
  });

  test("a row of a new decision carries its baris cacat with the photo slugs, and no file key (lot-inspection BR48)", () => {
    const defect = { position: 1, source: "SORTING" as const, defect_qty: 4, reason: "Tutup bocor", photos: [{ slug: "qdp-a", position: 1, original_name: "a.jpg" }] };
    const parsed = ResponsePurchaseRejectFollowupSchema.parse({
      ...pending, defects: [{ ...defect, photos: [{ ...defect.photos[0], file_key: "qc/defects/a.jpg" }] }],
    });
    expect(parsed.defects).toEqual([defect]);
  });

  test("viewer_can_follow_up is a required boolean", () => {
    expect(ResponsePurchaseRejectFollowupSchema.parse({ ...pending, viewer_can_follow_up: false }).viewer_can_follow_up).toBe(false);
    expect(ResponsePurchaseRejectFollowupSchema.safeParse({ ...pending, viewer_can_follow_up: undefined }).success).toBe(false);
    expect(ResponsePurchaseRejectFollowupSchema.safeParse({ ...pending, viewer_can_follow_up: "true" }).success).toBe(false);
  });

  test("a done row carries the outcome; a voided row carries the void fields", () => {
    const done = ResponsePurchaseRejectFollowupSchema.parse({
      ...pending, status: "DONE", outcome: "REPLACE", reason: "Ganti", decided_by: "buyer@test.local", decided_at: "2026-11-21T02:00:00.000Z",
    });
    expect(done.decided_at).toBeInstanceOf(Date);
    const voided = ResponsePurchaseRejectFollowupSchema.parse({
      ...pending, status: "VOIDED", voided_by: "qc@test.local", voided_at: "2026-11-22T02:00:00.000Z", voided_reason: "Salah putusan",
    });
    expect(voided.voided_reason).toBe("Salah putusan");
  });

  test("rejects an unknown status, an unknown outcome, and a non-positive reject quantity", () => {
    expect(ResponsePurchaseRejectFollowupSchema.safeParse({ ...pending, status: "OPEN" }).success).toBe(false);
    expect(ResponsePurchaseRejectFollowupSchema.safeParse({ ...pending, outcome: "SKIP" }).success).toBe(false);
    expect(ResponsePurchaseRejectFollowupSchema.safeParse({ ...pending, reject_qty: 0 }).success).toBe(false);
  });

  test("the command response is a DONE follow-up and the new PO version", () => {
    const response = {
      followup: { slug: "rf-a", status: "DONE", outcome: "CLOSE_SHORT", reason: "Tutup kurang", decided_by: "buyer@test.local", decided_at: "2026-11-21T02:00:00.000Z" },
      version: 4,
    };
    expect(ResponsePurchaseRejectFollowupDecisionSchema.parse(response).version).toBe(4);
    expect(ResponsePurchaseRejectFollowupDecisionSchema.parse({ ...response, replayed: true }).replayed).toBe(true);
    expect(ResponsePurchaseRejectFollowupDecisionSchema.safeParse({ ...response, followup: { ...response.followup, status: "PENDING" } }).success).toBe(false);
    expect(ResponsePurchaseRejectFollowupDecisionSchema.safeParse({ ...response, version: 0 }).success).toBe(false);
  });
});

describe("Catatan wording (BR4)", () => {
  const request = { idempotency_key: KEY, expected_version: 1, outcome: "REPLACE" as const };
  test("a missing, empty, or whitespace reason says Catatan wajib diisi, and a long one says Catatan maksimal 500 karakter", () => {
    expect(messages(RequestPurchaseRejectFollowupSchema.safeParse(request))).toEqual(["Catatan wajib diisi"]);
    expect(messages(RequestPurchaseRejectFollowupSchema.safeParse({ ...request, reason: "  " }))).toEqual(["Catatan wajib diisi"]);
    expect(messages(RequestPurchaseRejectFollowupSchema.safeParse({ ...request, reason: "x".repeat(501) }))).toEqual(["Catatan maksimal 500 karakter"]);
  });
});

import { describe, expect, test } from "bun:test";
import {
  APPROVAL_PROGRESS_GROUP,
  APPROVAL_PROGRESS_STEP_KEY,
  APPROVAL_PROGRESS_STEP_STATUS,
  RequestPurchaseOrderApproveFormSchema,
  RequestPurchaseOrderSubmitFormSchema,
  ResponsePurchaseOrderApprovalProgressSchema,
  RequestPurchaseOrderSubmitSchema,
  RequestPurchaseOrderApproveSchema,
  RequestPurchaseOrderCorrectionSchema,
  ResponsePurchaseApprovalCorrectionSchema,
  ResponsePurchaseApprovalSchema,
  ResponsePurchaseOrderApprovalPreviewSchema,
} from "./approval.schema.js";

describe("Purchase approval shared contract", () => {
  test("accepts an optional policy revision in the strict submit request", () => {
    const body = { expected_version: 2, idempotency_key: "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f" };
    expect(RequestPurchaseOrderSubmitSchema.parse(body)).toEqual(body);
    for (const revision of ["inherited:enabled", "inherited:disabled", "persisted:1"]) {
      const withRevision = { ...body, expected_policy_revision: revision };
      expect(RequestPurchaseOrderSubmitSchema.parse(withRevision)).toEqual(withRevision);
    }
    for (const invalid of [{ expected_policy_revision: 1 }, { expected_policy_revision: null }, { revision: "persisted:1" }]) {
      expect(RequestPurchaseOrderSubmitSchema.safeParse({ ...body, ...invalid }).success).toBe(false);
    }
  });

  test("requires a correction reason", () => {
    const idempotency_key = "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f";
    expect(RequestPurchaseOrderCorrectionSchema.safeParse({ expected_version: 2, reason: "", idempotency_key }).success).toBe(false);
    expect(RequestPurchaseOrderCorrectionSchema.safeParse({
      expected_version: 2,
      idempotency_key,
      reason: "Perbaiki kuantitas item",
      corrections: [{ scope: "PO_ITEM", po_item_slug: "poi-1", field: "ordered_qty", suggested_value: 12, reason: "Sesuaikan forecast" }],
    }).success).toBe(true);
  });

  test("uses optimistic locking for approval", () => {
    // T18: the decision key is required (BR13), so every approve request carries one.
    const idempotency_key = "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f";
    expect(RequestPurchaseOrderApproveSchema.safeParse({ expected_version: 2, expected_exchange_rate_history_id: null, idempotency_key }).success).toBe(true);
    expect(RequestPurchaseOrderApproveSchema.safeParse({ expected_version: 0, expected_exchange_rate_history_id: null, idempotency_key }).success).toBe(false);
  });

  test("parses an immutable approval attempt with correction history", () => {
    const result = ResponsePurchaseApprovalSchema.safeParse({
      id: "approval-1",
      submission_no: 1,
      po_version: 2,
      submitted_by: "staff@example.com",
      submitted_at: "2026-09-22T00:00:00.000Z",
      decision: "CORRECTION_REQUESTED",
      decided_by: "kepala@example.com",
      decided_at: "2026-09-22T01:00:00.000Z",
      reason: "Lengkapi payment term",
      created_at: "2026-09-22T00:00:00.000Z",
      corrections: [{
        id: "correction-1",
        scope: "PAYMENT_TERM",
        field: "due_date",
        anchor_sort_order: 0,
        anchor_label: "Termin #1",
        previous_value: "2026-09-30",
        suggested_value: "2026-10-01",
        reason: "Tanggal jatuh tempo belum ada",
        status: "OPEN",
        outcome: null,
        outcome_value: null,
        is_legacy: false,
        addressed_at: null,
        created_at: "2026-09-22T01:00:00.000Z",
      }],
    });

    expect(result.success).toBe(true);
  });
});

const base = { expected_version: 3, reason: "Nego ulang harga", idempotency_key: "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f" };

describe("RequestPurchaseOrderCorrectionSchema", () => {
  test("requires a UUID idempotency key (BR13, S11)", () => {
    const { idempotency_key: _omitted, ...withoutKey } = base;
    expect(RequestPurchaseOrderCorrectionSchema.safeParse(base).success).toBe(true);
    expect(RequestPurchaseOrderCorrectionSchema.safeParse(withoutKey).success).toBe(false);
    expect(RequestPurchaseOrderCorrectionSchema.safeParse({ ...base, idempotency_key: "not-a-uuid" }).success).toBe(false);
  });

  test("accepts reason-only and anchored suggestions", () => {
    expect(RequestPurchaseOrderCorrectionSchema.safeParse(base).success).toBe(true);
    const parsed = RequestPurchaseOrderCorrectionSchema.safeParse({
      ...base,
      corrections: [
        { scope: "PO_ITEM", po_item_slug: "poi-ethanol", field: "ordered_qty", suggested_value: 80 },
        { scope: "PO_ITEM", po_item_slug: "poi-ethanol", field: "unit_price", suggested_value: 2.3, reason: "harga nego" },
        { scope: "PAYMENT_TERM", sort_order: 0, field: "percent_of_total", suggested_value: 50 },
        { scope: "PAYMENT_TERM", sort_order: 1, field: "due_date", suggested_value: "2026-12-01" },
        { scope: "CHARGE", sort_order: 0, field: "fixed_amount", suggested_value: 90 },
        { scope: "CHARGE", sort_order: 1, field: "percent_value", suggested_value: 2.5 },
      ],
    });
    expect(parsed.success).toBe(true);
  });

  test("anchored rows reject client previous_value, target_id and wrong field types", () => {
    const accepts = (correction: Record<string, string | number>) =>
      RequestPurchaseOrderCorrectionSchema.safeParse({ ...base, corrections: [correction] }).success;
    expect(accepts({ scope: "PO_ITEM", po_item_slug: "x", field: "ordered_qty", suggested_value: 1, previous_value: 2 })).toBe(false);
    expect(accepts({ scope: "PO_ITEM", po_item_slug: "x", field: "ordered_qty", suggested_value: 1, target_id: "uuid" })).toBe(false);
    expect(accepts({ scope: "PO_ITEM", po_item_slug: "x", field: "due_date", suggested_value: 1 })).toBe(false);
  });

  test("legacy row shape and header scope are rejected", () => {
    const legacy = { scope: "PO_ITEM", target_id: "item-1", field: "ordered_qty", reason: "Sesuaikan forecast" };
    expect(RequestPurchaseOrderCorrectionSchema.safeParse({ ...base, corrections: [legacy] }).success).toBe(false);
    expect(RequestPurchaseOrderCorrectionSchema.safeParse({ ...base, corrections: [{ scope: "PO_HEADER", field: "notes", suggested_value: 1 }] }).success).toBe(false);
  });

  test("reason-only stays valid; 100 corrections pass and 101 are rejected", () => {
    expect(RequestPurchaseOrderCorrectionSchema.safeParse(base).success).toBe(true);
    // 101 distinct anchors, so only the max(100) rule can fail.
    const many = Array.from({ length: 101 }, (_, i) => ({ scope: "PO_ITEM", po_item_slug: `poi-${i}`, field: "ordered_qty", suggested_value: 1 }));
    expect(RequestPurchaseOrderCorrectionSchema.safeParse({ ...base, corrections: many.slice(0, 100) }).success).toBe(true);
    expect(RequestPurchaseOrderCorrectionSchema.safeParse({ ...base, corrections: many }).success).toBe(false);
  });

  test("enforces precision and ranges", () => {
    const one = (correction: Record<string, string | number>) =>
      RequestPurchaseOrderCorrectionSchema.safeParse({ ...base, corrections: [correction] }).success;
    expect(one({ scope: "PO_ITEM", po_item_slug: "x", field: "ordered_qty", suggested_value: 0 })).toBe(false);
    expect(one({ scope: "PO_ITEM", po_item_slug: "x", field: "ordered_qty", suggested_value: 1.234 })).toBe(false);
    expect(one({ scope: "PO_ITEM", po_item_slug: "x", field: "unit_price", suggested_value: 0 })).toBe(true);
    expect(one({ scope: "PO_ITEM", po_item_slug: "x", field: "unit_price", suggested_value: 0.0035 })).toBe(true);
    expect(one({ scope: "PO_ITEM", po_item_slug: "x", field: "unit_price", suggested_value: 0.00001 })).toBe(false);
    expect(one({ scope: "CHARGE", sort_order: 0, field: "fixed_amount", suggested_value: 1.234 })).toBe(false);
    expect(one({ scope: "PAYMENT_TERM", sort_order: 0, field: "percent_of_total", suggested_value: 100.5 })).toBe(false);
    expect(one({ scope: "PAYMENT_TERM", sort_order: -1, field: "percent_of_total", suggested_value: 10 })).toBe(false);
    expect(one({ scope: "PAYMENT_TERM", sort_order: 0, field: "due_date", suggested_value: "01/12/2026" })).toBe(false);
    expect(one({ scope: "CHARGE", sort_order: 0, field: "fixed_amount", suggested_value: 0 })).toBe(false);
  });

  test("rejects duplicate anchor+field", () => {
    const parsed = RequestPurchaseOrderCorrectionSchema.safeParse({
      ...base,
      corrections: [
        { scope: "PO_ITEM", po_item_slug: "poi-a", field: "ordered_qty", suggested_value: 2 },
        { scope: "PO_ITEM", po_item_slug: "poi-a", field: "ordered_qty", suggested_value: 3 },
      ],
    });
    expect(parsed.success).toBe(false);
  });

  test("still requires a non-empty general reason", () => {
    expect(RequestPurchaseOrderCorrectionSchema.safeParse({ ...base, expected_version: 1, reason: "  " }).success).toBe(false);
  });
});

describe("approve + preview + correction response", () => {
  test("approve no longer needs the previewed snapshot id but still accepts it from an old build", () => {
    // T18: the decision key is required (BR13); this test is about the snapshot id only.
    const idempotency_key = "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f";
    expect(RequestPurchaseOrderApproveSchema.safeParse({ expected_version: 2, idempotency_key }).success).toBe(true);
    expect(RequestPurchaseOrderApproveSchema.safeParse({ expected_version: 2, expected_exchange_rate_history_id: null, idempotency_key }).success).toBe(true);
    expect(RequestPurchaseOrderApproveSchema.safeParse({ expected_version: 2, expected_exchange_rate_history_id: "abc", idempotency_key }).success).toBe(true);
    expect(RequestPurchaseOrderApproveSchema.safeParse({ expected_version: 2, exchange_rate: 1, idempotency_key }).success).toBe(false);
  });

  test("preview carries the PO version it was computed for", () => {
    const preview = {
      version: 4, currency: "USD", exchange_rate: 16245, exchange_rate_history_id: "snap", fetched_at: "2026-10-12T01:00:00.000Z",
      stale: false, subtotal_amount: 100, subtotal_amount_idr: 1624500, total_amount: 110, total_amount_idr: 1786950, draft_total_amount_idr: 1780000,
      supplier_payable_amount: 110, supplier_payable_amount_idr: 1786950, third_party_amount: 0, third_party_amount_idr: 0,
    };
    expect(ResponsePurchaseOrderApprovalPreviewSchema.parse(preview).version).toBe(4);
    const { version: _version, ...withoutVersion } = preview;
    expect(ResponsePurchaseOrderApprovalPreviewSchema.safeParse(withoutVersion).success).toBe(false);
  });

  test("preview parses", () => {
    const parsed = ResponsePurchaseOrderApprovalPreviewSchema.safeParse({
      version: 2, currency: "USD", exchange_rate: 16245, exchange_rate_history_id: "snap", fetched_at: "2026-10-12T01:00:00.000Z",
      stale: false, subtotal_amount: 100, subtotal_amount_idr: 1624500, total_amount: 110, total_amount_idr: 1786950,
      draft_total_amount_idr: 1780000, supplier_payable_amount: 110, supplier_payable_amount_idr: 1786950, third_party_amount: 0, third_party_amount_idr: 0,
    });
    expect(parsed.success).toBe(true);
  });

  test("preview keeps its strict shape and allows a missing master snapshot", () => {
    const preview = {
      version: 2, currency: "USD", exchange_rate: 15800, exchange_rate_history_id: null, fetched_at: null, stale: false,
      subtotal_amount: 100, subtotal_amount_idr: 1580000, total_amount: 110, total_amount_idr: 1738000,
      draft_total_amount_idr: 1738000, supplier_payable_amount: 110, supplier_payable_amount_idr: 1738000, third_party_amount: 0, third_party_amount_idr: 0,
    };
    expect(ResponsePurchaseOrderApprovalPreviewSchema.safeParse(preview).success).toBe(true);
    expect(ResponsePurchaseOrderApprovalPreviewSchema.safeParse({ ...preview, master_exchange_rate: 16245 }).success).toBe(false);
  });

  test("correction response requires the anchored keys and an enum field", () => {
    const row = { id: "c1", scope: "PO_ITEM", field: "notes", anchor_po_item_slug: "poi-1", anchor_sort_order: null, anchor_label: "SKU", previous_value: 1, suggested_value: 2, reason: null, status: "OPEN", outcome: null, outcome_value: null, is_legacy: false, addressed_at: null, created_at: new Date() };
    expect(ResponsePurchaseApprovalCorrectionSchema.safeParse(row).success).toBe(false);
    expect(ResponsePurchaseApprovalCorrectionSchema.safeParse({ ...row, field: "ordered_qty" }).success).toBe(true);
    const { is_legacy: _omitted, ...withoutLegacyFlag } = { ...row, field: "ordered_qty" };
    expect(ResponsePurchaseApprovalCorrectionSchema.safeParse(withoutLegacyFlag).success).toBe(false);
    expect(ResponsePurchaseApprovalCorrectionSchema.safeParse({ ...row, field: "ordered_qty", target_id: null }).success).toBe(false);
  });

  test("correction response accepts a legacy row", () => {
    const parsed = ResponsePurchaseApprovalCorrectionSchema.safeParse({
      id: "c1", scope: "PO_HEADER", field: null, anchor_sort_order: null, anchor_label: null,
      previous_value: null, suggested_value: null, reason: "Ubah jumlah menjadi 10", status: "ADDRESSED",
      outcome: null, outcome_value: null, is_legacy: true, addressed_at: null, created_at: new Date(),
    });
    expect(parsed.success).toBe(true);
  });
});

test("approval preview carries supplier payable and third-party totals", () => {
  const base = { version: 2, currency: "IDR", exchange_rate: 1, exchange_rate_history_id: null, fetched_at: null, stale: false,
    subtotal_amount: 100, subtotal_amount_idr: 100, total_amount: 150, total_amount_idr: 150, draft_total_amount_idr: 150 };
  expect(ResponsePurchaseOrderApprovalPreviewSchema.safeParse(base).success).toBe(false);
  expect(ResponsePurchaseOrderApprovalPreviewSchema.parse({ ...base, supplier_payable_amount: 100, supplier_payable_amount_idr: 100, third_party_amount: 50, third_party_amount_idr: 50 }).third_party_amount).toBe(50);
});

describe("wo-single-approval: submit and approve idempotency (BR13, T18 required step)", () => {
  const key = "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f";

  test.each([
    ["submit", RequestPurchaseOrderSubmitSchema],
    ["approve", RequestPurchaseOrderApproveSchema],
  ] as const)("%s requires a UUID idempotency_key", (_name, schema) => {
    expect(schema.parse({ expected_version: 2, idempotency_key: key }).idempotency_key).toBe(key);
    expect(schema.safeParse({ expected_version: 2 }).success).toBe(false);
    expect(schema.safeParse({ expected_version: 2, idempotency_key: "not-a-uuid" }).success).toBe(false);
  });
});

// S4-1 BR21 (ARC decision Q2): an item line has no RM anchor; a PO_ITEM correction names it by the PO line slug.
describe("S4-1: PO_ITEM correction on an item line (BR7, BR21)", () => {
  const body = { expected_version: 2, reason: "Revisi", idempotency_key: "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f" };
  const correct = (corrections: object[]) => RequestPurchaseOrderCorrectionSchema.safeParse({ ...body, corrections });

  test("accepts po_item_slug as the line identity", () => {
    expect(correct([{ scope: "PO_ITEM", po_item_slug: "poi-1", field: "ordered_qty", suggested_value: 3 }]).success).toBe(true);
  });

  test("T33: needs po_item_slug and refuses rm_slug (BR21)", () => {
    const both = correct([{ scope: "PO_ITEM", rm_slug: "rm-1", po_item_slug: "poi-1", field: "ordered_qty", suggested_value: 3 }]);
    const rmOnly = correct([{ scope: "PO_ITEM", rm_slug: "rm-1", field: "ordered_qty", suggested_value: 3 }]);
    const none = correct([{ scope: "PO_ITEM", field: "ordered_qty", suggested_value: 3 }]);
    expect(both.success).toBe(false);
    expect(rmOnly.success).toBe(false);
    expect(none.success).toBe(false);
    expect(none.error?.issues.map((issue) => issue.message)).toContain("Baris PO wajib dipilih");
  });

  test("refuses a second correction of the same line and field, and allows two units of one item", () => {
    const same = correct([
      { scope: "PO_ITEM", po_item_slug: "poi-1", field: "ordered_qty", suggested_value: 3 },
      { scope: "PO_ITEM", po_item_slug: "poi-1", field: "ordered_qty", suggested_value: 4 },
    ]);
    expect(same.success).toBe(false);
    expect(correct([
      { scope: "PO_ITEM", po_item_slug: "poi-1", field: "ordered_qty", suggested_value: 3 },
      { scope: "PO_ITEM", po_item_slug: "poi-2", field: "ordered_qty", suggested_value: 3 },
    ]).success).toBe(true);
  });

  test("the correction response carries the optional anchor_po_item_slug", () => {
    const row = {
      id: "c1", scope: "PO_ITEM", field: "ordered_qty", anchor_sort_order: null, anchor_label: "SHR-10",
      previous_value: 1, suggested_value: 2, reason: null, status: "OPEN", outcome: null, outcome_value: null, is_legacy: false,
      addressed_at: null, created_at: new Date(),
    };
    expect(ResponsePurchaseApprovalCorrectionSchema.parse({ ...row, anchor_po_item_slug: "poi-1" }).anchor_po_item_slug).toBe("poi-1");
    expect(ResponsePurchaseApprovalCorrectionSchema.safeParse({ ...row, anchor_po_item_slug: null }).success).toBe(true);
    expect(ResponsePurchaseApprovalCorrectionSchema.safeParse(row).success).toBe(true);
  });

  test("T33: the correction row carries the item fields without anchor_rm_slug and refuses a broken ratio (AC19)", () => {
    const itemFields = {
      item: { id: "5f0c2a8e-3b1d-4c6a-9e7f-2a1b3c4d5e6f", sku: "SHR-10", name: "Shrink 10", type: "RM" },
      unit: { id: 2, name: "ROLL" },
      item_unit_ratio: { n: "500", d: "1" },
      item_unit: { id: 1, name: "PCS" },
      item_unit_qty: 1_500,
    };
    const row = {
      id: "c1", scope: "PO_ITEM", field: "ordered_qty", anchor_po_item_slug: "poi-1", anchor_sort_order: null, anchor_label: "SHR-10",
      previous_value: 1, suggested_value: 2, reason: null, status: "OPEN", outcome: null, outcome_value: null, is_legacy: false,
      addressed_at: null, created_at: new Date(), ...itemFields,
    };
    expect(ResponsePurchaseApprovalCorrectionSchema.parse(row)).toMatchObject(itemFields);
    expect(ResponsePurchaseApprovalCorrectionSchema.safeParse({ ...row, item_unit_ratio: { n: "500", d: "0" } }).success).toBe(false);
  });

  test("T34: the correction row refuses anchor_rm_slug; the item fields stay optional for rows without a line (N8)", () => {
    const row = {
      id: "c1", scope: "PAYMENT_TERM", field: "due_date", anchor_sort_order: 0, anchor_label: "Termin #1",
      previous_value: null, suggested_value: null, reason: null, status: "OPEN", outcome: null, outcome_value: null, is_legacy: false,
      addressed_at: null, created_at: new Date(),
    };
    expect(ResponsePurchaseApprovalCorrectionSchema.safeParse(row).success).toBe(true);
    expect(ResponsePurchaseApprovalCorrectionSchema.safeParse({ ...row, anchor_rm_slug: null }).success).toBe(false);
  });
});

// PU3 (transaction-control api.md → Approve with document, Approval progress): the text parts of the multipart requests.
describe("PU3: approve and submit form text schemas", () => {
  const KEY = "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f";

  test("the approve form takes string parts: expected_version and idempotency_key (strict)", () => {
    expect(RequestPurchaseOrderApproveFormSchema.parse({ expected_version: "3", idempotency_key: KEY })).toEqual({ expected_version: 3, idempotency_key: KEY });
    expect(RequestPurchaseOrderApproveFormSchema.parse({ expected_version: 3, idempotency_key: KEY }).expected_version).toBe(3);
    for (const bad of [
      { idempotency_key: KEY },
      { expected_version: "3" },
      { expected_version: "0", idempotency_key: KEY },
      { expected_version: "1.5", idempotency_key: KEY },
      { expected_version: "abc", idempotency_key: KEY },
      { expected_version: "3", idempotency_key: "not-a-uuid" },
      // "any other part → 400 (strict)": the file part is read by the controller, never by the text schema.
      { expected_version: "3", idempotency_key: KEY, document: "x" },
      { expected_version: "3", idempotency_key: KEY, expected_exchange_rate_history_id: "h1" },
    ]) expect(RequestPurchaseOrderApproveFormSchema.safeParse(bad).success).toBe(false);
  });

  test("the submit form adds expected_policy_revision; an empty part counts as absent", () => {
    const body = { expected_version: "2", idempotency_key: KEY };
    expect(RequestPurchaseOrderSubmitFormSchema.parse(body)).toEqual({ expected_version: 2, idempotency_key: KEY });
    expect(RequestPurchaseOrderSubmitFormSchema.parse({ ...body, expected_policy_revision: "persisted:4" }).expected_policy_revision).toBe("persisted:4");
    expect(RequestPurchaseOrderSubmitFormSchema.parse({ ...body, expected_policy_revision: "" }).expected_policy_revision).toBeUndefined();
    expect(RequestPurchaseOrderSubmitFormSchema.safeParse({ ...body, expected_policy_revision: "persisted:0" }).success).toBe(false);
    expect(RequestPurchaseOrderSubmitFormSchema.safeParse({ ...body, document: "x" }).success).toBe(false);
    expect(RequestPurchaseOrderSubmitFormSchema.safeParse({ expected_version: "2" }).success).toBe(false);
  });

  test("the old JSON approve and submit schemas stay until T79 (rule 12)", () => {
    expect(RequestPurchaseOrderApproveSchema.safeParse({ expected_version: 3, idempotency_key: KEY }).success).toBe(true);
    expect(RequestPurchaseOrderSubmitSchema.safeParse({ expected_version: 3, idempotency_key: KEY }).success).toBe(true);
  });
});

describe("PU3: approval progress response (BR7)", () => {
  const step = (extra: object) => ({
    key: "SUBMIT", group: null, label: "Diajukan", status: "DONE", actor_name: "Staff", at: "2027-01-05T08:00:00.000Z", detail: null, ...extra,
  });

  test("the enums of the progress", () => {
    expect([...APPROVAL_PROGRESS_STEP_KEY]).toEqual(["PPIC_SIGNATURE", "MANAGER_SC_SIGNATURE", "SUBMIT", "PO_APPROVAL_DOCUMENT", "ORDERED"]);
    expect([...APPROVAL_PROGRESS_STEP_STATUS]).toEqual(["DONE", "WAITING", "PENDING", "SKIPPED"]);
    expect([...APPROVAL_PROGRESS_GROUP]).toEqual(["RECOMMENDATION_APPROVAL"]);
  });

  test("parses the steps in the given order", () => {
    const parsed = ResponsePurchaseOrderApprovalProgressSchema.parse({
      steps: [
        step({ key: "PPIC_SIGNATURE", group: "RECOMMENDATION_APPROVAL", label: "Tanda tangan PPIC", detail: "FFO Januari 2027" }),
        step({ key: "PO_APPROVAL_DOCUMENT", status: "WAITING", actor_name: null, at: null, detail: null }),
        step({ key: "ORDERED", status: "PENDING", actor_name: null, at: null }),
      ],
    });
    expect(parsed.steps.map((row) => row.key)).toEqual(["PPIC_SIGNATURE", "PO_APPROVAL_DOCUMENT", "ORDERED"]);
    expect(parsed.steps[0]?.at).toBeInstanceOf(Date);
    expect(parsed.steps[1]?.at).toBeNull();
  });

  test("refuses an unknown key, status, or group, and a missing label", () => {
    for (const bad of [step({ key: "PAID" }), step({ status: "OPEN" }), step({ group: "OTHER" }), step({ label: undefined }), step({ extra: 1 })]) {
      expect(ResponsePurchaseOrderApprovalProgressSchema.safeParse({ steps: [bad] }).success).toBe(false);
    }
    expect(ResponsePurchaseOrderApprovalProgressSchema.safeParse({}).success).toBe(false);
  });
});

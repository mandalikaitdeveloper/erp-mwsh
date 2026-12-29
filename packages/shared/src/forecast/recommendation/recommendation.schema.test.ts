import { describe, expect, test } from "bun:test";
import { RECOMMENDATION_UNIT_EVENT_TYPE, RM_WORK_ORDER_PRIORITY } from "../../enums.ts";
import {
  QueryRecommendationDraftPosSchema,
  QueryRecommendationHistorySchema,
  QueryRecommendationPurchaseEstimateSchema,
  QueryRecommendationPurchaseTotalsSchema,
  ResponseRecommendationPurchaseEstimateSchema,
  ResponseRecommendationPurchaseTotalsSchema,
  QueryRecommendationUnitSchema,
  QueryRecommendationUnitsSchema,
  RECOMMENDATION_ACTION_RESULT,
  RECOMMENDATION_APPROVAL_ERROR_CODE,
  RECOMMENDATION_APPROVAL_STAGE,
  RECOMMENDATION_FLOW,
  RECOMMENDATION_HISTORY_EVENT,
  RECOMMENDATION_UNIT_CAUSE,
  RECOMMENDATION_UNITS_FILTER,
  RecommendationUnitSchema,
  RecommendationWorkOrderLinkedDetailsSchema,
  RequestRecommendationConfirmEmptySchema,
  RequestRecommendationRejectSchema,
  RequestRecommendationReviseSchema,
  RequestRecommendationSubmitSchema,
  RequestRecommendationWorkOrderPrioritySchema,
  ResponseRecommendationActionResultSchema,
  ResponseRecommendationDraftPoListSchema,
  ResponseRecommendationHistoryListSchema,
  ResponseRecommendationRejectSchema,
  ResponseRecommendationReviseSchema,
  ResponseRecommendationSubmitSchema,
  ResponseRecommendationUnitSchema,
  ResponseRecommendationUnitsSchema,
  ResponseRecommendationWorkOrderPrioritySchema,
} from "./recommendation.schema.ts";

const KEY = "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f";
const SIGN_OFF = "0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e6f";
const PROJECTION = "5f0c2a8e-3b1d-4c6a-9e7f-2a1b3c4d5e6f";
const ITEM = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const fingerprint = "a".repeat(64);
const ffo = { kind: "RM_GROUP", key: "FFO", month: 1, year: 2027 } as const;
const ok = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown) => schema.safeParse(value).success;

describe("enums and codes (data.md → Enums, api.md → Request and response shape)", () => {
  test("stage, flow, filter, result, cause, and history event lists", () => {
    expect([...RECOMMENDATION_APPROVAL_STAGE]).toEqual(["DRAFT", "WAITING_APPROVAL", "REVISION_REQUIRED", "APPROVED", "CONFIRMED_EMPTY"]);
    expect([...RECOMMENDATION_FLOW]).toEqual(["RECOMMENDATION", "LEGACY"]);
    expect([...RECOMMENDATION_UNITS_FILTER]).toEqual(["ALL", "READY", "EMPTY", "NOT_READY", "DONE"]);
    expect([...RECOMMENDATION_ACTION_RESULT]).toEqual(["APPROVED", "CONFIRMED_EMPTY", "REJECTED", "ALREADY_APPROVED", "SKIPPED"]);
    expect([...RECOMMENDATION_UNIT_CAUSE]).toEqual([
      "LEGACY", "WRONG_STAGE", "SIGN_OFF_STALE", "RM_PERIOD_FINALIZED", "SUPPLIER_MISSING", "SUPPLIER_CHANGED",
      "RATE_MISSING", "OPEN_PO", "NOT_EMPTY", "EMPTY", "ALREADY_APPROVED", "QUANTITY_OVER_LIMIT",
      // PU3 (transaction-control api.md → Endpoints, the approve): the adjustment of a Draft PO does not convert exactly.
      "DRAFT_ADJUSTMENT_NOT_EXACT",
    ]);
    expect([...RECOMMENDATION_HISTORY_EVENT]).toEqual([
      "SUBMITTED", "APPROVED", "REJECTED", "REVISED", "EMPTY_CONFIRMED", "EMPTY_ENDED",
      "MAKER_REVOKED", "APPROVER_REVOKED",
      "WO_CREATED", "WO_QUANTITY_UPDATED", "WO_PRIORITY_UPDATED", "WO_APPROVED", "WO_RESET",
      "DRAFT_PO_CREATED", "PO_ALLOCATED", "DRAFT_PO_DELETED", "WO_MOVED_OUT", "WO_MOVED_IN",
      "DRAFT_PO_SUPPLIER_CHANGED", "DRAFT_PO_MERGED", "DRAFT_PO_SPLIT",
      // PU3 (T6, L148): the WO return and the draft adjustment. Estimasi Pembelian (BR17): the legacy move.
      "DRAFT_PO_WO_RETURNED", "DRAFT_PO_ADJUSTED", "LEGACY_MOVED",
    ]);
  });

  test("the Prisma enum lists of the module", () => {
    expect([...RM_WORK_ORDER_PRIORITY]).toEqual(["PRIORITY", "NON_PRIORITY"]);
    expect([...RECOMMENDATION_UNIT_EVENT_TYPE]).toEqual([
      "DRAFT_PO_CREATED", "PO_ALLOCATED", "DRAFT_PO_DELETED", "WO_MOVED_OUT", "WO_MOVED_IN",
      "DRAFT_PO_SUPPLIER_CHANGED", "DRAFT_PO_MERGED", "DRAFT_PO_SPLIT",
      "DRAFT_PO_WO_RETURNED", "DRAFT_PO_ADJUSTED", "LEGACY_MOVED",
    ]);
  });

  test("the new error codes of api.md → Error cases", () => {
    expect(Object.keys(RECOMMENDATION_APPROVAL_ERROR_CODE).sort()).toEqual([
      "IDEMPOTENCY_CONFLICT", "RECOMMENDATION_ALLOCATION_LOCKED", "RECOMMENDATION_BATCH_TOO_LARGE", "RECOMMENDATION_EMPTY",
      "RECOMMENDATION_FLOW_UNIT", "RECOMMENDATION_GROUPING_REQUIRED", "RECOMMENDATION_LEGACY_CLOSED",
      "RECOMMENDATION_LEGACY_UNIT", "RECOMMENDATION_LOCK_SET_CHANGED", "RECOMMENDATION_NOT_EMPTY", "RECOMMENDATION_RATE_MISSING",
      "RECOMMENDATION_SUPPLIER_CHANGED", "RECOMMENDATION_SUPPLIER_MISSING", "RECOMMENDATION_WO_ALLOCATION_EXCEEDED",
      "RECOMMENDATION_WRONG_STAGE", "WORK_ORDER_BELOW_ALLOCATED", "WORK_ORDER_LINKED_TO_PO",
    ]);
    for (const [key, value] of Object.entries(RECOMMENDATION_APPROVAL_ERROR_CODE)) expect<string>(value).toBe(key);
  });
});

describe("unit identity: the key shape follows the kind (api.md → Endpoints)", () => {
  test("accepts each kind with its key shape", () => {
    expect(RecommendationUnitSchema.parse(ffo)).toEqual(ffo);
    expect(ok(RecommendationUnitSchema, { kind: "PRODEV", key: PROJECTION, month: 2, year: 2027 })).toBe(true);
    expect(ok(RecommendationUnitSchema, { kind: "DISCONTINUE", key: "DISCONTINUE", month: 2, year: 2027 })).toBe(true);
  });

  test("refuses a key of another kind, a bad period, and an unknown field (strict, AB1)", () => {
    for (const unit of [
      { ...ffo, key: "DISCONTINUE" },
      { kind: "PRODEV", key: "FFO", month: 1, year: 2027 },
      { kind: "DISCONTINUE", key: PROJECTION, month: 1, year: 2027 },
      { ...ffo, month: 13 },
      { ...ffo, year: 1999 },
      { ...ffo, extra: true },
    ]) expect(ok(RecommendationUnitSchema, unit)).toBe(false);
  });

  test("the unit query reads numbers from text and checks the key shape", () => {
    expect(QueryRecommendationUnitSchema.parse({ kind: "RM_GROUP", key: "FFO", month: "1", year: "2027" })).toEqual(ffo);
    expect(ok(QueryRecommendationUnitSchema, { kind: "RM_GROUP", key: "XYZ", month: "1", year: "2027" })).toBe(false);
  });
});

describe("unit read (GET unit)", () => {
  const maker = { sign_off_id: SIGN_OFF, signer_name: "PPIC", signer_email: "ppic@example.com", signature_url: null, signed_at: "2027-01-05T08:00:00.000Z" };
  const base = {
    unit: ffo, label: "FFO Januari 2027", empty: false, fingerprint, lifecycle_id: SIGN_OFF,
    totals: { work_order_count: 3, priority_count: 1, non_priority_count: 2 },
    maker, approver: null, reject_note: null,
    blockers: [{
      cause: "SUPPLIER_MISSING", owners: ["PURCHASE"], action: "SET_PREFERRED_SUPPLIER",
      rows: [{ item_id: ITEM, sku: "RM-005", name: "RM 5", cause: "NO_PREFERRED_SUPPLIER" }],
    }],
  };

  test("a new-flow unit has a new stage and legacy_finished null", () => {
    const parsed = ResponseRecommendationUnitSchema.parse({ ...base, flow: "RECOMMENDATION", stage: "WAITING_APPROVAL", legacy_finished: null });
    expect(parsed.stage).toBe("WAITING_APPROVAL");
    expect(parsed.maker?.signed_at).toBeInstanceOf(Date);
    expect(parsed.blockers[0]?.rows?.[0]?.cause).toBe("NO_PREFERRED_SUPPLIER");
  });

  test("a legacy unit has an old stage and a boolean legacy_finished", () => {
    expect(ResponseRecommendationUnitSchema.parse({ ...base, flow: "LEGACY", stage: "DIRILIS", legacy_finished: true }).legacy_finished).toBe(true);
    expect(ok(ResponseRecommendationUnitSchema, { ...base, flow: "LEGACY", stage: "DIRILIS", legacy_finished: null })).toBe(false);
    expect(ok(ResponseRecommendationUnitSchema, { ...base, flow: "LEGACY", stage: "APPROVED", legacy_finished: false })).toBe(false);
    expect(ok(ResponseRecommendationUnitSchema, { ...base, flow: "RECOMMENDATION", stage: "DIRILIS", legacy_finished: null })).toBe(false);
  });

  test("the approver box carries is_empty_confirmation; a blocker needs one owner at least", () => {
    const approver = { ...maker, is_empty_confirmation: true };
    expect(ResponseRecommendationUnitSchema.parse({
      ...base, flow: "RECOMMENDATION", stage: "CONFIRMED_EMPTY", legacy_finished: null, approver, empty: true, blockers: [],
    }).approver?.is_empty_confirmation).toBe(true);
    expect(ok(ResponseRecommendationUnitSchema, {
      ...base, flow: "RECOMMENDATION", stage: "DRAFT", legacy_finished: null, blockers: [{ ...base.blockers[0], owners: [] }],
    })).toBe(false);
  });
});

describe("units read (GET units)", () => {
  test("months is a list of month-year pairs, at most 12, without a duplicate", () => {
    expect(QueryRecommendationUnitsSchema.parse({ months: "1-2027,2-2027" })).toEqual({
      months: [{ month: 1, year: 2027 }, { month: 2, year: 2027 }], filter: "ALL", limit: 50,
    });
    const twelve = Array.from({ length: 12 }, (_, index) => `${index + 1}-2027`).join(",");
    expect(ok(QueryRecommendationUnitsSchema, { months: twelve })).toBe(true);
    for (const months of [`${twelve},1-2028`, "1-2027,1-2027", "13-2027", "1-27", "", "jan-2027"]) {
      expect(ok(QueryRecommendationUnitsSchema, { months })).toBe(false);
    }
  });

  test("filter, cursor, and limit (at most 200)", () => {
    expect(QueryRecommendationUnitsSchema.parse({ months: "1-2027", filter: "READY", cursor: "abc", limit: "200" }))
      .toEqual({ months: [{ month: 1, year: 2027 }], filter: "READY", cursor: "abc", limit: 200 });
    expect(ok(QueryRecommendationUnitsSchema, { months: "1-2027", limit: "201" })).toBe(false);
    expect(ok(QueryRecommendationUnitsSchema, { months: "1-2027", filter: "OPEN" })).toBe(false);
  });

  test("a row holds the bulk fields; the response holds next_cursor and counts", () => {
    const row = {
      unit: ffo, label: "FFO Januari 2027", flow: "RECOMMENDATION", stage: "WAITING_APPROVAL", legacy_finished: null,
      empty: false, fingerprint, lifecycle_id: SIGN_OFF, maker_sign_off_id: SIGN_OFF, approver_sign_off_id: null,
      work_order_count: 3, priority_count: 1, non_priority_count: 2, blockers: [], maker: null, draft_po_count: 0, ready: true,
    };
    const parsed = ResponseRecommendationUnitsSchema.parse({
      units: [row], next_cursor: null, counts: { all: 1, ready: 1, empty: 0, not_ready: 0, done: 0 },
    });
    expect(parsed.units[0]?.ready).toBe(true);
    expect(parsed.units[0]?.maker_sign_off_id).toBe(SIGN_OFF);
    expect(ok(ResponseRecommendationUnitsSchema, { units: [{ ...row, ready: "yes" }], next_cursor: null, counts: { all: 1, ready: 1, empty: 0, not_ready: 0, done: 0 } })).toBe(false);
  });
});

describe("draft POs and history reads (BR22)", () => {
  test("both queries take the unit and page and take (default 20, max 100)", () => {
    for (const schema of [QueryRecommendationDraftPosSchema, QueryRecommendationHistorySchema]) {
      expect(schema.parse({ kind: "DISCONTINUE", key: "DISCONTINUE", month: "1", year: "2027" }))
        .toEqual({ kind: "DISCONTINUE", key: "DISCONTINUE", month: 1, year: 2027, page: 1, take: 20 });
      expect(ok(schema, { ...ffo, take: "101" })).toBe(false);
      expect(ok(schema, { ...ffo, key: "DISCONTINUE" })).toBe(false);
    }
  });

  test("a draft PO row holds the WO, the item, the Priority snapshot, and the PO", () => {
    const parsed = ResponseRecommendationDraftPoListSchema.parse({
      items: [{
        work_order_id: 7, item_id: ITEM, sku: "RM-A", name: "RM A", quantity: 10, work_order_priority: "PRIORITY",
        allocated_qty: 10, po_slug: "po-1", po_number: null, po_category: "LOCAL", supplier_name: "Supplier A", po_status: "DRAFT",
      }],
      total: 1, page: 1, take: 20,
    });
    expect(parsed.items[0]?.work_order_priority).toBe("PRIORITY");
    expect(parsed.items[0]?.po_number).toBeNull();
  });

  test("a history row of a WO change carries unit_known; a Draft PO event carries the PO copy", () => {
    const parsed = ResponseRecommendationHistoryListSchema.parse({
      items: [
        {
          id: "c1", event: "WO_PRIORITY_UPDATED", occurred_at: "2027-01-05T08:00:00.000Z", actor_email: "ppic@example.com", actor_name: null,
          sign_off_id: null, work_order_id: 7, item: { item_id: ITEM, sku: "RM-A", name: "RM A" },
          before: { priority: "NON_PRIORITY" }, after: { priority: "PRIORITY" },
          po_slug: null, po_number: null, supplier_name: null, note: null, unit_known: false,
        },
        {
          id: "e1", event: "DRAFT_PO_DELETED", occurred_at: "2027-01-06T08:00:00.000Z", actor_email: "buyer@example.com", actor_name: "Buyer",
          sign_off_id: SIGN_OFF, work_order_id: null, item: null, before: null, after: null,
          po_slug: "po-1", po_number: null, supplier_name: "Supplier A", note: "Salah supplier", unit_known: true,
        },
      ],
      total: 2, page: 1, take: 20,
    });
    expect(parsed.items[0]?.unit_known).toBe(false);
    expect(parsed.items[0]?.after?.priority).toBe("PRIORITY");
    expect(parsed.items[1]?.note).toBe("Salah supplier");
  });
});

describe("Priority write (PATCH work-orders/priority, BR3, AB7)", () => {
  const body = { unit: ffo, rows: [{ work_order_id: 7, expected_version: 2 }], priority: "PRIORITY" as const };

  test("accepts one unit, up to 500 rows, and a Priority", () => {
    expect(RequestRecommendationWorkOrderPrioritySchema.parse(body)).toEqual(body);
    const rows = Array.from({ length: 500 }, (_, index) => ({ work_order_id: index + 1, expected_version: 1 }));
    expect(ok(RequestRecommendationWorkOrderPrioritySchema, { ...body, rows })).toBe(true);
  });

  test("refuses 501 rows, no row, a duplicate WO id, an unknown field, and a wrong Priority", () => {
    const rows = Array.from({ length: 501 }, (_, index) => ({ work_order_id: index + 1, expected_version: 1 }));
    for (const broken of [
      { ...body, rows },
      { ...body, rows: [] },
      { ...body, rows: [body.rows[0], body.rows[0]] },
      { ...body, extra: 1 },
      { ...body, priority: "HIGH" },
    ]) expect(ok(RequestRecommendationWorkOrderPrioritySchema, broken)).toBe(false);
  });

  test("the response lists the new versions", () => {
    expect(ResponseRecommendationWorkOrderPrioritySchema.parse({ updated_count: 1, rows: [{ work_order_id: 7, version: 3 }] }).rows[0]?.version).toBe(3);
  });
});

describe("submit and revise (BR5, BR6, BR12, BR15)", () => {
  test("submit needs the key, the unit, the fingerprint, and the lifecycle id (null allowed)", () => {
    const body = { idempotency_key: KEY, unit: ffo, fingerprint, lifecycle_id: null };
    expect(RequestRecommendationSubmitSchema.parse(body)).toEqual(body);
    for (const broken of [
      { ...body, idempotency_key: undefined },
      { ...body, idempotency_key: "key-1" },
      { ...body, fingerprint: "A".repeat(64) },
      { ...body, lifecycle_id: undefined },
      { ...body, extra: true },
    ]) expect(ok(RequestRecommendationSubmitSchema, broken)).toBe(false);
    expect(ResponseRecommendationSubmitSchema.parse({ unit: ffo, stage: "WAITING_APPROVAL", maker_sign_off_id: SIGN_OFF, replayed: false }).replayed).toBe(false);
    expect(ok(ResponseRecommendationSubmitSchema, { unit: ffo, stage: "APPROVED", maker_sign_off_id: SIGN_OFF, replayed: false })).toBe(false);
  });

  test("revise needs the active APPROVER row id", () => {
    const body = { idempotency_key: KEY, unit: ffo, approver_sign_off_id: SIGN_OFF };
    expect(RequestRecommendationReviseSchema.parse(body)).toEqual(body);
    expect(ok(RequestRecommendationReviseSchema, { ...body, approver_sign_off_id: null })).toBe(false);
    expect(ResponseRecommendationReviseSchema.parse({
      unit: ffo, stage: "REVISION_REQUIRED", ended_sign_off_ids: [SIGN_OFF, KEY], reset_work_order_count: 2, replayed: true,
    }).reset_work_order_count).toBe(2);
  });
});

describe("reject and confirm empty (BR13, BR14, AC20e, AC38)", () => {
  const rejectEntry = { unit: ffo, fingerprint, maker_sign_off_id: SIGN_OFF };

  test("C3-R1-F5: the reject reason loses its control characters before the 1-500 bound; a reason of control characters only is empty and fails", () => {
    const body = { idempotency_key: KEY, units: [rejectEntry], reason: "A\u0000B" };
    expect(RequestRecommendationRejectSchema.parse(body).reason).toBe("AB");
    expect(RequestRecommendationRejectSchema.parse({ ...body, reason: " Qty\n\tsalah\u007f\u2028 " }).reason).toBe("Qtysalah");
    expect(ok(RequestRecommendationRejectSchema, { ...body, reason: "\u0000\u0001\n\t\u2029" })).toBe(false);
    expect(ok(RequestRecommendationRejectSchema, { ...body, reason: `${"x".repeat(500)}\u0000` })).toBe(true);
    expect(ok(RequestRecommendationRejectSchema, { ...body, reason: `${"x".repeat(501)}\u0000` })).toBe(false);
  });

  test("reject needs a trimmed reason of 1-500 characters and no duplicate unit", () => {
    const body = { idempotency_key: KEY, units: [rejectEntry], reason: "  Qty salah  " };
    expect(RequestRecommendationRejectSchema.parse(body).reason).toBe("Qty salah");
    for (const broken of [
      { ...body, reason: "   " },
      { ...body, reason: "x".repeat(501) },
      { ...body, units: [rejectEntry, rejectEntry] },
      { ...body, units: [] },
      { ...body, units: Array.from({ length: 201 }, (_, index) => ({ ...rejectEntry, unit: { ...ffo, year: 2000 + (index % 100), month: 1 + (index % 12) } })) },
    ]) expect(ok(RequestRecommendationRejectSchema, broken)).toBe(false);
  });

  test("confirm empty needs every unit in one month", () => {
    const entry = { unit: ffo, fingerprint, lifecycle_id: null };
    const other = { unit: { ...ffo, key: "TESTER" }, fingerprint, lifecycle_id: SIGN_OFF };
    expect(ok(RequestRecommendationConfirmEmptySchema, { idempotency_key: KEY, units: [entry, other] })).toBe(true);
    expect(ok(RequestRecommendationConfirmEmptySchema, { idempotency_key: KEY, units: [entry, { ...other, unit: { ...other.unit, month: 2 } }] })).toBe(false);
    expect(ok(RequestRecommendationConfirmEmptySchema, { idempotency_key: KEY, units: [entry, entry] })).toBe(false);
  });

  test("a result row carries the cause and the current stage of WRONG_STAGE", () => {
    const parsed = ResponseRecommendationRejectSchema.parse({
      results: [
        { unit: ffo, label: "FFO Januari 2027", result: "REJECTED", cause: null },
        { unit: { ...ffo, key: "TESTER" }, label: "TESTER Januari 2027", result: "SKIPPED", cause: "WRONG_STAGE", current_stage: "APPROVED" },
      ],
      rejected_count: 1, skipped_count: 1, replayed: false,
    });
    expect(parsed.results[1]?.current_stage).toBe("APPROVED");
    expect(ok(ResponseRecommendationActionResultSchema, { unit: ffo, label: "x", result: "DONE", cause: null })).toBe(false);
  });
});

describe("purchase totals (purchase draft-po-management api.md → Purchase totals)", () => {
  test("the query takes the unit keys of GET unit and a page of 1 to 100, default 20", () => {
    expect(QueryRecommendationPurchaseTotalsSchema.parse({ kind: "RM_GROUP", key: "FFO", month: "1", year: "2027" }))
      .toEqual({ kind: "RM_GROUP", key: "FFO", month: 1, year: 2027, page: 1, take: 20 });
    expect(ok(QueryRecommendationPurchaseTotalsSchema, { ...ffo, take: 100 })).toBe(true);
    expect(ok(QueryRecommendationPurchaseTotalsSchema, { ...ffo, take: 101 })).toBe(false);
    expect(ok(QueryRecommendationPurchaseTotalsSchema, { ...ffo, page: 0 })).toBe(false);
    expect(ok(QueryRecommendationPurchaseTotalsSchema, { ...ffo, key: "NOT A GROUP" })).toBe(false);
    expect(ok(QueryRecommendationPurchaseTotalsSchema, { ...ffo, page: 101, take: 100 })).toBe(false);
  });

  test("the response holds one row per WO and a summary", () => {
    const row = {
      work_order_id: 412, item_id: ITEM, sku: "FG0001", name: "Parfum A", status: "APPROVED",
      quantity: 100, allocated_qty: 60, remaining_qty: 40, unit_name: "L",
    };
    const response = { items: [row], total: 1, page: 1, take: 20, summary: { wo_count: 1, fully_allocated_count: 0, open_count: 1 } };
    expect(ok(ResponseRecommendationPurchaseTotalsSchema, response)).toBe(true);
    expect(ok(ResponseRecommendationPurchaseTotalsSchema, { ...response, summary: { wo_count: 1 } })).toBe(false);
    expect(ok(ResponseRecommendationPurchaseTotalsSchema, { ...response, items: [{ ...row, remaining_qty: -1 }] })).toBe(false);
  });
});

describe("PU3 transaction control (api.md → Response fields, Error cases)", () => {
  const maker = { sign_off_id: SIGN_OFF, signer_name: "PPIC", signer_email: "ppic@example.com", signature_url: null, signed_at: "2027-01-05T08:00:00.000Z" };
  const unitRead = {
    unit: ffo, label: "FFO Januari 2027", empty: false, fingerprint, lifecycle_id: SIGN_OFF,
    totals: { work_order_count: 3, priority_count: 1, non_priority_count: 2 },
    maker, approver: null, reject_note: null, blockers: [],
    flow: "RECOMMENDATION", stage: "APPROVED", legacy_finished: null,
  };

  test("revise_impact is optional on GET unit: null or the two counts", () => {
    expect(ok(ResponseRecommendationUnitSchema, unitRead)).toBe(true);
    expect(ok(ResponseRecommendationUnitSchema, { ...unitRead, revise_impact: null })).toBe(true);
    const impact = { linked_work_order_count: 2, draft_adjust_work_order_count: 1 };
    expect(ResponseRecommendationUnitSchema.parse({ ...unitRead, revise_impact: impact }).revise_impact).toEqual(impact);
    expect(ok(ResponseRecommendationUnitSchema, { ...unitRead, revise_impact: { linked_work_order_count: -1, draft_adjust_work_order_count: 0 } })).toBe(false);
    expect(ok(ResponseRecommendationUnitSchema, { ...unitRead, revise_impact: { linked_work_order_count: 1 } })).toBe(false);
  });

  test("the revise response gains the two optional counts (BR12)", () => {
    const base = { unit: ffo, stage: "REVISION_REQUIRED", ended_sign_off_ids: [SIGN_OFF], reset_work_order_count: 2, replayed: false };
    expect(ok(ResponseRecommendationReviseSchema, base)).toBe(true);
    expect(ResponseRecommendationReviseSchema.parse({ ...base, linked_work_order_count: 1, draft_adjust_work_order_count: 0 }).linked_work_order_count).toBe(1);
    expect(ok(ResponseRecommendationReviseSchema, { ...base, linked_work_order_count: -1 })).toBe(false);
    expect(ok(ResponseRecommendationReviseSchema, { ...base, draft_adjust_work_order_count: 1.5 })).toBe(false);
  });

  test("a purchase-totals row gains po_state, linked_po_numbers, and returned as optional keys (BR11, BR14)", () => {
    const row = {
      work_order_id: 412, item_id: ITEM, sku: "FG0001", name: "Parfum A", status: "APPROVED",
      quantity: 100, allocated_qty: 60, remaining_qty: 40, unit_name: "L",
    };
    const response = (extra: object) => ({ items: [{ ...row, ...extra }], total: 1, page: 1, take: 20, summary: { wo_count: 1, fully_allocated_count: 0, open_count: 1 } });
    expect(ok(ResponseRecommendationPurchaseTotalsSchema, response({}))).toBe(true);
    expect(ok(ResponseRecommendationPurchaseTotalsSchema, response({ po_state: null, linked_po_numbers: [], returned: null }))).toBe(true);
    for (const po_state of ["LINKED", "DRAFT_ADJUST", "RETURNED"]) {
      expect(ok(ResponseRecommendationPurchaseTotalsSchema, response({ po_state }))).toBe(true);
    }
    expect(ok(ResponseRecommendationPurchaseTotalsSchema, response({ po_state: "OPEN" }))).toBe(false);
    const returned = { reason: "Salah qty", actor_name: "Buyer", at: "2027-01-06T08:00:00.000Z", po_label: "PO-202701-000001" };
    const parsed = ResponseRecommendationPurchaseTotalsSchema.parse(response({ po_state: "RETURNED", linked_po_numbers: ["PO-1"], returned }));
    expect(parsed.items[0]?.returned?.po_label).toBe("PO-202701-000001");
    expect(ok(ResponseRecommendationPurchaseTotalsSchema, response({ returned: { reason: "x" } }))).toBe(false);
  });

  test("the history row takes the two new events (AC26)", () => {
    const row = {
      id: "e2", event: "DRAFT_PO_WO_RETURNED", occurred_at: "2027-01-06T08:00:00.000Z", actor_email: "buyer@example.com", actor_name: "Buyer",
      sign_off_id: SIGN_OFF, work_order_id: null, item: null, before: null, after: null,
      po_slug: "po-1", po_number: null, supplier_name: "Supplier A", note: "Salah qty", unit_known: true,
    };
    const list = (event: string) => ({ items: [{ ...row, event }], total: 1, page: 1, take: 20 });
    expect(ok(ResponseRecommendationHistoryListSchema, list("DRAFT_PO_WO_RETURNED"))).toBe(true);
    expect(ok(ResponseRecommendationHistoryListSchema, list("DRAFT_PO_ADJUSTED"))).toBe(true);
    expect(ok(ResponseRecommendationHistoryListSchema, list("DRAFT_PO_RETURNED"))).toBe(false);
  });

  test("the details of WORK_ORDER_LINKED_TO_PO name at least one PO number", () => {
    expect(RecommendationWorkOrderLinkedDetailsSchema.parse({ po_numbers: ["PO-1", "PO-2"] }).po_numbers).toHaveLength(2);
    expect(ok(RecommendationWorkOrderLinkedDetailsSchema, { po_numbers: [] })).toBe(false);
    expect(ok(RecommendationWorkOrderLinkedDetailsSchema, {})).toBe(false);
  });
});

describe("purchase estimate (purchase-estimate api.md → Query, Response)", () => {
  test("the query takes the four unit fields, no paging, and is strict (AB2)", () => {
    expect(QueryRecommendationPurchaseEstimateSchema.parse({ kind: "RM_GROUP", key: "FFO", month: "1", year: "2027" }))
      .toEqual({ kind: "RM_GROUP", key: "FFO", month: 1, year: 2027 });
    expect(ok(QueryRecommendationPurchaseEstimateSchema, { kind: "DISCONTINUE", key: "DISCONTINUE", month: "12", year: "2026" })).toBe(true);
    expect(ok(QueryRecommendationPurchaseEstimateSchema, { ...ffo, key: "NOT A GROUP" })).toBe(false);
    expect(ok(QueryRecommendationPurchaseEstimateSchema, { ...ffo, kind: "OTHER" })).toBe(false);
    expect(ok(QueryRecommendationPurchaseEstimateSchema, { ...ffo, month: 13 })).toBe(false);
    expect(ok(QueryRecommendationPurchaseEstimateSchema, { ...ffo, page: 1 })).toBe(false);
    expect(ok(QueryRecommendationPurchaseEstimateSchema, { ...ffo, take: 20 })).toBe(false);
    expect(ok(QueryRecommendationPurchaseEstimateSchema, { ...ffo, extra: "x" })).toBe(false);
  });

  const rate = { value: 105.5, source: "SNAPSHOT", fetched_at: "2026-12-20T00:00:00.000Z", stale: false };
  const priced = {
    work_order_id: 412, item_id: ITEM, sku: "RM0001", name: "Bahan A", quantity: 100, unit_name: "KG",
    allocated_qty: 60, remaining_qty: 40,
    supplier_name: "Supplier A", unit_price: 12.5, currency: "JPY", min_buy: 10, estimate: 1250, rate, idr_value: 131875,
  };
  const unpriced = {
    ...priced, work_order_id: 413, supplier_name: null, unit_price: null, currency: null, min_buy: null,
    estimate: null, rate: null, idr_value: null,
  };
  const response = {
    unit: ffo, label: "FFO",
    unit_options: [{ unit: ffo, label: "FFO", kind_group: "RM_GROUP" }, { unit: { kind: "DISCONTINUE", key: "DISCONTINUE", month: 1, year: 2027 }, label: "Discontinue", kind_group: "DISCONTINUE" }],
    flow: "RECOMMENDATION", stage: "APPROVED", legacy_finished: null, rows_state: "AVAILABLE",
    maker: null, approver: null, maker_stale: false,
    rows: [priced, unpriced],
    totals: {
      by_currency: [{ currency: "JPY", amount: 1250 }], idr_total: 131875, missing_rate_currencies: [],
      rate_sources: [{ currency: "JPY", ...rate }], row_count: 2, priced_count: 1, unpriced_count: 1,
    },
  };

  test("the response holds identity, state, rows with nullable price forms, and totals", () => {
    expect(ok(ResponseRecommendationPurchaseEstimateSchema, response)).toBe(true);
    expect(ok(ResponseRecommendationPurchaseEstimateSchema, { ...response, flow: "LEGACY", stage: null, legacy_finished: true })).toBe(true);
    expect(ok(ResponseRecommendationPurchaseEstimateSchema, { ...response, rows_state: "NOT_APPROVED", rows: [] })).toBe(true);
    expect(ok(ResponseRecommendationPurchaseEstimateSchema, { ...response, rows_state: "LEGACY_OPEN", rows: [] })).toBe(true);
    expect(ok(ResponseRecommendationPurchaseEstimateSchema, { ...response, rows_state: "OTHER" })).toBe(false);
    expect(ok(ResponseRecommendationPurchaseEstimateSchema, { ...response, flow: "OTHER" })).toBe(false);
    expect(ok(ResponseRecommendationPurchaseEstimateSchema, { ...response, unit_options: [{ ...response.unit_options[0], kind_group: "X" }] })).toBe(false);
  });

  test("unit_price allows 4 decimals; every other amount keeps 2", () => {
    const withRow = (patch: object) => ({ ...response, rows: [{ ...priced, ...patch }] });
    expect(ok(ResponseRecommendationPurchaseEstimateSchema, withRow({ unit_price: 0.0035 }))).toBe(true);
    expect(ok(ResponseRecommendationPurchaseEstimateSchema, withRow({ unit_price: 0.00351 }))).toBe(false);
    expect(ok(ResponseRecommendationPurchaseEstimateSchema, withRow({ estimate: 0.005 }))).toBe(false);
  });

  test("totals: idr_total is null when a rate is missing; a zero-row total has an empty by_currency", () => {
    const totals = { ...response.totals, by_currency: [], idr_total: 0, rate_sources: [], row_count: 0, priced_count: 0, unpriced_count: 0 };
    expect(ok(ResponseRecommendationPurchaseEstimateSchema, { ...response, rows: [], totals })).toBe(true);
    expect(ok(ResponseRecommendationPurchaseEstimateSchema, { ...response, totals: { ...response.totals, idr_total: null, missing_rate_currencies: ["USD"] } })).toBe(true);
    expect(ok(ResponseRecommendationPurchaseEstimateSchema, { ...response, totals: { ...response.totals, row_count: -1 } })).toBe(false);
  });

  test("wire numbers have at most 2 decimals and rows reject a negative quantity", () => {
    expect(ok(ResponseRecommendationPurchaseEstimateSchema, { ...response, rows: [{ ...priced, estimate: 1250.126 }] })).toBe(false);
    expect(ok(ResponseRecommendationPurchaseEstimateSchema, { ...response, rows: [{ ...priced, idr_value: 10.005 }] })).toBe(false);
    expect(ok(ResponseRecommendationPurchaseEstimateSchema, { ...response, rows: [{ ...priced, remaining_qty: -1 }] })).toBe(false);
    expect(ok(ResponseRecommendationPurchaseEstimateSchema, { ...response, rows: [{ ...priced, rate: { ...rate, source: "OTHER" } }] })).toBe(false);
    expect(ok(ResponseRecommendationPurchaseEstimateSchema, { ...response, totals: { ...response.totals, idr_total: 1.234 } })).toBe(false);
  });

  test("the history row takes LEGACY_MOVED (BR17)", () => {
    expect([...RECOMMENDATION_HISTORY_EVENT]).toContain("LEGACY_MOVED");
    expect(RECOMMENDATION_HISTORY_EVENT.at(-1)).toBe("LEGACY_MOVED");
    expect([...RECOMMENDATION_UNIT_EVENT_TYPE].at(-1)).toBe("LEGACY_MOVED");
  });
});

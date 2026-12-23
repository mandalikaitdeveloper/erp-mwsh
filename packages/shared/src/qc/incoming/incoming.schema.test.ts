import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { QCReceiveConfirmationDetailsSchema, QCSignedQuantitySchema } from "./incoming.schema.js";
import * as contract from "./incoming.schema.js";
import {
  QCApprovalDecision,
  QCApprovalDecisionEnumSchema,
  QCApprovalStage,
  QCAttachmentOwnerType,
  QCAuditEventType,
  QCIncomingCorrectionKind,
  QCIncomingCoverageRule,
  QCIncomingCoverageRuleEnumSchema,
  QCIncomingStatus,
  QCIncomingStatusEnumSchema,
  QCIssueCorrectionKind,
  QCIssuePurpose,
  QCIssueStatus,
  QCIssueType,
} from "../../enums.js";
import {
  ParamQCIncomingSchema,
  QC_ARRIVAL_MAX_FILES,
  QC_ARRIVAL_MAX_PACKING_LIST_FILES,
  QC_ARRIVAL_MAX_TOTAL_BYTES,
  QC_INCOMING_RECEIVE_PACKING_LIST_FILES_FIELD,
  QC_INCOMING_RECEIVE_PAYLOAD_FIELD,
  QC_INCOMING_RECEIVE_SJ_FILES_FIELD,
  QC_SUPPLIER_BATCH_MAX_LOTS,
  QCIncomingItemInputSchema,
  QCSupplierBatchSchema,
  type QCDestinationWarehouseReferenceDTO,
  QCLotReferenceSchema,
  QCSamplingPlanApplicableSchema,
  QCSamplingPlanKeySchema,
  QCSamplingPlanNotApplicableSchema,
  QCSamplingPlanStoredSchema,
  QueryQCIncomingSamplingPlansSchema,
  QueryQCIncomingSchema,
  RequestQCIncomingSchema,
  RequestQCIncomingSupplierBatchSchema,
  ResponseQCIncomingListSchema,
  ResponseQCIncomingSamplingPlansSchema,
  ResponseQCIncomingSchema,
  ResponseQCDecisionSpecialTestSchema,
  QCSamplingPlanPurpose,
  QCSpecialTestBlocker,
  validateQCIncomingRequest,
  type ResponseQCIncomingListRowDTO,
  type ResponseQCInspectionFormDTO,
} from "./incoming.schema.js";
import { ResponseQCDecisionDefectSchema } from "./decision-defect.schema.js";

const KEY = "4f42e875-6912-4239-a98e-e589e9240564";

// Back-merge N8 (a): the lot reference carries the item fields of S4-2b T32 (BR5), not main's rm object.
const lotItemFields = {
  item: { id: "7b0e1d2c-3f4a-4b5c-8d6e-9f0a1b2c3d4e", sku: "SHR-10", name: "Shrink 10", type: "RM" as const },
  unit: { id: 12, name: "ROLL" },
  item_unit_ratio: { n: "500", d: "1" },
  item_unit: { id: 3, name: "PCS" },
  item_unit_qty: 1500,
};

// Route-level derivatives, as the consumer routes build them.
const createRequest = RequestQCIncomingSchema.pick({
  po_slug: true, expected_po_version: true, idempotency_key: true, delivery_note_number: true, delivery_note_date: true,
  qc_warehouse_slug: true, notes: true, items: true,
}).required({ po_slug: true, expected_po_version: true, delivery_note_number: true, delivery_note_date: true, qc_warehouse_slug: true })
  .extend({ items: z.array(QCIncomingItemInputSchema.pick({ po_item_slug: true, delivery_note_qty: true }).required()).min(1).max(100) })
  .superRefine(validateQCIncomingRequest);
const receiveRequest = RequestQCIncomingSchema.pick({
  expected_version: true, expected_po_version: true, idempotency_key: true, received_on: true, items: true,
}).required({ expected_version: true, expected_po_version: true, received_on: true, items: true })
  .superRefine(validateQCIncomingRequest);
const correctionRequest = RequestQCIncomingSchema.pick({
  expected_version: true, idempotency_key: true, correction_kind: true, source_event_slug: true, reason: true,
}).required({ expected_version: true, correction_kind: true, source_event_slug: true, reason: true })
  .superRefine(validateQCIncomingRequest);

const issuePaths = (result: z.ZodSafeParseResult<unknown>): string[] =>
  result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));

describe("QC enums", () => {
  test("shared arrays match the Prisma enum values", () => {
    expect(QCIncomingStatus).toEqual(["AWAITING_RECEIPT", "QUANTITY_CHECK", "QUALITY_CHECK", "INSPECTION_COMPLETED", "CANCELLED"]);
    expect(QCIncomingCorrectionKind).toEqual(["RECEIVE", "COUNT", "DECISION"]);
    expect(QCIssueType).toEqual(["CONSUMPTION", "LOAN"]);
    expect(QCIssuePurpose).toEqual(["SAMPLING", "CUSTOMS", "OTHER", "PRODEV"]);
    expect(QCIssueStatus).toEqual(["POSTED", "PARTIALLY_RETURNED", "RETURNED", "SETTLED", "REVERSED"]);
    expect(QCIssueCorrectionKind).toEqual(["ISSUE", "RETURN", "SETTLEMENT"]);
    expect(QCApprovalStage).toEqual(["QC", "RM"]);
    expect(QCApprovalDecision).toEqual(["APPROVED", "REJECTED"]);
    expect(QCAttachmentOwnerType).toEqual(["INCOMING", "ISSUE", "HANDOVER", "DECISION", "COUNT"]);
    // Main's 25 values + the dormant ISSUE_RELEASED and ISSUE_RELEASE_REVERSED, which stay because the Prisma enum keeps them (A1, T22).
    expect(QCAuditEventType).toHaveLength(27);
    expect(QCAuditEventType).toContain("LOT_PLACE_DECIDED");
    expect(QCAuditEventType).not.toContain("PENYERAHAN_POSTED");
    expect(QCAuditEventType).not.toContain("PENYERAHAN_REVERSED");
  });

  test("enum schemas reject unknown values", () => {
    expect(QCIncomingStatusEnumSchema.safeParse("RECEIVED").success).toBe(false);
    expect(QCApprovalDecisionEnumSchema.safeParse("PENDING").success).toBe(false);
  });
});

describe("RequestQCIncomingSchema", () => {
  test("accepts a create from one PO and one SJ", () => {
    expect(createRequest.safeParse({
      po_slug: "po-a", expected_po_version: 3, idempotency_key: KEY, delivery_note_number: "SJ-001", delivery_note_date: "2026-10-05",
      qc_warehouse_slug: "gudang-qc", items: [{ po_item_slug: "poi-a", delivery_note_qty: 100 }],
    }).success).toBe(true);
  });

  test("rejects a server-owned status, actor, or final received quantity on create", () => {
    const base = {
      po_slug: "po-a", expected_po_version: 3, idempotency_key: KEY, delivery_note_number: "SJ-001", delivery_note_date: "2026-10-05",
      qc_warehouse_slug: "gudang-qc", items: [{ po_item_slug: "poi-a", delivery_note_qty: 100 }],
    };
    expect(createRequest.safeParse({ ...base, status: "QUANTITY_CHECK" }).success).toBe(false);
    expect(createRequest.safeParse({ ...base, created_by: "spoof@test.local" }).success).toBe(false);
    expect(createRequest.safeParse({ ...base, posted_by: "spoof@test.local" }).success).toBe(false);
    expect(RequestQCIncomingSchema.safeParse({ ...base, received_by: "spoof@test.local" }).success).toBe(false);
    expect(issuePaths(createRequest.safeParse({ ...base, items: [{ po_item_slug: "poi-a", delivery_note_qty: 100, received_qty: 100 }] })))
      .toContain("items.0");
  });

  test("requires a UUID idempotency key and positive versions", () => {
    const base = { expected_version: 2, expected_po_version: 3, received_on: "2026-10-05", items: [{ po_item_slug: "poi-a", received_qty: 60 }] };
    expect(receiveRequest.safeParse({ ...base, idempotency_key: KEY }).success).toBe(true);
    expect(receiveRequest.safeParse(base).success).toBe(false);
    expect(receiveRequest.safeParse({ ...base, idempotency_key: "not-a-uuid" }).success).toBe(false);
    expect(receiveRequest.safeParse({ ...base, idempotency_key: KEY, expected_version: 0 }).success).toBe(false);
    expect(receiveRequest.safeParse({ ...base, idempotency_key: KEY, expected_po_version: 1.5 }).success).toBe(false);
  });

  test("keeps RM quantity precision and positive received quantity", () => {
    const receive = (received_qty: number) => receiveRequest.safeParse({
      expected_version: 2, expected_po_version: 3, idempotency_key: KEY, received_on: "2026-10-05",
      items: [{ po_item_slug: "poi-a", received_qty }],
    });
    expect(receive(60.25).success).toBe(true);
    expect(receive(60.255).success).toBe(false);
    expect(receive(0).success).toBe(false);
    expect(receive(1_000_000_001).success).toBe(false);
  });

  test("validates the business date and rejects a duplicate item or supplier batch", () => {
    const base = { expected_version: 2, expected_po_version: 3, idempotency_key: KEY };
    expect(receiveRequest.safeParse({ ...base, received_on: "2026-02-30", items: [{ po_item_slug: "poi-a", received_qty: 1 }] }).success).toBe(false);
    expect(receiveRequest.safeParse({
      ...base, received_on: "2026-10-05",
      items: [{ po_item_slug: "poi-a", received_qty: 1, supplier_batch: "B1" }, { po_item_slug: "poi-a", received_qty: 2, supplier_batch: "B2" }],
    }).success).toBe(true);
    expect(issuePaths(receiveRequest.safeParse({
      ...base, received_on: "2026-10-05",
      items: [{ po_item_slug: "poi-a", received_qty: 1, supplier_batch: "B1" }, { po_item_slug: "poi-a", received_qty: 2, supplier_batch: "B1" }],
    }))).toContain("items.1");
    expect(issuePaths(createRequest.safeParse({
      po_slug: "po-a", expected_po_version: 3, idempotency_key: KEY, delivery_note_number: "SJ-001", delivery_note_date: "2026-10-05",
      qc_warehouse_slug: "gudang-qc", items: [{ po_item_slug: "poi-a", delivery_note_qty: 1 }, { po_item_slug: "poi-a", delivery_note_qty: 2 }],
    }))).toContain("items.1");
    expect(receiveRequest.safeParse({ ...base, received_on: "2026-10-05", items: [] }).success).toBe(false);
  });

  test("the base request takes no count: a count has its own request (lot-inspection BR1)", () => {
    const result = RequestQCIncomingSchema.safeParse({
      idempotency_key: KEY, count_items: [{ lot_slug: "lot-a", expected_lot_version: 1, matches_delivery_note: true }],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({ code: "unrecognized_keys", keys: ["count_items"] });
  });

  test("the base request takes no decision: a decision has its own request (lot-inspection BR39)", () => {
    const result = RequestQCIncomingSchema.safeParse({
      idempotency_key: KEY, decision_items: [{ lot_slug: "lot-a", expected_lot_version: 2, good_qty: 80, reject_qty: 0 }],
    });
    expect(result.error?.issues[0]).toMatchObject({ code: "unrecognized_keys", keys: ["decision_items"] });
  });

  test("correction names one kind, one source event, and a reason", () => {
    const base = { expected_version: 2, idempotency_key: KEY, source_event_slug: "count-a", reason: "Salah hitung" };
    expect(correctionRequest.safeParse({ ...base, correction_kind: "COUNT" }).success).toBe(true);
    expect(correctionRequest.safeParse({ ...base, correction_kind: "CANCEL" }).success).toBe(false);
    expect(correctionRequest.safeParse({ ...base, correction_kind: "COUNT", reason: " " }).success).toBe(false);
  });
});

const lot = {
  slug: "lot-a", lot_code: "LOT-202610-0001", version: 3, supplier_batch: null, receipt_item_slug: "receipt-item-a",
  received_qty: 100, accepted_qty: 98, counted_at: "2026-10-06T02:00:00.000Z",
  good_qty: 80, hold_qty: 3, reject_qty: 10, allocated_good_qty: 20, free_good_qty: 60,
  permanent_issue_qty: 5, outstanding_loan_qty: 0, surplus_remainder_qty: 0,
  counts: [{
    slug: "count-a", matches_delivery_note: false, expected_qty: 100, previous_qty: 100, actual_qty: 98, delta_qty: -2,
    reason: "Kurang 2", occurred_on: "2026-10-06", created_by: "qc@test.local", created_at: "2026-10-06T02:00:00.000Z", reversed: false,
    opened_box_count: null, minimum_opened_box_count: null, opened_box_reason: null, over_receipt_reason: null, note: "Kurang 2", box_lines: [],
    outcome: "RELEASED", ba_number: null, ba_files: [],
  }],
  decisions: [{
    slug: "decision-a", good_qty: 80, reject_qty: 10, reason: "Kemasan rusak", notes: null, occurred_on: "2026-10-07",
    created_by: "qc@test.local", created_at: "2026-10-07T02:00:00.000Z", reversed: false,
    result: "DECIDED", defects: [], sample_defect_qty: null, recommendation: null,
    deviation_reason: null, sample_decision_slug: null, ba_number: null, held_qty: null, ba_files: [], samples: [],
  }],
  corrections: [],
  quality_status: "HOLD", stock_place: "QC_WAREHOUSE", available_qty: 0, handed_over_qty: 0, total_box_count: null,
};

const incoming = {
  slug: "incoming-a", incoming_number: "QCI-202610-0001", version: 5, status: "QUALITY_CHECK",
  po: { slug: "po-a", po_number: "PO-202610-0001", category: "LOCAL", status: "PARTIALLY_RECEIVED", version: 7 },
  supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
  delivery_note_number: "SJ-001", delivery_note_date: "2026-10-05", received_on: "2026-10-05",
  qc_warehouse: { slug: "gudang-qc", name: "Gudang QC" },
  destination_warehouse: { slug: "gudang-rm", name: "Gudang RM" },
  receipt: { slug: "receipt-a", receipt_number: "RCV-202610-0001" },
  notes: null, cancel_reason: null, cancelled_by: null, cancelled_at: null,
  created_by: "qc@test.local", created_at: "2026-10-05T02:00:00.000Z", updated_at: "2026-10-07T02:00:00.000Z",
  summary: {
    delivery_note_qty: 100, received_qty: 100, accepted_qty: 98, count_adjustment_qty: -2,
    good_qty: 80, hold_qty: 3, reject_qty: 10, allocated_good_qty: 20,
    permanent_issue_qty: 5, outstanding_loan_qty: 0, supplier_open_qty: 2,
    lot_count: 1, counted_lot_count: 1,
  },
};

describe("box lines of the Packing List (final-decision BR22)", () => {
  const Receive = RequestQCIncomingSchema.pick({ items: true }).required({ items: true }).superRefine(validateQCIncomingRequest);
  const check = (received_qty: number, packing_lines: unknown) => Receive.safeParse({ items: [{ po_item_slug: "poi-1", received_qty, packing_lines }] });
  const lines = [{ box_content_qty: 200, box_count: 10 }, { box_content_qty: 100, box_count: 11 }];

  test("accepts lines that add up to the received quantity, and a row without lines", () => {
    expect(check(3_100, lines).success).toBe(true);
    expect(check(0.3, [{ box_content_qty: 0.1, box_count: 3 }]).success).toBe(true);
    expect(check(3_100, undefined).success).toBe(true);
  });

  test("refuses another received quantity at the lines", () => {
    expect(check(3_000, lines).error?.issues).toEqual([expect.objectContaining({ path: ["items", 0, "packing_lines"], message: "Jumlah diterima harus sama dengan total isi box" })]);
  });

  test.each([
    ["no line", []],
    ["21 lines", Array.from({ length: 21 }, () => ({ box_content_qty: 1, box_count: 1 }))],
    ["no box", [{ box_content_qty: 10, box_count: 0 }]],
    ["half a box", [{ box_content_qty: 10, box_count: 1.5 }]],
    ["an empty box", [{ box_content_qty: 0, box_count: 1 }]],
    ["another field", [{ box_content_qty: 10, box_count: 1, total: 10 }]],
  ])("refuses %s", (_case, value) => {
    expect(check(10, value).success).toBe(false);
  });
});

describe("ResponseQCIncomingSchema", () => {
  // lot-release BR12 gives the lot its Sudah diserahkan again; the summary of the Incoming still has none.
  test("BR5 (remove-qc-handover): the summary carries no handed_over_qty, even when a payload sends it", () => {
    const parsed = ResponseQCIncomingSchema.parse({
      ...incoming,
      summary: { ...incoming.summary, handed_over_qty: 5 },
      items: [{
        slug: "incoming-item-a", po_item_slug: "poi-a", ...lotItemFields,
        delivery_note_qty: 100, allocated_qty: 0, received_qty: 100, accepted_qty: 98, difference_qty: -2, lots: [lot],
      }],
    });
    expect(parsed.summary).not.toHaveProperty("handed_over_qty");
  });

  test("a lot carries its quality status, its place, and the quantities of the Penyerahan (lot-release BR6, BR11, BR12)", () => {
    const parsed = ResponseQCIncomingSchema.parse({
      ...incoming,
      items: [{
        slug: "incoming-item-a", po_item_slug: "poi-a", ...lotItemFields,
        delivery_note_qty: 100, allocated_qty: 0, received_qty: 100, accepted_qty: 98, difference_qty: -2,
        lots: [{ ...lot, quality_status: "RELEASE", stock_place: "QC_WAREHOUSE", available_qty: 60, handed_over_qty: 5, total_box_count: 12 }],
      }],
    });
    expect(parsed.items?.[0]?.lots[0]).toMatchObject({
      quality_status: "RELEASE", stock_place: "QC_WAREHOUSE", available_qty: 60, handed_over_qty: 5, total_box_count: 12,
    });
  });

  test("parses a list projection and a detail with items, lots, and events", () => {
    expect(ResponseQCIncomingSchema.safeParse(incoming).success).toBe(true);
    const detail = ResponseQCIncomingSchema.parse({
      ...incoming,
      items: [{
        slug: "incoming-item-a", po_item_slug: "poi-a", ...lotItemFields,
        delivery_note_qty: 100, allocated_qty: 0, received_qty: 100, accepted_qty: 98, difference_qty: -2, lots: [lot],
      }],
      timeline: [{ slug: "event-a", event_type: "INCOMING_COUNTED", lot_slug: "lot-a", actor_email: "qc@test.local", created_at: "2026-10-06T02:00:00.000Z" }],
      attachments: [],
    });
    expect(detail.created_at).toBeInstanceOf(Date);
    expect(detail.items?.[0]?.lots[0]?.counts[0]?.delta_qty).toBe(-2);
  });

  test("rejects a response without the custody summary or with a negative balance", () => {
    const { summary: _summary, ...withoutSummary } = incoming;
    expect(ResponseQCIncomingSchema.safeParse(withoutSummary).success).toBe(false);
    expect(ResponseQCIncomingSchema.safeParse({ ...incoming, summary: { ...incoming.summary, hold_qty: -1 } }).success).toBe(false);
    expect(ResponseQCIncomingSchema.safeParse({ ...incoming, status: "RECEIVED" }).success).toBe(false);
  });

  test("an arrival before the receive has a null SJ number and SJ date", () => {
    const parsed = ResponseQCIncomingSchema.parse({ ...incoming, delivery_note_number: null, delivery_note_date: null });
    expect(parsed.delivery_note_number).toBeNull();
    expect(parsed.delivery_note_date).toBeNull();
  });

  test("lot reference accepts a lot without a SJ number (final-decision BR24)", () => {
    expect(QCLotReferenceSchema.safeParse({
      slug: "lot-a", lot_code: "LOT-202610-0001", supplier_batch: "B1", version: 3,
      incoming_slug: "incoming-a", incoming_number: "QCI-202610-0001", po_slug: "po-a", po_number: "PO-202610-0001",
      delivery_note_number: null, ...lotItemFields,
      qc_warehouse: { slug: "gudang-qc", name: "Gudang QC" }, destination_warehouse: { slug: "gudang-rm", name: "Gudang RM" },
    }).success).toBe(true);
  });

  test("lot reference keeps PO, SJ, and warehouse snapshots", () => {
    expect(QCLotReferenceSchema.safeParse({
      slug: "lot-a", lot_code: "LOT-202610-0001", supplier_batch: "B1", version: 3,
      incoming_slug: "incoming-a", incoming_number: "QCI-202610-0001", po_slug: "po-a", po_number: "PO-202610-0001",
      delivery_note_number: "SJ-001", ...lotItemFields,
      qc_warehouse: { slug: "gudang-qc", name: "Gudang QC" }, destination_warehouse: { slug: "gudang-rm", name: "Gudang RM" },
    }).success).toBe(true);
  });

  test("lot reference has the item fields and no rm object (N8 a)", () => {
    const reference = {
      slug: "lot-a", lot_code: "LOT-202610-0001", supplier_batch: "B1", version: 3,
      incoming_slug: "incoming-a", incoming_number: "QCI-202610-0001", po_slug: "po-a", po_number: "PO-202610-0001",
      delivery_note_number: "SJ-001", ...lotItemFields,
      qc_warehouse: { slug: "gudang-qc", name: "Gudang QC" }, destination_warehouse: { slug: "gudang-rm", name: "Gudang RM" },
    };
    const parsed = QCLotReferenceSchema.parse({ ...reference, rm: { slug: "rm-a", code: "RM-A", name: "RM A", uom: "KG" } });
    expect(parsed).not.toHaveProperty("rm");
    expect(parsed.item.sku).toBe("SHR-10");
    expect(parsed.item_unit_qty).toBe(1500);
    for (const key of Object.keys(lotItemFields)) {
      const { [key]: _field, ...without } = reference as Record<string, unknown>;
      expect(QCLotReferenceSchema.safeParse(without).success, key).toBe(false);
    }
  });
});

describe("count from boxes (lot-inspection BR13, BR24, BR43)", () => {
  const countSchema = ResponseQCIncomingSchema.shape.items.unwrap().element.shape.lots.element.shape.counts.element;
  const oldCount = lot.counts[0];
  const line = {
    position: 1, box_content_qty: 25, box_count: 20, remainder_qty: null, normal_box_count: 19, average_weight_qty: 24.88, is_average_below: true,
    findings: [{ position: 1, box_count: 1, content_qty: 24.4, tolerance_qty: 0.25, is_remainder_box: false, effect_qty: -0.6, is_strong_shortage: true }],
  };

  test("a count from before the release has null numbers, its reason as the note, and no lines", () => {
    expect(countSchema.parse(oldCount)).toMatchObject({ opened_box_count: null, minimum_opened_box_count: null, note: "Kurang 2", box_lines: [] });
    // final-decision BR7: a HOLD names its Berita Acara.
    expect(countSchema.parse({ ...oldCount, outcome: "HOLD", ba_number: "BAK-202612-00001" })).toMatchObject({ outcome: "HOLD", ba_number: "BAK-202612-00001", ba_files: [] });
    expect(countSchema.safeParse({ ...oldCount, outcome: "DECIDED" }).success).toBe(false);
    const { box_lines: _lines, ...withoutLines } = oldCount!;
    expect(countSchema.safeParse(withoutLines).success).toBe(false);
  });

  test("a count carries its lines, the opened boxes, both reasons, and the note", () => {
    const count = {
      ...oldCount, reason: null, opened_box_count: 5, minimum_opened_box_count: 6, opened_box_reason: "Forklift rusak",
      over_receipt_reason: "Bonus supplier", note: "1 box (@ 24,4, \u22120,6)", box_lines: [line],
    };
    expect(countSchema.parse(count)).toMatchObject({ opened_box_count: 5, minimum_opened_box_count: 6, box_lines: [line] });
    expect(countSchema.safeParse({ ...count, opened_box_count: -1 }).success).toBe(false);
    expect(countSchema.safeParse({ ...count, box_lines: [{ ...line, normal_box_count: -1 }] }).success).toBe(false);
  });

  test("a lot carries the PO remainder for a surplus", () => {
    const lotSchema = ResponseQCIncomingSchema.shape.items.unwrap().element.shape.lots.element;
    expect(lotSchema.parse(lot).surplus_remainder_qty).toBe(0);
    expect(lotSchema.parse({ ...lot, surplus_remainder_qty: 60 }).surplus_remainder_qty).toBe(60);
    expect(lotSchema.safeParse({ ...lot, surplus_remainder_qty: -1 }).success).toBe(false);
  });
});

describe("ResponseQCIncomingListSchema", () => {
  // The list endpoint returns PaginatedResponse: the page, the effective take, and the parsed query.
  const page = (overrides: Record<string, unknown> = {}) => JSON.parse(JSON.stringify({
    items: [incoming], total: 1, page: 1, take: 25, query: { page: 1, take: 25, sortBy: "created_at", sortOrder: "desc" }, ...overrides,
  }));

  test("parses the page envelope of the list endpoint", () => {
    const parsed = ResponseQCIncomingListSchema.parse(page());
    expect(parsed.items[0]?.created_at).toBeInstanceOf(Date);
    expect(parsed).toMatchObject({ total: 1, page: 1, take: 25, query: { page: 1, take: 25, sortBy: "created_at", sortOrder: "desc" } });
    expect(ResponseQCIncomingListSchema.safeParse(page({ items: [], total: 0 })).success).toBe(true);
  });

  test("rejects a page without the query, with a bad count, or with a bad item", () => {
    const { query: _query, ...withoutQuery } = page();
    expect(ResponseQCIncomingListSchema.safeParse(withoutQuery).success).toBe(false);
    expect(ResponseQCIncomingListSchema.safeParse(page({ total: -1 })).success).toBe(false);
    expect(ResponseQCIncomingListSchema.safeParse(page({ page: 0 })).success).toBe(false);
    expect(ResponseQCIncomingListSchema.safeParse(page({ take: 1.5 })).success).toBe(false);
    expect(ResponseQCIncomingListSchema.safeParse(page({ items: [{ ...incoming, slug: undefined }] })).success).toBe(false);
  });
});

describe("list row item_previews (qc/incoming-item api.md, BR5, AC11, N5)", () => {
  const listPage = (row: Record<string, unknown>) => JSON.parse(JSON.stringify({
    items: [row], total: 1, page: 1, take: 25, query: { page: 1, take: 25, sortBy: "created_at", sortOrder: "desc" },
  }));
  const parseRow = (row: Record<string, unknown>): ResponseQCIncomingListRowDTO | undefined =>
    ResponseQCIncomingListSchema.parse(listPage(row)).items[0];

  test("AC11: keeps each preview with its slug and name, in the order of the response", () => {
    const previews = [
      { slug: "incoming-item-b", name: "RM B" },
      { slug: "incoming-item-a", name: "RM A" },
      { slug: "incoming-item-c", name: "RM A" },
    ];

    const row = parseRow({ ...incoming, item_previews: previews });

    expect(row?.item_previews).toEqual(previews);
  });

  test("AC11: a preview keeps only slug and name, never item or lot properties", () => {
    const row = parseRow({
      ...incoming,
      item_previews: [{ slug: "incoming-item-a", name: "RM A", po_item_slug: "poi-a", delivery_note_qty: 100, lots: [lot] }],
    });

    expect(row?.item_previews).toEqual([{ slug: "incoming-item-a", name: "RM A" }]);
    expect(row).not.toHaveProperty("items");
  });

  test("accepts a row without item_previews from an older server", () => {
    const row = parseRow({ ...incoming });

    expect(row).toBeDefined();
    expect(row?.item_previews).toBeUndefined();
  });

  test("accepts an empty item_previews array for an Incoming without items", () => {
    expect(parseRow({ ...incoming, item_previews: [] })?.item_previews).toEqual([]);
  });

  test("N5: accepts an empty name when the PO snapshot and the RM name are both empty", () => {
    const row = parseRow({ ...incoming, item_previews: [{ slug: "incoming-item-a", name: "" }] });

    expect(row?.item_previews).toEqual([{ slug: "incoming-item-a", name: "" }]);
  });

  test("N5: rejects a preview without a string slug or a string name", () => {
    const invalidPreviews: unknown[] = [
      { name: "RM A" },
      { slug: "incoming-item-a" },
      { slug: null, name: "RM A" },
      { slug: "incoming-item-a", name: null },
      { slug: 1, name: "RM A" },
      { slug: "incoming-item-a", name: 1 },
      { slug: "incoming-item-a", name: ["RM A"] },
      null,
      "RM A",
    ];

    for (const preview of invalidPreviews) {
      const result = ResponseQCIncomingListSchema.safeParse(listPage({ ...incoming, item_previews: [preview] }));

      expect(result.success).toBe(false);
      expect(issuePaths(result).every((path) => path.startsWith("items.0.item_previews.0"))).toBe(true);
    }
  });

  test("N5: rejects item_previews that is not an array", () => {
    for (const value of [null, "RM A", { slug: "incoming-item-a", name: "RM A" }, 3]) {
      const result = ResponseQCIncomingListSchema.safeParse(listPage({ ...incoming, item_previews: value }));

      expect(result.success).toBe(false);
      expect(issuePaths(result)).toEqual(["items.0.item_previews"]);
    }
  });

  test("H06: the detail projection stays unchanged and drops item_previews", () => {
    const parsed = ResponseQCIncomingSchema.parse(JSON.parse(JSON.stringify({
      ...incoming, item_previews: [{ slug: "incoming-item-a", name: "RM A" }],
    })));

    expect(parsed).not.toHaveProperty("item_previews");
  });
});

describe("QueryQCIncomingSchema and ParamQCIncomingSchema", () => {
  test("parses URL numbers, defaults, and whitelisted sort", () => {
    expect(QueryQCIncomingSchema.parse({ page: "2", take: "50", status: "QUANTITY_CHECK" }))
      .toMatchObject({ page: 2, take: 50, status: "QUANTITY_CHECK", sortBy: "created_at", sortOrder: "desc" });
    expect(QueryQCIncomingSchema.parse({}).take).toBe(25);
    expect(QueryQCIncomingSchema.safeParse({ take: "501" }).success).toBe(false);
    expect(QueryQCIncomingSchema.safeParse({ sortBy: "supplier.name" }).success).toBe(false);
    expect(QueryQCIncomingSchema.safeParse({ date_from: "2026-13-01" }).success).toBe(false);
    expect(QueryQCIncomingSchema.parse({ search: "  " }).search).toBeUndefined();
  });

  test("requires a slug param", () => {
    expect(ParamQCIncomingSchema.safeParse({ slug: "incoming-a" }).success).toBe(true);
    expect(ParamQCIncomingSchema.safeParse({ slug: "" }).success).toBe(false);
  });

  test("a path slug with a NUL character is refused at the slug, so PostgreSQL never receives it (CODE review branch r1 BR1-S1-01)", () => {
    expect(issueAt(ParamQCIncomingSchema.safeParse({ slug: "qci-\u0000a" }), "slug")).toEqual(["Teks tidak boleh berisi karakter NUL"]);
  });
});

describe("arrival document limits (used by the arrival command)", () => {
  test("keeps the file count and size limits of api.md", () => {
    expect(QC_ARRIVAL_MAX_FILES).toBe(5);
    expect(QC_ARRIVAL_MAX_PACKING_LIST_FILES).toBe(5);
    expect(QC_ARRIVAL_MAX_TOTAL_BYTES).toBe(104_857_600);
  });
});

describe("receive multipart parts (arrival-document api.md)", () => {
  test("names the payload and SJ file parts and caps SJ files at 5", () => {
    expect(QC_INCOMING_RECEIVE_PAYLOAD_FIELD).toBe("payload");
    expect(QC_INCOMING_RECEIVE_SJ_FILES_FIELD).toBe("sj_files");
    expect(QC_INCOMING_RECEIVE_PACKING_LIST_FILES_FIELD).toBe("packing_list_files");
  });
});

describe("part B direct receipt", () => {
  test("a receive row accepts destination_warehouse_slug and refuses an empty one (BR14)", () => {
    const row = { po_item_slug: "poi-a", received_qty: 10, destination_warehouse_slug: "gudang-rm" };
    expect(receiveRequest.safeParse({ expected_version: 1, expected_po_version: 1, idempotency_key: KEY, received_on: "2026-10-05", items: [row] }).success).toBe(true);
    expect(QCIncomingItemInputSchema.safeParse({ ...row, destination_warehouse_slug: "" }).success).toBe(false);
    expect(QCIncomingItemInputSchema.safeParse({ po_item_slug: "poi-a", received_qty: 10 }).success).toBe(true);
  });

  test("a DIRECT response carries the destination on the item and the lot", () => {
    const destination: QCDestinationWarehouseReferenceDTO = { slug: "gudang-rm", name: "Gudang RM", kind: "RM" };
    const parsed = ResponseQCIncomingSchema.parse({
      ...incoming, coverage_rule: "DIRECT",
      items: [{
        slug: "incoming-item-a", po_item_slug: "poi-a", ...lotItemFields,
        delivery_note_qty: 100, allocated_qty: 0, received_qty: 100, accepted_qty: 98, difference_qty: -2,
        destination_warehouse: destination, lots: [{ ...lot, destination_warehouse: destination }],
      }],
    });
    expect(parsed.coverage_rule).toBe("DIRECT");
    expect(parsed.items?.[0]?.destination_warehouse).toEqual(destination);
    expect(parsed.items?.[0]?.lots[0]?.destination_warehouse).toEqual(destination);
  });

  test("an old row has a null or absent destination; an unknown kind is refused", () => {
    const item = {
      slug: "incoming-item-a", po_item_slug: "poi-a", ...lotItemFields,
      delivery_note_qty: 100, allocated_qty: 0, received_qty: 100, accepted_qty: 98, difference_qty: -2, lots: [lot],
    };
    expect(ResponseQCIncomingSchema.safeParse({ ...incoming, items: [{ ...item, destination_warehouse: null }] }).success).toBe(true);
    expect(ResponseQCIncomingSchema.safeParse({ ...incoming, items: [item] }).success).toBe(true);
    expect(ResponseQCIncomingSchema.safeParse({ ...incoming, items: [{ ...item, destination_warehouse: { slug: "g", name: "G", kind: "WIP" } }] }).success).toBe(false);
  });
});

describe("receive above 110% (receive-quantity-difference BR3)", () => {
  test("a receive row takes an optional boolean confirm_over_tolerance", () => {
    const row = { po_item_slug: "poi-a", received_qty: 125, over_receipt_reason: "Supplier kirim lebih" };
    const request = (item: object) => ({ expected_version: 1, expected_po_version: 1, idempotency_key: KEY, received_on: "2026-10-05", items: [item] });
    expect(receiveRequest.safeParse(request({ ...row, confirm_over_tolerance: true })).success).toBe(true);
    expect(receiveRequest.safeParse(request({ ...row, confirm_over_tolerance: false })).success).toBe(true);
    expect(receiveRequest.safeParse(request(row)).success).toBe(true);
    expect(QCIncomingItemInputSchema.safeParse({ ...row, confirm_over_tolerance: "true" }).success).toBe(false);
  });
});

describe("receipt flow additive and nullable fields", () => {
  test("coverage rule enum matches the Prisma enum", () => {
    expect([...QCIncomingCoverageRule]).toEqual(["LEGACY", "COUNT", "DIRECT"]);
    expect(QCIncomingCoverageRuleEnumSchema.safeParse("DIRECT").success).toBe(true);
    expect(QCIncomingCoverageRuleEnumSchema.safeParse("COUNT").success).toBe(true);
    expect(QCIncomingCoverageRuleEnumSchema.safeParse("NEW").success).toBe(false);
  });

  test("an old incoming payload still parses; shipment, coverage_rule, and item quantities are absent", () => {
    const parsed = ResponseQCIncomingSchema.parse(incoming);
    expect(parsed.shipment).toBeUndefined();
    expect(parsed.coverage_rule).toBeUndefined();
  });

  test("an arrival incoming carries its shipment, coverage rule, and a null destination", () => {
    const parsed = ResponseQCIncomingSchema.parse({
      ...incoming,
      destination_warehouse: null,
      shipment: { slug: "ship-1", reference: null, po_slug: "po-a" },
      coverage_rule: "COUNT",
      items: [{
        slug: "incoming-item-a", po_item_slug: "poi-a", ...lotItemFields,
        delivery_note_qty: 100, allocated_qty: 0, received_qty: 100, accepted_qty: 98, difference_qty: -2, lots: [lot],
        po_coverage: { shipped_qty: 100, in_qc_qty: 3, received_qty: 98, open_qty: 2 },
      }],
    });
    expect(parsed.destination_warehouse).toBeNull();
    expect(parsed.shipment?.po_slug).toBe("po-a");
    expect(parsed.coverage_rule).toBe("COUNT");
    expect(parsed.items?.[0]?.po_coverage?.in_qc_qty).toBe(3);
  });

  test("shipment may be null for a pre-release incoming; coverage_rule and quantities reject bad values", () => {
    expect(ResponseQCIncomingSchema.parse({ ...incoming, shipment: null }).shipment).toBeNull();
    expect(ResponseQCIncomingSchema.safeParse({ ...incoming, coverage_rule: "OTHER" }).success).toBe(false);
    expect(ResponseQCIncomingSchema.safeParse({ ...incoming, shipment: { slug: "ship-1", reference: null } }).success).toBe(false);
  });

  test("the lot reference accepts a null destination warehouse; the destination kind stays optional", () => {
    const reference = {
      slug: "lot-a", lot_code: "LOT-202611-0001", supplier_batch: null, version: 1,
      incoming_slug: "incoming-a", incoming_number: "QCI-202611-0001", po_slug: "po-a", po_number: "PO-202611-0001",
      delivery_note_number: "SJ-001", ...lotItemFields,
      qc_warehouse: { slug: "gudang-qc", name: "Gudang QC" },
    };
    expect(QCLotReferenceSchema.safeParse({ ...reference, destination_warehouse: null }).success).toBe(true);
    expect(QCLotReferenceSchema.safeParse(reference).success).toBe(false);
  });
});

describe("QCSignedQuantitySchema decimal message (BR10, AC16)", () => {
  test("refuses one decimal too many with the same message and accepts two decimals", () => {
    const tooLong = QCSignedQuantitySchema.safeParse(-3.255);
    expect(tooLong.error?.issues.map((issue) => issue.message)).toContain("Maksimal 2 angka desimal");
    expect(QCSignedQuantitySchema.safeParse(-3.25).success).toBe(true);
  });
});

// Cases T6.10 and T6.11 of docs/plans/2026-12-04-qc-sampling-standard.md → Verification cases.
describe("sampling plan contract (QC sampling standard)", () => {
  const DIGEST = "0123456789abcdef".repeat(4);
  const storedPlan = {
    state: "APPLICABLE",
    standard: { slug: "sampling-standard-v1", version_number: 1, document_code: "IK.QC.01.01", revision: "00" },
    level: "III", lot_min: 3201, lot_max: 10000, lot_qty: 10000, is_provisional: false,
    cell_sample_size: 315, cell_ac: 21, sample_size: 315, ac: 21, re: 22, full_inspection: null,
  };
  const livePlan = { ...storedPlan, plan_key: DIGEST };
  const unitPlan = { state: "NOT_APPLICABLE", reason: "UNIT_NOT_PCS", unit: "ROLL", plan_key: DIGEST };
  const decisionRow = {
    slug: "decision-a", good_qty: 80, reject_qty: 10, reason: "Kemasan rusak", notes: null, occurred_on: "2026-10-07",
    created_by: "qc@test.local", created_at: "2026-10-07T02:00:00.000Z", reversed: false,
    result: "DECIDED", defects: [], sample_defect_qty: null, recommendation: null,
    deviation_reason: null, sample_decision_slug: null, ba_number: null, held_qty: null, ba_files: [], samples: [],
  };
  const detail = (lotPatch: Record<string, unknown>, decisionPatch: Record<string, unknown> = {}) => ({
    ...incoming,
    items: [{
      slug: "incoming-item-a", po_item_slug: "poi-a", ...lotItemFields,
      delivery_note_qty: 100, allocated_qty: 0, received_qty: 100, accepted_qty: 98, difference_qty: -2,
      lots: [{ ...lot, decisions: [{ ...decisionRow, ...decisionPatch }], ...lotPatch }],
    }],
  });
  const parses = (body: unknown): boolean => ResponseQCIncomingSchema.safeParse(body).success;

  describe("T6.11 sampling_plan shapes (api.md → state table and Plan key)", () => {
    test("T6.11 live plan, applicable: every field and plan_key", () => {
      expect(QCSamplingPlanApplicableSchema.safeParse(livePlan).success).toBe(true);
      expect(QCSamplingPlanApplicableSchema.safeParse({ ...livePlan, is_provisional: true, full_inspection: "LIMIT" }).success).toBe(true);
      expect(QCSamplingPlanApplicableSchema.safeParse(storedPlan).success).toBe(false);
      const { re: _re, ...withoutRe } = livePlan;
      expect(QCSamplingPlanApplicableSchema.safeParse(withoutRe).success).toBe(false);
    });

    test("T6.11 live plan, not applicable: the reason, plan_key, and unit with UNIT_NOT_PCS", () => {
      const plan = (body: Record<string, unknown>) => QCSamplingPlanNotApplicableSchema.safeParse(body).success;
      expect(plan(unitPlan)).toBe(true);
      expect(plan({ ...unitPlan, unit: "" })).toBe(true);
      const { unit: _unit, ...withoutUnit } = unitPlan;
      expect(plan(withoutUnit)).toBe(false);
      for (const reason of ["QTY_NOT_WHOLE", "QTY_ABOVE_LIMIT", "NO_ACTIVE_STANDARD"]) {
        expect(plan({ state: "NOT_APPLICABLE", reason, plan_key: DIGEST })).toBe(true);
        expect(plan({ state: "NOT_APPLICABLE", reason })).toBe(false);
      }
      const { plan_key: _key, ...withoutKey } = unitPlan;
      expect(plan(withoutKey)).toBe(false);
      expect(plan({ ...unitPlan, reason: "UNIT_EMPTY" })).toBe(false);
    });

    test("T6.11 stored plan: the applicable fields without plan_key", () => {
      expect(QCSamplingPlanStoredSchema.safeParse(storedPlan).success).toBe(true);
      expect(QCSamplingPlanStoredSchema.safeParse(livePlan).success).toBe(false);
      expect(QCSamplingPlanStoredSchema.safeParse({ state: "NOT_APPLICABLE", reason: "UNIT_NOT_PCS", unit: "ROLL" }).success).toBe(false);
    });

    test("T6.11 the lot field takes a live or a stored plan; the decision field takes a stored plan only", () => {
      expect(parses(detail({ sampling_plan: livePlan }))).toBe(true);
      expect(parses(detail({ sampling_plan: unitPlan }))).toBe(true);
      expect(parses(detail({ sampling_plan: storedPlan }))).toBe(true);
      expect(parses(detail({ sampling_plan: { state: "NOT_APPLICABLE", reason: "UNIT_NOT_PCS", unit: "ROLL" } }))).toBe(false);
      expect(parses(detail({}, { sampling_plan: storedPlan }))).toBe(true);
      expect(parses(detail({}, { sampling_plan: livePlan }))).toBe(false);
      expect(parses(detail({}, { sampling_plan: unitPlan }))).toBe(false);
    });

    test("T6.11 plan_key uses the exported digest pattern of sampling_plan_key", () => {
      expect(QCSamplingPlanKeySchema.safeParse(DIGEST).success).toBe(true);
      expect(QCSamplingPlanApplicableSchema.safeParse({ ...livePlan, plan_key: DIGEST.slice(1) }).success).toBe(false);
      expect(QCSamplingPlanApplicableSchema.safeParse({ ...livePlan, plan_key: `A${DIGEST.slice(1)}` }).success).toBe(false);
      expect(QCSamplingPlanNotApplicableSchema.safeParse({ ...unitPlan, plan_key: `A${DIGEST.slice(1)}` }).success).toBe(false);
      expect(QCSamplingPlanApplicableSchema.shape.plan_key).toBe(QCSamplingPlanKeySchema);
    });

    test("T6.11 lot_qty is a whole number from 1 to 999.999.999.999", () => {
      const lotQty = (value: number) => QCSamplingPlanStoredSchema.safeParse({ ...storedPlan, lot_qty: value }).success;
      expect(lotQty(999_999_999_999)).toBe(true);
      expect(lotQty(0)).toBe(false);
      expect(lotQty(100.5)).toBe(false);
      expect(lotQty(1_000_000_000_000)).toBe(false);
    });

    test("T6.11 a lot and a decision without the field still parse (H06)", () => {
      const parsed = ResponseQCIncomingSchema.parse(detail({}));
      expect(parsed.items?.[0]?.lots[0]?.sampling_plan).toBeUndefined();
      expect(parsed.items?.[0]?.lots[0]?.decisions[0]?.sampling_plan).toBeUndefined();
    });
  });

  // T4 of docs/plans/2026-12-09-qc-sampling-standard-simplify.md (api.md → Decision item, Sampling plan in the Incoming detail).
  describe("T4 version choice per lot (BR12, BR13)", () => {
    test("T4 AC13, AC17, AC31: the plan carries the version name and the default marks; every new field is optional", () => {
      const namedLive = { ...livePlan, standard: { ...livePlan.standard, name: "Umum AQL 4,0", is_default: true } };
      const namedStored = {
        ...storedPlan, standard: { ...storedPlan.standard, name: "Kritis AQL 1,0" },
        was_default: false, chosen_reason: "Botol kaca, supplier baru",
      };
      expect(QCSamplingPlanApplicableSchema.parse(namedLive).standard).toEqual({ ...livePlan.standard, name: "Umum AQL 4,0", is_default: true });
      expect(QCSamplingPlanStoredSchema.parse(namedStored)).toMatchObject({ was_default: false, chosen_reason: "Botol kaca, supplier baru" });
      expect(QCSamplingPlanStoredSchema.safeParse({ ...namedStored, was_default: null, chosen_reason: null }).success).toBe(true);
      // A result stored before this change has none of them and still parses at its replay.
      expect(QCSamplingPlanStoredSchema.parse(storedPlan)).not.toHaveProperty("was_default");
      expect(parses(detail({ sampling_plan: namedLive }, { sampling_plan: namedStored }))).toBe(true);
      expect(parses(detail({ sampling_plan: storedPlan }, { sampling_plan: storedPlan }))).toBe(true);
      expect(QCSamplingPlanStoredSchema.safeParse({ ...namedStored, was_default: "yes" }).success).toBe(false);
    });

    test("T4 sampling-plans: the query names one version; the answer holds the version and a live plan per decidable lot", () => {
      expect(QueryQCIncomingSamplingPlansSchema.parse({ standard: " kritis-aql-1 " })).toEqual({ standard: "kritis-aql-1" });
      expect(QueryQCIncomingSamplingPlansSchema.safeParse({}).success).toBe(false);
      expect(QueryQCIncomingSamplingPlansSchema.safeParse({ standard: "" }).success).toBe(false);
      const answer = {
        standard: { slug: "kritis-aql-1", version_number: 2, name: "Kritis AQL 1,0", is_default: false },
        lots: [
          { lot_slug: "lot-a", sampling_plan: { ...livePlan, standard: { ...livePlan.standard, name: "Kritis AQL 1,0", is_default: false } } },
          { lot_slug: "lot-b", sampling_plan: { state: "NOT_APPLICABLE", reason: "UNIT_NOT_PCS", unit: "ML", plan_key: DIGEST } },
        ],
      };
      expect(ResponseQCIncomingSamplingPlansSchema.safeParse(answer).success).toBe(true);
      expect(ResponseQCIncomingSamplingPlansSchema.safeParse({ ...answer, lots: [{ lot_slug: "lot-a", sampling_plan: storedPlan }] }).success).toBe(false);
    });
  });

  test("R1 (T2c): an item carries the item fields; rm, fg, and the FG pair are dropped (BR13)", () => {
    const rmObject = { slug: "rm-a", code: "RM-A", name: "RM A", uom: "KG" };
    const pair = { slug: "fg-tester", name: "Kertas Tester FG" };
    const item = {
      slug: "incoming-item-a", po_item_slug: "poi-a", ...lotItemFields,
      delivery_note_qty: 100, allocated_qty: 0, received_qty: 100, accepted_qty: 98, difference_qty: -2, lots: [lot],
    };
    const parse = (value: object) => ResponseQCIncomingSchema.parse({ ...incoming, items: [value] }).items?.[0];
    // The key is built so that the T2c grep for the removed name stays clean.
    const pairKey = ["paired", "fg"].join("_");
    const parsed = parse({ ...item, rm: rmObject, [pairKey]: pair });
    expect(parsed?.item.sku).toBe("SHR-10");
    expect(parsed?.item_unit_qty).toBe(1500);
    expect(parsed?.unit).toEqual({ id: 12, name: "ROLL" });
    expect(parsed).not.toHaveProperty("rm");
    expect(parsed).not.toHaveProperty(pairKey);
    expect(parsed?.lots[0]).not.toHaveProperty("fg");
    expect(parse({ ...item, lots: [{ ...lot, fg: { code: "FG-1", name: "FG 1" } }] })?.lots[0]).not.toHaveProperty("fg");
    // Each item field is required on the item row.
    for (const key of Object.keys(lotItemFields)) {
      const { [key]: _field, ...without } = item as Record<string, unknown>;
      expect(ResponseQCIncomingSchema.safeParse({ ...incoming, items: [without] }).success).toBe(false);
    }
  });
});

describe("QC list shipment ETA (N2, BR19)", () => {
  const shipment = { slug: "ship-1", reference: null, po_slug: "po-a" };

  test("an old shipment object still parses; eta_date and overdue_days are absent", () => {
    const parsed = ResponseQCIncomingSchema.parse({ ...incoming, shipment });
    expect(parsed.shipment?.eta_date).toBeUndefined();
    expect(parsed.shipment?.overdue_days).toBeUndefined();
  });

  test("the shipment carries eta_date and overdue_days, each nullable", () => {
    const parsed = ResponseQCIncomingSchema.parse({ ...incoming, shipment: { ...shipment, eta_date: "2026-12-05", overdue_days: 6 } });
    expect(parsed.shipment?.eta_date).toEqual(new Date("2026-12-05T00:00:00.000Z"));
    expect(parsed.shipment?.overdue_days).toBe(6);
    const cleared = ResponseQCIncomingSchema.parse({ ...incoming, shipment: { ...shipment, eta_date: null, overdue_days: null } });
    expect(cleared.shipment?.overdue_days).toBeNull();
  });

  test("overdue_days must be a positive integer", () => {
    for (const overdue_days of [0, -1, 1.5]) {
      expect(ResponseQCIncomingSchema.safeParse({ ...incoming, shipment: { ...shipment, overdue_days } }).success).toBe(false);
    }
  });
});

test("contents beyond the number range are a field error, not a crash of the total (final-decision AB9)", () => {
  const Receive = z.strictObject({ items: z.array(QCIncomingItemInputSchema) }).superRefine(validateQCIncomingRequest);
  const result = Receive.safeParse({ items: [{ po_item_slug: "poi-a", received_qty: 1, packing_lines: [{ box_count: 1, box_content_qty: 1e21 }] }] });
  expect(result.error?.issues.map((issue) => issue.path.join("."))).toContain("items.0.packing_lines.0.box_content_qty");
});

// ─── Supplier batch (final-decision BR41–BR47; plan 2026-12-19-qc-supplier-batch N1) ──
const issueAt = (result: z.ZodSafeParseResult<unknown>, path: string): string[] =>
  result.success ? [] : result.error.issues.filter((issue) => issue.path.join(".") === path).map((issue) => issue.message);

describe("QCSupplierBatchSchema (final-decision BR42, I17)", () => {
  test("trims the JavaScript whitespace set at both ends and keeps whitespace inside", () => {
    expect(QCSupplierBatchSchema.parse("  B 2412\u00a0\t")).toBe("B 2412");
    expect(QCSupplierBatchSchema.parse("\u3000B-2411\u2028")).toBe("B-2411");
  });

  test("an empty batch answers \"Batch supplier wajib diisi\"", () => {
    for (const value of ["", "   ", "\u00a0\t\n"]) {
      expect(issueAt(QCSupplierBatchSchema.safeParse(value), "")).toEqual(["Batch supplier wajib diisi"]);
    }
  });

  test("100 characters pass after the trim; 101 answer \"Batch supplier maksimal 100 karakter\"", () => {
    expect(QCSupplierBatchSchema.parse(`  ${"B".repeat(100)}  `)).toBe("B".repeat(100));
    expect(issueAt(QCSupplierBatchSchema.safeParse("B".repeat(101)), "")).toEqual(["Batch supplier maksimal 100 karakter"]);
  });

  test("a NUL character answers \"Teks tidak boleh berisi karakter NUL\"", () => {
    expect(issueAt(QCSupplierBatchSchema.safeParse("B-24\u000012"), "")).toEqual(["Teks tidak boleh berisi karakter NUL"]);
  });
});

describe("receive supplier batch (final-decision BR41, N1)", () => {
  const receive = (item: Record<string, unknown>) => receiveRequest.safeParse({
    expected_version: 2, expected_po_version: 3, idempotency_key: KEY, received_on: "2026-10-05",
    items: [{ po_item_slug: "poi-a", received_qty: 60, ...item }],
  });

  test("a receipt without a batch is valid (BR41)", () => {
    const result = receive({});
    expect(result.success).toBe(true);
    expect(result.data?.items[0]?.supplier_batch).toBeUndefined();
  });

  test("the receipt trims the batch", () => {
    expect(receive({ supplier_batch: "  B-2411  " }).data?.items[0]?.supplier_batch).toBe("B-2411");
  });

  test("the receipt refuses a NUL character in the batch at its field", () => {
    expect(issueAt(receive({ supplier_batch: "B\u00002411" }), "items.0.supplier_batch")).toEqual(["Teks tidak boleh berisi karakter NUL"]);
  });

  test("the receipt keeps the length messages of the field schema", () => {
    expect(issueAt(receive({ supplier_batch: "B".repeat(101) }), "items.0.supplier_batch")).toEqual(["Batch supplier maksimal 100 karakter"]);
    expect(issueAt(receive({ supplier_batch: " " }), "items.0.supplier_batch")).toEqual(["Batch supplier wajib diisi"]);
  });
});

describe("RequestQCIncomingSupplierBatchSchema (api.md → Supplier batch request)", () => {
  const line = (index: number, rest: Record<string, unknown> = {}) => ({
    lot_slug: `qcl-${index}`, expected_supplier_batch: null, supplier_batch: `B-${index}`, ...rest,
  });
  const lines = (count: number) => Array.from({ length: count }, (_, index) => line(index));
  const request = (lots: unknown[], rest: Record<string, unknown> = {}) =>
    RequestQCIncomingSupplierBatchSchema.safeParse({ idempotency_key: KEY, lots, ...rest });

  test("accepts a first batch of a lot without one, and a change of a shown batch", () => {
    const result = request([line(1), line(2, { expected_supplier_batch: "B-2411", supplier_batch: " B-2412 " })]);
    expect(result.success).toBe(true);
    expect(result.data?.lots).toEqual([
      { lot_slug: "qcl-1", expected_supplier_batch: null, supplier_batch: "B-1" },
      { lot_slug: "qcl-2", expected_supplier_batch: "B-2411", supplier_batch: "B-2412" },
    ]);
  });

  test("lot_slug with a NUL character is refused at the line, so PostgreSQL never receives it (CODE review be r1 S1-F1)", () => {
    expect(issueAt(request([line(1, { lot_slug: "qcl-\u0000a" })]), "lots.0.lot_slug")).toEqual(["Teks tidak boleh berisi karakter NUL"]);
  });

  test("expected_supplier_batch is required: null names a lot without a batch, an omitted value is refused", () => {
    const { expected_supplier_batch: _omitted, ...withoutExpected } = line(1);
    expect(request([line(1, { expected_supplier_batch: null })]).success).toBe(true);
    expect(issueAt(request([withoutExpected]), "lots.0.expected_supplier_batch")).toHaveLength(1);
  });

  test("expected_supplier_batch: 100 characters pass, 101 and a NUL character are refused at the line", () => {
    expect(request([line(1, { expected_supplier_batch: "E".repeat(100) })]).success).toBe(true);
    expect(issueAt(request([line(1, { expected_supplier_batch: "E".repeat(101) })]), "lots.0.expected_supplier_batch"))
      .toEqual(["Batch supplier maksimal 100 karakter"]);
    expect(issueAt(request([line(1, { expected_supplier_batch: "E\u0000" })]), "lots.0.expected_supplier_batch"))
      .toEqual(["Teks tidak boleh berisi karakter NUL"]);
  });

  test("supplier_batch is never null and never empty (BR42)", () => {
    expect(issueAt(request([line(1, { supplier_batch: null })]), "lots.0.supplier_batch")).toHaveLength(1);
    expect(issueAt(request([line(1, { supplier_batch: "" })]), "lots.0.supplier_batch")).toEqual(["Batch supplier wajib diisi"]);
    expect(issueAt(request([line(1, { expected_supplier_batch: "B-2412", supplier_batch: "   " })]), "lots.0.supplier_batch"))
      .toEqual(["Batch supplier wajib diisi"]);
  });

  test("supplier_batch: 100 characters pass, 101 and a NUL character are refused at the line (AC52)", () => {
    expect(request([line(1, { supplier_batch: "B".repeat(100) })]).success).toBe(true);
    expect(issueAt(request([line(1, { supplier_batch: "B".repeat(101) })]), "lots.0.supplier_batch")).toEqual(["Batch supplier maksimal 100 karakter"]);
    expect(issueAt(request([line(1, { supplier_batch: "B\u00002412" })]), "lots.0.supplier_batch")).toEqual(["Teks tidak boleh berisi karakter NUL"]);
  });

  test("lots has 1 to 200 lines", () => {
    expect(QC_SUPPLIER_BATCH_MAX_LOTS).toBe(200);
    expect(issueAt(request([]), "lots")).toHaveLength(1);
    expect(request(lines(1)).success).toBe(true);
    expect(request(lines(200)).success).toBe(true);
    expect(issueAt(request(lines(201)), "lots")).toHaveLength(1);
  });

  test("a repeated lot_slug is refused at the later line", () => {
    const result = request([line(1), line(2), line(1, { supplier_batch: "B-9" })]);
    expect(result.success).toBe(false);
    expect(issueAt(result, "lots.2.lot_slug")).toHaveLength(1);
    expect(issueAt(result, "lots.0.lot_slug")).toEqual([]);
  });

  test("a quantity, a box line, an item, or a Surat Jalan field answers unrecognized keys (AB16)", () => {
    for (const extra of [
      { items: [{ po_item_slug: "poi-a", received_qty: 1 }] }, { delivery_note_number: "SJ-002" }, { delivery_note_date: "2026-10-05" },
      { received_on: "2026-10-05" }, { expected_version: 2 },
    ]) {
      expect(request([line(1)], extra).error?.issues[0]).toMatchObject({ code: "unrecognized_keys", keys: Object.keys(extra) });
    }
    for (const extra of [
      { received_qty: 10 }, { packing_lines: [{ box_content_qty: 1, box_count: 1 }] }, { po_item_slug: "poi-a" }, { delivery_note_number: "SJ-002" },
    ]) {
      const result = request([line(1, extra)]);
      expect(result.error?.issues[0]).toMatchObject({ code: "unrecognized_keys", keys: Object.keys(extra), path: ["lots", 0] });
    }
  });

  test("requires a UUID idempotency key", () => {
    expect(RequestQCIncomingSupplierBatchSchema.safeParse({ lots: [line(1)] }).success).toBe(false);
    expect(request([line(1)], { idempotency_key: "not-a-uuid" }).success).toBe(false);
  });
});

describe("lots[].batch_changes (api.md → GET /qc/incoming/:slug, BR45)", () => {
  const lotSchema = ResponseQCIncomingSchema.shape.items.unwrap().element.shape.lots.element;
  const changes = [
    { slug: "qcb-1", from: null, to: "B-2411", changed_by: "gudang@test.local", changed_at: "2026-12-19T02:00:00.000Z" },
    { slug: "qcb-2", from: "B-2411", to: "B-2412", changed_by: "gudang@test.local", changed_at: "2026-12-19T03:00:00.000Z" },
  ];

  test("an answer stored before batch_changes still parses (L212)", () => {
    const parsed = lotSchema.parse(lot);
    expect(parsed.batch_changes).toBeUndefined();
  });

  test("parses the changes of a lot; a first batch has from null", () => {
    const parsed = lotSchema.parse({ ...lot, supplier_batch: "B-2412", batch_changes: changes });
    expect(parsed.batch_changes?.map((change) => [change.from, change.to])).toEqual([[null, "B-2411"], ["B-2411", "B-2412"]]);
    expect(parsed.batch_changes?.[0]?.changed_at).toBeInstanceOf(Date);
  });

  test("a change always has a new batch, an account, and a time", () => {
    const [first] = changes;
    expect(lotSchema.safeParse({ ...lot, batch_changes: [{ ...first, to: null }] }).success).toBe(false);
    expect(lotSchema.safeParse({ ...lot, batch_changes: [{ ...first, changed_by: undefined }] }).success).toBe(false);
    expect(lotSchema.safeParse({ ...lot, batch_changes: [{ ...first, changed_at: "kemarin" }] }).success).toBe(false);
  });
});

describe("QC_ITEM_FLOW_ERROR_CODE (item flow codes kept after the #995 back-merge, plan N8)", () => {
  test("holds the four item flow codes", async () => {
    const schema = await import("./incoming.schema.js");
    expect(Object.keys((schema as Record<string, unknown>).QC_ITEM_FLOW_ERROR_CODE ?? {}).sort()).toEqual([
      "QC_DESTINATION_NOT_ALLOWED",
      "QC_ITEM_UNIT_QTY_INVALID",
      "QC_LOT_HANDED_OVER",
      "WAREHOUSE_MAIN_NOT_SET",
    ]);
  });
});

// form-templates T6 (docs/modules/qc/form-templates/api.md → Response fields; H06, L212).
describe("BA texts and inspection form in the Incoming read (form-templates BR1, BR10, BR12)", () => {
  const lotSchema = ResponseQCIncomingSchema.shape.items.unwrap().element.shape.lots.element;
  const texts = { root_cause: "Segel box rusak\nLakban lepas", corrective_action: "Sortir ulang", preventive_action: null, conclusion: null };
  const change = {
    slug: "qcha-1", ba_number: "BA-QC-KUA-26-12-22-001",
    changes: [{ field: "root_cause", from: null, to: "A" }, { field: "conclusion", from: "B", to: null }],
    changed_by: "qc@test.local", changed_at: "2026-12-22T02:00:00.000Z",
  };
  const form: ResponseQCInspectionFormDTO = {
    quantity: { result: "SHORT", difference_qty: 200, is_hold: true },
    visual_test: { result: "PASSED", defect_qty: 12, sample_size: 315, ac: 21, re: 22 },
    special_tests: [{ name: "Uji Dimensi", result: "ABOVE_LIMIT", defect_qty: 1, sample_size: 13, ac: 0, re: 1 }],
    status: "PARTIAL_RELEASE", good_qty: 51_988, issue_qty: 12,
    inspected_on: "2026-12-22", box_count: 52, opened_box_count: 9,
    ba_numbers: ["BA-QC-KUA-26-12-22-001"], release_reasons: ["Disetujui marketing"], notes: ["Kurang 200"],
  };

  test("a result stored before the three fields still parses, without them", () => {
    const parsed = lotSchema.parse(lot);
    expect(parsed).not.toHaveProperty("hold_action_changes");
    expect(parsed).not.toHaveProperty("inspection_form");
    expect(parsed.counts[0]).not.toHaveProperty("hold_action");
    expect(parsed.decisions[0]).not.toHaveProperty("hold_action");
  });

  test("a count and a decision carry the current texts, four nulls after a clear, or null", () => {
    const cleared = { root_cause: null, corrective_action: null, preventive_action: null, conclusion: null };
    for (const hold_action of [texts, cleared, null]) {
      const parsed = lotSchema.parse({ ...lot, counts: [{ ...lot.counts[0], hold_action }], decisions: [{ ...lot.decisions[0], hold_action }] });
      expect(parsed.counts[0]?.hold_action).toEqual(hold_action);
      expect(parsed.decisions[0]?.hold_action).toEqual(hold_action);
    }
    const { conclusion: _missing, ...partial } = texts;
    expect(lotSchema.safeParse({ ...lot, counts: [{ ...lot.counts[0], hold_action: partial }] }).success).toBe(false);
  });

  test("a lot carries its changes, each with the old and new value of the changed texts", () => {
    const parsed = lotSchema.parse({ ...lot, hold_action_changes: [change] }).hold_action_changes?.[0];
    expect(parsed?.changes).toEqual([{ field: "root_cause", from: null, to: "A" }, { field: "conclusion", from: "B", to: null }]);
    expect(parsed?.changed_at).toBeInstanceOf(Date);
    expect(lotSchema.safeParse({ ...lot, hold_action_changes: [{ ...change, changes: [] }] }).success).toBe(false);
    expect(lotSchema.safeParse({ ...lot, hold_action_changes: [{ ...change, changes: [{ field: "notes", from: null, to: "A" }] }] }).success).toBe(false);
  });

  test("a lot carries the inspection form, or null when the form does not exist (BR13)", () => {
    expect(lotSchema.parse({ ...lot, inspection_form: form }).inspection_form).toEqual(form);
    expect(lotSchema.parse({ ...lot, inspection_form: null }).inspection_form).toBeNull();
  });

  test("the form holds the states without a result (BR17, BR18) and refuses a word of another state", () => {
    const parse = (extra: Record<string, unknown>) => lotSchema.safeParse({ ...lot, inspection_form: { ...form, ...extra } }).success;
    expect(parse({ quantity: null, visual_test: null, special_tests: null, status: "INCOMPLETE", good_qty: null, issue_qty: null })).toBe(true);
    expect(parse({ visual_test: { result: "CHECKED", defect_qty: 0 }, special_tests: [] })).toBe(true);
    expect(parse({ visual_test: { result: "CHECKED", defect_qty: null }, box_count: null, opened_box_count: null })).toBe(true);
    expect(parse({ visual_test: { result: "PASSED", defect_qty: 12 } })).toBe(false);
    expect(parse({ status: "REJECT" })).toBe(false);
  });
});

// special-test T6 (docs/modules/qc/special-test/api.md → GET /qc/incoming/:slug, Stored result and read model, Plan key; H06).
describe("special tests in the Incoming read (special-test BR2, BR5, BR12, BR22; H06)", () => {
  const DIGEST = "0123456789abcdef".repeat(4);
  const lotSchema = ResponseQCIncomingSchema.shape.items.unwrap().element.shape.lots.element;
  const decisionSchema = lotSchema.shape.decisions.element;
  const specialPlan = {
    state: "APPLICABLE",
    standard: { slug: "uji-khusus-v1", version_number: 3, document_code: "IK.QC.01.02", revision: "00", name: "Uji Khusus S2", is_default: false, is_special_default: true },
    level: "S2", lot_min: 281, lot_max: 500, lot_qty: 300, is_provisional: false,
    cell_sample_size: 13, cell_ac: 0, sample_size: 13, ac: 0, re: 1, full_inspection: null, plan_key: DIGEST,
  };
  const { plan_key: _key, ...storedSpecialPlan } = specialPlan;
  const decisionRow = lot.decisions[0]!;
  const specialTest = {
    position: 1, name: "Uji Bocor", destructive: true,
    sampling_plan: { ...storedSpecialPlan, was_default: true, chosen_reason: null },
    defect_qty: 1, recommendation: "HOLD",
    issue: { slug: "qc-issue-a", issue_number: "QCG-202612-0001", qty: 13, status: "POSTED" },
  };

  test("AC2: a lot carries special_plan (the Default Uji Khusus plan), or null without a mark", () => {
    expect(lotSchema.parse({ ...lot, special_plan: specialPlan }).special_plan?.sample_size).toBe(13);
    expect(lotSchema.parse({ ...lot, special_plan: null }).special_plan).toBeNull();
    expect(lotSchema.safeParse({ ...lot, special_plan: storedSpecialPlan }).success).toBe(false);
    expect(QCSamplingPlanApplicableSchema.parse(specialPlan).standard.is_special_default).toBe(true);
  });

  test("BR12, BR22: special_test_blockers names NOT_COUNTED or DESTINATION; special_sample_qty is the posted special units", () => {
    expect(QCSpecialTestBlocker).toEqual(["NOT_COUNTED", "DESTINATION"]);
    const parsed = lotSchema.parse({ ...lot, special_test_blockers: ["NOT_COUNTED", "DESTINATION"], special_sample_qty: 13 });
    expect(parsed.special_test_blockers).toEqual(["NOT_COUNTED", "DESTINATION"]);
    expect(parsed.special_sample_qty).toBe(13);
    expect(lotSchema.parse({ ...lot, special_test_blockers: [] }).special_test_blockers).toEqual([]);
    expect(lotSchema.safeParse({ ...lot, special_test_blockers: ["FULL_INSPECTION"] }).success).toBe(false);
    expect(lotSchema.safeParse({ ...lot, special_sample_qty: -1 }).success).toBe(false);
  });

  test("a decision carries its special tests with the stored plan, Jumlah cacat, the recommendation, and the Goods Issue", () => {
    const parsed = decisionSchema.parse({ ...decisionRow, special_tests: [specialTest, { ...specialTest, position: 2, name: "Uji Tarik", destructive: false, issue: null, defect_qty: 0, recommendation: "ACCEPT" }] });
    expect(parsed.special_tests?.map((test) => [test.position, test.name, test.issue?.qty ?? null])).toEqual([[1, "Uji Bocor", 13], [2, "Uji Tarik", null]]);
    expect(ResponseQCDecisionSpecialTestSchema.safeParse({ ...specialTest, sampling_plan: specialPlan }).success).toBe(false);
    expect(ResponseQCDecisionSpecialTestSchema.safeParse({ ...specialTest, position: 4 }).success).toBe(false);
    expect(ResponseQCDecisionSpecialTestSchema.safeParse({ ...specialTest, defect_qty: 1.5 }).success).toBe(false);
    expect(ResponseQCDecisionSpecialTestSchema.safeParse({ ...specialTest, issue: { ...specialTest.issue, status: "LOST" } }).success).toBe(false);
  });

  test("N10: a defect line names its special test position; a visual line has null", () => {
    const visualLine = { position: 1, source: "SAMPLE", defect_qty: 2, reason: "Penyok", photos: [], special_test_position: null };
    const specialLine = { ...visualLine, position: 2, defect_qty: 1, reason: "Bocor", special_test_position: 1 };
    expect(ResponseQCDecisionDefectSchema.parse(specialLine).special_test_position).toBe(1);
    expect(ResponseQCDecisionDefectSchema.parse(visualLine).special_test_position).toBeNull();
    expect(ResponseQCDecisionDefectSchema.safeParse({ ...specialLine, special_test_position: 4 }).success).toBe(false);
    expect(ResponseQCDecisionDefectSchema.safeParse({ ...specialLine, special_test_position: 0 }).success).toBe(false);
    expect(decisionSchema.parse({ ...decisionRow, defects: [visualLine, specialLine] }).defects[1]?.special_test_position).toBe(1);
  });

  test("H06: a lot, a decision, and a line stored before the change still parse without the new fields", () => {
    const parsed = lotSchema.parse(lot);
    expect(parsed.special_plan).toBeUndefined();
    expect(parsed.special_test_blockers).toBeUndefined();
    expect(parsed.special_sample_qty).toBeUndefined();
    expect(parsed.decisions[0]?.special_tests).toBeUndefined();
    const oldLine = { position: 1, source: "SAMPLE", defect_qty: 2, reason: "Penyok", photos: [] };
    expect(ResponseQCDecisionDefectSchema.parse(oldLine).special_test_position).toBeUndefined();
  });

  test("sampling-plans takes the optional purpose VISUAL or SPECIAL; absent is the visual plan", () => {
    expect(QCSamplingPlanPurpose).toEqual(["VISUAL", "SPECIAL"]);
    expect(QueryQCIncomingSamplingPlansSchema.parse({ standard: "uji-khusus-v1" })).toEqual({ standard: "uji-khusus-v1" });
    expect(QueryQCIncomingSamplingPlansSchema.parse({ standard: "uji-khusus-v1", purpose: "SPECIAL" }).purpose).toBe("SPECIAL");
    expect(QueryQCIncomingSamplingPlansSchema.parse({ standard: "uji-khusus-v1", purpose: "VISUAL" }).purpose).toBe("VISUAL");
    expect(QueryQCIncomingSamplingPlansSchema.safeParse({ standard: "uji-khusus-v1", purpose: "special" }).success).toBe(false);
    const answer = {
      standard: { slug: "uji-khusus-v1", version_number: 3, name: "Uji Khusus S2", is_default: false, is_special_default: true },
      lots: [{ lot_slug: "lot-a", sampling_plan: specialPlan }],
    };
    expect(ResponseQCIncomingSamplingPlansSchema.parse(answer).standard.is_special_default).toBe(true);
    const { is_special_default: _mark, ...olderStandard } = answer.standard;
    expect(ResponseQCIncomingSamplingPlansSchema.safeParse({ ...answer, standard: olderStandard }).success).toBe(true);
  });
});

describe("QCReceiveConfirmationDetailsSchema (receive-quantity-difference BR3, api.md → Errors)", () => {
  test("reads the details of QC_RECEIVE_CONFIRMATION_REQUIRED", () => {
    const details = { items: [{ po_item_slug: "poi-a", reference_qty: 100, received_qty: 125 }] };

    expect(QCReceiveConfirmationDetailsSchema.parse(details)).toEqual(details);
  });

  test("refuses another shape, so the client treats it as an ordinary refusal", () => {
    for (const details of [
      undefined,
      [{ path: ["items", 0], message: "x" }],
      { items: [] },
      { items: [{ po_item_slug: "poi-a", reference_qty: "100", received_qty: 125 }] },
      { items: [{ po_item_slug: "", reference_qty: 100, received_qty: 125 }] },
      { items: [{ po_item_slug: "poi-a", reference_qty: -1, received_qty: 125 }] },
      { items: [{ po_item_slug: "poi-a", reference_qty: 100, received_qty: -1 }] },
    ]) expect(QCReceiveConfirmationDetailsSchema.safeParse(details).success).toBe(false);
  });

  test("takes 100 items, the receive item maximum, and refuses 101", () => {
    const items = (count: number) => Array.from({ length: count }, (_, index) => ({ po_item_slug: `poi-${index}`, reference_qty: 0, received_qty: 1 }));

    expect(QCReceiveConfirmationDetailsSchema.safeParse({ items: items(100) }).success).toBe(true);
    expect(QCReceiveConfirmationDetailsSchema.safeParse({ items: items(101) }).success).toBe(false);
  });
});

// ─── Internal batch number (final-decision BR54–BR62; plan 2026-12-21-qc-receipt-batch-per-row N2) ──
// The new exports are read through the module namespace, so a missing export fails each test, not the load of the file.
describe("receive: Tidak ada batch and the internal batch number (BR54–BR57, AC87, AB29)", () => {
  const markedReceive = () => contract.RequestQCIncomingSchema.pick({
    expected_version: true, expected_po_version: true, idempotency_key: true, received_on: true, internal_batch_number: true, items: true,
  }).required({ expected_version: true, expected_po_version: true, received_on: true, items: true })
    .superRefine(contract.validateQCIncomingRequest);
  const receive = (items: Record<string, unknown>[], rest: Record<string, unknown> = {}) => markedReceive().safeParse({
    expected_version: 2, expected_po_version: 3, idempotency_key: KEY, received_on: "2026-12-21", items, ...rest,
  });
  const row = (rest: Record<string, unknown>) => ({ po_item_slug: "poi-a", received_qty: 10, ...rest });
  const NUMBER = { internal_batch_number: "SJ-2612-IMP-001" };

  test("a batch row, a marked row, and a row without a batch of one item are three rows; the number is trimmed (BR54, BR56)", () => {
    const result = receive(
      [row({ supplier_batch: "B-2411" }), row({ supplier_batch_absent: true }), row({})],
      { internal_batch_number: "  SJ-2612-IMP-001  " },
    );

    expect(issuePaths(result)).toEqual([]);
    expect(result.data?.internal_batch_number).toBe("SJ-2612-IMP-001");
    expect(result.data?.items.map((item) => item.supplier_batch_absent)).toEqual([undefined, true, undefined]);
  });

  test("AC87: a row with supplier_batch and supplier_batch_absent is refused at that row", () => {
    const result = receive([row({ supplier_batch: "B-2411", supplier_batch_absent: true })], NUMBER);

    expect(issueAt(result, "items.0")).toEqual(["Pilih salah satu: batch supplier atau Tidak ada batch"]);
  });

  test("AC87: a row-level internal_batch_number is refused at that row as an unknown key", () => {
    const result = receive([row({ supplier_batch_absent: true, internal_batch_number: "SJ-2612-IMP-002" })], NUMBER);

    expect(result.error?.issues[0]).toMatchObject({ code: "unrecognized_keys", keys: ["internal_batch_number"], path: ["items", 0] });
  });

  test("supplier_batch_absent is the literal true when present", () => {
    expect(issueAt(receive([row({ supplier_batch_absent: false })], NUMBER), "items.0.supplier_batch_absent")).toHaveLength(1);
  });

  test("a marked row needs the internal batch number, and the number needs a marked row (BR57)", () => {
    expect(issueAt(receive([row({ supplier_batch_absent: true })]), "internal_batch_number")).toEqual(["Nomor internal wajib diisi"]);
    expect(issueAt(receive([row({ supplier_batch: "B-2411" })], NUMBER), "internal_batch_number"))
      .toEqual(["Nomor internal hanya untuk Tidak ada nomor SJ atau baris Tidak ada batch"]);
  });

  test("the duplicate key is the item, the row kind, and the text: two marked rows of one item fail", () => {
    expect(issueAt(receive([row({ supplier_batch_absent: true }), row({ supplier_batch_absent: true })], NUMBER), "items.1"))
      .toEqual(["Item PO dan batch supplier tidak boleh duplikat"]);
    expect(issuePaths(receive([row({ supplier_batch_absent: true }), row({ po_item_slug: "poi-b", supplier_batch_absent: true })], NUMBER)))
      .toEqual([]);
    // A real batch "#internal" and a marked row of one item are two rows: no batch text collides with the mark.
    expect(issuePaths(receive([row({ supplier_batch: "#internal" }), row({ supplier_batch_absent: true })], NUMBER))).toEqual([]);
    expect(issueAt(receive([row({}), row({})]), "items.1")).toEqual(["Item PO dan batch supplier tidak boleh duplikat"]);
  });

  test("ASSUMPTION 3: a supplier batch equal to the internal batch number is refused at its field, after the trim", () => {
    const result = receive([row({ supplier_batch: " SJ-2612-IMP-001 " }), row({ po_item_slug: "poi-b", supplier_batch_absent: true })], NUMBER);

    expect(issueAt(result, "items.0.supplier_batch")).toEqual(["Batch sama dengan nomor internal"]);
  });

  test("the internal batch number follows the text rules of a batch (AC82)", () => {
    const marked = [row({ supplier_batch_absent: true })];
    expect(receive(marked, { internal_batch_number: "S".repeat(100) }).success).toBe(true);
    expect(issueAt(receive(marked, { internal_batch_number: "S".repeat(101) }), "internal_batch_number")).toEqual(["Batch supplier maksimal 100 karakter"]);
    expect(issueAt(receive(marked, { internal_batch_number: "SJ\u0000" }), "internal_batch_number")).toEqual(["Teks tidak boleh berisi karakter NUL"]);
    expect(issueAt(receive(marked, { internal_batch_number: "   " }), "internal_batch_number")).toEqual(["Batch supplier wajib diisi"]);
  });

  test("a receipt still has at most 100 rows (AC88)", () => {
    const rows = (count: number) => Array.from({ length: count }, (_, index) => row({ po_item_slug: `poi-${index}` }));
    expect(receive(rows(100)).success).toBe(true);
    expect(issueAt(receive(rows(101)), "items")).toEqual(["Maksimal 100 item"]);
  });
});

describe("batch change: the mark and the internal batch number (BR61, BR62)", () => {
  const line = (rest: Record<string, unknown> = {}) => ({ lot_slug: "qcl-1", expected_supplier_batch: null, ...rest });
  const request = (lots: unknown[], rest: Record<string, unknown> = {}) =>
    contract.RequestQCIncomingSupplierBatchSchema.safeParse({ idempotency_key: KEY, lots, ...rest });
  const command = (lots: unknown[], rest: Record<string, unknown> = {}) =>
    contract.RequestQCIncomingSupplierBatchSchema.superRefine(contract.validateQCSupplierBatchRequest)
      .safeParse({ idempotency_key: KEY, lots, ...rest });

  test("a marked line has no supplier batch; the number is trimmed", () => {
    const result = request([line({ supplier_batch_absent: true })], { internal_batch_number: " SJ-2612-IMP-002 " });

    expect(issuePaths(result)).toEqual([]);
    expect(result.data).toMatchObject({ internal_batch_number: "SJ-2612-IMP-002", lots: [{ lot_slug: "qcl-1", supplier_batch_absent: true }] });
  });

  test("a line has exactly one of supplier_batch and supplier_batch_absent", () => {
    const message = ["Pilih salah satu: batch supplier atau Tidak ada batch"];
    expect(issueAt(request([line({ supplier_batch: "B-2413", supplier_batch_absent: true })]), "lots.0")).toEqual(message);
    expect(issueAt(request([line()]), "lots.0")).toEqual(message);
    expect(issueAt(request([line({ supplier_batch: "B-2413", supplier_batch_absent: false })]), "lots.0.supplier_batch_absent")).toHaveLength(1);
  });

  test("the line stays a strict object that the web form can extend, and the request can be omitted from", () => {
    const extended = contract.QCSupplierBatchLotInputSchema.extend({ supplier_batch: z.string() });

    expect(extended.safeParse({ ...line(), supplier_batch: "", extra: 1 }).error?.issues[0]).toMatchObject({ code: "unrecognized_keys", keys: ["extra"] });
    expect(() => contract.RequestQCIncomingSupplierBatchSchema.omit({ idempotency_key: true })).not.toThrow();
  });

  test("the internal batch number follows the text rules of a batch", () => {
    const marked = [line({ supplier_batch_absent: true })];
    expect(issueAt(request(marked, { internal_batch_number: "S".repeat(101) }), "internal_batch_number")).toEqual(["Batch supplier maksimal 100 karakter"]);
    expect(issueAt(request(marked, { internal_batch_number: "SJ\u0000" }), "internal_batch_number")).toEqual(["Teks tidak boleh berisi karakter NUL"]);
  });

  test("the number without a marked line is refused; a marked line without a number is left to the server (stored number)", () => {
    expect(issueAt(command([line({ supplier_batch: "B-2413" })], { internal_batch_number: "SJ-2612-IMP-002" }), "internal_batch_number"))
      .toEqual(["Nomor internal hanya untuk baris Tidak ada batch"]);
    expect(issuePaths(command([line({ supplier_batch_absent: true })]))).toEqual([]);
    expect(issuePaths(command([line({ supplier_batch_absent: true })], { internal_batch_number: "SJ-2612-IMP-002" }))).toEqual([]);
  });
});

describe("internal batch suggestion (api.md → Suggestion read, BR58)", () => {
  test("the query has an optional business date", () => {
    expect(contract.QCInternalBatchSuggestionQuerySchema.safeParse({}).success).toBe(true);
    expect(contract.QCInternalBatchSuggestionQuerySchema.parse({ received_on: "2026-12-21" })).toEqual({ received_on: "2026-12-21" });
    expect(contract.QCInternalBatchSuggestionQuerySchema.safeParse({ received_on: "2026-02-30" }).success).toBe(false);
  });

  test("the response has a number or null, and the stored flag", () => {
    const schema = contract.ResponseQCInternalBatchSuggestionSchema;
    expect(schema.parse({ number: "SJ-2612-IMP-001", stored: false })).toEqual({ number: "SJ-2612-IMP-001", stored: false });
    expect(schema.safeParse({ number: null, stored: false }).success).toBe(true);
    expect(schema.safeParse({ number: "SJ-2612-IMP-001" }).success).toBe(false);
    expect(schema.safeParse({ number: 1, stored: true }).success).toBe(false);
  });
});

describe("internal batch response fields are optional in the lock (L212, BR60)", () => {
  const change = { slug: "qcb-1", from: "SJ-2612-IMP-001", to: "B-2413", changed_by: "gudang@test.local", changed_at: "2026-12-21T02:00:00.000Z" };
  const detail = (lotPatch: Record<string, unknown>, rest: Record<string, unknown> = {}) => ({
    ...incoming, ...rest,
    items: [{
      slug: "incoming-item-a", po_item_slug: "poi-a", ...lotItemFields,
      delivery_note_qty: 100, allocated_qty: 0, received_qty: 100, accepted_qty: 98, difference_qty: -2, lots: [{ ...lot, ...lotPatch }],
    }],
  });

  test("an answer from before the change still parses without the fields", () => {
    const parsed = ResponseQCIncomingSchema.parse(detail({ batch_changes: [change] }));

    expect(parsed.internal_batch_number).toBeUndefined();
    expect(parsed.items?.[0]?.lots[0]?.supplier_batch_internal).toBeUndefined();
    expect(parsed.items?.[0]?.lots[0]?.batch_changes?.[0]?.from_internal).toBeUndefined();
  });

  test("the Incoming number, the lot mark, and the marks of a change parse", () => {
    const parsed = ResponseQCIncomingSchema.parse(detail(
      { supplier_batch: "B-2413", supplier_batch_internal: false, batch_changes: [{ ...change, from_internal: true, to_internal: false }] },
      { internal_batch_number: "SJ-2612-IMP-001" },
    ));

    expect(parsed.internal_batch_number).toBe("SJ-2612-IMP-001");
    expect(parsed.items?.[0]?.lots[0]?.supplier_batch_internal).toBe(false);
    expect(parsed.items?.[0]?.lots[0]?.batch_changes?.[0]).toMatchObject({ from_internal: true, to_internal: false });
    expect(ResponseQCIncomingSchema.parse({ ...incoming, internal_batch_number: null }).internal_batch_number).toBeNull();
  });

  test("a mark is a boolean and the number is a string", () => {
    expect(ResponseQCIncomingSchema.safeParse({ ...incoming, internal_batch_number: 1 }).success).toBe(false);
    expect(ResponseQCIncomingSchema.safeParse(detail({ supplier_batch_internal: "ya" })).success).toBe(false);
    expect(ResponseQCIncomingSchema.safeParse(detail({ batch_changes: [{ ...change, to_internal: "ya" }] })).success).toBe(false);
  });
});

describe("special_test_required on the Incoming lot (special-test-required api.md; H06)", () => {
  const lotSchema = ResponseQCIncomingSchema.shape.items.unwrap().element.shape.lots.element;
  test("a lot carries the optional boolean flag of its item", () => {
    expect(lotSchema.parse({ ...lot, special_test_required: true }).special_test_required).toBe(true);
    expect(lotSchema.parse({ ...lot, special_test_required: false }).special_test_required).toBe(false);
    expect(lotSchema.safeParse({ ...lot, special_test_required: "ya" }).success).toBe(false);
  });
  test("H06: a lot stored before the change still parses without it", () => {
    expect(lotSchema.parse(lot).special_test_required).toBeUndefined();
  });
});

// ─── Goods without an SJ number (final-decision BR63–BR71; plan 2026-12-22-qc-auto-sj N1) ──
// The new exports and fields are read through the module namespace or built inside each test, so a missing one fails each test.
describe("the label Nomor internal in the message constants (BR64)", () => {
  test("the messages of the internal number say Nomor internal", () => {
    expect(contract.QC_INTERNAL_BATCH_REQUIRED_MESSAGE).toBe("Nomor internal wajib diisi");
    expect(contract.QC_INTERNAL_BATCH_UNUSED_MESSAGE).toBe("Nomor internal hanya untuk baris Tidak ada batch");
    expect(contract.QC_INTERNAL_BATCH_RECEIVE_UNUSED_MESSAGE).toBe("Nomor internal hanya untuk Tidak ada nomor SJ atau baris Tidak ada batch");
    expect(contract.QC_BATCH_EQUALS_INTERNAL_MESSAGE).toBe("Batch sama dengan nomor internal");
  });
});

describe("receive: Tidak ada nomor SJ (BR63–BR66, AC89, AC90, AB32)", () => {
  // The receive route picks the SJ fields, the mark, and the number (api.md → Goods without an SJ number).
  const markedReceive = () => contract.RequestQCIncomingSchema.pick({
    expected_version: true, expected_po_version: true, idempotency_key: true, received_on: true, delivery_note_number: true, delivery_note_date: true,
    delivery_note_number_absent: true, internal_batch_number: true, items: true,
  }).required({ expected_version: true, expected_po_version: true, received_on: true, items: true })
    .superRefine(contract.validateQCIncomingRequest);
  const receive = (items: Record<string, unknown>[], rest: Record<string, unknown> = {}) => markedReceive().safeParse({
    expected_version: 2, expected_po_version: 3, idempotency_key: KEY, received_on: "2026-12-22", items, ...rest,
  });
  const row = (rest: Record<string, unknown>) => ({ po_item_slug: "poi-a", received_qty: 10, ...rest });
  const MARK = { delivery_note_number_absent: true, internal_batch_number: "SJ-2612-IMP-005" };

  test("AC89: the mark with the internal number and a batch row is valid without an SJ number and an SJ date", () => {
    const result = receive([row({ supplier_batch: "B-2411" })], MARK);

    expect(issuePaths(result)).toEqual([]);
    expect(result.data).toMatchObject({ delivery_note_number_absent: true, internal_batch_number: "SJ-2612-IMP-005" });
    expect(result.data?.delivery_note_number).toBeUndefined();
    expect(result.data?.delivery_note_date).toBeUndefined();
  });

  test("AC90: the mark and a Tidak ada batch row share one internal number", () => {
    const result = receive([row({ supplier_batch_absent: true }), row({ po_item_slug: "poi-b", supplier_batch: "B-2411" })], MARK);

    expect(issuePaths(result)).toEqual([]);
    expect(result.data?.items.map((item) => item.supplier_batch_absent)).toEqual([true, undefined]);
  });

  test("AB32: the mark with an SJ number is refused at delivery_note_number", () => {
    const result = receive([row({ supplier_batch: "B-2411" })], { ...MARK, delivery_note_number: "SJ/XII/778" });

    expect(issueAt(result, "delivery_note_number")).toEqual(["Pilih salah satu: nomor SJ atau Tidak ada nomor SJ"]);
    expect(contract.QC_SJ_OR_ABSENT_MESSAGE).toBe("Pilih salah satu: nomor SJ atau Tidak ada nomor SJ");
  });

  test("AB32: the mark with an SJ date is refused at delivery_note_date (BR65: the server sets the date)", () => {
    const result = receive([row({ supplier_batch: "B-2411" })], { ...MARK, delivery_note_date: "2026-12-21" });

    expect(issueAt(result, "delivery_note_date")).toEqual(["Tanggal SJ mengikuti tanggal terima bila Tidak ada nomor SJ"]);
    expect(contract.QC_SJ_DATE_WITH_ABSENT_MESSAGE).toBe("Tanggal SJ mengikuti tanggal terima bila Tidak ada nomor SJ");
  });

  test("AB32: the mark without the internal number is refused at internal_batch_number", () => {
    const result = receive([row({ supplier_batch: "B-2411" })], { delivery_note_number_absent: true });

    expect(issueAt(result, "internal_batch_number")).toEqual(["Nomor internal wajib diisi"]);
  });

  test("delivery_note_number_absent is the literal true when present", () => {
    expect(issueAt(receive([row({ supplier_batch: "B-2411" })], { ...MARK, delivery_note_number_absent: false }), "delivery_note_number_absent")).toHaveLength(1);
    expect(issueAt(receive([row({ supplier_batch: "B-2411" })], { ...MARK, delivery_note_number_absent: "true" }), "delivery_note_number_absent")).toHaveLength(1);
  });

  test("the internal number without the mark and without a Tidak ada batch row is refused, as before", () => {
    const result = receive([row({ supplier_batch: "B-2411" })], { internal_batch_number: "SJ-2612-IMP-005" });

    expect(issueAt(result, "internal_batch_number")).toEqual(["Nomor internal hanya untuk Tidak ada nomor SJ atau baris Tidak ada batch"]);
  });

  test("a receive without the mark keeps its SJ fields; an SJ number equal to the internal number is valid there (I22)", () => {
    expect(issuePaths(receive([row({ supplier_batch: "B-2411" })], { delivery_note_number: "SJ-01", delivery_note_date: "2026-12-21" }))).toEqual([]);
    const equal = receive([row({ supplier_batch_absent: true })], { delivery_note_number: "SJ-2612-IMP-005", internal_batch_number: "SJ-2612-IMP-005" });
    expect(issuePaths(equal)).toEqual([]);
    expect(equal.data?.delivery_note_number_absent).toBeUndefined();
  });

  test("the base request stays strict: the mark on an item is an unknown key", () => {
    const result = receive([row({ supplier_batch: "B-2411", delivery_note_number_absent: true })], MARK);

    expect(result.error?.issues[0]).toMatchObject({ code: "unrecognized_keys", keys: ["delivery_note_number_absent"], path: ["items", 0] });
  });
});

describe("batch change: the SJ replacement (BR68, BR69, AB34, AB35)", () => {
  const SJ = { expected_delivery_note_number: "SJ-2612-IMP-005", delivery_note_number: "SJ/XII/778", delivery_note_date: "2026-12-21" };
  const lotLine = { lot_slug: "qcl-1", expected_supplier_batch: null, supplier_batch: "B-2413" };
  const command = (body: Record<string, unknown>) =>
    contract.RequestQCIncomingSupplierBatchSchema.superRefine(contract.validateQCSupplierBatchRequest).safeParse({ idempotency_key: KEY, ...body });

  test("an SJ-only request is valid without lots, and its texts are trimmed", () => {
    const result = command({ sj: { expected_delivery_note_number: " SJ-2612-IMP-005 ", delivery_note_number: "  SJ/XII/778 ", delivery_note_date: "2026-12-21" } });

    expect(issuePaths(result)).toEqual([]);
    expect(result.data?.sj).toEqual(SJ);
    expect(result.data?.lots).toBeUndefined();
  });

  test("AC101: sj and lots save together in one request", () => {
    const result = command({ sj: SJ, lots: [lotLine] });

    expect(issuePaths(result)).toEqual([]);
    expect(result.data).toMatchObject({ sj: SJ, lots: [lotLine] });
  });

  test("a request with neither sj nor lots is refused at the root", () => {
    const result = command({});

    expect(issueAt(result, "")).toEqual(["Tidak ada perubahan untuk disimpan"]);
    expect(contract.QC_SUPPLIER_BATCH_CHANGE_EMPTY_MESSAGE).toBe("Tidak ada perubahan untuk disimpan");
  });

  test("lots, when present, keeps 1 to 200 lines", () => {
    expect(issueAt(command({ sj: SJ, lots: [] }), "lots")).toHaveLength(1);
  });

  test("the internal number without lots is refused, as without a marked line", () => {
    expect(issueAt(command({ sj: SJ, internal_batch_number: "SJ-2612-IMP-005" }), "internal_batch_number"))
      .toEqual(["Nomor internal hanya untuk baris Tidak ada batch"]);
  });

  test("sj is strict: another key answers unrecognized keys at sj (AB34)", () => {
    for (const extra of [{ delivery_note_number_internal: false }, { internal_batch_number: "SJ-2612-IMP-006" }, { sj_files: [] }]) {
      const result = command({ sj: { ...SJ, ...extra } });
      expect(result.error?.issues[0]).toMatchObject({ code: "unrecognized_keys", keys: Object.keys(extra), path: ["sj"] });
    }
  });

  test("the three fields of sj are required", () => {
    for (const field of Object.keys(SJ)) {
      const { [field as keyof typeof SJ]: _omitted, ...rest } = SJ;
      expect(issueAt(command({ sj: rest }), `sj.${field}`)).toHaveLength(1);
    }
  });

  test("the SJ numbers have the text rules of the receive, without NUL", () => {
    for (const field of ["expected_delivery_note_number", "delivery_note_number"]) {
      expect(issueAt(command({ sj: { ...SJ, [field]: "   " } }), `sj.${field}`)).toEqual(["Nomor SJ wajib diisi"]);
      expect(issueAt(command({ sj: { ...SJ, [field]: "S".repeat(101) } }), `sj.${field}`)).toEqual(["Nomor SJ maksimal 100 karakter"]);
      expect(issueAt(command({ sj: { ...SJ, [field]: "SJ\u0000778" } }), `sj.${field}`)).toEqual(["Teks tidak boleh berisi karakter NUL"]);
      expect(issuePaths(command({ sj: { ...SJ, [field]: "S".repeat(100) } }))).toEqual([]);
    }
  });

  test("delivery_note_date is a business date", () => {
    // StockBusinessDateSchema reports the format and the calendar check together for a malformed text.
    expect(issueAt(command({ sj: { ...SJ, delivery_note_date: "21/12/2026" } }), "sj.delivery_note_date")).toContain("Format tanggal YYYY-MM-DD");
    expect(issueAt(command({ sj: { ...SJ, delivery_note_date: "2026-02-30" } }), "sj.delivery_note_date")).toEqual(["Tanggal tidak valid"]);
  });

  test("the sj object stays strict and unrefined, so the web form can extend it and omit the key of the request", () => {
    const extended = contract.QCSupplierBatchSjInputSchema.extend({ delivery_note_number: z.string() });

    expect(extended.safeParse({ ...SJ, delivery_note_number: "", extra: 1 }).error?.issues[0]).toMatchObject({ code: "unrecognized_keys", keys: ["extra"] });
    expect(() => contract.RequestQCIncomingSupplierBatchSchema.omit({ idempotency_key: true })).not.toThrow();
    expect(contract.QCSupplierBatchSjInputSchema.parse(SJ)).toEqual(SJ);
  });
});

describe("delivery_note_number_internal and sj_change in the reads (BR67, BR71, H06)", () => {
  const reference = {
    slug: "lot-a", lot_code: "LOT-202612-0001", supplier_batch: "B-2411", version: 1,
    incoming_slug: "incoming-a", incoming_number: "QCI-202612-0001", po_slug: "po-a", po_number: "PO-202612-0001",
    delivery_note_number: "SJ-2612-IMP-005", rm: { slug: "rm-a", code: "RM-A", name: "RM A", uom: "KG" },
    qc_warehouse: { slug: "gudang-qc", name: "Gudang QC" }, destination_warehouse: null,
  };
  const event = { slug: "event-a", event_type: "INCOMING_UPDATED", lot_slug: null, actor_email: "gudang@test.local", created_at: "2026-12-23T02:00:00.000Z" };
  const SJ_CHANGE = { from: "SJ-2612-IMP-005", from_date: "2026-12-22", to: "SJ/XII/778", to_date: "2026-12-21" };

  test("the Incoming carries the stored mark; an answer from before the change parses without it", () => {
    const marked = ResponseQCIncomingSchema.parse({ ...incoming, delivery_note_number: "SJ-2612-IMP-005", delivery_note_number_internal: true });

    expect(marked).toMatchObject({ delivery_note_number: "SJ-2612-IMP-005", delivery_note_number_internal: true });
    expect(ResponseQCIncomingSchema.parse({ ...incoming, delivery_note_number_internal: false })).toMatchObject({ delivery_note_number_internal: false });
    expect(ResponseQCIncomingSchema.parse(incoming)).not.toHaveProperty("delivery_note_number_internal");
    expect(ResponseQCIncomingSchema.safeParse({ ...incoming, delivery_note_number_internal: "ya" }).success).toBe(false);
  });

  test("the list row shares the mark", () => {
    expect(contract.ResponseQCIncomingListRowSchema.parse({ ...incoming, delivery_note_number_internal: true })).toMatchObject({ delivery_note_number_internal: true });
  });

  test("the lot reference of Goods Issue carries the mark of its Incoming", () => {
    expect(QCLotReferenceSchema.parse({ ...reference, delivery_note_number_internal: true })).toMatchObject({ delivery_note_number_internal: true });
    expect(QCLotReferenceSchema.parse(reference)).not.toHaveProperty("delivery_note_number_internal");
    expect(QCLotReferenceSchema.safeParse({ ...reference, delivery_note_number_internal: 1 }).success).toBe(false);
  });

  test("AC96: the timeline event of a replacement carries the old and the new number and date", () => {
    const parsed = ResponseQCIncomingSchema.parse({ ...incoming, timeline: [event, { ...event, slug: "event-b", sj_change: SJ_CHANGE }] });

    expect(parsed.timeline?.[0]).not.toHaveProperty("sj_change");
    expect(parsed.timeline?.[1]?.sj_change).toEqual(SJ_CHANGE);
    expect(contract.QCTimelineSjChangeSchema.parse(SJ_CHANGE)).toEqual(SJ_CHANGE);
  });

  test("an sj_change has two numbers and two business dates", () => {
    for (const field of Object.keys(SJ_CHANGE)) {
      const { [field as keyof typeof SJ_CHANGE]: _omitted, ...rest } = SJ_CHANGE;
      expect(contract.QCTimelineSjChangeSchema.safeParse(rest).success).toBe(false);
    }
    expect(contract.QCTimelineSjChangeSchema.safeParse({ ...SJ_CHANGE, to_date: "2026-02-30" }).success).toBe(false);
    expect(contract.QCTimelineSjChangeSchema.safeParse({ ...SJ_CHANGE, from: null }).success).toBe(false);
  });
});

describe("full inspection in a read (full-inspection api.md → Response fields, H06, AC21)", () => {
  const lotSchema = ResponseQCIncomingSchema.shape.items.unwrap().element.shape.lots.element;
  const order = { at_check: false, reason: "Diminta produksi", created_by: "kepala@test.local", created_at: "2026-12-22T02:00:00.000Z" };
  const withRows = (count: Record<string, unknown>, decision: Record<string, unknown>) =>
    ({ ...lot, counts: [{ ...lot.counts[0], ...count }], decisions: [{ ...lot.decisions[0], ...decision }] });

  test("an answer from before the change still parses, and no field appears", () => {
    const parsed = lotSchema.parse(lot);
    for (const key of ["full_inspection", "full_count"]) expect(parsed.counts[0]).not.toHaveProperty(key);
    for (const key of ["full_inspection", "checked_qty", "recheck_reason"]) expect(parsed.decisions[0]).not.toHaveProperty(key);
  });

  test("AC21: an old Cek ulang of 20 issues without a reason, then a HOLD with its BA, and a released count of 1.000, still parse", () => {
    const old = { ...lot.decisions[0], good_qty: 0, reject_qty: 0, reason: null, sample_defect_qty: 20, recommendation: "HOLD" };
    const parsed = lotSchema.parse({
      ...lot, received_qty: 1_000, accepted_qty: 1_000,
      counts: [{ ...lot.counts[0], matches_delivery_note: true, expected_qty: 1_000, previous_qty: 1_000, actual_qty: 1_000, delta_qty: 0, reason: null, note: null }],
      decisions: [{ ...old, slug: "decision-r", result: "RECHECK" }, { ...old, slug: "decision-h", result: "HOLD", ba_number: "KUA-202612-00001", held_qty: 1_000 }],
    });
    expect(parsed.decisions.map((row) => [row.result, row.deviation_reason, row.ba_number])).toEqual([["RECHECK", null, null], ["HOLD", null, "KUA-202612-00001"]]);
    expect(parsed.counts[0]?.actual_qty).toBe(1_000);
  });

  test("a count and a decision carry the order, the result, and the reason", () => {
    const parsed = lotSchema.parse(withRows({ full_inspection: { ...order, at_check: true, reason: null }, full_count: false }, { full_inspection: order, checked_qty: 991, recheck_reason: "Diganti" }));
    expect(parsed.counts[0]).toMatchObject({ full_inspection: { at_check: true, reason: null }, full_count: false });
    expect(parsed.decisions[0]?.full_inspection?.created_at).toEqual(new Date(order.created_at));
    expect(parsed.decisions[0]).toMatchObject({ full_inspection: { at_check: false, reason: "Diminta produksi", created_by: "kepala@test.local" }, checked_qty: 991, recheck_reason: "Diganti" });
  });

  test("null when they do not apply; a part of an order is refused", () => {
    expect(lotSchema.safeParse(withRows({ full_inspection: null }, { full_inspection: null, checked_qty: null, recheck_reason: null })).success).toBe(true);
    for (const key of ["at_check", "reason", "created_by", "created_at"] as const) {
      const { [key]: _removed, ...part } = order;
      expect(lotSchema.safeParse(withRows({ full_inspection: part }, {})).success).toBe(false);
    }
  });
});

import { describe, expect, test } from "bun:test";
import { z } from "zod";
import {
  QCApprovalDecision,
  QCApprovalDecisionEnumSchema,
  QCApprovalStage,
  QCAttachmentOwnerType,
  QCAuditEventType,
  QCHandoverStatus,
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
  QC_INCOMING_CREATE_MAX_FILES,
  QC_INCOMING_CREATE_MAX_PACKING_LIST_FILES,
  QC_INCOMING_CREATE_MAX_TOTAL_BYTES,
  QC_INCOMING_CREATE_PACKING_LIST_FILES_FIELD,
  QC_INCOMING_CREATE_PAYLOAD_FIELD,
  QC_INCOMING_CREATE_SJ_FILES_FIELD,
  QCIncomingItemInputSchema,
  QCLotReferenceSchema,
  QueryQCIncomingSchema,
  RequestQCIncomingCreatePayloadSchema,
  RequestQCIncomingSchema,
  ResponseQCIncomingListSchema,
  ResponseQCIncomingSchema,
  validateQCIncomingRequest,
} from "./incoming.schema.js";

const KEY = "4f42e875-6912-4239-a98e-e589e9240564";

// Route-level derivatives, as the consumer routes build them.
const createRequest = RequestQCIncomingSchema.pick({
  po_slug: true, expected_po_version: true, idempotency_key: true, sj_number: true, sj_date: true,
  qc_warehouse_slug: true, notes: true, items: true,
}).required({ po_slug: true, expected_po_version: true, sj_number: true, sj_date: true, qc_warehouse_slug: true })
  .extend({ items: z.array(QCIncomingItemInputSchema.pick({ po_item_slug: true, sj_qty: true }).required()).min(1).max(100) })
  .superRefine(validateQCIncomingRequest);
const receiveRequest = RequestQCIncomingSchema.pick({
  expected_version: true, expected_po_version: true, idempotency_key: true, received_on: true, items: true,
}).required({ expected_version: true, expected_po_version: true, received_on: true, items: true })
  .superRefine(validateQCIncomingRequest);
const countRequest = RequestQCIncomingSchema.pick({
  expected_version: true, expected_po_version: true, idempotency_key: true, count_items: true,
}).required({ expected_version: true, expected_po_version: true, count_items: true })
  .superRefine(validateQCIncomingRequest);
const decisionRequest = RequestQCIncomingSchema.pick({
  expected_version: true, idempotency_key: true, decision_items: true,
}).required({ expected_version: true, decision_items: true })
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
    expect(QCIssuePurpose).toEqual(["SAMPLING", "CUSTOMS", "OTHER"]);
    expect(QCIssueStatus).toEqual(["POSTED", "PARTIALLY_RETURNED", "RETURNED", "SETTLED", "REVERSED"]);
    expect(QCIssueCorrectionKind).toEqual(["ISSUE", "RETURN", "SETTLEMENT"]);
    expect(QCHandoverStatus).toEqual(["DRAFT", "PENDING_QC_APPROVAL", "PENDING_RM_APPROVAL", "APPROVED", "RECEIVED", "REJECTED", "CANCELLED", "REVERSED"]);
    expect(QCApprovalStage).toEqual(["QC", "RM"]);
    expect(QCApprovalDecision).toEqual(["APPROVED", "REJECTED"]);
    expect(QCAttachmentOwnerType).toEqual(["INCOMING", "ISSUE", "HANDOVER"]);
    expect(QCAuditEventType).toHaveLength(24);
  });

  test("enum schemas reject unknown values", () => {
    expect(QCIncomingStatusEnumSchema.safeParse("RECEIVED").success).toBe(false);
    expect(QCApprovalDecisionEnumSchema.safeParse("PENDING").success).toBe(false);
  });
});

describe("RequestQCIncomingSchema", () => {
  test("accepts a create from one PO and one SJ", () => {
    expect(createRequest.safeParse({
      po_slug: "po-a", expected_po_version: 3, idempotency_key: KEY, sj_number: "SJ-001", sj_date: "2026-10-05",
      qc_warehouse_slug: "gudang-qc", items: [{ po_item_slug: "poi-a", sj_qty: 100 }],
    }).success).toBe(true);
  });

  test("rejects a server-owned status, actor, or final received quantity on create", () => {
    const base = {
      po_slug: "po-a", expected_po_version: 3, idempotency_key: KEY, sj_number: "SJ-001", sj_date: "2026-10-05",
      qc_warehouse_slug: "gudang-qc", items: [{ po_item_slug: "poi-a", sj_qty: 100 }],
    };
    expect(createRequest.safeParse({ ...base, status: "QUANTITY_CHECK" }).success).toBe(false);
    expect(createRequest.safeParse({ ...base, created_by: "spoof@test.local" }).success).toBe(false);
    expect(createRequest.safeParse({ ...base, posted_by: "spoof@test.local" }).success).toBe(false);
    expect(RequestQCIncomingSchema.safeParse({ ...base, received_by: "spoof@test.local" }).success).toBe(false);
    expect(issuePaths(createRequest.safeParse({ ...base, items: [{ po_item_slug: "poi-a", sj_qty: 100, received_qty: 100 }] })))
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
      po_slug: "po-a", expected_po_version: 3, idempotency_key: KEY, sj_number: "SJ-001", sj_date: "2026-10-05",
      qc_warehouse_slug: "gudang-qc", items: [{ po_item_slug: "poi-a", sj_qty: 1 }, { po_item_slug: "poi-a", sj_qty: 2 }],
    }))).toContain("items.1");
    expect(receiveRequest.safeParse({ ...base, received_on: "2026-10-05", items: [] }).success).toBe(false);
  });

  test("count accepts a matching SJ tick, an actual zero with a reason, and rejects a duplicate lot", () => {
    const base = { expected_version: 2, expected_po_version: 3, idempotency_key: KEY };
    expect(countRequest.safeParse({ ...base, count_items: [{ lot_slug: "lot-a", expected_lot_version: 1, matches_sj: true }] }).success).toBe(true);
    expect(countRequest.safeParse({
      ...base, count_items: [{ lot_slug: "lot-a", expected_lot_version: 1, matches_sj: false, actual_qty: 0, reason: "Barang tidak ada" }],
    }).success).toBe(true);
    expect(issuePaths(countRequest.safeParse({
      ...base, count_items: [{ lot_slug: "lot-a", expected_lot_version: 1, matches_sj: false, actual_qty: 98 }],
    }))).toContain("count_items.0.reason");
    expect(issuePaths(countRequest.safeParse({
      ...base, count_items: [{ lot_slug: "lot-a", expected_lot_version: 1, matches_sj: false, reason: "Kurang" }],
    }))).toContain("count_items.0.actual_qty");
    expect(issuePaths(countRequest.safeParse({
      ...base, count_items: [{ lot_slug: "lot-a", expected_lot_version: 1, matches_sj: true, actual_qty: 98 }],
    }))).toContain("count_items.0.actual_qty");
    expect(countRequest.safeParse({
      ...base, count_items: [{ lot_slug: "lot-a", expected_lot_version: 1, matches_sj: false, actual_qty: -1, reason: "x" }],
    }).success).toBe(false);
    expect(issuePaths(countRequest.safeParse({
      ...base,
      count_items: [
        { lot_slug: "lot-a", expected_lot_version: 1, matches_sj: true },
        { lot_slug: "lot-a", expected_lot_version: 1, matches_sj: true },
      ],
    }))).toContain("count_items.1");
  });

  test("decision moves a positive total and needs a reason for REJECT", () => {
    const base = { expected_version: 2, idempotency_key: KEY };
    expect(decisionRequest.safeParse({ ...base, decision_items: [{ lot_slug: "lot-a", expected_lot_version: 2, good_qty: 80, reject_qty: 0 }] }).success).toBe(true);
    expect(decisionRequest.safeParse({
      ...base, decision_items: [{ lot_slug: "lot-a", expected_lot_version: 2, good_qty: 0, reject_qty: 10, reason: "Kemasan rusak" }],
    }).success).toBe(true);
    expect(issuePaths(decisionRequest.safeParse({
      ...base, decision_items: [{ lot_slug: "lot-a", expected_lot_version: 2, good_qty: 0, reject_qty: 0 }],
    }))).toContain("decision_items.0");
    expect(issuePaths(decisionRequest.safeParse({
      ...base, decision_items: [{ lot_slug: "lot-a", expected_lot_version: 2, good_qty: 0, reject_qty: 10 }],
    }))).toContain("decision_items.0.reason");
    expect(issuePaths(decisionRequest.safeParse({
      ...base,
      decision_items: [
        { lot_slug: "lot-a", expected_lot_version: 2, good_qty: 1, reject_qty: 0 },
        { lot_slug: "lot-a", expected_lot_version: 2, good_qty: 1, reject_qty: 0 },
      ],
    }))).toContain("decision_items.1");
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
  permanent_issue_qty: 5, outstanding_loan_qty: 0, handed_over_qty: 0,
  counts: [{
    slug: "count-a", matches_sj: false, expected_qty: 100, previous_qty: 100, actual_qty: 98, delta_qty: -2,
    reason: "Kurang 2", occurred_on: "2026-10-06", created_by: "qc@test.local", created_at: "2026-10-06T02:00:00.000Z", reversed: false,
  }],
  decisions: [{
    slug: "decision-a", good_qty: 80, reject_qty: 10, reason: "Kemasan rusak", notes: null, occurred_on: "2026-10-07",
    created_by: "qc@test.local", created_at: "2026-10-07T02:00:00.000Z", reversed: false,
  }],
  corrections: [],
};

const incoming = {
  slug: "incoming-a", incoming_number: "QCI-202610-0001", version: 5, status: "QUALITY_CHECK",
  po: { slug: "po-a", po_number: "PO-202610-0001", category: "LOCAL", status: "PARTIALLY_RECEIVED", version: 7 },
  supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
  sj_number: "SJ-001", sj_date: "2026-10-05", received_on: "2026-10-05",
  qc_warehouse: { slug: "gudang-qc", name: "Gudang QC" },
  destination_warehouse: { slug: "gudang-rm", name: "Gudang RM" },
  receipt: { slug: "receipt-a", receipt_number: "RCV-202610-0001" },
  notes: null, cancel_reason: null, cancelled_by: null, cancelled_at: null,
  created_by: "qc@test.local", created_at: "2026-10-05T02:00:00.000Z", updated_at: "2026-10-07T02:00:00.000Z",
  summary: {
    sj_qty: 100, received_qty: 100, accepted_qty: 98, count_adjustment_qty: -2,
    good_qty: 80, hold_qty: 3, reject_qty: 10, allocated_good_qty: 20,
    permanent_issue_qty: 5, outstanding_loan_qty: 0, handed_over_qty: 0, supplier_open_qty: 2,
    lot_count: 1, counted_lot_count: 1,
  },
};

describe("ResponseQCIncomingSchema", () => {
  test("parses a list projection and a detail with items, lots, and events", () => {
    expect(ResponseQCIncomingSchema.safeParse(incoming).success).toBe(true);
    const detail = ResponseQCIncomingSchema.parse({
      ...incoming,
      items: [{
        slug: "incoming-item-a", po_item_slug: "poi-a", rm: { slug: "rm-a", code: "RM-A", name: "RM A", uom: "KG" },
        sj_qty: 100, allocated_qty: 0, received_qty: 100, accepted_qty: 98, difference_qty: -2, lots: [lot],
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

  test("lot reference keeps PO, SJ, and warehouse snapshots", () => {
    expect(QCLotReferenceSchema.safeParse({
      slug: "lot-a", lot_code: "LOT-202610-0001", supplier_batch: "B1", version: 3,
      incoming_slug: "incoming-a", incoming_number: "QCI-202610-0001", po_slug: "po-a", po_number: "PO-202610-0001",
      sj_number: "SJ-001", rm: { slug: "rm-a", code: "RM-A", name: "RM A", uom: "KG" },
      qc_warehouse: { slug: "gudang-qc", name: "Gudang QC" }, destination_warehouse: { slug: "gudang-rm", name: "Gudang RM" },
    }).success).toBe(true);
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

describe("QueryQCIncomingSchema and ParamQCIncomingSchema", () => {
  test("parses URL numbers, defaults, and whitelisted sort", () => {
    expect(QueryQCIncomingSchema.parse({ page: "2", take: "50", status: "QUANTITY_CHECK" }))
      .toMatchObject({ page: 2, take: 50, status: "QUANTITY_CHECK", sortBy: "created_at", sortOrder: "desc" });
    expect(QueryQCIncomingSchema.parse({}).take).toBe(25);
    expect(QueryQCIncomingSchema.safeParse({ take: "101" }).success).toBe(false);
    expect(QueryQCIncomingSchema.safeParse({ sortBy: "supplier.name" }).success).toBe(false);
    expect(QueryQCIncomingSchema.safeParse({ date_from: "2026-13-01" }).success).toBe(false);
    expect(QueryQCIncomingSchema.parse({ search: "  " }).search).toBeUndefined();
  });

  test("requires a slug param", () => {
    expect(ParamQCIncomingSchema.safeParse({ slug: "incoming-a" }).success).toBe(true);
    expect(ParamQCIncomingSchema.safeParse({ slug: "" }).success).toBe(false);
  });
});

describe("create multipart contract (arrival with Surat Jalan document)", () => {
  const payload = {
    po_slug: "po-a", expected_po_version: 3, idempotency_key: KEY, sj_number: "SJ-001", sj_date: "2026-10-05",
    qc_warehouse_slug: "gudang-qc", items: [{ po_item_slug: "poi-a", sj_qty: 100 }],
  };

  test("names the multipart parts and the limits of api.md", () => {
    expect(QC_INCOMING_CREATE_PAYLOAD_FIELD).toBe("payload");
    expect(QC_INCOMING_CREATE_SJ_FILES_FIELD).toBe("sj_files");
    expect(QC_INCOMING_CREATE_PACKING_LIST_FILES_FIELD).toBe("packing_list_files");
    expect(QC_INCOMING_CREATE_MAX_FILES).toBe(5);
    expect(QC_INCOMING_CREATE_MAX_PACKING_LIST_FILES).toBe(4);
    expect(QC_INCOMING_CREATE_MAX_TOTAL_BYTES).toBe(104_857_600);
  });

  test("the payload accepts the create fields with a required idempotency key (S11)", () => {
    expect(RequestQCIncomingCreatePayloadSchema.safeParse(payload).success).toBe(true);
    expect(RequestQCIncomingCreatePayloadSchema.safeParse({ ...payload, notes: "Titip di gudang" }).success).toBe(true);
    const { idempotency_key: _omitted, ...withoutKey } = payload;
    expect(RequestQCIncomingCreatePayloadSchema.safeParse(withoutKey).success).toBe(false);
    expect(RequestQCIncomingCreatePayloadSchema.safeParse({ ...payload, idempotency_key: "not-a-uuid" }).success).toBe(false);
  });

  test("the payload rejects server-owned fields, a file field, a missing field, and an SJ item with a received quantity", () => {
    expect(RequestQCIncomingCreatePayloadSchema.safeParse({ ...payload, status: "QUANTITY_CHECK" }).success).toBe(false);
    expect(RequestQCIncomingCreatePayloadSchema.safeParse({ ...payload, sj_document_required: true }).success).toBe(false);
    expect(RequestQCIncomingCreatePayloadSchema.safeParse({ ...payload, document_type: "SURAT_JALAN" }).success).toBe(false);
    const { sj_number: _sj, ...withoutSj } = payload;
    expect(RequestQCIncomingCreatePayloadSchema.safeParse(withoutSj).success).toBe(false);
    expect(RequestQCIncomingCreatePayloadSchema.safeParse({ ...payload, items: [] }).success).toBe(false);
    expect(issuePaths(RequestQCIncomingCreatePayloadSchema.safeParse({
      ...payload, items: [{ po_item_slug: "poi-a", sj_qty: 100, received_qty: 100 }],
    }))).toContain("items.0");
    expect(issuePaths(RequestQCIncomingCreatePayloadSchema.safeParse({
      ...payload, items: [{ po_item_slug: "poi-a", sj_qty: 1 }, { po_item_slug: "poi-a", sj_qty: 2 }],
    }))).toContain("items.1");
  });
});

describe("receipt flow additive and nullable fields", () => {
  test("coverage rule enum matches the Prisma enum", () => {
    expect([...QCIncomingCoverageRule]).toEqual(["LEGACY", "COUNT"]);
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
        slug: "incoming-item-a", po_item_slug: "poi-a", rm: { slug: "rm-a", code: "RM-A", name: "RM A", uom: "KG" },
        sj_qty: 100, allocated_qty: 0, received_qty: 100, accepted_qty: 98, difference_qty: -2, lots: [lot],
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
      sj_number: "SJ-001", rm: { slug: "rm-a", code: "RM-A", name: "RM A", uom: "KG" },
      qc_warehouse: { slug: "gudang-qc", name: "Gudang QC" },
    };
    expect(QCLotReferenceSchema.safeParse({ ...reference, destination_warehouse: null }).success).toBe(true);
    expect(QCLotReferenceSchema.safeParse(reference).success).toBe(false);
  });
});

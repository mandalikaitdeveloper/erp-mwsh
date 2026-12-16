import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { QCSignedQuantitySchema } from "./incoming.schema.js";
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
  QCPenyerahanStatus,
  QCPenyerahanStatusEnumSchema,
} from "../../enums.js";
import {
  ParamQCIncomingSchema,
  QC_ARRIVAL_MAX_FILES,
  QC_ARRIVAL_MAX_PACKING_LIST_FILES,
  QC_ARRIVAL_MAX_TOTAL_BYTES,
  QC_INCOMING_RECEIVE_MAX_SJ_FILES,
  QC_INCOMING_RECEIVE_PAYLOAD_FIELD,
  QC_INCOMING_RECEIVE_SJ_FILES_FIELD,
  QC_ITEM_FLOW_ERROR_CODE,
  QCIncomingDecisionItemInputSchema,
  QCIncomingItemInputSchema,
  type QCDestinationWarehouseReferenceDTO,
  QCLotReferenceSchema,
  QCSamplingPlanApplicableSchema,
  QCSamplingPlanKeySchema,
  QCSamplingPlanNotApplicableSchema,
  QCSamplingPlanStoredSchema,
  QueryQCIncomingSamplingPlansSchema,
  QueryQCIncomingSchema,
  RequestQCIncomingSchema,
  ResponseQCIncomingDetailSchema,
  ResponseQCIncomingListSchema,
  ResponseQCIncomingSamplingPlansSchema,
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
    expect(QCApprovalStage).toEqual(["QC", "RM"]);
    expect(QCApprovalDecision).toEqual(["APPROVED", "REJECTED"]);
    expect(QCAttachmentOwnerType).toEqual(["INCOMING", "ISSUE", "HANDOVER"]);
    // S4-2b T4 (BR43): PENYERAHAN_POSTED and PENYERAHAN_REVERSED join the 24 earlier values.
    // S4-2c T4 (BR48): ISSUE_RELEASED and ISSUE_RELEASE_REVERSED make 28.
    expect(QCAuditEventType).toHaveLength(28);
    expect(QCAuditEventType.slice(-2)).toEqual(["ISSUE_RELEASED", "ISSUE_RELEASE_REVERSED"]);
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
    // N1: a count without a reason is valid; the service checks the reason.
    expect(countRequest.safeParse({
      ...base, count_items: [{ lot_slug: "lot-a", expected_lot_version: 1, matches_sj: false, actual_qty: 98 }],
    }).success).toBe(true);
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

  // BR12: a replacement count rides on a COUNT correction, exactly one lot.
  describe("correction with a replacement count", () => {
    const correctionWithCount = RequestQCIncomingSchema.pick({
      expected_version: true, expected_po_version: true, idempotency_key: true, correction_kind: true,
      source_event_slug: true, reason: true, count_items: true,
    }).required({ expected_version: true, correction_kind: true, source_event_slug: true, reason: true })
      .superRefine(validateQCIncomingRequest);
    const row = (slug: string) => ({ lot_slug: slug, expected_lot_version: 1, matches_sj: true });
    const base = { expected_version: 2, idempotency_key: KEY, source_event_slug: "count-a", reason: "Salah hitung" };

    test("COUNT with one replacement row parses", () => {
      expect(correctionWithCount.safeParse({ ...base, correction_kind: "COUNT", count_items: [row("lot-a")] }).success).toBe(true);
    });

    test("COUNT with two replacement rows fails on count_items", () => {
      expect(issuePaths(correctionWithCount.safeParse({
        ...base, correction_kind: "COUNT", count_items: [row("lot-a"), row("lot-b")],
      }))).toContain("count_items");
    });

    test("RECEIVE or DECISION with a replacement row fails on count_items", () => {
      for (const kind of ["RECEIVE", "DECISION"] as const) {
        expect(issuePaths(correctionWithCount.safeParse({
          ...base, correction_kind: kind, count_items: [row("lot-a")],
        }))).toContain("count_items");
      }
    });

    test("a count request with count_items and no correction_kind still parses", () => {
      expect(countRequest.safeParse({
        expected_version: 2, expected_po_version: 3, idempotency_key: KEY, count_items: [row("lot-a"), row("lot-b")],
      }).success).toBe(true);
    });

    test("a correction without count_items still parses", () => {
      expect(correctionWithCount.safeParse({ ...base, correction_kind: "DECISION" }).success).toBe(true);
    });
  });
});

// S4-2b T32 (BR29, AC35): the item identity is required on every QC incoming item, lot, and lot reference.
const identity = {
  item: { id: "7b0e1d2c-3f4a-4b5c-8d6e-9f0a1b2c3d4e", sku: "SHR-10", name: "Shrink 10", type: "RM" as const },
  unit: { id: 12, name: "ROLL" },
  item_unit_ratio: { n: "500", d: "1" },
  item_unit: { id: 3, name: "PCS" },
  item_unit_qty: 1500,
};

const lot = {
  ...identity,
  slug: "lot-a", lot_code: "LOT-202610-0001", version: 3, supplier_batch: null, receipt_item_slug: "receipt-item-a",
  received_qty: 100, accepted_qty: 98, counted_at: "2026-10-06T02:00:00.000Z",
  good_qty: 80, hold_qty: 3, reject_qty: 10, allocated_good_qty: 20, free_good_qty: 60,
  permanent_issue_qty: 5, outstanding_loan_qty: 0,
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
    permanent_issue_qty: 5, outstanding_loan_qty: 0, supplier_open_qty: 2,
    lot_count: 1, counted_lot_count: 1,
  },
};

describe("ResponseQCIncomingSchema", () => {
  test("BR5 (remove-qc-handover): a lot and the summary carry no handed_over_qty, even when a payload sends it", () => {
    const parsed = ResponseQCIncomingSchema.parse({
      ...incoming,
      summary: { ...incoming.summary, handed_over_qty: 5 },
      items: [{
        slug: "incoming-item-a", po_item_slug: "poi-a", ...identity,
        sj_qty: 100, allocated_qty: 0, received_qty: 100, accepted_qty: 98, difference_qty: -2, lots: [{ ...lot, handed_over_qty: 5 }],
      }],
    });
    expect(JSON.stringify(parsed)).not.toContain("handed_over_qty");
  });

  test("parses a list projection and a detail with items, lots, and events", () => {
    expect(ResponseQCIncomingSchema.safeParse(incoming).success).toBe(true);
    const detail = ResponseQCIncomingSchema.parse({
      ...incoming,
      items: [{
        slug: "incoming-item-a", po_item_slug: "poi-a", ...identity,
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

  test("an arrival before the receive has a null SJ number and SJ date", () => {
    const parsed = ResponseQCIncomingSchema.parse({ ...incoming, sj_number: null, sj_date: null });
    expect(parsed.sj_number).toBeNull();
    expect(parsed.sj_date).toBeNull();
  });

  test("lot reference refuses a null SJ number", () => {
    expect(QCLotReferenceSchema.safeParse({
      slug: "lot-a", lot_code: "LOT-202610-0001", supplier_batch: "B1", version: 3,
      incoming_slug: "incoming-a", incoming_number: "QCI-202610-0001", po_slug: "po-a", po_number: "PO-202610-0001",
      sj_number: null, ...identity,
      qc_warehouse: { slug: "gudang-qc", name: "Gudang QC" }, destination_warehouse: { slug: "gudang-rm", name: "Gudang RM" },
    }).success).toBe(false);
  });

  test("lot reference keeps PO, SJ, and warehouse snapshots", () => {
    expect(QCLotReferenceSchema.safeParse({
      slug: "lot-a", lot_code: "LOT-202610-0001", supplier_batch: "B1", version: 3,
      incoming_slug: "incoming-a", incoming_number: "QCI-202610-0001", po_slug: "po-a", po_number: "PO-202610-0001",
      sj_number: "SJ-001", ...identity,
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
    expect(QueryQCIncomingSchema.safeParse({ take: "501" }).success).toBe(false);
    expect(QueryQCIncomingSchema.safeParse({ sortBy: "supplier.name" }).success).toBe(false);
    expect(QueryQCIncomingSchema.safeParse({ date_from: "2026-13-01" }).success).toBe(false);
    expect(QueryQCIncomingSchema.parse({ search: "  " }).search).toBeUndefined();
  });

  test("requires a slug param", () => {
    expect(ParamQCIncomingSchema.safeParse({ slug: "incoming-a" }).success).toBe(true);
    expect(ParamQCIncomingSchema.safeParse({ slug: "" }).success).toBe(false);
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
    expect(QC_INCOMING_RECEIVE_MAX_SJ_FILES).toBe(5);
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
        slug: "incoming-item-a", po_item_slug: "poi-a", ...identity,
        sj_qty: 100, allocated_qty: 0, received_qty: 100, accepted_qty: 98, difference_qty: -2,
        destination_warehouse: destination, lots: [{ ...lot, destination_warehouse: destination }],
      }],
    });
    expect(parsed.coverage_rule).toBe("DIRECT");
    expect(parsed.items?.[0]?.destination_warehouse).toEqual(destination);
    expect(parsed.items?.[0]?.lots[0]?.destination_warehouse).toEqual(destination);
  });

  test("an old row has a null or absent destination; an unknown kind is refused", () => {
    const item = {
      slug: "incoming-item-a", po_item_slug: "poi-a", ...identity,
      sj_qty: 100, allocated_qty: 0, received_qty: 100, accepted_qty: 98, difference_qty: -2, lots: [lot],
    };
    expect(ResponseQCIncomingSchema.safeParse({ ...incoming, items: [{ ...item, destination_warehouse: null }] }).success).toBe(true);
    expect(ResponseQCIncomingSchema.safeParse({ ...incoming, items: [item] }).success).toBe(true);
    expect(ResponseQCIncomingSchema.safeParse({ ...incoming, items: [{ ...item, destination_warehouse: { slug: "g", name: "G", kind: "WIP" } }] }).success).toBe(false);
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
        slug: "incoming-item-a", po_item_slug: "poi-a", ...identity,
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
      sj_number: "SJ-001", ...identity,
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
  const decisionItem = { lot_slug: "lot-a", expected_lot_version: 2, good_qty: 80, reject_qty: 0 };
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
  };
  const detail = (lotPatch: Record<string, unknown>, decisionPatch: Record<string, unknown> = {}) => ({
    ...incoming,
    items: [{
      slug: "incoming-item-a", po_item_slug: "poi-a", ...identity,
      sj_qty: 100, allocated_qty: 0, received_qty: 100, accepted_qty: 98, difference_qty: -2,
      lots: [{ ...lot, decisions: [{ ...decisionRow, ...decisionPatch }], ...lotPatch }],
    }],
  });
  const parses = (body: unknown): boolean => ResponseQCIncomingSchema.safeParse(body).success;

  test("T6.10 decision item: optional sampling_plan_key digest; n unit, Ac, Re, and unknown keys fail (AC20, AB5, AB13)", () => {
    const item = (patch: Record<string, unknown>) => QCIncomingDecisionItemInputSchema.safeParse({ ...decisionItem, ...patch }).success;
    expect(item({ sampling_plan_key: DIGEST })).toBe(true);
    expect(item({ sample_size: 315 })).toBe(false);
    expect(item({ ac: 21 })).toBe(false);
    expect(item({ re: 22 })).toBe(false);
    expect(item({ sampling_plan: livePlan })).toBe(false);
    expect(item({ sampling_plan_key: DIGEST.slice(1) })).toBe(false);
    expect(item({ sampling_plan_key: `${DIGEST}0` })).toBe(false);
    for (const capital of ["A", "B", "C", "D", "E", "F"]) {
      expect(item({ sampling_plan_key: `${capital}${DIGEST.slice(1)}` })).toBe(false);
    }
    expect(item({ sampling_plan_key: `g${DIGEST.slice(1)}` })).toBe(false);
    expect(item({})).toBe(true);
    expect(decisionRequest.safeParse({
      expected_version: 2, idempotency_key: KEY, decision_items: [{ ...decisionItem, sampling_plan_key: DIGEST }],
    }).success).toBe(true);
  });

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
      expect(QCIncomingDecisionItemInputSchema.shape.sampling_plan_key.unwrap()).toBe(QCSamplingPlanKeySchema);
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
    const chosen = { sampling_standard_slug: "kritis-aql-1", sampling_reason: "Botol kaca, supplier baru" };
    const decide = (patch: Record<string, unknown>) =>
      decisionRequest.safeParse({ expected_version: 2, idempotency_key: KEY, decision_items: [{ ...decisionItem, sampling_plan_key: DIGEST, ...patch }] });

    test("T4 AC14: a decision item carries a chosen version and its reason", () => {
      expect(decide(chosen).success).toBe(true);
      expect(decide({ ...chosen, sampling_reason: "  Botol kaca  " }).data?.decision_items[0]?.sampling_reason).toBe("Botol kaca");
      expect(decide({ ...chosen, sampling_reason: "x".repeat(500) }).success).toBe(true);
      expect(decide({}).success).toBe(true);
    });

    test("T4 AC16, AB3: a chosen version needs a reason of 1 to 500 characters, not only spaces", () => {
      const missing = decide({ sampling_standard_slug: "kritis-aql-1" });
      expect(missing.error?.issues.map((issue) => [issue.path.join("."), issue.message])).toEqual([
        ["decision_items.0.sampling_reason", "Alasan wajib diisi"],
      ]);
      expect(issuePaths(decide({ ...chosen, sampling_reason: "   " }))).toEqual(["decision_items.0.sampling_reason"]);
      expect(issuePaths(decide({ ...chosen, sampling_reason: "x".repeat(501) }))).toEqual(["decision_items.0.sampling_reason"]);
    });

    test("CODE be r1 F2: a reason with a NUL character fails on the field; PostgreSQL text cannot store it", () => {
      const refused = decide({ ...chosen, sampling_reason: "Botol\u0000kaca" });
      expect(refused.error?.issues.map((issue) => [issue.path.join("."), issue.message])).toEqual([
        ["decision_items.0.sampling_reason", "Teks tidak boleh berisi karakter NUL"],
      ]);
    });

    test("CODE branch r1 s01-F1 (BR14): a chosen version needs the plan key that the dialog showed", () => {
      const keyless = decisionRequest.safeParse({
        expected_version: 2, idempotency_key: KEY, decision_items: [{ ...decisionItem, ...chosen }],
      });
      expect(keyless.error?.issues.map((issue) => [issue.path.join("."), issue.message])).toEqual([
        ["decision_items.0.sampling_plan_key", "Rencana sampling wajib dikirim bersama standar pilihan"],
      ]);
      // An item without a chosen version keeps the key optional (H06: a retry of an old client).
      expect(decisionRequest.safeParse({ expected_version: 2, idempotency_key: KEY, decision_items: [decisionItem] }).success).toBe(true);
    });

    test("T4 a reason without a chosen version fails; the slug is a slug", () => {
      expect(issuePaths(decide({ sampling_reason: "Botol kaca" }))).toEqual(["decision_items.0.sampling_reason"]);
      expect(issuePaths(decide({ ...chosen, sampling_standard_slug: "" }))).toContain("decision_items.0.sampling_standard_slug");
      expect(QCIncomingDecisionItemInputSchema.safeParse({ ...decisionItem, ...chosen, sampling_level: "III" }).success).toBe(false);
    });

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

  test("T32 (BR29): an item row has no paired FG; the destination type follows item.type", () => {
    const item = {
      slug: "incoming-item-a", po_item_slug: "poi-a", ...identity,
      sj_qty: 100, allocated_qty: 0, received_qty: 100, accepted_qty: 98, difference_qty: -2, lots: [lot],
    };
    const parsed = ResponseQCIncomingSchema.parse({ ...incoming, items: [{ ...item, paired_fg: { slug: "fg-tester", name: "Kertas Tester FG" } }] });
    expect(parsed.items?.[0]).not.toHaveProperty("paired_fg");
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

// S4-2b T32 final contract (api.md → Item identity in QC responses, BR29; Changed endpoints (S4-2)): the item fields are
// required; rm, uom, paired_fg, the lot fg, QCRawMaterialReferenceSchema, and QCFinishedGoodReferenceSchema are gone.
describe("S4-2b item identity on QC incoming rows (BR29, AC35)", () => {
  const itemRow = {
    slug: "incoming-item-a", po_item_slug: "poi-a", sj_qty: 3, allocated_qty: 0, received_qty: 3, accepted_qty: 3,
    difference_qty: 0, lots: [lot], ...identity,
  };
  const itemFields = ["item", "unit", "item_unit_ratio", "item_unit", "item_unit_qty"] as const;
  const lotReference = {
    slug: "lot-a", lot_code: "LOT-202612-0001", supplier_batch: null, version: 1,
    incoming_slug: "incoming-a", incoming_number: "QCI-202612-0001", po_slug: "po-a", po_number: "PO-202612-0001",
    sj_number: "SJ-001", qc_warehouse: { slug: "gudang-qc", name: "Gudang QC" }, destination_warehouse: null, ...identity,
  };

  test("AC35: an item row and its lot carry the item identity", () => {
    const parsed = ResponseQCIncomingSchema.parse({ ...incoming, items: [itemRow] });
    const row = parsed.items?.[0];
    expect(row?.item).toEqual(identity.item);
    expect(row?.unit).toEqual(identity.unit);
    expect(row?.item_unit_ratio).toEqual(identity.item_unit_ratio);
    expect(row?.item_unit).toEqual(identity.item_unit);
    expect(row?.item_unit_qty).toBe(1500);
    expect(row?.lots[0]?.item.sku).toBe("SHR-10");
    expect(row?.lots[0]?.item_unit_qty).toBe(1500);
  });

  test("T32: each item field is required on the item row, the lot, and the lot reference", () => {
    for (const key of itemFields) {
      const { [key]: _row, ...rowWithout } = itemRow;
      expect(ResponseQCIncomingSchema.safeParse({ ...incoming, items: [rowWithout] }).success, `item.${key}`).toBe(false);
      const { [key]: _lot, ...lotWithout } = lot;
      expect(ResponseQCIncomingSchema.safeParse({ ...incoming, items: [{ ...itemRow, lots: [lotWithout] }] }).success, `lot.${key}`).toBe(false);
      const { [key]: _ref, ...referenceWithout } = lotReference;
      expect(QCLotReferenceSchema.safeParse(referenceWithout).success, `reference.${key}`).toBe(false);
    }
  });

  test("T32: an old RM row without the item fields is refused", () => {
    const { item: _item, unit: _unit, item_unit_ratio: _ratio, item_unit: _itemUnit, item_unit_qty: _qty, ...bare } = itemRow;
    const old = { ...bare, rm: { slug: "rm-a", code: "RM-A", name: "RM A", uom: "KG" } };
    expect(ResponseQCIncomingSchema.safeParse({ ...incoming, items: [old] }).success).toBe(false);
  });

  test("T32 (BR29): rm, uom, paired_fg, and the lot fg are not in the shapes and are dropped from a payload", () => {
    const legacy = { rm: { slug: "rm-a", code: "RM-A", name: "RM A", uom: "KG" }, uom: "KG", paired_fg: { slug: "fg", name: "FG" }, fg: { code: "FG", name: "FG" } };
    const parsed = ResponseQCIncomingSchema.parse({ ...incoming, items: [{ ...itemRow, ...legacy, lots: [{ ...lot, ...legacy }] }] });
    for (const key of Object.keys(legacy)) {
      expect(parsed.items?.[0], `item.${key}`).not.toHaveProperty(key);
      expect(parsed.items?.[0]?.lots[0], `lot.${key}`).not.toHaveProperty(key);
      expect(QCLotReferenceSchema.parse({ ...lotReference, ...legacy }), `reference.${key}`).not.toHaveProperty(key);
      expect(key in QCLotReferenceSchema.shape, `reference shape ${key}`).toBe(false);
    }
  });

  test("T32 (BR29): the RM and FG reference schemas are no longer exported", async () => {
    const contract: Record<string, unknown> = await import("./incoming.schema.js");
    expect(contract.QCRawMaterialReferenceSchema).toBeUndefined();
    expect(contract.QCFinishedGoodReferenceSchema).toBeUndefined();
  });

  test("the item fields refuse bad values", () => {
    const parse = (patch: object) => ResponseQCIncomingSchema.safeParse({ ...incoming, items: [{ ...itemRow, ...patch }] }).success;
    expect(parse({ item: { ...identity.item, type: "WIP" } })).toBe(false);
    expect(parse({ item_unit_ratio: { n: "0", d: "1" } })).toBe(false);
    expect(parse({ unit: { id: 0, name: "ROLL" } })).toBe(false);
    expect(parse({ item_unit_qty: -1 })).toBe(false);
  });

  test("T15 finding: the lot reference of a goods issue keeps item_unit_qty (the idempotent replay keeps it)", () => {
    const parsed = QCLotReferenceSchema.parse(lotReference);
    expect(parsed.item.sku).toBe("SHR-10");
    expect(parsed.item_unit_ratio).toEqual({ n: "500", d: "1" });
    expect(parsed.item_unit_qty).toBe(1500);
    expect(QCLotReferenceSchema.safeParse({ ...lotReference, item_unit_qty: -1 }).success).toBe(false);
  });
});

describe("S4-2b penyerahan[] on the QC incoming detail (BR40, AC49, AC55)", () => {
  const draft = {
    slug: "pyr-a", penyerahan_number: null, status: "DRAFT", destination_kind: "RM",
    destination_warehouse: { slug: "gudang-rm", name: "Gudang RM" }, line_count: 2, submitted_at: null, submitted_by: null,
  };
  const posted = {
    ...draft, slug: "pyr-b", penyerahan_number: "QCP-202612-0001", status: "POSTED", line_count: 1,
    submitted_at: "2026-12-15T03:00:00.000Z", submitted_by: "qc@test.local",
  };

  test("the detail lists the DRAFT and the posted documents", () => {
    const parsed = ResponseQCIncomingDetailSchema.parse({ ...incoming, penyerahan: [draft, posted] });
    expect(parsed.penyerahan?.map((row) => row.status)).toEqual(["DRAFT", "POSTED"]);
    expect(parsed.penyerahan?.[1]?.submitted_at).toBeInstanceOf(Date);
  });

  test("T32: the detail requires penyerahan[]; an empty list and a DRAFT without a main Warehouse parse", () => {
    expect(ResponseQCIncomingDetailSchema.safeParse(incoming).success).toBe(false);
    expect(ResponseQCIncomingDetailSchema.parse({ ...incoming, penyerahan: [] }).penyerahan).toEqual([]);
    expect(ResponseQCIncomingDetailSchema.safeParse({ ...incoming, penyerahan: [{ ...draft, destination_warehouse: null }] }).success).toBe(true);
  });

  test("T32: a list row has no penyerahan field", () => {
    expect("penyerahan" in ResponseQCIncomingSchema.shape).toBe(false);
    expect(ResponseQCIncomingListSchema.shape.items.element).toBe(ResponseQCIncomingSchema);
  });

  test("an unknown status or destination type is refused", () => {
    expect(ResponseQCIncomingDetailSchema.safeParse({ ...incoming, penyerahan: [{ ...draft, status: "CANCELLED" }] }).success).toBe(false);
    expect(ResponseQCIncomingDetailSchema.safeParse({ ...incoming, penyerahan: [{ ...draft, destination_kind: "WIP" }] }).success).toBe(false);
  });

  test("QCPenyerahanStatus matches the Prisma enum", () => {
    expect([...QCPenyerahanStatus]).toEqual(["DRAFT", "POSTED", "REVERSED"]);
    expect(QCPenyerahanStatusEnumSchema.safeParse("CANCELLED").success).toBe(false);
    expect(QCAuditEventType).toContain("PENYERAHAN_POSTED");
    expect(QCAuditEventType).toContain("PENYERAHAN_REVERSED");
  });
});

describe("S4-2b QC item flow error codes (api.md → Error codes (S4-2))", () => {
  test("names the codes of the receive, count, decision, and correction paths", () => {
    expect(QC_ITEM_FLOW_ERROR_CODE).toEqual({
      QC_DESTINATION_NOT_ALLOWED: "QC_DESTINATION_NOT_ALLOWED",
      WAREHOUSE_MAIN_NOT_SET: "WAREHOUSE_MAIN_NOT_SET",
      QC_ITEM_UNIT_QTY_INVALID: "QC_ITEM_UNIT_QTY_INVALID",
      QC_LOT_HANDED_OVER: "QC_LOT_HANDED_OVER",
    });
  });
});

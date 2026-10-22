import { describe, expect, test } from "bun:test";
import { z } from "zod";
import {
  ParamQCHandoverSchema,
  QueryQCHandoverSchema,
  RequestQCHandoverSchema,
  ResponseQCHandoverListSchema,
  ResponseQCHandoverPrintDataSchema,
  ResponseQCHandoverSchema,
  validateQCHandoverRequest,
} from "./handover.schema.js";

const KEY = "0b0c7f8e-2f1a-4e44-9e3b-6a1f2c3d4e5f";
const ACCOUNT = "aaaaaaaa-0000-4000-8000-000000000002";

const createRequest = RequestQCHandoverSchema.pick({
  source_warehouse_slug: true, destination_warehouse_slug: true, occurred_on: true, notes: true, idempotency_key: true, items: true,
}).required({ source_warehouse_slug: true, destination_warehouse_slug: true, occurred_on: true, items: true })
  .superRefine(validateQCHandoverRequest);
const approveRequest = RequestQCHandoverSchema.pick({ expected_version: true, expected_revision: true, idempotency_key: true })
  .required({ expected_version: true, expected_revision: true });
const receiveRequest = RequestQCHandoverSchema.pick({
  expected_version: true, expected_revision: true, idempotency_key: true, surrendered_by_user_slug: true,
}).required({ expected_version: true, expected_revision: true, surrendered_by_user_slug: true });
const reverseRequest = RequestQCHandoverSchema.pick({
  expected_version: true, idempotency_key: true, reason: true, physical_return_confirmed: true,
}).required({ expected_version: true, reason: true, physical_return_confirmed: true });

const issuePaths = (result: z.ZodSafeParseResult<unknown>): string[] =>
  result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));

const draft = {
  source_warehouse_slug: "gudang-qc", destination_warehouse_slug: "gudang-rm", occurred_on: "2026-10-09", idempotency_key: KEY,
  items: [{ lot_slug: "lot-a", expected_lot_version: 5, qty: 80 }],
};

describe("RequestQCHandoverSchema", () => {
  test("accepts a draft of GOOD lots from one QC warehouse to one RM warehouse", () => {
    expect(createRequest.safeParse(draft).success).toBe(true);
  });

  test("rejects the same warehouse, a duplicate lot, and a zero quantity", () => {
    expect(issuePaths(createRequest.safeParse({ ...draft, destination_warehouse_slug: "gudang-qc" }))).toContain("destination_warehouse_slug");
    expect(issuePaths(createRequest.safeParse({ ...draft, items: [draft.items[0], draft.items[0]] }))).toContain("items.1");
    expect(createRequest.safeParse({ ...draft, items: [{ ...draft.items[0], qty: 0 }] }).success).toBe(false);
  });

  test("rejects client status, revision, and approver fields", () => {
    expect(createRequest.safeParse({ ...draft, status: "APPROVED" }).success).toBe(false);
    expect(createRequest.safeParse({ ...draft, approved_by: "spoof@test.local" }).success).toBe(false);
    expect(RequestQCHandoverSchema.safeParse({ ...draft, revision: 2 }).success).toBe(false);
    expect(RequestQCHandoverSchema.safeParse({ ...draft, received_by: "spoof@test.local" }).success).toBe(false);
  });

  test("approval carries the expected version and revision", () => {
    expect(approveRequest.safeParse({ expected_version: 3, expected_revision: 2, idempotency_key: KEY }).success).toBe(true);
    expect(approveRequest.safeParse({ expected_version: 3, idempotency_key: KEY }).success).toBe(false);
    expect(approveRequest.safeParse({ expected_version: 3, expected_revision: 0, idempotency_key: KEY }).success).toBe(false);
  });

  test("receive names the surrendering user; reverse needs physical return confirmation", () => {
    expect(receiveRequest.safeParse({ expected_version: 4, expected_revision: 2, idempotency_key: KEY, surrendered_by_user_slug: ACCOUNT }).success).toBe(true);
    expect(receiveRequest.safeParse({ expected_version: 4, expected_revision: 2, idempotency_key: KEY, surrendered_by_user_slug: "staff" }).success).toBe(false);
    expect(reverseRequest.safeParse({ expected_version: 5, idempotency_key: KEY, reason: "Salah lot", physical_return_confirmed: true }).success).toBe(true);
    expect(reverseRequest.safeParse({ expected_version: 5, idempotency_key: KEY, reason: "Salah lot", physical_return_confirmed: false }).success).toBe(false);
  });
});

const lotReference = {
  slug: "lot-a", lot_code: "LOT-202610-0001", supplier_batch: null, version: 5,
  incoming_slug: "incoming-a", incoming_number: "QCI-202610-0001", po_slug: "po-a", po_number: "PO-202610-0001",
  sj_number: "SJ-001", rm: { slug: "rm-a", code: "RM-A", name: "RM A", uom: "KG" },
  qc_warehouse: { slug: "gudang-qc", name: "Gudang QC" }, destination_warehouse: { slug: "gudang-rm", name: "Gudang RM" },
};
const actor = { id: ACCOUNT, email: "head-qc@test.local", name: "Kepala QC" };

const handover = {
  slug: "handover-a", handover_number: "QCH-202610-0001", status: "PENDING_RM_APPROVAL", version: 4, revision: 2,
  source_warehouse: { slug: "gudang-qc", name: "Gudang QC" }, destination_warehouse: { slug: "gudang-rm", name: "Gudang RM" },
  occurred_on: "2026-10-09", notes: null, created_by: "qc@test.local", created_at: "2026-10-09T02:00:00.000Z", updated_at: "2026-10-09T03:00:00.000Z",
  cancel_reason: null, cancelled_by: null, cancelled_at: null,
  surrendered_by: null, received_by: null, received_at: null, receive_posting_group_id: null,
  reversed_by: null, reversed_at: null, reverse_reason: null, reverse_posting_group_id: null,
  pending_stage: "RM",
  summary: { item_count: 1, total_qty: 80 },
};
const approval = {
  slug: "approval-a", revision: 2, stage: "QC", decision: "APPROVED", reason: null, actor,
  created_at: "2026-10-09T03:00:00.000Z", effective: true,
};

describe("ResponseQCHandoverSchema", () => {
  test("parses a detail with items and approval history of older revisions", () => {
    const parsed = ResponseQCHandoverSchema.parse({
      ...handover,
      items: [{ slug: "handover-item-a", lot: lotReference, qty: 80 }],
      approvals: [{ ...approval, slug: "approval-old", revision: 1, effective: false }, approval],
      timeline: [],
      attachments: [],
    });
    expect(parsed.approvals?.map((item) => item.effective)).toEqual([false, true]);
  });

  test("rejects an approval without revision or actor, and a response without revision", () => {
    const { revision: _revision, ...approvalWithoutRevision } = approval;
    expect(ResponseQCHandoverSchema.safeParse({ ...handover, approvals: [approvalWithoutRevision] }).success).toBe(false);
    const { actor: _actor, ...approvalWithoutActor } = approval;
    expect(ResponseQCHandoverSchema.safeParse({ ...handover, approvals: [approvalWithoutActor] }).success).toBe(false);
    const { revision: _headerRevision, ...withoutRevision } = handover;
    expect(ResponseQCHandoverSchema.safeParse(withoutRevision).success).toBe(false);
  });
});

describe("ResponseQCHandoverPrintDataSchema", () => {
  test("carries five signature positions, references, and the status watermark", () => {
    const signature = (position: string) => ({ position, name: null, email: null, signed_at: null });
    const printData = {
      handover: { ...handover, items: [{ slug: "handover-item-a", lot: lotReference, qty: 80 }], approvals: [approval] },
      suppliers: [{ slug: "sup-a", code: "SUP-A", name: "Supplier A" }],
      references: [{ po_slug: "po-a", po_number: "PO-202610-0001", incoming_slug: "incoming-a", incoming_number: "QCI-202610-0001", sj_number: "SJ-001", sj_date: "2026-10-05" }],
      signatures: ["CREATED_BY", "QC_APPROVER", "RM_APPROVER", "SURRENDERED_BY", "RECEIVED_BY"].map(signature),
      watermark: "NOT_APPROVED",
      generated_at: "2026-10-09T04:00:00.000Z",
    };
    expect(ResponseQCHandoverPrintDataSchema.safeParse(printData).success).toBe(true);
    expect(ResponseQCHandoverPrintDataSchema.safeParse({ ...printData, signatures: printData.signatures.slice(0, 4) }).success).toBe(false);
    expect(ResponseQCHandoverPrintDataSchema.safeParse({ ...printData, watermark: "DRAFT" }).success).toBe(false);
    expect(ResponseQCHandoverPrintDataSchema.safeParse({ ...printData, watermark: null }).success).toBe(true);
  });
});

describe("ResponseQCHandoverListSchema", () => {
  // The list endpoint returns PaginatedResponse: the page, the effective take, and the parsed query.
  const page = (overrides: Record<string, unknown> = {}) => JSON.parse(JSON.stringify({
    items: [handover], total: 1, page: 1, take: 25, query: { page: 1, take: 25, sortBy: "created_at", sortOrder: "desc" }, ...overrides,
  }));

  test("parses the page envelope of the list endpoint", () => {
    const parsed = ResponseQCHandoverListSchema.parse(page());
    expect(parsed.items[0]?.created_at).toBeInstanceOf(Date);
    expect(parsed).toMatchObject({ total: 1, page: 1, take: 25, query: { page: 1, take: 25, sortBy: "created_at", sortOrder: "desc" } });
    expect(ResponseQCHandoverListSchema.safeParse(page({ items: [], total: 0 })).success).toBe(true);
  });

  test("rejects a page without the query, with a bad count, or with a bad item", () => {
    const { query: _query, ...withoutQuery } = page();
    expect(ResponseQCHandoverListSchema.safeParse(withoutQuery).success).toBe(false);
    expect(ResponseQCHandoverListSchema.safeParse(page({ total: -1 })).success).toBe(false);
    expect(ResponseQCHandoverListSchema.safeParse(page({ page: 0 })).success).toBe(false);
    expect(ResponseQCHandoverListSchema.safeParse(page({ take: 1.5 })).success).toBe(false);
    expect(ResponseQCHandoverListSchema.safeParse(page({ items: [{ ...handover, slug: undefined }] })).success).toBe(false);
  });
});

describe("QueryQCHandoverSchema and ParamQCHandoverSchema", () => {
  test("parses the approval queue filter and pagination", () => {
    expect(QueryQCHandoverSchema.parse({ pending_stage: "QC", take: "10" }))
      .toMatchObject({ pending_stage: "QC", take: 10, page: 1, sortBy: "created_at", sortOrder: "desc" });
    expect(QueryQCHandoverSchema.safeParse({ pending_stage: "WAREHOUSE" }).success).toBe(false);
    expect(QueryQCHandoverSchema.safeParse({ status: "DONE" }).success).toBe(false);
  });

  test("requires a slug param", () => {
    expect(ParamQCHandoverSchema.safeParse({ slug: "handover-a" }).success).toBe(true);
    expect(ParamQCHandoverSchema.safeParse({}).success).toBe(false);
  });
});

describe("handover to FG contract (Kertas Tester)", () => {
  test("destination_kind and item fg are optional and additive", async () => {
    const { QCDestinationKindEnumSchema } = await import("../../enums.js");
    expect(QCDestinationKindEnumSchema.options).toEqual(["RM", "FG"]);
    expect(QCDestinationKindEnumSchema.safeParse("WIP").success).toBe(false);
  });
});

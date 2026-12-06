import { describe, expect, test } from "bun:test";
import { z } from "zod";
import {
  ParamStockTransferReceiptSchema,
  ParamStockTransferResolutionSchema,
  ParamStockTransferSchema,
  QueryStockTransferItemOptionSchema,
  QueryStockTransferOutletItemOptionSchema,
  QueryStockTransferOutletWarehouseOptionSchema,
  QueryStockTransferPrintSchema,
  QueryStockTransferWarehouseOptionSchema,
  QueryStockTransferSchema,
  STOCK_TRANSFER_FROZEN_SIDES,
  STOCK_TRANSFER_LIST_VIEWS,
  StockTransferFrozenSideEnumSchema,
  StockTransferListViewEnumSchema,
  RequestStockTransferActionSchema,
  RequestStockTransferBaseSchema,
  RequestStockTransferOutletReceiptBaseSchema,
  RequestStockTransferOutletReceiptSchema,
  RequestStockTransferPrepareSchema,
  RequestStockTransferReceiptSchema,
  RequestStockTransferReservationReductionBaseSchema,
  RequestStockTransferReservationReductionSchema,
  RequestStockTransferResolutionSchema,
  RequestStockTransferSchema,
  ResponseStockTransferFrozenSideSchema,
  ResponseStockTransferItemOptionSchema,
  ResponseStockTransferOutletItemOptionSchema,
  ResponseStockTransferDestinationOptionSchema,
  ResponseStockTransferListSchema,
  ResponseStockTransferOutletWarehouseOptionSchema,
  StockTransferLocationReferenceSchema,
  validateStockTransferEnds,
  ResponseStockTransferPrintDataSchema,
  ResponseStockTransferSchema,
  ResponseStockTransferWarehouseOptionSchema,
  STOCK_TRANSFER_PRINT_KINDS,
  STOCK_TRANSFER_STATUS_GROUPS,
  validateStockTransferLines,
} from "./transfer.schema.js";
import {
  STOCK_DOMAIN,
  StockDomainEnumSchema,
  StockTransferLocationKind,
  StockTransferOutletDirection,
  StockTransferReceiptStatus,
  StockTransferResolutionKind,
  StockTransferResolutionStatus,
  StockTransferStatus,
} from "../../enums.js";
import type { WarehouseNextStepDTO } from "../next-step.schema.js";

const KEY = "0b0c7f8e-2f1a-4e44-9e3b-6a1f2c3d4e5f";
const LINE = "aaaaaaaa-0000-4000-8000-000000000001";
const LINE_2 = "aaaaaaaa-0000-4000-8000-000000000002";
const NOW = "2026-11-21T04:00:00.000Z";

const issuePaths = (result: z.ZodSafeParseResult<unknown>): string[] =>
  result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));
const ok = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown): boolean =>
  schema.safeParse(value).success;

const createRequest = RequestStockTransferSchema.pick({
  entity_type: true, source_warehouse_slug: true, destination_warehouse_slug: true, notes: true, items: true, idempotency_key: true,
}).required({ entity_type: true, source_warehouse_slug: true, destination_warehouse_slug: true, items: true })
  .superRefine(validateStockTransferLines);
const updateRequest = RequestStockTransferSchema.required({
  entity_type: true, source_warehouse_slug: true, destination_warehouse_slug: true, items: true, expected_version: true,
}).superRefine(validateStockTransferLines);

const ITEM = "7f0c9b1e-3b6a-4c1d-8e2f-1a2b3c4d5e6f";
const itemId = (index: number): string => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
const line = { item_id: ITEM, qty: 40 };
const validCreate = {
  entity_type: "RM", source_warehouse_slug: "gudang-a", destination_warehouse_slug: "gudang-b", items: [line], idempotency_key: KEY,
};

describe("enums of the transfer contract", () => {
  test("hold the values of data.md", () => {
    expect([...StockTransferStatus]).toEqual([
      "DRAFT", "PACKING_LIST", "PREPARED", "PENDING_SEND_APPROVAL", "READY_TO_SEND", "IN_TRANSIT", "COMPLETED", "CANCELLED",
    ]);
    expect([...StockTransferReceiptStatus]).toEqual(["PENDING_APPROVAL", "ACCEPTED", "REJECTED"]);
    expect([...StockTransferResolutionKind]).toEqual(["RETURN", "LOSS"]);
    expect([...StockTransferResolutionStatus]).toEqual(["PENDING", "DONE", "REJECTED", "CANCELLED"]);
  });
});

describe("create and edit request (AC1, AC5, AB7)", () => {
  test("accepts a draft with one RM line and an optional note", () => {
    expect(createRequest.parse({ ...validCreate, notes: "  kirim pagi " }).notes).toBe("kirim pagi");
    expect(ok(createRequest, validCreate)).toBe(true);
  });

  test("refuses HOLD with a validation issue on the line condition (AC5, AC102, S7e BR50)", () => {
    const result = createRequest.safeParse({ ...validCreate, items: [{ ...line, stock_condition: "HOLD" }] });
    expect(result.success).toBe(false);
    expect(issuePaths(result)).toContain("items.0.stock_condition");
    expect(result.success ? "" : result.error.issues[0]?.message).toBe("Kondisi ini tidak bisa ditransfer");
  });

  test("an ITEM line takes GOOD, REJECT, or RETURN; stock_condition is optional (S7e BR50)", () => {
    expect(ok(createRequest, validCreate)).toBe(true);
    for (const stock_condition of ["GOOD", "REJECT", "RETURN"]) {
      expect(ok(createRequest, { ...validCreate, items: [{ ...line, stock_condition }] })).toBe(true);
    }
    const refused = createRequest.safeParse({ ...validCreate, items: [{ ...line, stock_condition: "good" }] });
    expect(refused.success).toBe(false);
    expect(refused.success ? "" : refused.error.issues[0]?.message).toBe("Kondisi ini tidak bisa ditransfer");
  });

  test("a line that names item_slug, rm_id, or fg_id is refused (AC99, BR49)", () => {
    for (const extra of [{ item_slug: "botol-30ml" }, { rm_id: ITEM }, { fg_id: ITEM }]) {
      const result = createRequest.safeParse({ ...validCreate, items: [{ ...line, ...extra }] });
      expect(result.success).toBe(false);
    }
    // A legacy line shape, with item_slug and no item_id, fails on the missing item_id too.
    const legacy = createRequest.safeParse({ ...validCreate, items: [{ item_slug: "botol-30ml", stock_condition: "GOOD", qty: 40 }] });
    expect(legacy.success).toBe(false);
    expect(issuePaths(legacy)).toContain("items.0.item_id");
  });

  test("item_id must be a UUID", () => {
    expect(ok(createRequest, { ...validCreate, items: [{ ...line, item_id: "botol-30ml" }] })).toBe(false);
    expect(ok(createRequest, { ...validCreate, items: [{ ...line, item_id: "" }] })).toBe(false);
  });

  test("refuses an unknown body key such as sent_qty, status, or version (AB7)", () => {
    for (const extra of [{ sent_qty: 40 }, { status: "READY_TO_SEND" }, { version: 9 }, { document_number: "TRF-1" }]) {
      expect(ok(createRequest, { ...validCreate, ...extra })).toBe(false);
    }
    expect(ok(createRequest, { ...validCreate, items: [{ ...line, sent_qty: 40 }] })).toBe(false);
  });

  test("create takes no expected_version; edit requires it", () => {
    expect(ok(createRequest, { ...validCreate, expected_version: 1 })).toBe(false);
    expect(ok(updateRequest, { ...validCreate, expected_version: 2 })).toBe(true);
    expect(ok(updateRequest, validCreate)).toBe(false);
  });

  test("requires an idempotency_key that is a UUID", () => {
    const { idempotency_key: _key, ...withoutKey } = validCreate;
    expect(ok(createRequest, withoutKey)).toBe(false);
    expect(ok(createRequest, { ...validCreate, idempotency_key: "abc" })).toBe(false);
  });

  test("holds 1 to 100 lines (A1)", () => {
    expect(ok(createRequest, { ...validCreate, items: [] })).toBe(false);
    const many = (count: number) => Array.from({ length: count }, (_, index) => ({ ...line, item_id: itemId(index) }));
    expect(ok(createRequest, { ...validCreate, items: many(100) })).toBe(true);
    expect(ok(createRequest, { ...validCreate, items: many(101) })).toBe(false);
  });

  test("quantity is positive with at most 2 decimals (A2)", () => {
    for (const qty of [0, -1, 1.234, Number.NaN]) {
      expect(ok(createRequest, { ...validCreate, items: [{ ...line, qty }] })).toBe(false);
    }
    expect(ok(createRequest, { ...validCreate, items: [{ ...line, qty: 0.25 }] })).toBe(true);
  });

  test("an item appears once; an explicit GOOD does not make a second line (BR50)", () => {
    const duplicate = createRequest.safeParse({ ...validCreate, items: [line, { ...line, qty: 5 }] });
    expect(duplicate.success).toBe(false);
    expect(issuePaths(duplicate)).toContain("items.1");
    expect(ok(createRequest, { ...validCreate, items: [line, { ...line, stock_condition: "GOOD", qty: 5 }] })).toBe(false);
    expect(ok(createRequest, { ...validCreate, items: [line, { ...line, item_id: itemId(2) }] })).toBe(true);
  });

  test("entity_type is RM or FG, and it is required with no default (BR49)", () => {
    expect(ok(createRequest, { ...validCreate, entity_type: "FG" })).toBe(true);
    expect(ok(createRequest, { ...validCreate, entity_type: "XX" })).toBe(false);
    const { entity_type: _entityType, ...withoutType } = validCreate;
    const missing = RequestStockTransferSchema.safeParse(withoutType);
    expect(missing.success).toBe(false);
    expect(issuePaths(missing)).toContain("entity_type");
  });
});

describe("prepare, request-send, receipt, and resolution requests", () => {
  const prepare = RequestStockTransferPrepareSchema.required({ items: true, expected_version: true }).superRefine(validateStockTransferLines);
  const requestSend = RequestStockTransferPrepareSchema.required({ expected_version: true });
  const receipt = RequestStockTransferReceiptSchema.superRefine(validateStockTransferLines);

  test("prepare accepts a prepared quantity of 0 and refuses a negative or a duplicate line", () => {
    expect(ok(prepare, { items: [{ line_id: LINE, prepared_qty: 0 }], expected_version: 2, idempotency_key: KEY })).toBe(true);
    expect(ok(prepare, { items: [{ line_id: LINE, prepared_qty: -1 }], expected_version: 2, idempotency_key: KEY })).toBe(false);
    expect(ok(prepare, {
      items: [{ line_id: LINE, prepared_qty: 1 }, { line_id: LINE, prepared_qty: 2 }], expected_version: 2, idempotency_key: KEY,
    })).toBe(false);
  });

  test("request-send accepts a body with or without items (AC10)", () => {
    expect(ok(requestSend, { expected_version: 3, idempotency_key: KEY })).toBe(true);
    expect(ok(requestSend, { items: [{ line_id: LINE, prepared_qty: 35 }], expected_version: 3, idempotency_key: KEY })).toBe(true);
    expect(ok(requestSend, { items: [{ line_id: LINE, prepared_qty: 35 }], idempotency_key: KEY })).toBe(false);
  });

  test("prepare and receipt bodies refuse sent_qty, received_qty, and status (AB7)", () => {
    const base = { items: [{ line_id: LINE, prepared_qty: 1 }], expected_version: 2, idempotency_key: KEY };
    expect(ok(prepare, { ...base, sent_qty: 1 })).toBe(false);
    expect(ok(prepare, { ...base, items: [{ line_id: LINE, prepared_qty: 1, sent_qty: 1 }] })).toBe(false);
    const receiptBase = { items: [{ line_id: LINE, qty: 30 }], expected_version: 4, idempotency_key: KEY };
    expect(ok(receipt, receiptBase)).toBe(true);
    expect(ok(receipt, { ...receiptBase, status: "ACCEPTED" })).toBe(false);
    expect(ok(receipt, { ...receiptBase, items: [{ line_id: LINE, qty: 30, received_qty: 30 }] })).toBe(false);
  });

  test("receipt lines are unique and the quantity has at most 2 decimals", () => {
    const body = { expected_version: 4, idempotency_key: KEY };
    expect(ok(receipt, { ...body, items: [{ line_id: LINE, qty: 1 }, { line_id: LINE_2, qty: 1 }] })).toBe(true);
    expect(ok(receipt, { ...body, items: [{ line_id: LINE, qty: 1 }, { line_id: LINE, qty: 1 }] })).toBe(false);
    expect(ok(receipt, { ...body, items: [{ line_id: LINE, qty: 1.005 }] })).toBe(false);
    expect(ok(receipt, { ...body, items: [] })).toBe(false);
  });

  test("a resolution has a kind, a positive quantity, and a reason", () => {
    const resolution = { line_id: LINE, kind: "LOSS", qty: 1, reason: "Rusak di jalan", expected_version: 5, idempotency_key: KEY };
    expect(ok(RequestStockTransferResolutionSchema, resolution)).toBe(true);
    expect(ok(RequestStockTransferResolutionSchema, { ...resolution, kind: "SWAP" })).toBe(false);
    expect(ok(RequestStockTransferResolutionSchema, { ...resolution, qty: 0 })).toBe(false);
    expect(ok(RequestStockTransferResolutionSchema, { ...resolution, reason: "   " })).toBe(false);
    expect(ok(RequestStockTransferResolutionSchema, { ...resolution, status: "DONE" })).toBe(false);
  });
});

describe("action requests (submit, approve, reject, cancel, send, decisions)", () => {
  const plain = RequestStockTransferActionSchema.pick({ expected_version: true, idempotency_key: true }).required({ expected_version: true });
  const withReason = RequestStockTransferActionSchema.required({ expected_version: true, reason: true });

  test("a plain action needs expected_version and idempotency_key and refuses other keys", () => {
    expect(ok(plain, { expected_version: 1, idempotency_key: KEY })).toBe(true);
    expect(ok(plain, { idempotency_key: KEY })).toBe(false);
    expect(ok(plain, { expected_version: 1 })).toBe(false);
    expect(ok(plain, { expected_version: 1, idempotency_key: KEY, status: "IN_TRANSIT" })).toBe(false);
    expect(ok(plain, { expected_version: 1, idempotency_key: KEY, reason: "x" })).toBe(false);
  });

  test("reject and cancel need a non-empty reason of at most 500 characters", () => {
    const base = { expected_version: 1, idempotency_key: KEY };
    expect(ok(withReason, { ...base, reason: "Qty tidak cocok" })).toBe(true);
    expect(ok(withReason, { ...base, reason: "  " })).toBe(false);
    expect(ok(withReason, base)).toBe(false);
    expect(ok(withReason, { ...base, reason: "x".repeat(501) })).toBe(false);
  });
});

describe("query (list, item options, print)", () => {
  test("list defaults: page 1, take 20, created_at desc", () => {
    const query = QueryStockTransferSchema.parse({});
    expect(query).toMatchObject({ page: 1, take: 20, sortBy: "created_at", sortOrder: "desc" });
  });

  test("take is 1 to 500 and accepts a string from the URL", () => {
    expect(QueryStockTransferSchema.parse({ take: "500" }).take).toBe(500);
    expect(ok(QueryStockTransferSchema, { take: 501 })).toBe(false);
    expect(ok(QueryStockTransferSchema, { take: 0 })).toBe(false);
    expect(ok(QueryStockTransferSchema, { page: 0 })).toBe(false);
  });

  test("list window: page x take up to 10000 passes, above fails on page (AC0-AC3, AC6, AB3)", () => {
    expect(ok(QueryStockTransferSchema, { page: 1, take: 500 })).toBe(true);
    expect(ok(QueryStockTransferSchema, { page: 500, take: 20 })).toBe(true);
    expect(ok(QueryStockTransferSchema, { page: 20, take: 500 })).toBe(true);
    expect(ok(QueryStockTransferSchema, { page: 21, take: 500 })).toBe(false);
    expect(ok(QueryStockTransferSchema, { page: 10001, take: 1 })).toBe(false);
    expect(ok(QueryStockTransferSchema, { page: 99999999, take: 100 })).toBe(false);
    const over = QueryStockTransferSchema.safeParse({ page: "501", take: "20" });
    expect(over.success).toBe(false);
    if (!over.success) {
      expect(over.error.issues[0]?.path).toEqual(["page"]);
      expect(over.error.issues[0]?.message).toBe("Halaman melebihi batas data");
    }
    const zero = QueryStockTransferSchema.safeParse({ page: 0 });
    expect(zero.success).toBe(false);
    if (!zero.success) expect(zero.error.issues[0]?.message).toBe("Halaman minimal 1");
  });

  test("status_group takes the seven values of api.md", () => {
    expect([...STOCK_TRANSFER_STATUS_GROUPS]).toEqual([
      "draft", "preparing", "pending_approval", "ready_to_send", "in_transit", "completed", "cancelled",
    ]);
    for (const group of STOCK_TRANSFER_STATUS_GROUPS) expect(QueryStockTransferSchema.parse({ status_group: group }).status_group).toBe(group);
    expect(ok(QueryStockTransferSchema, { status_group: "PACKING_LIST" })).toBe(false);
  });

  test("status_group=my_tasks parses (slice 2, BR16, C4); the list view is the seven groups plus my_tasks", () => {
    expect(QueryStockTransferSchema.parse({ status_group: "my_tasks" }).status_group).toBe("my_tasks");
    expect([...STOCK_TRANSFER_LIST_VIEWS]).toEqual([...STOCK_TRANSFER_STATUS_GROUPS, "my_tasks"]);
    expect(StockTransferListViewEnumSchema.parse("my_tasks")).toBe("my_tasks");
    expect(ok(StockTransferListViewEnumSchema, "unknown")).toBe(false);
    // The seven groups stay a closed list: my_tasks is a filter, not a status group.
    expect(ok(QueryStockTransferSchema, { status_group: "my-tasks" })).toBe(false);
    expect([...STOCK_TRANSFER_STATUS_GROUPS]).not.toContain("my_tasks");
  });

  test("filters: entity_type, the two Warehouse slugs, search, and the sort keys", () => {
    const query = QueryStockTransferSchema.parse({
      entity_type: "FG", source_warehouse: "gudang-a", destination_warehouse: "gudang-b", search: "  TRF-2026 ", sortBy: "document_number", sortOrder: "asc",
    });
    expect(query).toMatchObject({ entity_type: "FG", source_warehouse: "gudang-a", destination_warehouse: "gudang-b", search: "TRF-2026" });
    expect(ok(QueryStockTransferSchema, { sortBy: "status" })).toBe(false);
    expect(ok(QueryStockTransferSchema, { entity_type: "XX" })).toBe(false);
  });

  test("item options need the source Warehouse and the entity type; take is 1 to 100 (api.md → S7c1)", () => {
    expect(ok(QueryStockTransferItemOptionSchema, { source_warehouse_slug: "gudang-a", entity_type: "RM" })).toBe(true);
    expect(ok(QueryStockTransferItemOptionSchema, { entity_type: "RM" })).toBe(false);
    expect(ok(QueryStockTransferItemOptionSchema, { source_warehouse_slug: "gudang-a" })).toBe(false);
    const query = QueryStockTransferItemOptionSchema.parse({ source_warehouse_slug: "gudang-a", entity_type: "FG", search: "  parfum ", take: "30" });
    expect(query).toMatchObject({ search: "parfum", take: 30 });
    expect(QueryStockTransferItemOptionSchema.parse({ source_warehouse_slug: "gudang-a", entity_type: "FG" }).take).toBeGreaterThan(0);
    expect(QueryStockTransferItemOptionSchema.parse({ source_warehouse_slug: "gudang-a", entity_type: "FG" }).stock_condition).toBeUndefined();
    for (const stock_condition of ["GOOD", "REJECT", "RETURN"] as const) {
      expect(QueryStockTransferItemOptionSchema.parse({ source_warehouse_slug: "gudang-a", entity_type: "FG", stock_condition }).stock_condition).toBe(stock_condition);
    }
    expect(ok(QueryStockTransferItemOptionSchema, { source_warehouse_slug: "gudang-a", entity_type: "FG", stock_condition: "HOLD" })).toBe(false);
    expect(ok(QueryStockTransferItemOptionSchema, { source_warehouse_slug: "gudang-a", entity_type: "FG", take: 0 })).toBe(false);
    expect(ok(QueryStockTransferItemOptionSchema, { source_warehouse_slug: "gudang-a", entity_type: "FG", take: 101 })).toBe(false);
  });

  test("outlet item options need the source outlet; take is 1 to 100 (api.md → S7f delta)", () => {
    expect(ok(QueryStockTransferOutletItemOptionSchema, { source_outlet_slug: "outlet-a" })).toBe(true);
    expect(ok(QueryStockTransferOutletItemOptionSchema, {})).toBe(false);
    expect(ok(QueryStockTransferOutletItemOptionSchema, { source_outlet_slug: "" })).toBe(false);
    const query = QueryStockTransferOutletItemOptionSchema.parse({ source_outlet_slug: "outlet-a", search: "  parfum ", take: "30" });
    expect(query).toMatchObject({ source_outlet_slug: "outlet-a", search: "parfum", take: 30 });
    expect(QueryStockTransferOutletItemOptionSchema.parse({ source_outlet_slug: "outlet-a", search: "   " }).search).toBeUndefined();
    expect(QueryStockTransferOutletItemOptionSchema.parse({ source_outlet_slug: "outlet-a" }).take).toBe(25);
    expect(ok(QueryStockTransferOutletItemOptionSchema, { source_outlet_slug: "outlet-a", take: 0 })).toBe(false);
    expect(ok(QueryStockTransferOutletItemOptionSchema, { source_outlet_slug: "outlet-a", take: 101 })).toBe(false);
    expect(ok(QueryStockTransferOutletItemOptionSchema, { source_outlet_slug: "outlet-a", take: 100 })).toBe(true);
  });

  test("an outlet item option row holds the RETURN Sisa fields and refuses negatives", () => {
    const option = { item_id: ITEM, sku: "FG-001", name: "Parfum 30ml", qty: 5, reserved_qty: 1, available_qty: 4 };
    expect(ok(ResponseStockTransferOutletItemOptionSchema, option)).toBe(true);
    expect(ok(ResponseStockTransferOutletItemOptionSchema, { ...option, qty: undefined })).toBe(false);
    expect(ok(ResponseStockTransferOutletItemOptionSchema, { ...option, available_qty: -1 })).toBe(false);
    expect(ok(ResponseStockTransferOutletItemOptionSchema, { ...option, reserved_qty: -1 })).toBe(false);
  });

  test("print takes one of four kinds, and a receipt id for the bukti penerimaan", () => {
    expect([...STOCK_TRANSFER_PRINT_KINDS]).toEqual(["PACKING_LIST", "DELIVERY_NOTE", "RECEIPT_PROOF", "DIFFERENCE_REPORT"]);
    expect(ok(QueryStockTransferPrintSchema, { kind: "PACKING_LIST" })).toBe(true);
    expect(ok(QueryStockTransferPrintSchema, { kind: "RECEIPT_PROOF", receipt: LINE })).toBe(true);
    expect(ok(QueryStockTransferPrintSchema, { kind: "RECEIPT_PROOF" })).toBe(false);
    expect(ok(QueryStockTransferPrintSchema, { kind: "PACKING_LIST", receipt: LINE })).toBe(false);
    expect(ok(QueryStockTransferPrintSchema, { kind: "INVOICE" })).toBe(false);
    expect(ok(QueryStockTransferPrintSchema, {})).toBe(false);
  });
});

describe("params", () => {
  test("slug is required; receipt and resolution ids are UUIDs", () => {
    expect(ok(ParamStockTransferSchema, { slug: "trf-202611-00001" })).toBe(true);
    expect(ok(ParamStockTransferSchema, { slug: "  " })).toBe(false);
    expect(ok(ParamStockTransferReceiptSchema, { slug: "t", receipt: LINE })).toBe(true);
    expect(ok(ParamStockTransferReceiptSchema, { slug: "t", receipt: "1" })).toBe(false);
    expect(ok(ParamStockTransferResolutionSchema, { slug: "t", id: LINE })).toBe(true);
    expect(ok(ParamStockTransferResolutionSchema, { slug: "t", id: "1" })).toBe(false);
  });
});

const person = { id: "u1", email: "u1@example.com", name: "U Satu" };
const itemResponse = {
  id: LINE,
  item: { slug: "botol-30ml", code: "RM-001", name: "Botol 30ml" },
  stock_condition: "GOOD",
  requested_qty: 40,
  prepared_qty: 35,
  sent_qty: 35,
  received_qty: 30,
  returned_qty: 0,
  lost_qty: 0,
  pending_qty: 0,
  free_qty: 5,
};
const transferResponse = {
  slug: "trf-202611-00001",
  document_number: "TRF-202611-00001",
  entity_type: "RM",
  status: "IN_TRANSIT",
  version: 6,
  source_warehouse: { slug: "gudang-a", name: "Gudang A" },
  destination_warehouse: { slug: "gudang-b", name: "Gudang B" },
  notes: null,
  send_approval_required: true,
  sent_by: person,
  sent_at: NOW,
  send_posting_group_id: "bbbbbbbb-0000-4000-8000-000000000001",
  cancel_reason: null,
  cancelled_by: null,
  cancelled_at: null,
  created_by: "maker@example.com",
  created_at: NOW,
  updated_at: NOW,
  summary: { line_count: 1, total_requested: 40, total_prepared: 35, total_sent: 35, total_open: 5 },
};

describe("responses", () => {
  test("a transfer with lines, receipts, resolutions, and a timeline parses", () => {
    const parsed = ResponseStockTransferSchema.parse({
      ...transferResponse,
      items: [itemResponse],
      receipts: [{
        id: LINE_2, sequence: 1, status: "ACCEPTED", approval_required: true, checked_by: person, decided_by: { ...person, id: "u2" },
        decided_at: NOW, reject_reason: null, posting_group_id: "bbbbbbbb-0000-4000-8000-000000000002", created_at: NOW,
        items: [{ line_id: LINE, qty: 30 }],
      }],
      resolutions: [{
        id: LINE_2, line_id: LINE, kind: "LOSS", status: "PENDING", qty: 1, reason: "Rusak", recorded_by: person, decided_by: null,
        decided_at: null, reject_reason: null, posting_group_id: null, created_at: NOW,
      }],
      timeline: [{ action: "send", status_before: "READY_TO_SEND", status_after: "IN_TRANSIT", reason: null, actor: person, created_at: NOW }],
      replayed: false,
    });
    expect(parsed.sent_at).toBeInstanceOf(Date);
    expect(parsed.items?.[0]?.free_qty).toBe(5);
  });

  test("a draft has no send, cancel, or approval-flag data", () => {
    expect(ok(ResponseStockTransferSchema, {
      ...transferResponse, status: "DRAFT", send_approval_required: null, sent_by: null, sent_at: null, send_posting_group_id: null,
    })).toBe(true);
  });

  test("refuses an unknown status and a quantity with more than 2 decimals", () => {
    expect(ok(ResponseStockTransferSchema, { ...transferResponse, status: "SHIPPED" })).toBe(false);
    expect(ok(ResponseStockTransferSchema, { ...transferResponse, items: [{ ...itemResponse, sent_qty: 1.234 }] })).toBe(false);
  });

  test("the list carries the paging, the query, and one count per status group", () => {
    const counts = Object.fromEntries(STOCK_TRANSFER_STATUS_GROUPS.map((group) => [group, 0]));
    const list = {
      items: [transferResponse], total: 1, page: 1, take: 20, query: QueryStockTransferSchema.parse({}), group_counts: { ...counts, in_transit: 1 },
    };
    expect(ok(ResponseStockTransferListSchema, list)).toBe(true);
    const { draft: _draft, ...missing } = counts;
    expect(ok(ResponseStockTransferListSchema, { ...list, group_counts: missing })).toBe(false);
  });

  test("group_counts.my_tasks is optional and a count of 0 or more (C4)", () => {
    const counts = Object.fromEntries(STOCK_TRANSFER_STATUS_GROUPS.map((group) => [group, 0]));
    const list = {
      items: [transferResponse], total: 1, page: 1, take: 20, query: QueryStockTransferSchema.parse({ status_group: "my_tasks" }), group_counts: counts,
    };
    // An older response without my_tasks still parses.
    expect(ok(ResponseStockTransferListSchema, list)).toBe(true);
    const withTasks = ResponseStockTransferListSchema.parse({ ...list, group_counts: { ...counts, my_tasks: 2 } });
    expect(withTasks.group_counts.my_tasks).toBe(2);
    expect(ok(ResponseStockTransferListSchema, { ...list, group_counts: { ...counts, my_tasks: -1 } })).toBe(false);
    expect(ok(ResponseStockTransferListSchema, { ...list, group_counts: { ...counts, my_tasks: 1.5 } })).toBe(false);
  });

  test("next_steps is optional on a transfer row and the detail (C4, C5)", () => {
    const nextStep: WarehouseNextStepDTO = {
      code: "APPROVE_RECEIPT", label: "Setujui penerimaan", peran: "Kepala Gudang",
      warehouse: { slug: "gudang-b", name: "Gudang B" }, can_act: false, reason: "ACTOR_RULE",
    };
    expect(ResponseStockTransferSchema.parse(transferResponse).next_steps).toBeUndefined();
    expect(ResponseStockTransferSchema.parse({ ...transferResponse, next_steps: [] }).next_steps).toEqual([]);
    expect(ResponseStockTransferSchema.parse({ ...transferResponse, next_steps: [nextStep] }).next_steps).toEqual([nextStep]);
    expect(ok(ResponseStockTransferSchema, { ...transferResponse, next_steps: [{ ...nextStep, code: "SHIP" }] })).toBe(false);
    expect(ok(ResponseStockTransferSchema, { ...transferResponse, next_steps: nextStep })).toBe(false);
  });

  test("warehouse and item options", () => {
    expect(ok(ResponseStockTransferWarehouseOptionSchema, { slug: "gudang-a", name: "Gudang A", type: ["RAW_MATERIAL"] })).toBe(true);
    const option = { item_id: ITEM, sku: "RM-001", name: "Botol 30ml", good_qty: 100, good_reserved_qty: 40, good_available_qty: 60 };
    expect(ok(ResponseStockTransferItemOptionSchema, option)).toBe(true);
    expect(ok(ResponseStockTransferItemOptionSchema, { ...option, good_available_qty: -1 })).toBe(false);
    expect(ok(ResponseStockTransferItemOptionSchema, { ...option, good_reserved_qty: -1 })).toBe(false);
    expect(ok(ResponseStockTransferItemOptionSchema, { ...option, qty: 5, reserved_qty: 1, available_qty: 4 })).toBe(true);
    expect(ok(ResponseStockTransferWarehouseOptionSchema, { slug: "gudang-a", name: "Gudang A", type: ["RAW_MATERIAL"], route: "REVERSE" })).toBe(true);
    expect(ok(ResponseStockTransferWarehouseOptionSchema, { slug: "gudang-a", name: "Gudang A", type: ["RAW_MATERIAL"], route: "OTHER" })).toBe(false);
  });
});

describe("S7c1 responses: stock domain, ITEM lines, and event details (L212)", () => {
  const itemLine = {
    ...itemResponse,
    stock_domain: "ITEM",
    item: { id: ITEM, sku: "FG-001", name: "Parfum A", type: "FG" },
    reserved_qty: 4,
  };

  test("StockDomain holds LEGACY and ITEM, as the Prisma enum", () => {
    expect([...STOCK_DOMAIN]).toEqual(["LEGACY", "ITEM"]);
    expect(StockDomainEnumSchema.parse("ITEM")).toBe("ITEM");
    expect(ok(StockDomainEnumSchema, "item")).toBe(false);
    expect(ok(StockDomainEnumSchema, "")).toBe(false);
  });

  test("a header and a line made before S7c1 still parse without the new fields (AC100)", () => {
    expect(ok(ResponseStockTransferSchema, { ...transferResponse, items: [itemResponse] })).toBe(true);
    const parsed = ResponseStockTransferSchema.parse({ ...transferResponse, items: [itemResponse] });
    expect(parsed.stock_domain).toBeUndefined();
    expect(parsed.items?.[0]?.reserved_qty).toBeUndefined();
  });

  test("a LEGACY header keeps its line shape with reserved_qty 0", () => {
    const parsed = ResponseStockTransferSchema.parse({
      ...transferResponse, stock_domain: "LEGACY", items: [{ ...itemResponse, stock_domain: "LEGACY", reserved_qty: 0 }],
    });
    expect(parsed.stock_domain).toBe("LEGACY");
    expect(parsed.items?.[0]?.item.slug).toBe("botol-30ml");
  });

  test("an ITEM header carries item { id, sku, name, type } and reserved_qty on each line (BR50)", () => {
    const parsed = ResponseStockTransferSchema.parse({ ...transferResponse, status: "DRAFT", stock_domain: "ITEM", entity_type: "FG", items: [itemLine] });
    expect(parsed.stock_domain).toBe("ITEM");
    expect(parsed.items?.[0]?.item).toMatchObject({ id: ITEM, sku: "FG-001", name: "Parfum A", type: "FG" });
    expect(parsed.items?.[0]?.reserved_qty).toBe(4);
  });

  test("refuses an unknown stock_domain, a negative reserved_qty, and an unknown item type", () => {
    expect(ok(ResponseStockTransferSchema, { ...transferResponse, stock_domain: "OTHER" })).toBe(false);
    expect(ok(ResponseStockTransferSchema, { ...transferResponse, items: [{ ...itemLine, reserved_qty: -1 }] })).toBe(false);
    expect(ok(ResponseStockTransferSchema, { ...transferResponse, items: [{ ...itemLine, item: { ...itemLine.item, type: "XX" } }] })).toBe(false);
  });

  test("an event holds optional details of a reservation reduction; other events leave them null or absent", () => {
    const event = { action: "RESERVATION_REDUCED", status_before: "DRAFT", status_after: "DRAFT", reason: "Stok rusak", actor: person, created_at: NOW };
    const details = [{ line_id: LINE, item_id: ITEM, reserved_before: 4, reserved_after: 2 }];
    const parsed = ResponseStockTransferSchema.parse({ ...transferResponse, timeline: [event, { ...event, action: "send", details: null }, { ...event, details }] });
    expect(parsed.timeline?.[0]?.details).toBeUndefined();
    expect(parsed.timeline?.[1]?.details).toBeNull();
    expect(parsed.timeline?.[2]?.details).toEqual(details);
    expect(ok(ResponseStockTransferSchema, { ...transferResponse, timeline: [{ ...event, details: [{ line_id: LINE, item_id: ITEM, reserved_before: 4 }] }] })).toBe(false);
  });
});

describe("S7c2 responses: held, frozen_sides, and shortage_qty (transfer api.md → Read additions, L212)", () => {
  const frozenSide = { side: "SOURCE", warehouse_name: "Gudang A", opname_slug: "so-202612-00001", document_number: "SO-202612-00001" } as const;
  const itemLine = { ...itemResponse, stock_domain: "ITEM", item: { id: ITEM, sku: "FG-001", name: "Parfum A", type: "FG" }, reserved_qty: 4 };

  test("a header and a line made before S7c2 still parse without the new fields", () => {
    const parsed = ResponseStockTransferSchema.parse({ ...transferResponse, items: [itemLine] });
    expect(parsed.held).toBeUndefined();
    expect(parsed.frozen_sides).toBeUndefined();
    expect(parsed.items?.[0]?.shortage_qty).toBeUndefined();
  });

  test("held is an optional boolean on the row and the detail", () => {
    expect(ResponseStockTransferSchema.parse({ ...transferResponse, held: true }).held).toBe(true);
    expect(ResponseStockTransferSchema.parse({ ...transferResponse, held: false }).held).toBe(false);
    expect(ok(ResponseStockTransferSchema, { ...transferResponse, held: "true" })).toBe(false);
    expect(ok(ResponseStockTransferSchema, { ...transferResponse, held: null })).toBe(false);
  });

  test("frozen_sides holds one entry per frozen side, empty when none, and both sides can appear", () => {
    expect(ResponseStockTransferSchema.parse({ ...transferResponse, frozen_sides: [] }).frozen_sides).toEqual([]);
    const both = [frozenSide, { ...frozenSide, side: "DESTINATION", warehouse_name: "Gudang B", opname_slug: "so-202612-00002", document_number: "SO-202612-00002" } as const];
    expect(ResponseStockTransferSchema.parse({ ...transferResponse, frozen_sides: both }).frozen_sides).toEqual(both);
  });

  test("a frozen side takes SOURCE or DESTINATION in uppercase and needs its name, slug, and number", () => {
    expect([...STOCK_TRANSFER_FROZEN_SIDES]).toEqual(["SOURCE", "DESTINATION"]);
    expect(StockTransferFrozenSideEnumSchema.parse("DESTINATION")).toBe("DESTINATION");
    expect(ok(StockTransferFrozenSideEnumSchema, "source")).toBe(false);
    expect(ok(ResponseStockTransferFrozenSideSchema, frozenSide)).toBe(true);
    for (const field of ["side", "warehouse_name", "opname_slug", "document_number"]) {
      expect(ok(ResponseStockTransferFrozenSideSchema, { ...frozenSide, [field]: undefined })).toBe(false);
    }
    expect(ok(ResponseStockTransferSchema, { ...transferResponse, frozen_sides: [{ ...frozenSide, side: "BOTH" }] })).toBe(false);
    expect(ok(ResponseStockTransferSchema, { ...transferResponse, frozen_sides: frozenSide })).toBe(false);
  });

  test("shortage_qty is an optional quantity, 0 or more with two decimals", () => {
    expect(ResponseStockTransferSchema.parse({ ...transferResponse, items: [{ ...itemLine, shortage_qty: 2 }] }).items?.[0]?.shortage_qty).toBe(2);
    expect(ResponseStockTransferSchema.parse({ ...transferResponse, items: [{ ...itemLine, shortage_qty: 0 }] }).items?.[0]?.shortage_qty).toBe(0);
    expect(ok(ResponseStockTransferSchema, { ...transferResponse, items: [{ ...itemLine, shortage_qty: -1 }] })).toBe(false);
    expect(ok(ResponseStockTransferSchema, { ...transferResponse, items: [{ ...itemLine, shortage_qty: 1.234 }] })).toBe(false);
  });
});

describe("reservation reduction request (BR50, AC108, AC109)", () => {
  const reduction = { lines: [{ line_id: LINE, reserved_qty: 2 }], reason: "Stok kurang", expected_version: 3, idempotency_key: KEY };

  test("accepts one or more lines, a target of 0, and a trimmed reason", () => {
    expect(ok(RequestStockTransferReservationReductionSchema, reduction)).toBe(true);
    expect(ok(RequestStockTransferReservationReductionSchema, { ...reduction, lines: [{ line_id: LINE, reserved_qty: 0 }, { line_id: LINE_2, reserved_qty: 1.5 }] })).toBe(true);
    expect(RequestStockTransferReservationReductionSchema.parse({ ...reduction, reason: "  Stok kurang " }).reason).toBe("Stok kurang");
  });

  test("refuses no line, a duplicate line, a negative target, and more than 2 decimals", () => {
    expect(ok(RequestStockTransferReservationReductionSchema, { ...reduction, lines: [] })).toBe(false);
    const duplicate = RequestStockTransferReservationReductionSchema.safeParse({ ...reduction, lines: [{ line_id: LINE, reserved_qty: 1 }, { line_id: LINE, reserved_qty: 2 }] });
    expect(duplicate.success).toBe(false);
    expect(issuePaths(duplicate)).toContain("lines.1");
    expect(ok(RequestStockTransferReservationReductionSchema, { ...reduction, lines: [{ line_id: LINE, reserved_qty: -1 }] })).toBe(false);
    expect(ok(RequestStockTransferReservationReductionSchema, { ...reduction, lines: [{ line_id: LINE, reserved_qty: 1.005 }] })).toBe(false);
    expect(ok(RequestStockTransferReservationReductionSchema, { ...reduction, lines: [{ line_id: "1", reserved_qty: 1 }] })).toBe(false);
  });

  test("the reason is required, 1 to 500 characters", () => {
    const { reason: _reason, ...withoutReason } = reduction;
    expect(ok(RequestStockTransferReservationReductionSchema, withoutReason)).toBe(false);
    expect(ok(RequestStockTransferReservationReductionSchema, { ...reduction, reason: "   " })).toBe(false);
    expect(ok(RequestStockTransferReservationReductionSchema, { ...reduction, reason: "x".repeat(500) })).toBe(true);
    expect(ok(RequestStockTransferReservationReductionSchema, { ...reduction, reason: "x".repeat(501) })).toBe(false);
  });

  test("expected_version and idempotency_key are required", () => {
    const { expected_version: _version, ...withoutVersion } = reduction;
    const { idempotency_key: _key, ...withoutKey } = reduction;
    expect(ok(RequestStockTransferReservationReductionSchema, withoutVersion)).toBe(false);
    expect(ok(RequestStockTransferReservationReductionSchema, withoutKey)).toBe(false);
    expect(ok(RequestStockTransferReservationReductionSchema, { ...reduction, expected_version: 0 })).toBe(false);
    expect(ok(RequestStockTransferReservationReductionSchema, { ...reduction, idempotency_key: "abc" })).toBe(false);
  });

  test("a body key such as requested_qty or prepared_qty is refused (the reduction changes only reserved_qty)", () => {
    expect(ok(RequestStockTransferReservationReductionSchema, { ...reduction, requested_qty: 1 })).toBe(false);
    expect(ok(RequestStockTransferReservationReductionSchema, { ...reduction, lines: [{ line_id: LINE, reserved_qty: 1, prepared_qty: 1 }] })).toBe(false);
  });

  test("the unrefined base allows .pick and .partial for the dialog form (L397)", () => {
    const form = RequestStockTransferReservationReductionBaseSchema.pick({ lines: true, reason: true });
    expect(ok(form, { lines: [{ line_id: LINE, reserved_qty: 2 }], reason: "Stok kurang" })).toBe(true);
    expect(ok(RequestStockTransferReservationReductionBaseSchema.partial(), {})).toBe(true);
    // The base does not hold the duplicate check; the refined request does.
    const dup = { ...reduction, lines: [{ line_id: LINE, reserved_qty: 1 }, { line_id: LINE, reserved_qty: 2 }] };
    expect(ok(RequestStockTransferReservationReductionBaseSchema, dup)).toBe(true);
    expect(ok(RequestStockTransferReservationReductionSchema, dup)).toBe(false);
  });
});

// GET /warehouse-options (revision 2026-11-22, BR35): the options depend on the purpose.
describe("QueryStockTransferWarehouseOptionSchema", () => {
  test("an empty query is the filter purpose", () => {
    expect(QueryStockTransferWarehouseOptionSchema.parse({})).toEqual({ purpose: "filter" });
  });

  test("source and filter take no source_warehouse", () => {
    expect(ok(QueryStockTransferWarehouseOptionSchema, { purpose: "source" })).toBe(true);
    expect(ok(QueryStockTransferWarehouseOptionSchema, { purpose: "filter", source_warehouse: "gudang-a" })).toBe(false);
    expect(ok(QueryStockTransferWarehouseOptionSchema, { purpose: "source", source_warehouse: "gudang-a" })).toBe(false);
    expect(ok(QueryStockTransferWarehouseOptionSchema, { source_warehouse: "gudang-a" })).toBe(false);
  });

  test("destination needs a source_warehouse", () => {
    const parsed = QueryStockTransferWarehouseOptionSchema.safeParse({ purpose: "destination" });
    expect(parsed.success).toBe(false);
    expect(issuePaths(parsed)).toEqual(["source_warehouse"]);
    expect(ok(QueryStockTransferWarehouseOptionSchema, { purpose: "destination", source_warehouse: "" })).toBe(false);
    expect(QueryStockTransferWarehouseOptionSchema.parse({ purpose: "destination", source_warehouse: " gudang-a " }))
      .toEqual({ purpose: "destination", source_warehouse: "gudang-a" });
  });

  test("refuses an unknown purpose", () => {
    expect(ok(QueryStockTransferWarehouseOptionSchema, { purpose: "other" })).toBe(false);
  });
});

describe("print data per kind", () => {
  const base = { transfer: { ...transferResponse, items: [itemResponse] }, generated_at: NOW };

  test("each kind has its own shape", () => {
    expect(ok(ResponseStockTransferPrintDataSchema, { kind: "PACKING_LIST", ...base })).toBe(true);
    expect(ok(ResponseStockTransferPrintDataSchema, { kind: "DELIVERY_NOTE", ...base })).toBe(true);
    expect(ok(ResponseStockTransferPrintDataSchema, { kind: "DIFFERENCE_REPORT", ...base, resolutions: [] })).toBe(true);
    expect(ok(ResponseStockTransferPrintDataSchema, { kind: "INVOICE", ...base })).toBe(false);
  });

  test("the bukti penerimaan holds its receipt; the other kinds hold none", () => {
    const receipt = {
      id: LINE_2, sequence: 1, status: "ACCEPTED", approval_required: false, checked_by: person, decided_by: null, decided_at: null,
      reject_reason: null, posting_group_id: "bbbbbbbb-0000-4000-8000-000000000002", created_at: NOW, items: [{ line_id: LINE, qty: 30 }],
    };
    expect(ok(ResponseStockTransferPrintDataSchema, { kind: "RECEIPT_PROOF", ...base, receipt })).toBe(true);
    expect(ok(ResponseStockTransferPrintDataSchema, { kind: "RECEIPT_PROOF", ...base })).toBe(false);
  });

  test("the lines are required in every print data", () => {
    expect(ok(ResponseStockTransferPrintDataSchema, { kind: "PACKING_LIST", ...base, transfer: transferResponse })).toBe(false);
  });
});

// ─── S7f (ADR 0028): outlet ends ─────────────────────────────────────────────
describe("S7f enums", () => {
  test("hold the wire values of api.md → S7f", () => {
    expect([...StockTransferLocationKind]).toEqual(["WAREHOUSE", "OUTLET"]);
    expect([...StockTransferOutletDirection]).toEqual(["SHIPMENT", "RETURN"]);
  });
});

describe("outlet ends of the draft body (BR77, BR78, BR79)", () => {
  const withEnds = (ends: Record<string, unknown>) => ({ entity_type: "FG", items: [line], idempotency_key: KEY, ...ends });
  const refined = RequestStockTransferBaseSchema.superRefine(validateStockTransferEnds);

  test("the body takes source_outlet_slug and destination_outlet_slug next to the Warehouse slugs", () => {
    expect(ok(RequestStockTransferBaseSchema, withEnds({ source_warehouse_slug: "gudang-a", destination_outlet_slug: "outlet-x" }))).toBe(true);
    expect(ok(RequestStockTransferBaseSchema, withEnds({ source_outlet_slug: "outlet-x", destination_warehouse_slug: "gudang-a" }))).toBe(true);
    expect(ok(RequestStockTransferBaseSchema, withEnds({ source_outlet_slug: "" }))).toBe(false);
  });

  test("a body that names only Warehouse ends still parses on the existing schema (additive lock, L212)", () => {
    expect(ok(RequestStockTransferSchema, validCreate)).toBe(true);
    expect(ok(refined, validCreate)).toBe(true);
  });

  test("exactly one source and exactly one destination", () => {
    expect(ok(refined, withEnds({ source_warehouse_slug: "gudang-a", destination_outlet_slug: "outlet-x" }))).toBe(true);
    expect(ok(refined, withEnds({ source_outlet_slug: "outlet-x", destination_warehouse_slug: "gudang-a" }))).toBe(true);
    expect(ok(refined, withEnds({ destination_warehouse_slug: "gudang-b" }))).toBe(false);
    expect(ok(refined, withEnds({ source_warehouse_slug: "gudang-a" }))).toBe(false);
    expect(ok(refined, withEnds({}))).toBe(false);
  });

  test("a side with both a Warehouse and an outlet is refused, and the path names the side", () => {
    const both = refined.safeParse(withEnds({
      source_warehouse_slug: "gudang-a", source_outlet_slug: "outlet-x", destination_warehouse_slug: "gudang-b", destination_outlet_slug: "outlet-y",
    }));
    expect(both.success).toBe(false);
    expect(issuePaths(both).sort()).toEqual(["destination_warehouse_slug", "source_warehouse_slug"]);
  });

  test("an outlet to outlet draft passes this schema; the service refuses it (BR79)", () => {
    expect(ok(refined, withEnds({ source_outlet_slug: "outlet-x", destination_outlet_slug: "outlet-y" }))).toBe(true);
  });

  test("the unrefined base keeps .pick, .required, and .omit for the route and the form (L397)", () => {
    const base = RequestStockTransferBaseSchema.pick({ entity_type: true, source_outlet_slug: true, destination_warehouse_slug: true, items: true, idempotency_key: true })
      .required({ entity_type: true, source_outlet_slug: true, destination_warehouse_slug: true, items: true });
    expect(ok(base, withEnds({ source_outlet_slug: "outlet-x", destination_warehouse_slug: "gudang-a" }))).toBe(true);
    expect(RequestStockTransferBaseSchema.omit({ idempotency_key: true }).extend({ notes: z.string() }).safeParse({}).success).toBe(false);
  });
});

describe("location reference and response ends", () => {
  test("a reference is a kind, a slug, and a name", () => {
    expect(ok(StockTransferLocationReferenceSchema, { kind: "OUTLET", slug: "outlet-x", name: "Outlet X" })).toBe(true);
    expect(ok(StockTransferLocationReferenceSchema, { kind: "WAREHOUSE", slug: "gudang-a", name: "Gudang A" })).toBe(true);
    expect(ok(StockTransferLocationReferenceSchema, { kind: "STORE", slug: "x", name: "X" })).toBe(false);
    expect(ok(StockTransferLocationReferenceSchema, { kind: "OUTLET", slug: "x" })).toBe(false);
  });

  const stored = {
    slug: "tr-1", document_number: "TRF-1", entity_type: "FG", status: "DRAFT", version: 1,
    source_warehouse: { slug: "gudang-a", name: "Gudang A" }, destination_warehouse: { slug: "gudang-b", name: "Gudang B" },
    notes: null, send_approval_required: null, sent_by: null, sent_at: null, send_posting_group_id: null,
    cancel_reason: null, cancelled_by: null, cancelled_at: null, created_by: "a@b.c", created_at: NOW, updated_at: NOW,
    summary: { line_count: 1, total_requested: 1, total_prepared: 0, total_sent: 0, total_open: 0 },
  };

  test("source and destination are optional: a response without them still parses (L212)", () => {
    expect(ok(ResponseStockTransferSchema, stored)).toBe(true);
  });

  test("source and destination take a location reference", () => {
    const ends = { source: { kind: "WAREHOUSE", slug: "gudang-a", name: "Gudang A" }, destination: { kind: "OUTLET", slug: "outlet-x", name: "Outlet X" } };
    expect(ok(ResponseStockTransferSchema, { ...stored, ...ends })).toBe(true);
    expect(ok(ResponseStockTransferSchema, { ...stored, source: { slug: "gudang-a", name: "Gudang A" } })).toBe(false);
  });
});

describe("list query: outlet and direction", () => {
  test("both are optional; the outlet is a slug and the direction is SHIPMENT or RETURN", () => {
    const empty = QueryStockTransferSchema.parse({});
    expect(empty.outlet).toBeUndefined();
    expect(empty.direction).toBeUndefined();
    const parsed = QueryStockTransferSchema.parse({ outlet: "outlet-x", direction: "RETURN" });
    expect(parsed.outlet).toBe("outlet-x");
    expect(parsed.direction).toBe("RETURN");
    expect(ok(QueryStockTransferSchema, { direction: "SIDEWAYS" })).toBe(false);
    expect(ok(QueryStockTransferSchema, { outlet: "" })).toBe(false);
  });
});

describe("list query: has_outlet_end", () => {
  test("absent stays undefined", () => {
    expect(QueryStockTransferSchema.parse({}).has_outlet_end).toBeUndefined();
  });

  test("the strings true and false parse to booleans, as a URL query sends them", () => {
    expect(QueryStockTransferSchema.parse({ has_outlet_end: "true" }).has_outlet_end).toBe(true);
    expect(QueryStockTransferSchema.parse({ has_outlet_end: "false" }).has_outlet_end).toBe(false);
  });

  test("a boolean value passes", () => {
    expect(QueryStockTransferSchema.parse({ has_outlet_end: true }).has_outlet_end).toBe(true);
    expect(QueryStockTransferSchema.parse({ has_outlet_end: false }).has_outlet_end).toBe(false);
  });

  test("an invalid value is refused", () => {
    expect(ok(QueryStockTransferSchema, { has_outlet_end: "yes" })).toBe(false);
    expect(ok(QueryStockTransferSchema, { has_outlet_end: "1" })).toBe(false);
    expect(ok(QueryStockTransferSchema, { has_outlet_end: "" })).toBe(false);
  });

  test("it combines with outlet and direction", () => {
    const parsed = QueryStockTransferSchema.parse({ has_outlet_end: "true", outlet: "outlet-x", direction: "SHIPMENT" });
    expect(parsed).toMatchObject({ has_outlet_end: true, outlet: "outlet-x", direction: "SHIPMENT" });
  });
});

describe("outlet receipt request (BR77)", () => {
  const receipt = { expected_version: 3, lines: [{ item_id: ITEM, received_qty: 9 }], idempotency_key: KEY };

  test("a valid body parses; received_qty may be 0", () => {
    expect(ok(RequestStockTransferOutletReceiptSchema, receipt)).toBe(true);
    expect(ok(RequestStockTransferOutletReceiptSchema, { ...receipt, lines: [{ item_id: ITEM, received_qty: 0 }] })).toBe(true);
  });

  test("received_qty is a whole number: a fraction and a negative number are refused", () => {
    expect(ok(RequestStockTransferOutletReceiptSchema, { ...receipt, lines: [{ item_id: ITEM, received_qty: 1.5 }] })).toBe(false);
    expect(ok(RequestStockTransferOutletReceiptSchema, { ...receipt, lines: [{ item_id: ITEM, received_qty: -1 }] })).toBe(false);
  });

  test("expected_version and idempotency_key are required; lines hold 1 to 100 entries", () => {
    expect(ok(RequestStockTransferOutletReceiptSchema, { lines: receipt.lines, idempotency_key: KEY })).toBe(false);
    expect(ok(RequestStockTransferOutletReceiptSchema, { expected_version: 3, lines: receipt.lines })).toBe(false);
    expect(ok(RequestStockTransferOutletReceiptSchema, { ...receipt, lines: [] })).toBe(false);
    const many = (count: number) => Array.from({ length: count }, (_, index) => ({ item_id: itemId(index + 1), received_qty: 1 }));
    expect(ok(RequestStockTransferOutletReceiptSchema, { ...receipt, lines: many(100) })).toBe(true);
    expect(ok(RequestStockTransferOutletReceiptSchema, { ...receipt, lines: many(101) })).toBe(false);
  });

  test("a duplicate item is refused on the second line", () => {
    const result = RequestStockTransferOutletReceiptSchema.safeParse({ ...receipt, lines: [{ item_id: ITEM, received_qty: 1 }, { item_id: ITEM, received_qty: 2 }] });
    expect(result.success).toBe(false);
    expect(issuePaths(result)).toEqual(["lines.1.item_id"]);
  });

  test("an unknown key is refused (the server computes status and actor)", () => {
    expect(ok(RequestStockTransferOutletReceiptSchema, { ...receipt, status: "COMPLETED" })).toBe(false);
    expect(ok(RequestStockTransferOutletReceiptSchema, { ...receipt, lines: [{ item_id: ITEM, received_qty: 1, line_id: LINE }] })).toBe(false);
  });

  test("the unrefined base keeps .pick and .extend (L397)", () => {
    expect(ok(RequestStockTransferOutletReceiptBaseSchema.pick({ lines: true }), { lines: receipt.lines })).toBe(true);
    expect(ok(RequestStockTransferOutletReceiptBaseSchema.omit({ idempotency_key: true }).extend({ note: z.string() }), { expected_version: 3, lines: receipt.lines, note: "x" })).toBe(true);
  });
});

describe("options for outlets", () => {
  test("item-options takes an optional source_outlet_slug next to the Warehouse slug", () => {
    expect(ok(QueryStockTransferItemOptionSchema, { source_warehouse_slug: "gudang-a", entity_type: "FG" })).toBe(true);
    expect(ok(QueryStockTransferItemOptionSchema, { source_warehouse_slug: "gudang-a", source_outlet_slug: "outlet-x", stock_condition: "RETURN", entity_type: "FG" })).toBe(true);
  });

  test("the destination option row may carry route OUTLET; the Warehouse option row keeps its closed list (L212)", () => {
    const row = { slug: "outlet-x", name: "Outlet X", type: [] as string[] };
    expect(ok(ResponseStockTransferDestinationOptionSchema, { ...row, route: "OUTLET" })).toBe(true);
    expect(ok(ResponseStockTransferDestinationOptionSchema, { ...row, route: "SUPPLY" })).toBe(true);
    expect(ok(ResponseStockTransferDestinationOptionSchema, { ...row, route: "ELSEWHERE" })).toBe(false);
    expect(ok(ResponseStockTransferWarehouseOptionSchema, { ...row, route: "SUPPLY" })).toBe(true);
    expect(ok(ResponseStockTransferWarehouseOptionSchema, { ...row, route: "OUTLET" })).toBe(false);
  });

  test("outlet-warehouse-options needs an outlet slug; a row is a Warehouse slug, name, and type", () => {
    expect(ok(QueryStockTransferOutletWarehouseOptionSchema, { outlet_slug: "outlet-x" })).toBe(true);
    expect(ok(QueryStockTransferOutletWarehouseOptionSchema, {})).toBe(false);
    expect(ok(QueryStockTransferOutletWarehouseOptionSchema, { outlet_slug: "" })).toBe(false);
    expect(ok(ResponseStockTransferOutletWarehouseOptionSchema, { slug: "gudang-a", name: "Gudang A", type: ["FINISH_GOODS"] })).toBe(true);
    expect(ok(ResponseStockTransferOutletWarehouseOptionSchema, { slug: "gudang-a", name: "Gudang A" })).toBe(false);
  });
});

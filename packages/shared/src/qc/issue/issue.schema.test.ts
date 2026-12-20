import { describe, expect, test } from "bun:test";
import { z } from "zod";
import {
  ParamQCIssueSchema,
  QC_ISSUE_RELEASE_ERROR_CODE,
  QCIssueSourceConditionSchema,
  QueryQCIssueSchema,
  RequestQCIssueReleaseReverseSchema,
  RequestQCIssueReleaseSchema,
  RequestQCIssueSchema,
  ResponseQCIssueListSchema,
  ResponseQCIssueSchema,
  validateQCIssueRequest,
} from "./issue.schema.js";

const KEY = "86a46dba-096c-4edc-b7bf-c62053fd8d99";

const createRequest = RequestQCIssueSchema.pick({
  type: true, purpose: true, purpose_detail: true, occurred_on: true, recipient_name: true, custodian_location: true,
  due_date: true, reason: true, notes: true, idempotency_key: true, items: true,
}).required({ type: true, purpose: true, occurred_on: true, recipient_name: true, items: true })
  .superRefine(validateQCIssueRequest);
const returnRequest = RequestQCIssueSchema.pick({
  expected_version: true, idempotency_key: true, occurred_on: true, notes: true, event_items: true,
}).required({ expected_version: true, occurred_on: true, event_items: true })
  .superRefine(validateQCIssueRequest);
const reverseRequest = RequestQCIssueSchema.pick({ expected_version: true, idempotency_key: true, reason: true })
  .required({ expected_version: true, reason: true });

const issuePaths = (result: z.ZodSafeParseResult<unknown>): string[] =>
  result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));

const loan = {
  type: "LOAN", purpose: "CUSTOMS", occurred_on: "2026-10-06", recipient_name: "Petugas Bea Cukai",
  custodian_location: "Kantor Bea Cukai", due_date: "2026-10-20", idempotency_key: KEY,
  items: [{ lot_slug: "lot-a", expected_lot_version: 3, source_condition: "HOLD", qty: 2 }],
};

describe("RequestQCIssueSchema", () => {
  test("accepts a loan and a permanent consumption with a reason", () => {
    expect(createRequest.safeParse(loan).success).toBe(true);
    expect(createRequest.safeParse({
      type: "CONSUMPTION", purpose: "SAMPLING", occurred_on: "2026-10-06", recipient_name: "Lab QC",
      reason: "Sampel uji habis", idempotency_key: KEY,
      items: [{ lot_slug: "lot-a", expected_lot_version: 3, source_condition: "HOLD", qty: 2 }],
    }).success).toBe(true);
  });

  test("accepts the purpose of a sample for Prodev (lot-inspection BR56)", () => {
    expect(createRequest.parse({ ...loan, purpose: "PRODEV" }).purpose).toBe("PRODEV");
  });

  test("rejects an invalid type, purpose, or source condition", () => {
    expect(createRequest.safeParse({ ...loan, type: "TRANSFER" }).success).toBe(false);
    expect(createRequest.safeParse({ ...loan, purpose: "PRODUCTION" }).success).toBe(false);
    expect(createRequest.safeParse({ ...loan, items: [{ ...loan.items[0], source_condition: "QC" }] }).success).toBe(false);
  });

  // Review r1 F1 (user decision 19 October 2026): REJECT stock stays in QC custody.
  test("Goods Issue takes GOOD or HOLD stock only and refuses REJECT", () => {
    const reject = createRequest.safeParse({ ...loan, items: [{ ...loan.items[0], source_condition: "REJECT" }] });
    expect(issuePaths(reject)).toContain("items.0.source_condition");
    expect(reject.success ? [] : reject.error.issues.map((issue) => issue.message)).toContain("Kondisi sumber Goods Issue harus GOOD atau HOLD");
    expect(createRequest.safeParse({ ...loan, items: [{ ...loan.items[0], source_condition: "GOOD" }] }).success).toBe(true);
    expect(QCIssueSourceConditionSchema.options).toEqual(["GOOD", "HOLD"]);
  });

  test("purpose OTHER needs a detail; consumption needs a reason and has no due date", () => {
    expect(issuePaths(createRequest.safeParse({ ...loan, purpose: "OTHER" }))).toContain("purpose_detail");
    expect(createRequest.safeParse({ ...loan, purpose: "OTHER", purpose_detail: "Uji kemasan" }).success).toBe(true);
    const { due_date: _due, ...consumption } = { ...loan, type: "CONSUMPTION" };
    expect(issuePaths(createRequest.safeParse(consumption))).toContain("reason");
    expect(issuePaths(createRequest.safeParse({ ...loan, type: "CONSUMPTION", reason: "Sampel" }))).toContain("due_date");
  });

  test("a loan due date cannot be before the issue date", () => {
    expect(issuePaths(createRequest.safeParse({ ...loan, due_date: "2026-10-01" }))).toContain("due_date");
  });

  test("rejects zero or imprecise quantities and a duplicate lot and condition", () => {
    expect(createRequest.safeParse({ ...loan, items: [{ ...loan.items[0], qty: 0 }] }).success).toBe(false);
    expect(createRequest.safeParse({ ...loan, items: [{ ...loan.items[0], qty: 1.005 }] }).success).toBe(false);
    expect(issuePaths(createRequest.safeParse({ ...loan, items: [loan.items[0], loan.items[0]] }))).toContain("items.1");
    expect(createRequest.safeParse({ ...loan, items: [loan.items[0], { ...loan.items[0], source_condition: "GOOD" }] }).success).toBe(true);
  });

  test("rejects server-owned status and actors", () => {
    expect(createRequest.safeParse({ ...loan, status: "SETTLED" }).success).toBe(false);
    expect(createRequest.safeParse({ ...loan, created_by: "spoof@test.local" }).success).toBe(false);
    expect(createRequest.safeParse({ ...loan, idempotency_key: undefined }).success).toBe(false);
  });

  test("return and settlement items reference issue items once", () => {
    const base = { expected_version: 2, idempotency_key: KEY, occurred_on: "2026-10-08" };
    expect(returnRequest.safeParse({ ...base, event_items: [{ issue_item_slug: "issue-item-a", qty: 1, expected_lot_version: 4 }] }).success).toBe(true);
    expect(issuePaths(returnRequest.safeParse({
      ...base,
      event_items: [
        { issue_item_slug: "issue-item-a", qty: 1, expected_lot_version: 4 },
        { issue_item_slug: "issue-item-a", qty: 1, expected_lot_version: 4 },
      ],
    }))).toContain("event_items.1");
    expect(returnRequest.safeParse({ ...base, event_items: [{ issue_item_slug: "issue-item-a", qty: 0, expected_lot_version: 4 }] }).success).toBe(false);
  });

  test("reverse needs a reason and a version", () => {
    expect(reverseRequest.safeParse({ expected_version: 2, idempotency_key: KEY, reason: "Salah input" }).success).toBe(true);
    expect(reverseRequest.safeParse({ expected_version: 2, idempotency_key: KEY }).success).toBe(false);
  });
});

const lotReference = {
  slug: "lot-a", lot_code: "LOT-202610-0001", supplier_batch: null, version: 4,
  incoming_slug: "incoming-a", incoming_number: "QCI-202610-0001", po_slug: "po-a", po_number: "PO-202610-0001",
  delivery_note_number: "SJ-001",
  qc_warehouse: { slug: "gudang-qc", name: "Gudang QC" }, destination_warehouse: { slug: "gudang-rm", name: "Gudang RM" },
  // S4-2b T32 (BR29, AC35): the item identity is required; item_unit_qty is the lot accepted quantity in the item unit.
  item: { id: "7b0e1d2c-3f4a-4b5c-8d6e-9f0a1b2c3d4e", sku: "SHR-10", name: "Shrink 10", type: "RM" },
  unit: { id: 12, name: "ROLL" }, item_unit_ratio: { n: "500", d: "1" }, item_unit: { id: 3, name: "PCS" }, item_unit_qty: 5000,
};

const issue = {
  slug: "issue-a", issue_number: "QCG-202610-0001", type: "LOAN", purpose: "CUSTOMS", purpose_detail: null,
  status: "PARTIALLY_RETURNED", version: 3, qc_warehouse: { slug: "gudang-qc", name: "Gudang QC" },
  occurred_on: "2026-10-06", recipient_name: "Petugas Bea Cukai", custodian_location: "Kantor Bea Cukai", due_date: "2026-10-20",
  reason: null, notes: null, reversed_by: null, reversed_at: null, reverse_reason: null,
  created_by: "qc@test.local", created_at: "2026-10-06T02:00:00.000Z", updated_at: "2026-10-08T02:00:00.000Z",
  summary: { issued_qty: 5, returned_qty: 2, settled_qty: 1, outstanding_qty: 2, item_count: 1 },
};

describe("ResponseQCIssueSchema", () => {
  test("parses a detail with outstanding loan per item and its events", () => {
    const parsed = ResponseQCIssueSchema.parse({
      ...issue,
      items: [{
        slug: "issue-item-a", lot: lotReference, source_condition: "HOLD",
        issued_qty: 5, returned_qty: 2, settled_qty: 1, outstanding_qty: 2, item_unit_qty: 2500,
        returns: [{ slug: "return-a", qty: 2, notes: null, occurred_on: "2026-10-08", created_by: "qc@test.local", created_at: "2026-10-08T02:00:00.000Z", reversed: false }],
        settlements: [{ slug: "settlement-a", qty: 1, reason: "Habis dipakai", occurred_on: "2026-10-09", created_by: "qc@test.local", created_at: "2026-10-09T02:00:00.000Z", reversed: false }],
        released_qty: 0, releases: [],
      }],
      corrections: [],
      timeline: [],
      attachments: [],
    });
    expect(parsed.items?.[0]?.outstanding_qty).toBe(2);
    expect(parsed.created_at).toBeInstanceOf(Date);
  });

  test("still parses a historic item that took REJECT stock", () => {
    const item = {
      slug: "issue-item-r", lot: lotReference, source_condition: "REJECT", issued_qty: 1, returned_qty: 0, settled_qty: 0, outstanding_qty: 0,
      item_unit_qty: 500, returns: [], settlements: [], released_qty: 0, releases: [],
    };
    expect(ResponseQCIssueSchema.parse({ ...issue, items: [item] }).items?.[0]?.source_condition).toBe("REJECT");
  });

  // S4-2b T32 (BR29, AC35): the lot reference carries the required item identity with its item_unit_qty, and the issue line
  // its own item_unit_qty; the rm object is gone.
  test("AC35: an item lot reference has no rm object; the issue line shows item_unit_qty", () => {
    const item = {
      slug: "issue-item-i", lot: lotReference, source_condition: "GOOD", issued_qty: 1, returned_qty: 0, settled_qty: 0,
      outstanding_qty: 1, item_unit_qty: 500, returns: [], settlements: [], released_qty: 0, releases: [],
    };
    const parsed = ResponseQCIssueSchema.parse({ ...issue, items: [item] }).items?.[0];
    expect(parsed?.lot).not.toHaveProperty("rm");
    expect(parsed?.lot.item.sku).toBe("SHR-10");
    expect(parsed?.lot.item_unit).toEqual({ id: 3, name: "PCS" });
    expect(parsed?.lot.item_unit_qty).toBe(5000);
    expect(parsed?.item_unit_qty).toBe(500);
    expect(ResponseQCIssueSchema.safeParse({ ...issue, items: [{ ...item, item_unit_qty: -1 }] }).success).toBe(false);
  });

  test("T32: the issue line item_unit_qty and the lot reference item fields are required; rm is dropped", () => {
    const item = {
      slug: "issue-item-i", lot: lotReference, source_condition: "GOOD", issued_qty: 1, returned_qty: 0, settled_qty: 0,
      outstanding_qty: 1, item_unit_qty: 500, returns: [], settlements: [], released_qty: 0, releases: [],
    };
    const { item_unit_qty: _qty, ...withoutQty } = item;
    expect(ResponseQCIssueSchema.safeParse({ ...issue, items: [withoutQty] }).success).toBe(false);
    for (const key of ["item", "unit", "item_unit_ratio", "item_unit", "item_unit_qty"] as const) {
      const { [key]: _field, ...lot } = lotReference;
      expect(ResponseQCIssueSchema.safeParse({ ...issue, items: [{ ...item, lot }] }).success, key).toBe(false);
    }
    const withRm = { ...item, lot: { ...lotReference, rm: { slug: "rm-a", code: "RM-A", name: "RM A", uom: "KG" } } };
    expect(ResponseQCIssueSchema.parse({ ...issue, items: [withRm] }).items?.[0]?.lot).not.toHaveProperty("rm");
  });

  test("rejects a response without the loan summary or with a negative outstanding quantity", () => {
    const { summary: _summary, ...withoutSummary } = issue;
    expect(ResponseQCIssueSchema.safeParse(withoutSummary).success).toBe(false);
    expect(ResponseQCIssueSchema.safeParse({ ...issue, summary: { ...issue.summary, outstanding_qty: -1 } }).success).toBe(false);
  });
});

// S4-2c T4 (BR48, api.md → New endpoints (S4-2)): "Lepas ke Good" and its reversal.
describe("RequestQCIssueReleaseSchema and RequestQCIssueReleaseReverseSchema (BR48)", () => {
  const release = { expected_version: 3, idempotency_key: KEY, issue_item_slug: "issue-item-a", qty: 1.25, reason: "Barang layak pakai" };

  test("a release needs the issue line, a quantity above 0 with 2 decimals, a reason, a version, and a key", () => {
    expect(RequestQCIssueReleaseSchema.safeParse(release).success).toBe(true);
    for (const field of ["issue_item_slug", "qty", "reason", "expected_version", "idempotency_key"] as const) {
      const { [field]: _omitted, ...rest } = release;
      expect(issuePaths(RequestQCIssueReleaseSchema.safeParse(rest)), field).toContain(field);
    }
    expect(RequestQCIssueReleaseSchema.safeParse({ ...release, qty: 0 }).success).toBe(false);
    expect(RequestQCIssueReleaseSchema.safeParse({ ...release, qty: -1 }).success).toBe(false);
    expect(RequestQCIssueReleaseSchema.safeParse({ ...release, qty: 1.255 }).success).toBe(false);
    expect(RequestQCIssueReleaseSchema.safeParse({ ...release, reason: "   " }).success).toBe(false);
    expect(RequestQCIssueReleaseSchema.safeParse({ ...release, reason: "a\u0000b" }).success).toBe(false);
    expect(RequestQCIssueReleaseSchema.safeParse({ ...release, issue_item_slug: "" }).success).toBe(false);
    expect(RequestQCIssueReleaseSchema.safeParse({ ...release, idempotency_key: "not-a-uuid" }).success).toBe(false);
    expect(RequestQCIssueReleaseSchema.safeParse({ ...release, expected_version: 0 }).success).toBe(false);
  });

  test("a release refuses server-owned fields", () => {
    expect(RequestQCIssueReleaseSchema.safeParse({ ...release, occurred_on: "2026-12-15" }).success).toBe(false);
    expect(RequestQCIssueReleaseSchema.safeParse({ ...release, created_by: "spoof@test.local" }).success).toBe(false);
  });

  test("the reversal needs a version, a key, and a reason", () => {
    const reverse = { expected_version: 4, idempotency_key: KEY, reason: "Salah lepas" };
    expect(RequestQCIssueReleaseReverseSchema.safeParse(reverse).success).toBe(true);
    for (const field of ["expected_version", "idempotency_key", "reason"] as const) {
      const { [field]: _omitted, ...rest } = reverse;
      expect(issuePaths(RequestQCIssueReleaseReverseSchema.safeParse(rest)), field).toContain(field);
    }
    expect(RequestQCIssueReleaseReverseSchema.safeParse({ ...reverse, reason: " " }).success).toBe(false);
    expect(RequestQCIssueReleaseReverseSchema.safeParse({ ...reverse, qty: 1 }).success).toBe(false);
  });

  test("the release error codes", () => {
    expect(QC_ISSUE_RELEASE_ERROR_CODE).toEqual({
      QC_RELEASE_QTY_INVALID: "QC_RELEASE_QTY_INVALID",
      QC_RELEASE_ALREADY_REVERSED: "QC_RELEASE_ALREADY_REVERSED",
      QC_RELEASE_EXISTS: "QC_RELEASE_EXISTS",
    });
  });
});

describe("ResponseQCIssueSchema release fields (BR48, L246)", () => {
  const line = {
    slug: "issue-item-a", lot: lotReference, source_condition: "GOOD", issued_qty: 5, returned_qty: 2, settled_qty: 0,
    outstanding_qty: 3, item_unit_qty: 2500, returns: [], settlements: [], released_qty: 0, releases: [],
  };
  // ui.md → Section "Rilis ke Good": releases[] per issue line, as returns[] and settlements[] (items[] is detail only).
  const releaseRow = {
    slug: "release-a", qty: 1.5, reason: "Layak pakai", occurred_on: "2026-12-15",
    created_by: "qc@test.local", created_at: "2026-12-15T02:00:00.000Z",
    reversed_by: null, reversed_at: null, reverse_reason: null,
  };

  // S4-2c T21: both tracks fill the release fields, so the final contract makes them required.
  test("released_qty and releases[] on an issue line are required", () => {
    expect(ResponseQCIssueSchema.safeParse({ ...issue, items: [line] }).success).toBe(true);
    for (const key of ["released_qty", "releases"] as const) {
      const { [key]: _field, ...withoutField } = line;
      expect(ResponseQCIssueSchema.safeParse({ ...issue, items: [withoutField] }).success, key).toBe(false);
    }
    const parsed = ResponseQCIssueSchema.parse({ ...issue, items: [{ ...line, released_qty: 1.5, releases: [releaseRow] }] });
    expect(parsed.items?.[0]?.released_qty).toBe(1.5);
    expect(parsed.items?.[0]?.releases?.[0]?.created_at).toBeInstanceOf(Date);
    expect(parsed.items?.[0]?.releases?.[0]?.reversed_at).toBeNull();
  });

  test("a reversed release carries its reversal fields; bad quantities fail", () => {
    const reversed = { ...releaseRow, reversed_by: "qc@test.local", reversed_at: "2026-12-16T02:00:00.000Z", reverse_reason: "Salah" };
    expect(ResponseQCIssueSchema.parse({ ...issue, items: [{ ...line, releases: [reversed] }] }).items?.[0]?.releases?.[0]?.reversed_at)
      .toBeInstanceOf(Date);
    expect(ResponseQCIssueSchema.safeParse({ ...issue, items: [{ ...line, released_qty: -1 }] }).success).toBe(false);
    expect(ResponseQCIssueSchema.safeParse({ ...issue, items: [{ ...line, released_qty: 1.255 }] }).success).toBe(false);
    expect(ResponseQCIssueSchema.safeParse({ ...issue, items: [{ ...line, releases: [{ ...releaseRow, qty: 1.255 }] }] }).success).toBe(false);
  });
});

describe("ResponseQCIssueListSchema", () => {
  // The list endpoint returns PaginatedResponse: the page, the effective take, and the parsed query.
  const page = (overrides: Record<string, unknown> = {}) => JSON.parse(JSON.stringify({
    items: [issue], total: 1, page: 1, take: 25, query: { page: 1, take: 25, sortBy: "created_at", sortOrder: "desc" }, ...overrides,
  }));

  test("parses the page envelope of the list endpoint", () => {
    const parsed = ResponseQCIssueListSchema.parse(page());
    expect(parsed.items[0]?.created_at).toBeInstanceOf(Date);
    expect(parsed).toMatchObject({ total: 1, page: 1, take: 25, query: { page: 1, take: 25, sortBy: "created_at", sortOrder: "desc" } });
    expect(ResponseQCIssueListSchema.safeParse(page({ items: [], total: 0 })).success).toBe(true);
  });

  test("rejects a page without the query, with a bad count, or with a bad item", () => {
    const { query: _query, ...withoutQuery } = page();
    expect(ResponseQCIssueListSchema.safeParse(withoutQuery).success).toBe(false);
    expect(ResponseQCIssueListSchema.safeParse(page({ total: -1 })).success).toBe(false);
    expect(ResponseQCIssueListSchema.safeParse(page({ page: 0 })).success).toBe(false);
    expect(ResponseQCIssueListSchema.safeParse(page({ take: 1.5 })).success).toBe(false);
    expect(ResponseQCIssueListSchema.safeParse(page({ items: [{ ...issue, slug: undefined }] })).success).toBe(false);
  });
});

describe("QueryQCIssueSchema and ParamQCIssueSchema", () => {
  test("parses filters and pagination", () => {
    expect(QueryQCIssueSchema.parse({ type: "LOAN", status: "POSTED", page: "3" }))
      .toMatchObject({ type: "LOAN", status: "POSTED", page: 3, take: 25, sortBy: "created_at", sortOrder: "desc" });
    expect(QueryQCIssueSchema.safeParse({ purpose: "UNKNOWN" }).success).toBe(false);
    expect(QueryQCIssueSchema.safeParse({ sortBy: "recipient_name" }).success).toBe(false);
  });

  test("accepts the issue slug and an optional event slug", () => {
    expect(ParamQCIssueSchema.safeParse({ slug: "issue-a" }).success).toBe(true);
    expect(ParamQCIssueSchema.safeParse({ slug: "issue-a", event_slug: "return-a" }).success).toBe(true);
    expect(ParamQCIssueSchema.safeParse({ slug: "" }).success).toBe(false);
  });
});

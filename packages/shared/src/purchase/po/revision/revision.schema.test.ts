import { describe, expect, test } from "bun:test";
import { PurchaseOrderRevisionStatus, PurchaseOrderRevisionType } from "../../../enums.js";
import {
  ParamPurchaseOrderRevisionSchema,
  PURCHASE_ORDER_APPROVAL_KIND,
  PURCHASE_ORDER_REVISION_CHANGE_GROUP,
  PURCHASE_ORDER_REVISION_MAX,
  PurchaseOrderPendingRevisionSchema,
  PurchaseOrderRevisionOutcomeSchema,
  PurchaseOrderSplitFamilySchema,
  RequestPurchaseOrderRevisionApproveFormSchema,
  RequestPurchaseOrderRevisionReturnSchema,
  RequestPurchaseOrderRevisionWithdrawSchema,
  ResponsePurchaseOrderRevisionDetailSchema,
  ResponsePurchaseOrderRevisionListSchema,
  ResponsePurchaseOrderRevisionSchema,
} from "./revision.schema.js";

// transaction-control api.md → Revision read, Revision approve and return, Revision withdraw (BR19, BR21, BR29).
const KEY = "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f";
const row = {
  slug: "rev-1", type: "AMEND", status: "APPLIED", revision_no: 1, reason: "Harga naik",
  requested_by: "staff@test.local", requested_by_name: "Staff", requested_at: "2027-01-05T08:00:00.000Z",
  decided_by: "boss@test.local", decided_by_name: "Boss", decided_at: "2027-01-06T08:00:00.000Z", close_reason: null, child_po: null,
};
const pending = { ...row, status: "PENDING", revision_no: null, decided_by: null, decided_by_name: null, decided_at: null };

describe("revision enums (D06, G12)", () => {
  test("the Prisma enum lists", () => {
    expect([...PurchaseOrderRevisionType]).toEqual(["AMEND", "SPLIT", "CANCEL_REMAINDER"]);
    expect([...PurchaseOrderRevisionStatus]).toEqual(["PENDING", "APPLIED", "RETURNED", "WITHDRAWN"]);
  });

  test("the wire enums and the bound", () => {
    expect([...PURCHASE_ORDER_APPROVAL_KIND]).toEqual(["NEW_PO", "REVISION", "SPLIT", "CANCEL_REMAINDER"]);
    expect([...PURCHASE_ORDER_REVISION_CHANGE_GROUP]).toEqual(["HEADER", "LINE", "CHARGE", "TERM"]);
    expect(PURCHASE_ORDER_REVISION_MAX).toBe(100);
  });
});

describe("revision list row (api.md → Revision read)", () => {
  test("parses an applied and a pending row", () => {
    expect(ResponsePurchaseOrderRevisionSchema.parse(row).requested_at).toBeInstanceOf(Date);
    expect(ResponsePurchaseOrderRevisionSchema.parse(pending).decided_at).toBeNull();
  });

  test("a returned row holds the close reason; a split row holds the child PO", () => {
    expect(ResponsePurchaseOrderRevisionSchema.safeParse({ ...row, status: "RETURNED", revision_no: null, close_reason: "Harga salah" }).success).toBe(true);
    expect(ResponsePurchaseOrderRevisionSchema.safeParse({ ...row, type: "SPLIT", child_po: { slug: "po-b", po_number: "PO-202701-000001-B" } }).success).toBe(true);
    expect(ResponsePurchaseOrderRevisionSchema.safeParse({ ...row, child_po: { slug: "po-b" } }).success).toBe(false);
  });

  test("refuses an unknown type or status, a revision number of 0, and an extra key", () => {
    for (const bad of [{ type: "OTHER" }, { status: "DONE" }, { revision_no: 0 }, { reason: undefined }, { snapshot: {} }]) {
      expect(ResponsePurchaseOrderRevisionSchema.safeParse({ ...row, ...bad }).success).toBe(false);
    }
  });

  test("the list is items[] without paging", () => {
    expect(ResponsePurchaseOrderRevisionListSchema.parse({ items: [pending, row] }).items).toHaveLength(2);
    expect(ResponsePurchaseOrderRevisionListSchema.safeParse({ items: Array.from({ length: 101 }, () => row) }).success).toBe(false);
    expect(ResponsePurchaseOrderRevisionListSchema.safeParse({ items: [], total: 0 }).success).toBe(false);
  });
});

describe("revision read (api.md → Revision read)", () => {
  const change = { group: "LINE", key: "unit_price", label: "Harga satuan", line_slug: "line-1", before: "100.00", after: "120.00" };
  const detail = { ...row, changes: [change], proposed: null, split: null, viewer_can_decide: false, viewer_can_withdraw: false };

  test("holds the compare rows with a scalar or null before and after", () => {
    expect(ResponsePurchaseOrderRevisionDetailSchema.parse(detail).changes[0]?.after).toBe("120.00");
    for (const value of ["text", 5, true, null]) {
      expect(ResponsePurchaseOrderRevisionDetailSchema.safeParse({ ...detail, changes: [{ ...change, before: value, after: value }] }).success).toBe(true);
    }
    for (const bad of [{ before: { a: 1 } }, { after: [1] }, { group: "ITEM" }, { key: "" }, { line_slug: undefined }]) {
      expect(ResponsePurchaseOrderRevisionDetailSchema.safeParse({ ...detail, changes: [{ ...change, ...bad }] }).success).toBe(false);
    }
    expect(ResponsePurchaseOrderRevisionDetailSchema.safeParse({ ...detail, changes: [{ ...change, group: "HEADER", line_slug: null }] }).success).toBe(true);
  });

  test("a pending row holds the proposed print model; the model has the four groups", () => {
    const proposed = { header: { po_number: "PO-1" }, lines: [{ item_name: "Botol" }], charges: [], payment_terms: [] };
    expect(ResponsePurchaseOrderRevisionDetailSchema.safeParse({ ...detail, ...pending, proposed, viewer_can_decide: true, viewer_can_withdraw: true }).success).toBe(true);
    expect(ResponsePurchaseOrderRevisionDetailSchema.safeParse({ ...detail, proposed: { header: {} } }).success).toBe(false);
  });

  test("a split row holds lines, charges, the terms mode, the terms, and the print model of PO B", () => {
    const split = {
      lines: [{ item_slug: "line-1", item_name: "Botol", unit: "pcs", quantity_a: "60", quantity_b: "40" }],
      charges: [
        { charge_slug: "chg-1", label: "Ongkir", charge_type: "FIXED", mode: "DIVIDE", amount_a: 60, amount_b: 40 },
        { charge_slug: "chg-2", label: "PPN", charge_type: "PERCENT", mode: null, amount_a: 11, amount_b: 11 },
      ],
      terms_b_mode: "MANUAL",
      terms_b: [{ percent_of_total: 100, due_date: "2027-03-01", amount: 400 }],
      proposed_b: { header: {}, lines: [], charges: [], payment_terms: [] },
    };
    const value = { ...detail, type: "SPLIT", split };
    expect(ResponsePurchaseOrderRevisionDetailSchema.safeParse(value).success).toBe(true);
    expect(ResponsePurchaseOrderRevisionDetailSchema.safeParse({ ...value, split: { ...split, terms_b_mode: "OTHER" } }).success).toBe(false);
    expect(ResponsePurchaseOrderRevisionDetailSchema.safeParse({ ...value, split: { ...split, charges: [{ ...split.charges[0], mode: "SPLIT" }] } }).success).toBe(false);
    expect(ResponsePurchaseOrderRevisionDetailSchema.safeParse({ ...value, split: { ...split, lines: [{ ...split.lines[0], quantity_a: 60 }] } }).success).toBe(false);
  });

  test("the viewer flags are required booleans", () => {
    expect(ResponsePurchaseOrderRevisionDetailSchema.safeParse({ ...detail, viewer_can_decide: undefined }).success).toBe(false);
    expect(ResponsePurchaseOrderRevisionDetailSchema.safeParse({ ...detail, viewer_can_withdraw: "yes" }).success).toBe(false);
  });
});

describe("pending revision summary and split family of the PO detail", () => {
  test("the summary holds the request facts and the two viewer flags", () => {
    const summary = {
      slug: "rev-1", type: "SPLIT", reason: "Pisah kiriman", requested_by: "staff@test.local", requested_by_name: null,
      requested_at: "2027-01-05T08:00:00.000Z", viewer_can_decide: true, viewer_can_withdraw: false,
    };
    expect(PurchaseOrderPendingRevisionSchema.parse(summary).requested_at).toBeInstanceOf(Date);
    expect(PurchaseOrderPendingRevisionSchema.safeParse({ ...summary, status: "PENDING" }).success).toBe(false);
  });

  test("the family is non-empty and its suffix is one capital letter", () => {
    const family = { base_number: "PO-1", suffix: "B", family: [{ slug: "po-a", po_number: "PO-1-A", status: "ORDERED" }] };
    expect(PurchaseOrderSplitFamilySchema.safeParse(family).success).toBe(true);
    for (const bad of [{ suffix: "AA" }, { suffix: "1" }, { family: [] }, { base_number: "" }]) {
      expect(PurchaseOrderSplitFamilySchema.safeParse({ ...family, ...bad }).success).toBe(false);
    }
  });
});

describe("revision outcome of an amend or cancel response", () => {
  test("APPLIED holds the number, PENDING holds null", () => {
    expect(PurchaseOrderRevisionOutcomeSchema.safeParse({ revision_slug: "rev-1", type: "AMEND", status: "APPLIED", revision_no: 2 }).success).toBe(true);
    expect(PurchaseOrderRevisionOutcomeSchema.safeParse({ revision_slug: "rev-1", type: "SPLIT", status: "PENDING", revision_no: null }).success).toBe(true);
    for (const bad of [
      { status: "APPLIED", revision_no: null },
      { status: "PENDING", revision_no: 2 },
      { status: "RETURNED", revision_no: null },
      { status: "APPLIED", revision_no: 0 },
    ]) expect(PurchaseOrderRevisionOutcomeSchema.safeParse({ revision_slug: "rev-1", type: "AMEND", ...bad }).success).toBe(false);
  });
});

describe("revision approve, return, and withdraw requests", () => {
  test("the approve form text takes only the idempotency_key (no expected_version, BR21)", () => {
    expect(RequestPurchaseOrderRevisionApproveFormSchema.parse({ idempotency_key: KEY })).toEqual({ idempotency_key: KEY });
    for (const bad of [{}, { idempotency_key: "x" }, { idempotency_key: KEY, expected_version: "2" }, { idempotency_key: KEY, document: "x" }, { idempotency_key: KEY, document_b: "x" }]) {
      expect(RequestPurchaseOrderRevisionApproveFormSchema.safeParse(bad).success).toBe(false);
    }
  });

  test("return and withdraw need a reason of 1 to 500 characters after the control strip, and a key (strict)", () => {
    for (const schema of [RequestPurchaseOrderRevisionReturnSchema, RequestPurchaseOrderRevisionWithdrawSchema]) {
      expect(schema.parse({ reason: "  Harga salah  ", idempotency_key: KEY })).toEqual({ reason: "Harga salah", idempotency_key: KEY });
      expect(schema.parse({ reason: "Baris\nbaru\u0000", idempotency_key: KEY }).reason).toBe("Barisbaru");
      expect(schema.safeParse({ reason: "a".repeat(500), idempotency_key: KEY }).success).toBe(true);
      for (const bad of [
        { reason: "a".repeat(501), idempotency_key: KEY }, { reason: "", idempotency_key: KEY }, { reason: "   ", idempotency_key: KEY },
        { reason: "\u0000\n\u2028", idempotency_key: KEY }, { reason: null, idempotency_key: KEY }, { idempotency_key: KEY },
        { reason: "x" }, { reason: "x", idempotency_key: "nope" }, { reason: "x", idempotency_key: KEY, extra: 1 },
      ]) expect(schema.safeParse(bad).success).toBe(false);
    }
  });

  test("the params take the PO slug and the revision slug", () => {
    expect(ParamPurchaseOrderRevisionSchema.parse({ slug: "po-1", revision_slug: "rev-1" })).toEqual({ slug: "po-1", revision_slug: "rev-1" });
    expect(ParamPurchaseOrderRevisionSchema.safeParse({ slug: "po-1" }).success).toBe(false);
  });
});

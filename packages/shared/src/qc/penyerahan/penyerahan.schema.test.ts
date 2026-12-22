import { describe, expect, test } from "bun:test";
import type { z } from "zod";
import {
  QC_PENYERAHAN_MAX_LINES,
  QC_PENYERAHAN_MAX_LOTS_READ,
  QueryQCPenyerahanLotSchema,
  QueryQCPenyerahanSchema,
  RequestQCPenyerahanReceiveSchema,
  RequestQCPenyerahanReverseSchema,
  RequestQCPenyerahanSchema,
  ResponseQCPenyerahanLotSchema,
  ResponseQCPenyerahanSchema,
} from "./penyerahan.schema.js";

const KEY = "5d0a4b7e-3c2f-4a1b-8e9d-0f1e2d3c4b5a";
const line = { lot_slug: "lot-a", expected_lot_version: 3, qty: 400 };
const paths = (result: z.ZodSafeParseResult<unknown>): string[] =>
  result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));

describe("RequestQCPenyerahanSchema", () => {
  test("accepts 1 to 50 lines, each lot once (BR15)", () => {
    expect(paths(RequestQCPenyerahanSchema.safeParse({ idempotency_key: KEY, items: [line, { ...line, lot_slug: "lot-b", qty: 0.5 }] }))).toEqual([]);
    expect(paths(RequestQCPenyerahanSchema.safeParse({ idempotency_key: KEY, items: [] }))).toEqual(["items"]);
    const many = Array.from({ length: QC_PENYERAHAN_MAX_LINES + 1 }, (_value, index) => ({ ...line, lot_slug: `lot-${index}` }));
    expect(paths(RequestQCPenyerahanSchema.safeParse({ idempotency_key: KEY, items: many }))).toEqual(["items"]);
    expect(paths(RequestQCPenyerahanSchema.safeParse({ idempotency_key: KEY, items: [line, line] }))).toEqual(["items.1"]);
  });

  test("refuses a quantity of 0 or with more than 2 decimals (AC14)", () => {
    expect(paths(RequestQCPenyerahanSchema.safeParse({ idempotency_key: KEY, items: [{ ...line, qty: 0 }] }))).toEqual(["items.0.qty"]);
    expect(paths(RequestQCPenyerahanSchema.safeParse({ idempotency_key: KEY, items: [{ ...line, qty: 1.005 }] }))).toEqual(["items.0.qty"]);
  });

  test("refuses a warehouse, a date, and a net quantity: the server knows them (AB1, AB5)", () => {
    for (const extra of [{ destination_warehouse_slug: "gudang-rm" }, { occurred_on: "2026-12-16" }, { status: "RECEIVED" }]) {
      expect(RequestQCPenyerahanSchema.safeParse({ idempotency_key: KEY, items: [line], ...extra }).success).toBe(false);
    }
    for (const extra of [{ available_qty: 982 }, { destination_warehouse_slug: "gudang-rm" }, { fg_slug: "fg" }]) {
      expect(RequestQCPenyerahanSchema.safeParse({ idempotency_key: KEY, items: [{ ...line, ...extra }] }).success).toBe(false);
    }
  });
});

test("a reversal needs the version of the document and a reason of 1 to 500 characters (BR19)", () => {
  const request = { expected_version: 1, idempotency_key: KEY, reason: "Salah gudang" };
  expect(paths(RequestQCPenyerahanReverseSchema.safeParse(request))).toEqual([]);
  expect(paths(RequestQCPenyerahanReverseSchema.safeParse({ ...request, reason: " " }))).toEqual(["reason"]);
  expect(paths(RequestQCPenyerahanReverseSchema.safeParse({ ...request, reason: "x".repeat(501) }))).toEqual(["reason"]);
  expect(paths(RequestQCPenyerahanReverseSchema.safeParse({ ...request, expected_version: undefined }))).toEqual(["expected_version"]);
});

test("a receipt names each line once, also with 0, and its reason is optional (final-decision BR38)", () => {
  const item = { item_slug: "qchi-a", received_qty: 970 };
  const request = { expected_version: 1, idempotency_key: KEY, items: [item] };
  const of = (extra: object) => paths(RequestQCPenyerahanReceiveSchema.safeParse({ ...request, ...extra }));
  expect([of({}), of({ items: [{ ...item, received_qty: 0 }], reason: "Tidak datang" })]).toEqual([[], []]);
  expect([of({ items: [] }), of({ items: [item, item] }), of({ items: [{ ...item, received_qty: -1 }] }), of({ items: [{ ...item, received_qty: 1.005 }] }), of({ reason: " " })])
    .toEqual([["items"], ["items"], ["items.0.received_qty"], ["items.0.received_qty"], ["reason"]]);
  for (const extra of [{ received_by: "Budi" }, { status: "RECEIVED" }]) expect(RequestQCPenyerahanReceiveSchema.safeParse({ ...request, ...extra }).success).toBe(false);
});

describe("list queries", () => {
  test("the lots filter by WAITING or RELEASE (BR13)", () => {
    expect(QueryQCPenyerahanLotSchema.parse({ page: "2", take: "50", status: "WAITING", search: " BOX " })).toEqual({ page: 2, take: 50, status: "WAITING", search: "BOX" });
    expect(QueryQCPenyerahanLotSchema.parse({ search: "" })).toEqual({ page: 1, take: 25, search: undefined });
    expect(QueryQCPenyerahanLotSchema.safeParse({ status: "REJECT" }).success).toBe(false);
  });

  test("the lots of one hand over are read by their slugs, at most 40 and each once", () => {
    expect(QueryQCPenyerahanLotSchema.parse({ lots: "lot-a,lot-b" }).lots).toBe("lot-a,lot-b");
    expect(QueryQCPenyerahanLotSchema.parse({ lots: " lot-a ,lot-b" }).lots).toBe("lot-a,lot-b");
    const many = (count: number) => Array.from({ length: count }, (_, index) => `lot-${index}`).join(",");
    expect(QueryQCPenyerahanLotSchema.safeParse({ lots: many(QC_PENYERAHAN_MAX_LOTS_READ) }).success).toBe(true);
    for (const lots of ["", "lot-a,", "lot-a,lot-a", many(QC_PENYERAHAN_MAX_LOTS_READ + 1), "lot-a, lot-a"]) expect(QueryQCPenyerahanLotSchema.safeParse({ lots }).success).toBe(false);
  });

  test("the documents filter by a status of the Penyerahan, not by a status of the old handover", () => {
    for (const status of ["SENT", "RECEIVED", "REJECTED", "CANCELLED", "REVERSED"] as const) expect(QueryQCPenyerahanSchema.parse({ status }).status).toBe(status);
    expect(QueryQCPenyerahanSchema.safeParse({ status: "PENDING_QC_APPROVAL" }).success).toBe(false);
  });
});

const warehouse = { slug: "gudang-rm", name: "Kandangan", kind: "RM" };
// Back-merge R1 (T2c): the item fields replace main's rm object; fg is dropped (BR13).
const itemFields = {
  item: { id: "7b0e1d2c-3f4a-4b5c-8d6e-9f0a1b2c3d4e", sku: "BOX-1", name: "BOX PARFUM", type: "RM" as const },
  unit: { id: 12, name: "DUS" },
  item_unit_ratio: { n: "10", d: "1" },
  item_unit: { id: 3, name: "PCS" },
  item_unit_qty: 9820,
};
const legacy = { rm: { slug: "rm-a", code: "RM-1", name: "BOX PARFUM", uom: "PCS" }, fg: { code: "FG-1", name: "FG 1" } };
const lotRow = {
  slug: "lot-a", lot_code: "LOT-0012", version: 3, supplier_batch: null, incoming: { slug: "qci-a", incoming_number: "QCI-1" },
  po: { slug: "po-a", po_number: "PO-0012" }, supplier: { slug: "sup", name: "PT Box" }, ...itemFields, destination_warehouse: warehouse,
  status: "RELEASE", accepted_qty: 1000, reject_qty: 3, issued_qty: 15, sent_qty: 0, handed_over_qty: 0, available_qty: 982, holds: [],
};

describe("responses", () => {
  test("R1 (T2c): a lot row carries the item fields and no rm or fg", () => {
    const parsed = ResponseQCPenyerahanLotSchema.parse({ ...lotRow, ...legacy });
    expect(parsed.item.sku).toBe("BOX-1");
    expect(parsed.item_unit_qty).toBe(9820);
    expect(parsed.unit).toEqual({ id: 12, name: "DUS" });
    expect(parsed).not.toHaveProperty("rm");
    expect(parsed).not.toHaveProperty("fg");
    for (const key of Object.keys(itemFields)) {
      const { [key]: _field, ...without } = lotRow as Record<string, unknown>;
      expect(ResponseQCPenyerahanLotSchema.safeParse(without).success).toBe(false);
    }
  });

  test("R1 (T2c): a document line carries the item fields and no rm or fg", () => {
    const document = {
      slug: "qch-a", handover_number: "QCH-202612-00001", version: 1, status: "RECEIVED", occurred_on: "2026-12-16",
      source_warehouse: { slug: "gudang-qc", name: "Gudang QC" }, destination_warehouse: warehouse, lot_count: 1, handed_over_by: "Sari", received_by: null, received_at: null, difference_reason: null,
      reversed_by: null, reversed_at: null, reverse_reason: null, created_at: "2026-12-16T02:00:00.000Z",
    };
    const item = {
      slug: "qchi-a", lot: { slug: "lot-a", lot_code: "LOT-0012", supplier_batch: "B-77" }, incoming_slug: "qci-a",
      po: { slug: "po-a", po_number: "PO-0012" }, ...itemFields, qty: 982, received_qty: null,
    };
    const parsed = ResponseQCPenyerahanSchema.parse({ ...document, items: [{ ...item, ...legacy }] }).items?.[0];
    expect(parsed?.item.sku).toBe("BOX-1");
    expect(parsed?.item_unit_qty).toBe(9820);
    expect(parsed).not.toHaveProperty("rm");
    expect(parsed).not.toHaveProperty("fg");
    for (const key of Object.keys(itemFields)) {
      const { [key]: _field, ...without } = item as Record<string, unknown>;
      expect(ResponseQCPenyerahanSchema.safeParse({ ...document, items: [without] }).success).toBe(false);
    }
  });

  test("a lot on HOLD names its BA and the number of its files (BR14)", () => {
    expect(paths(ResponseQCPenyerahanLotSchema.safeParse(lotRow))).toEqual([]);
    const hold = { owner: "DECISION", slug: "qcd-a", ba_number: "BAH-202612-00001", held_qty: 1000, ba_file_count: 0 };
    expect(paths(ResponseQCPenyerahanLotSchema.safeParse({ ...lotRow, status: "WAITING", available_qty: 0, holds: [hold] }))).toEqual([]);
    // A lot without a destination is listed, but it cannot be handed over.
    expect(paths(ResponseQCPenyerahanLotSchema.safeParse({ ...lotRow, destination_warehouse: null }))).toEqual([]);
  });

  test("a document holds its lines only on the detail (BR18)", () => {
    const document = {
      slug: "qch-a", handover_number: "QCH-202612-00001", version: 1, status: "RECEIVED", occurred_on: "2026-12-16",
      source_warehouse: { slug: "gudang-qc", name: "Gudang QC" }, destination_warehouse: warehouse, lot_count: 1, handed_over_by: "Sari", received_by: null, received_at: null, difference_reason: null,
      reversed_by: null, reversed_at: null, reverse_reason: null, created_at: "2026-12-16T02:00:00.000Z",
    };
    expect(paths(ResponseQCPenyerahanSchema.safeParse(document))).toEqual([]);
    const item = {
      slug: "qchi-a", lot: { slug: "lot-a", lot_code: "LOT-0012", supplier_batch: "B-77" }, incoming_slug: "qci-a",
      po: { slug: "po-a", po_number: "PO-0012" }, ...itemFields, qty: 982, received_qty: null,
    };
    expect(paths(ResponseQCPenyerahanSchema.safeParse({ ...document, items: [item], replayed: true }))).toEqual([]);
    expect(paths(ResponseQCPenyerahanSchema.safeParse({ ...document, status: "SENT", items: [item], can_receive: true }))).toEqual([]);
    expect(paths(ResponseQCPenyerahanSchema.safeParse({ ...document, status: "DRAFT" }))).toEqual(["status"]);
  });

  test("a detail lot line carries the optional internal batch mark (final-decision BR60, L212)", () => {
    const document = {
      slug: "qch-a", handover_number: "QCH-202612-00001", version: 1, status: "RECEIVED", occurred_on: "2026-12-21",
      source_warehouse: { slug: "gudang-qc", name: "Gudang QC" }, destination_warehouse: warehouse, lot_count: 1, handed_over_by: "Sari", received_by: null, received_at: null, difference_reason: null,
      reversed_by: null, reversed_at: null, reverse_reason: null, created_at: "2026-12-21T02:00:00.000Z",
    };
    const item = (lot: Record<string, unknown>) => ({
      slug: "qchi-a", lot: { slug: "lot-a", lot_code: "LOT-0012", supplier_batch: "SJ-2612-IMP-001", ...lot }, incoming_slug: "qci-a",
      po: { slug: "po-a", po_number: "PO-0012" }, ...itemFields, qty: 982, received_qty: null,
    });

    expect(ResponseQCPenyerahanSchema.parse({ ...document, items: [item({})] }).items?.[0]?.lot).not.toHaveProperty("supplier_batch_internal");
    expect(ResponseQCPenyerahanSchema.parse({ ...document, items: [item({ supplier_batch_internal: true })] }).items?.[0]?.lot)
      .toMatchObject({ supplier_batch_internal: true });
    expect(paths(ResponseQCPenyerahanSchema.safeParse({ ...document, items: [item({ supplier_batch_internal: "ya" })] })))
      .toEqual(["items.0.lot.supplier_batch_internal"]);
  });
});

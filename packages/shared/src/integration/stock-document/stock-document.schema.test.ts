import { expect, test } from "bun:test";
import { INTEGRATION_STOCK_DOCUMENT_KIND } from "../../enums.js";
import {
  INTEGRATION_STOCK_DOCUMENT_MAX_LINES, RequestIntegrationStockDocumentSchema, ResponseIntegrationStockDocumentSchema,
  type RequestIntegrationStockDocumentDTO, type ResponseIntegrationStockDocumentDTO,
} from "./stock-document.schema.js";

const S = RequestIntegrationStockDocumentSchema;
const DOC = "0b6f5c1e-8a0e-4d6c-9a39-6d1f2f0a7c01";
const uuid = (n: number) => `0b6f5c1e-8a0e-4d6c-9a39-${String(n).padStart(12, "0")}`;
const line = (n: number, qty = -1) => ({ movement_id: uuid(n), fg_code: "FG-001", qty });
const minimal: RequestIntegrationStockDocumentDTO = { document_id: DOC, kind: "sale", location: { type: "outlet", code: "MKG" }, occurred_at: "2026-11-02T10:15:00+07:00", lines: [line(1)] };
const paths = (input: unknown) => S.safeParse(input).error?.issues.map((issue) => issue.path.join(".")) ?? [];

test("the kind enum lists the ten wire values in order", () => {
  expect(INTEGRATION_STOCK_DOCUMENT_KIND).toEqual([
    "sale", "refund", "transfer_out", "transfer_in", "transfer_cancel", "receipt", "adjust", "count", "opening", "write_off",
  ]);
  expect(S.safeParse({ ...minimal, kind: "SALE" }).success).toBe(false);
  expect(S.safeParse({ ...minimal, kind: "transfer" }).success).toBe(false);
});

test("a minimal document parses with only the required fields", () => {
  expect(S.parse(minimal)).toEqual(minimal);
});

test("each required field is reported by path when missing", () => {
  expect(paths({})).toEqual(["document_id", "kind", "location", "occurred_at", "lines"]);
  expect(paths({ ...minimal, lines: [{}] })).toEqual(["lines.0.movement_id", "lines.0.fg_code", "lines.0.qty"]);
  expect(paths({ ...minimal, location: {} })).toEqual(["location.type", "location.code"]);
});

test("a full POS document keeps its optional fields", () => {
  const full: RequestIntegrationStockDocumentDTO = {
    ...minimal,
    part: { index: 1, count: 2 },
    source: { system: "pos", brand: "mandalika", device_id: "tab-07", actor: "kasir-1" },
    recorded_at: "2026-11-02T03:15:05Z",
    ref: { type: "order", id: "ord-1", number: "KMG-AB0004" },
    lines: [{
      ...line(1, -2), qty_before: 5, qty_after: 3, unit_price: 250000, discount: 0, reason: "sale", flags: ["shortage"],
    }, { ...line(2, 1), refund_of_movement_id: uuid(9), expected_qty: 1 }],
    tenders: [{ method: "qris", amount: 500000 }],
    customer_ref: null,
  };
  expect(S.parse(full)).toEqual(full);
});

test("unknown keys are stripped at every depth (BR15)", () => {
  const parsed = S.parse({
    ...minimal, created_by: "attacker", period_month: "2020-01-01",
    location: { type: "outlet", code: "MKG", slug: "kemang", outlet_id: "x" },
    lines: [{ ...line(1), balance: 99 }],
  });
  expect(parsed).toEqual(minimal);
});

test("ids are UUIDs", () => {
  expect(paths({ ...minimal, document_id: "doc-1" })).toEqual(["document_id"]);
  expect(paths({ ...minimal, lines: [{ ...line(1), movement_id: "m-1" }] })).toEqual(["lines.0.movement_id"]);
  expect(paths({ ...minimal, lines: [{ ...line(1), refund_of_movement_id: "m-0" }] })).toEqual(["lines.0.refund_of_movement_id"]);
});

test("a document has 1 to 200 lines (BR16)", () => {
  expect(INTEGRATION_STOCK_DOCUMENT_MAX_LINES).toBe(200);
  const lines = (count: number) => Array.from({ length: count }, (_, i) => line(i + 1));
  expect(paths({ ...minimal, lines: [] })).toEqual(["lines"]);
  expect(S.safeParse({ ...minimal, lines: lines(200) }).success).toBe(true);
  expect(paths({ ...minimal, lines: lines(201) })).toEqual(["lines"]);
});

test("a movement_id appears once per document", () => {
  expect(paths({ ...minimal, lines: [line(1), line(2), line(1)] })).toEqual(["lines.2.movement_id"]);
  expect(paths({ ...minimal, lines: [line(1), { ...line(1), movement_id: uuid(1).replace("b6f5c1e", "B6F5C1E") }] })).toEqual(["lines.1.movement_id"]);
});

test("qty is a signed integer, zero allowed, bounded like FG adjust", () => {
  expect(S.safeParse({ ...minimal, lines: [line(1, 0)] }).success).toBe(true);
  expect(S.safeParse({ ...minimal, lines: [line(1, 1_000_000_000)] }).success).toBe(true);
  expect(S.safeParse({ ...minimal, lines: [line(1, -1_000_000_000)] }).success).toBe(true);
  expect(paths({ ...minimal, lines: [line(1, 1.5)] })).toEqual(["lines.0.qty"]);
  expect(paths({ ...minimal, lines: [line(1, 1_000_000_001)] })).toEqual(["lines.0.qty"]);
  expect(paths({ ...minimal, lines: [{ ...line(1), qty: "1" }] })).toEqual(["lines.0.qty"]);
});

test("only an outlet location is accepted, keyed by its code", () => {
  expect(paths({ ...minimal, location: { type: "warehouse", code: "GDG-FG" } })).toEqual(["location.type"]);
  expect(paths({ ...minimal, location: { type: "outlet", code: " " } })).toEqual(["location.code"]);
  expect(paths({ ...minimal, location: { type: "outlet", code: "X".repeat(51) } })).toEqual(["location.code"]);
  expect(paths({ ...minimal, location: { type: "outlet", code: "MK\u0000G" } })).toEqual(["location.code"]);
  // The outlet slug is not an identifier of the integration contract (user decision 2026-10-26).
  expect(paths({ ...minimal, location: { type: "outlet", slug: "kemang" } })).toEqual(["location.code"]);
  expect(S.parse({ ...minimal, location: { type: "outlet", code: " MKG " } }).location).toEqual({ type: "outlet", code: "MKG" });
});

test("occurred_at and recorded_at are ISO date-times with an offset", () => {
  expect(paths({ ...minimal, occurred_at: "2026-11-02" })).toEqual(["occurred_at"]);
  expect(paths({ ...minimal, occurred_at: "2026-11-02T10:15:00" })).toEqual(["occurred_at"]);
  expect(paths({ ...minimal, recorded_at: "kemarin" })).toEqual(["recorded_at"]);
});

test("part index is 1-based and not above the count", () => {
  expect(S.safeParse({ ...minimal, part: { index: 2, count: 2 } }).success).toBe(true);
  expect(paths({ ...minimal, part: { index: 0, count: 1 } })).toEqual(["part.index"]);
  expect(paths({ ...minimal, part: { index: 3, count: 2 } })).toEqual(["part.index"]);
});

test("text fields fit their stored columns", () => {
  expect(paths({ ...minimal, ref: { id: "x".repeat(101) } })).toEqual(["ref.id"]);
  expect(paths({ ...minimal, ref: { type: "x".repeat(51) } })).toEqual(["ref.type"]);
  expect(paths({ ...minimal, customer_ref: "x".repeat(101) })).toEqual(["customer_ref"]);
  expect(paths({ ...minimal, lines: [{ ...line(1), fg_code: "x".repeat(101) }] })).toEqual(["lines.0.fg_code"]);
});

test("the response lists the movement ids of an applied or replayed document", () => {
  const data: ResponseIntegrationStockDocumentDTO = { document_id: DOC, status: "replayed", movement_ids: [uuid(1), uuid(2)] };
  expect(ResponseIntegrationStockDocumentSchema.parse(data)).toEqual(data);
  expect(ResponseIntegrationStockDocumentSchema.safeParse({ ...data, status: "rejected" }).success).toBe(false);
});

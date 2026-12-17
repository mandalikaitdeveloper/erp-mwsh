import { expect, test } from "bun:test";
import { encodeIntegrationCatalogCursor, encodeIntegrationCatalogFgCursor } from "../catalog/catalog.schema.js";
import {
  ParamIntegrationOutletStockSchema, QueryIntegrationOutletStockSchema, ResponseIntegrationOutletStockSchema,
} from "./outlet-stock.schema.js";

const Q = QueryIntegrationOutletStockSchema;

test("outlet code is trimmed and limited to 1–50 characters", () => {
  expect(ParamIntegrationOutletStockSchema.parse({ code: " KMG " })).toEqual({ code: "KMG" });
  expect(ParamIntegrationOutletStockSchema.safeParse({ code: " " }).success).toBe(false);
  expect(ParamIntegrationOutletStockSchema.safeParse({ code: "x".repeat(51) }).success).toBe(false);
});

test("query without fg_codes accepts take 1–500 and a full cursor", () => {
  const cursor = encodeIntegrationCatalogFgCursor({ mode: "full", sku: "GOR-30" });
  expect(Q.parse({})).toEqual({});
  expect(Q.parse({ take: "2", cursor })).toEqual({ take: 2, cursor: { mode: "full", sku: "GOR-30" } });
  expect(Q.safeParse({ take: "0" }).success).toBe(false);
  expect(Q.safeParse({ take: "501" }).success).toBe(false);
});

test("incremental and broken cursors are rejected", () => {
  const inc = encodeIntegrationCatalogFgCursor({ mode: "incremental", updated_at: new Date(), sku: "a" });
  expect(Q.safeParse({ cursor: inc }).success).toBe(false);
  expect(Q.safeParse({ cursor: "not-a-cursor" }).success).toBe(false);
});

test("the old slug cursors and plain text answer 'Cursor tidak valid' (AC5)", () => {
  const b64url = (value: unknown): string =>
    btoa(encodeURIComponent(JSON.stringify(value))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const old = [
    b64url({ m: "full", s: "edp-rose-30ml" }),
    b64url({ m: "inc", u: "2026-10-15T01:02:03.456Z", s: "edp-rose-30ml" }),
    encodeIntegrationCatalogCursor({ mode: "full", slug: "edp-rose-30ml" }),
    "abc",
  ];
  for (const cursor of old) {
    const result = Q.safeParse({ cursor });
    expect(result.success, cursor).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Cursor tidak valid");
  }
});

test("fg_codes is a trimmed unique list and rejects take or cursor (spec U7)", () => {
  expect(Q.parse({ fg_codes: "FG-002, FG-001" })).toEqual({ fg_codes: ["FG-002", "FG-001"] });
  expect(Q.safeParse({ fg_codes: "FG-001,FG-001" }).success).toBe(false);
  const withTake = Q.safeParse({ fg_codes: "FG-001", take: "10" });
  expect(withTake.error?.issues.map((issue) => issue.path.join("."))).toEqual(["take"]);
  const cursor = encodeIntegrationCatalogFgCursor({ mode: "full", sku: "a" });
  const withCursor = Q.safeParse({ fg_codes: "FG-001", cursor });
  expect(withCursor.error?.issues.map((issue) => issue.path.join("."))).toEqual(["cursor"]);
});

test("fg_codes total length: 1900 passes, 1901 fails with the field name", () => {
  const list = (total: number) => {
    const items = Array.from({ length: 20 }, (_, i) => String(i).padStart(2, "0").padEnd(94, "X"));
    items[19] = items[19]!.padEnd(94 + total - 1899, "X");
    return items.join(",");
  };
  expect(list(1900).length).toBe(1900);
  expect(Q.safeParse({ fg_codes: list(1900) }).success).toBe(true);
  expect(list(1901).length).toBe(1901);
  expect(Q.safeParse({ fg_codes: list(1901) }).error?.issues[0]?.message).toBe("fg_codes maksimal 1900 karakter total");
});

test("unknown query keys are rejected", () => {
  expect(Q.safeParse({ codes: "FG-001" }).success).toBe(false);
  expect(Q.safeParse({ period_month: "2026-10" }).success).toBe(false);
});

const response = {
  outlet: { slug: "outlet-kemang", code: "KMG", name: "Outlet Kemang", type: "RETAIL" },
  items: [
    { fg_code: "FG-001", fg_name: "Tuberose 50ml", qty: 12, updated_at: "2026-10-03T02:10:00.000Z" },
    { fg_code: "FG-002", fg_name: "Vetiver 50ml", qty: 0, updated_at: null },
  ],
  last_updated_at: "2026-10-03T02:10:00.000Z",
  next_cursor: null,
  server_time: "2026-10-16T08:00:00.000Z",
};

test("response is strict and excludes internal fields", () => {
  expect(ResponseIntegrationOutletStockSchema.safeParse(response).success).toBe(true);
  expect(ResponseIntegrationOutletStockSchema.safeParse({ ...response, period_month: "2026-10" }).success).toBe(false);
  expect(ResponseIntegrationOutletStockSchema.safeParse({ ...response, outlet: { ...response.outlet, id: "uuid" } }).success).toBe(false);
  expect(ResponseIntegrationOutletStockSchema.safeParse({ ...response, items: [{ ...response.items[0]!, fg_slug: "tuberose-50ml" }] }).success).toBe(false);
  const item = { ...response.items[0]!, fg_id: "uuid" };
  expect(ResponseIntegrationOutletStockSchema.safeParse({ ...response, items: [item] }).success).toBe(false);
  expect(ResponseIntegrationOutletStockSchema.safeParse({ ...response, items: [{ ...response.items[0]!, qty: 1.5 }] }).success).toBe(false);
});

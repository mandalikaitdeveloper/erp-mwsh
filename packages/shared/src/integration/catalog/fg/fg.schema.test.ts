import { describe, expect, test } from "bun:test";
import { LIST_WINDOW_MESSAGE } from "../../../lib/boundary.js";
import { GENDER, ITEM_STATUS } from "../../../enums.js";
import { QueryIntegrationCatalogSchema } from "../catalog.schema.js";
import {
  QueryIntegrationFGPageSchema,
  ResponseIntegrationFGFilterOptionsSchema,
  ResponseIntegrationFGPageSchema,
  ResponseIntegrationFGSchema,
  type QueryIntegrationFGPageDTO,
  type ResponseIntegrationFGFilterOptionsDTO,
  type ResponseIntegrationFGPageDTO,
} from "./fg.schema.js";

const MAX_INT = 2147483647;

const row = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  code: "FG001", name: "Produk Satu", size: 100, unit: "PCS",
  gender: "UNISEX", is_others: false, status: "ACTIVE", category: "Parfum", deleted_at: null,
  ...overrides,
});

describe("QueryIntegrationFGPageSchema", () => {
  test("applies defaults for an empty query", () => {
    const parsed = QueryIntegrationFGPageSchema.parse({});
    expect(parsed.page).toBe(1);
    expect(parsed.take).toBe(25);
    expect(parsed.search).toBeUndefined();
    expect(parsed.category_slug).toBeUndefined();
    expect(parsed.size).toBeUndefined();
    expect(parsed.status).toBeUndefined();
    expect(parsed.gender).toBeUndefined();
  });

  test("accepts string query values from the URL", () => {
    const parsed = QueryIntegrationFGPageSchema.parse({
      page: "3", take: "50", search: "  rose ", category_slug: " edp ", size: "100", status: "ACTIVE", gender: "WOMEN",
    });
    expect(parsed).toMatchObject({ page: 3, take: 50, search: "rose", category_slug: "edp", size: 100, status: "ACTIVE", gender: "WOMEN" });
  });

  test("accepts the exact take limits and rejects values outside them", () => {
    expect(QueryIntegrationFGPageSchema.parse({ take: "1" }).take).toBe(1);
    expect(QueryIntegrationFGPageSchema.parse({ take: "500" }).take).toBe(500);
    for (const take of ["0", "501", "-1", "2.5", "abc", "", "Infinity"]) {
      expect(QueryIntegrationFGPageSchema.safeParse({ take }).success).toBe(false);
    }
  });

  test("rejects page below one and non-integer page", () => {
    expect(QueryIntegrationFGPageSchema.parse({ page: "1" }).page).toBe(1);
    for (const page of ["0", "-1", "1.5", "abc", ""]) {
      expect(QueryIntegrationFGPageSchema.safeParse({ page }).success).toBe(false);
    }
  });

  test("accepts a list window up to 10000 and rejects one above it (AB3)", () => {
    expect(QueryIntegrationFGPageSchema.safeParse({ page: "10000", take: "1" }).success).toBe(true);
    for (const query of [{ page: "10001", take: "1" }, { page: "21", take: "500" }, { page: "401" }]) {
      const result = QueryIntegrationFGPageSchema.safeParse(query);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0]?.path).toEqual(["page"]);
        expect(result.error.issues[0]?.message).toBe(LIST_WINDOW_MESSAGE);
      }
    }
    // take 500: the last page inside the window is 20. The default take 25 counts too: page 400 passes.
    expect(QueryIntegrationFGPageSchema.safeParse({ page: "20", take: "500" }).success).toBe(true);
    expect(QueryIntegrationFGPageSchema.safeParse({ page: "400" }).success).toBe(true);
  });

  test("rejects an exponent, an unsafe integer, and a 400-digit page on page (AB2)", () => {
    for (const page of ["1e9", "9007199254740993", "9".repeat(400)]) {
      const result = QueryIntegrationFGPageSchema.safeParse({ page, take: "1" });
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.issues.some((issue) => issue.path[0] === "page")).toBe(true);
    }
  });

  test("omits a blank search and trims the rest", () => {
    expect(QueryIntegrationFGPageSchema.parse({ search: "" }).search).toBeUndefined();
    expect(QueryIntegrationFGPageSchema.parse({ search: "   " }).search).toBeUndefined();
    expect(QueryIntegrationFGPageSchema.parse({ search: "  abc  " }).search).toBe("abc");
  });

  test("limits search to 100 characters after trim", () => {
    expect(QueryIntegrationFGPageSchema.parse({ search: "a".repeat(100) }).search).toBe("a".repeat(100));
    expect(QueryIntegrationFGPageSchema.parse({ search: ` ${"a".repeat(100)} ` }).search).toBe("a".repeat(100));
    expect(QueryIntegrationFGPageSchema.safeParse({ search: "a".repeat(101) }).success).toBe(false);
  });

  test("limits category_slug to a non-empty value of at most 100 characters", () => {
    expect(QueryIntegrationFGPageSchema.parse({ category_slug: " edp " }).category_slug).toBe("edp");
    expect(QueryIntegrationFGPageSchema.parse({ category_slug: "a".repeat(100) }).category_slug).toBe("a".repeat(100));
    expect(QueryIntegrationFGPageSchema.safeParse({ category_slug: "a".repeat(101) }).success).toBe(false);
    expect(QueryIntegrationFGPageSchema.safeParse({ category_slug: "" }).success).toBe(false);
    expect(QueryIntegrationFGPageSchema.safeParse({ category_slug: "   " }).success).toBe(false);
  });

  test("limits size to a positive integer up to 2147483647", () => {
    expect(QueryIntegrationFGPageSchema.parse({ size: "1" }).size).toBe(1);
    expect(QueryIntegrationFGPageSchema.parse({ size: String(MAX_INT) }).size).toBe(MAX_INT);
    for (const size of ["0", "-1", "1.5", "abc", "", String(MAX_INT + 1)]) {
      expect(QueryIntegrationFGPageSchema.safeParse({ size }).success).toBe(false);
    }
  });

  test("accepts every real status and gender choice", () => {
    for (const status of ITEM_STATUS) expect(QueryIntegrationFGPageSchema.parse({ status }).status).toBe(status);
    for (const gender of GENDER) expect(QueryIntegrationFGPageSchema.parse({ gender }).gender).toBe(gender);
    expect([...ITEM_STATUS]).toEqual(["ACTIVE", "NEW_LAUNCHING", "DISCONTINUE"]);
  });

  test("refuses a status outside ITEM_STATUS with 'Status tidak valid' (AC7)", () => {
    for (const status of ["FAVOURITE", "PENDING", "FAVORITE"]) {
      const result = QueryIntegrationFGPageSchema.safeParse({ status });
      expect(result.success, status).toBe(false);
      if (!result.success) expect(result.error.issues[0]?.message).toBe("Status tidak valid");
    }
  });

  test("rejects an unknown status or gender with an Indonesian message", () => {
    const status = QueryIntegrationFGPageSchema.safeParse({ status: "active" });
    const gender = QueryIntegrationFGPageSchema.safeParse({ gender: "OTHER" });
    expect(status.success).toBe(false);
    expect(gender.success).toBe(false);
    if (!status.success) expect(status.error.issues[0]?.message).toBe("Status tidak valid");
    if (!gender.success) expect(gender.error.issues[0]?.message).toBe("Gender tidak valid");
  });

  test("rejects cursor, trash, and every other extra key", () => {
    for (const extra of [
      { cursor: "abc" }, { trash: "true" }, { trash: "false" }, { updated_since: "2026-01-01T00:00:00Z" },
      { codes: "A" }, { is_others: "true" }, { sortBy: "name" }, { category_id: "1" }, { unknown: "x" },
    ]) {
      const result = QueryIntegrationFGPageSchema.safeParse(extra);
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.issues[0]?.code).toBe("unrecognized_keys");
    }
  });

  test("reports an unknown key in Indonesian", () => {
    const result = QueryIntegrationFGPageSchema.safeParse({ cursor: "abc" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe("Parameter tidak dikenal");
  });

  test("exposes a DTO type with the parsed shape", () => {
    const dto: QueryIntegrationFGPageDTO = QueryIntegrationFGPageSchema.parse({ page: "2" });
    expect(dto.page).toBe(2);
  });
});

describe("existing cursor contract stays unchanged", () => {
  test("still accepts cursor, updated_since, codes, and its default take", () => {
    expect(QueryIntegrationCatalogSchema.parse({}).take).toBe(100);
    expect(QueryIntegrationCatalogSchema.safeParse({ take: "500", search: "x", codes: "A,B" }).success).toBe(true);
    expect(QueryIntegrationCatalogSchema.safeParse({ cursor: "not-a-cursor" }).success).toBe(false);
  });

  test("still rejects the page parameters", () => {
    expect(QueryIntegrationCatalogSchema.safeParse({ page: "1" }).success).toBe(false);
    expect(QueryIntegrationCatalogSchema.safeParse({ gender: "MEN" }).success).toBe(false);
  });

  test("keeps the public cursor row shape", () => {
    const keys = Object.keys(ResponseIntegrationFGSchema.shape).sort();
    expect(keys).toEqual([
      "category", "code", "created_at", "deleted_at", "description", "gender", "is_others",
      "name", "size", "status", "unit", "updated_at",
    ]);
  });

  test("the cursor feed row has no slug and takes only ITEM_STATUS", () => {
    const feedRow = {
      code: "GOR-30", name: "Gor", gender: "WOMEN", status: "ACTIVE", size: 30, category: "Parfum", unit: "PCS",
      description: null, is_others: false,
      created_at: "2026-10-15T00:00:00.000Z", updated_at: "2026-10-15T00:00:00.000Z", deleted_at: null,
    };
    expect(ResponseIntegrationFGSchema.safeParse(feedRow).success).toBe(true);
    expect(ResponseIntegrationFGSchema.safeParse({ ...feedRow, slug: "gor-30" }).success).toBe(false);
    for (const status of ITEM_STATUS) expect(ResponseIntegrationFGSchema.safeParse({ ...feedRow, status }).success).toBe(true);
    for (const status of ["PENDING", "FAVOURITE"]) expect(ResponseIntegrationFGSchema.safeParse({ ...feedRow, status }).success).toBe(false);
    expect(ResponseIntegrationFGSchema.safeParse({ ...feedRow, code: "S".repeat(100) }).success).toBe(true);
    expect(ResponseIntegrationFGSchema.safeParse({ ...feedRow, code: "S".repeat(101) }).success).toBe(false);
    expect(ResponseIntegrationFGSchema.safeParse({ ...feedRow, code: "" }).success).toBe(false);
  });
});

describe("ResponseIntegrationFGPageSchema", () => {
  const page = (overrides: Record<string, unknown> = {}) => ({ items: [row()], total: 1, page: 1, take: 25, ...overrides });

  test("accepts a page of public rows", () => {
    const parsed: ResponseIntegrationFGPageDTO = ResponseIntegrationFGPageSchema.parse(page());
    expect(parsed.items).toHaveLength(1);
    const first: unknown = parsed.items[0];
    expect(first).toEqual(row());
  });

  test("accepts nullable size, unit, and category as the current ERP row allows", () => {
    const parsed = ResponseIntegrationFGPageSchema.parse(page({ items: [row({ size: null, unit: null, category: null })] }));
    expect(parsed.items[0]).toMatchObject({ size: null, unit: null, category: null });
  });

  test("accepts an empty out-of-range page that keeps the total", () => {
    expect(ResponseIntegrationFGPageSchema.safeParse(page({ items: [], total: 120, page: 9 })).success).toBe(true);
    expect(ResponseIntegrationFGPageSchema.safeParse(page({ items: [], total: 0 })).success).toBe(true);
  });

  test("requires deleted_at to be null", () => {
    expect(ResponseIntegrationFGPageSchema.safeParse(page({ items: [row({ deleted_at: "2026-01-01T00:00:00.000Z" })] })).success).toBe(false);
    expect(ResponseIntegrationFGPageSchema.safeParse(page({ items: [row({ deleted_at: new Date() })] })).success).toBe(false);
    const { deleted_at: _omitted, ...withoutDeletedAt } = row();
    expect(ResponseIntegrationFGPageSchema.safeParse(page({ items: [withoutDeletedAt] })).success).toBe(false);
  });

  test("requires every row field and rejects extra row fields", () => {
    for (const key of Object.keys(row())) {
      const { [key]: _removed, ...partial } = row();
      expect(ResponseIntegrationFGPageSchema.safeParse(page({ items: [partial] })).success).toBe(false);
    }
    for (const extra of ["slug", "description", "created_at", "updated_at", "id", "forecast_param"]) {
      expect(ResponseIntegrationFGPageSchema.safeParse(page({ items: [row({ [extra]: "x" })] })).success).toBe(false);
    }
  });

  test("rejects wrong field types", () => {
    for (const bad of [
      { size: "100" }, { is_others: "false" }, { status: "UNKNOWN" }, { gender: "OTHER" }, { unit: 1 }, { status: "PENDING" }, { status: "FAVOURITE" },
    ]) {
      expect(ResponseIntegrationFGPageSchema.safeParse(page({ items: [row(bad)] })).success).toBe(false);
    }
  });

  test("accepts every real status and gender in a row", () => {
    for (const status of ITEM_STATUS) {
      expect(ResponseIntegrationFGPageSchema.safeParse(page({ items: [row({ status })] })).success).toBe(true);
    }
    for (const gender of GENDER) {
      expect(ResponseIntegrationFGPageSchema.safeParse(page({ items: [row({ gender })] })).success).toBe(true);
    }
  });

  test("bounds items, total, page, and take", () => {
    const items = (count: number) => Array.from({ length: count }, (_, index) => row({ code: `FG${index}` }));
    expect(ResponseIntegrationFGPageSchema.safeParse(page({ items: items(500), total: 500, take: 500 })).success).toBe(true);
    expect(ResponseIntegrationFGPageSchema.safeParse(page({ items: items(501), total: 501, take: 500 })).success).toBe(false);
    expect(ResponseIntegrationFGPageSchema.safeParse(page({ take: 501 })).success).toBe(false);
    expect(ResponseIntegrationFGPageSchema.safeParse(page({ take: 0 })).success).toBe(false);
    expect(ResponseIntegrationFGPageSchema.safeParse(page({ page: 0 })).success).toBe(false);
    expect(ResponseIntegrationFGPageSchema.safeParse(page({ page: MAX_INT + 1, items: [], total: 0 })).success).toBe(false);
    expect(ResponseIntegrationFGPageSchema.safeParse(page({ total: -1 })).success).toBe(false);
    expect(ResponseIntegrationFGPageSchema.safeParse(page({ total: 1.5 })).success).toBe(false);
    expect(ResponseIntegrationFGPageSchema.safeParse(page({ total: MAX_INT + 1 })).success).toBe(false);
  });

  test("rejects more items than take or total", () => {
    expect(ResponseIntegrationFGPageSchema.safeParse(page({ items: [row(), row({ code: "FG002" })], total: 2, take: 1 })).success).toBe(false);
    expect(ResponseIntegrationFGPageSchema.safeParse(page({ items: [row(), row({ code: "FG002" })], total: 1, take: 25 })).success).toBe(false);
  });

  test("rejects extra keys such as next_cursor and server_time", () => {
    expect(ResponseIntegrationFGPageSchema.safeParse(page({ next_cursor: null })).success).toBe(false);
    expect(ResponseIntegrationFGPageSchema.safeParse(page({ server_time: new Date().toISOString() })).success).toBe(false);
  });
});

describe("ResponseIntegrationFGFilterOptionsSchema", () => {
  const options = (overrides: Record<string, unknown> = {}) => ({
    categories: [{ slug: "edp", name: "Eau de Parfum" }], sizes: [30, 100], ...overrides,
  });

  test("accepts categories and numeric sizes", () => {
    const parsed: ResponseIntegrationFGFilterOptionsDTO = ResponseIntegrationFGFilterOptionsSchema.parse(options());
    expect(parsed).toEqual(options());
  });

  test("accepts empty arrays", () => {
    expect(ResponseIntegrationFGFilterOptionsSchema.safeParse({ categories: [], sizes: [] }).success).toBe(true);
  });

  test("bounds each array independently at 500", () => {
    const categories = (count: number) => Array.from({ length: count }, (_, index) => ({ slug: `c-${index}`, name: `C ${index}` }));
    const sizes = (count: number) => Array.from({ length: count }, (_, index) => index + 1);
    expect(ResponseIntegrationFGFilterOptionsSchema.safeParse({ categories: categories(500), sizes: sizes(0) }).success).toBe(true);
    expect(ResponseIntegrationFGFilterOptionsSchema.safeParse({ categories: categories(0), sizes: sizes(500) }).success).toBe(true);
    expect(ResponseIntegrationFGFilterOptionsSchema.safeParse({ categories: categories(500), sizes: sizes(500) }).success).toBe(true);
    expect(ResponseIntegrationFGFilterOptionsSchema.safeParse({ categories: categories(501), sizes: sizes(1) }).success).toBe(false);
    expect(ResponseIntegrationFGFilterOptionsSchema.safeParse({ categories: categories(1), sizes: sizes(501) }).success).toBe(false);
  });

  test("bounds category fields to the 100-character database columns", () => {
    const category = (slug: string, name: string) => ({ categories: [{ slug, name }], sizes: [] });
    expect(ResponseIntegrationFGFilterOptionsSchema.safeParse(category("a".repeat(100), "b".repeat(100))).success).toBe(true);
    expect(ResponseIntegrationFGFilterOptionsSchema.safeParse(category("a".repeat(101), "b")).success).toBe(false);
    expect(ResponseIntegrationFGFilterOptionsSchema.safeParse(category("a", "b".repeat(101))).success).toBe(false);
    expect(ResponseIntegrationFGFilterOptionsSchema.safeParse(category("", "b")).success).toBe(false);
    expect(ResponseIntegrationFGFilterOptionsSchema.safeParse(category("a", "")).success).toBe(false);
  });

  test("bounds sizes to positive integers up to 2147483647", () => {
    for (const size of [1, MAX_INT]) {
      expect(ResponseIntegrationFGFilterOptionsSchema.safeParse(options({ sizes: [size] })).success).toBe(true);
    }
    for (const size of [0, -1, 1.5, MAX_INT + 1, "100", null]) {
      expect(ResponseIntegrationFGFilterOptionsSchema.safeParse(options({ sizes: [size] })).success).toBe(false);
    }
  });

  test("rejects missing fields and extra keys", () => {
    expect(ResponseIntegrationFGFilterOptionsSchema.safeParse({ categories: [] }).success).toBe(false);
    expect(ResponseIntegrationFGFilterOptionsSchema.safeParse({ sizes: [] }).success).toBe(false);
    expect(ResponseIntegrationFGFilterOptionsSchema.safeParse(options({ units: [] })).success).toBe(false);
    expect(ResponseIntegrationFGFilterOptionsSchema.safeParse(options({ categories: [{ slug: "a", name: "b", id: 1 }] })).success).toBe(false);
  });
});

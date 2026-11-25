import { describe, expect, test } from "bun:test";
import { LIST_WINDOW_MESSAGE } from "../../lib/boundary.js";
import { OUTLET_TYPE, WAREHOUSE_TYPE, WarehouseStockRole } from "../../enums.js";
import {
  INTEGRATION_WAREHOUSE_STOCK_ROLE,
  ParamIntegrationWarehouseSchema,
  QueryIntegrationWarehousePageSchema,
  ResponseIntegrationWarehouseDetailSchema,
  ResponseIntegrationWarehousePageRowSchema,
  ResponseIntegrationWarehousePageSchema,
  type ParamIntegrationWarehouseDTO,
  type QueryIntegrationWarehousePageDTO,
  type ResponseIntegrationWarehouseDetailDTO,
  type ResponseIntegrationWarehousePageDTO,
  type ResponseIntegrationWarehousePageRowDTO,
} from "./warehouse.schema.js";

const MAX_INT = 2147483647;
const STAMP = "2026-01-01T00:00:00.000Z";

const row = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  slug: "gudang-utama", name: "Gudang Utama", type: ["FINISH_GOODS"], address: "Jl. Mawar 1",
  latitude: -6.2, longitude: 106.8, updated_at: STAMP,
  ...overrides,
});

const outlet = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  slug: "outlet-a", code: "OUT001", name: "Outlet A", type: OUTLET_TYPE[0], priority: 1,
  ...overrides,
});

const detail = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  slug: "gudang-utama", name: "Gudang Utama", type: ["FINISH_GOODS", "RAW_MATERIAL"], stock_role: WarehouseStockRole[0],
  address: null, latitude: null, longitude: null, created_at: STAMP, updated_at: STAMP, outlets: [outlet()],
  ...overrides,
});

describe("QueryIntegrationWarehousePageSchema", () => {
  test("applies defaults for an empty query", () => {
    const parsed = QueryIntegrationWarehousePageSchema.parse({});
    expect(parsed.page).toBe(1);
    expect(parsed.take).toBe(25);
    expect(parsed.search).toBeUndefined();
    expect(parsed.type).toBeUndefined();
    expect(parsed.sortBy).toBe("updated_at");
    expect(parsed.sortOrder).toBe("desc");
  });

  test("accepts string query values from the URL", () => {
    const parsed = QueryIntegrationWarehousePageSchema.parse({
      page: "3", take: "50", search: "  utama ", type: "RAW_MATERIAL", sortBy: "name", sortOrder: "asc",
    });
    expect(parsed).toMatchObject({ page: 3, take: 50, search: "utama", type: "RAW_MATERIAL", sortBy: "name", sortOrder: "asc" });
  });

  test("accepts the exact take limits and rejects values outside them", () => {
    expect(QueryIntegrationWarehousePageSchema.parse({ take: "1" }).take).toBe(1);
    expect(QueryIntegrationWarehousePageSchema.parse({ take: "500" }).take).toBe(500);
    for (const take of ["0", "501", "-1", "2.5", "abc", "", "Infinity"]) {
      expect(QueryIntegrationWarehousePageSchema.safeParse({ take }).success).toBe(false);
    }
  });

  test("rejects page below one and non-integer page", () => {
    expect(QueryIntegrationWarehousePageSchema.parse({ page: "1" }).page).toBe(1);
    for (const page of ["0", "-1", "1.5", "abc", ""]) {
      expect(QueryIntegrationWarehousePageSchema.safeParse({ page }).success).toBe(false);
    }
  });

  test("accepts a list window up to 10000 and rejects one above it (AB3)", () => {
    expect(QueryIntegrationWarehousePageSchema.safeParse({ page: "10000", take: "1" }).success).toBe(true);
    for (const query of [{ page: "10001", take: "1" }, { page: "21", take: "500" }, { page: "401" }]) {
      const result = QueryIntegrationWarehousePageSchema.safeParse(query);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0]?.path).toEqual(["page"]);
        expect(result.error.issues[0]?.message).toBe(LIST_WINDOW_MESSAGE);
      }
    }
    // take 500: the last page inside the window is 20. The default take 25 counts too: page 400 passes.
    expect(QueryIntegrationWarehousePageSchema.safeParse({ page: "20", take: "500" }).success).toBe(true);
    expect(QueryIntegrationWarehousePageSchema.safeParse({ page: "400" }).success).toBe(true);
  });

  test("rejects an exponent, an unsafe integer, and a 400-digit page on page (AB2)", () => {
    for (const page of ["1e9", "9007199254740993", "9".repeat(400)]) {
      const result = QueryIntegrationWarehousePageSchema.safeParse({ page, take: "1" });
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.issues.some((issue) => issue.path[0] === "page")).toBe(true);
    }
  });

  test("omits a blank search and trims the rest", () => {
    expect(QueryIntegrationWarehousePageSchema.parse({ search: "" }).search).toBeUndefined();
    expect(QueryIntegrationWarehousePageSchema.parse({ search: "   " }).search).toBeUndefined();
    expect(QueryIntegrationWarehousePageSchema.parse({ search: "  abc  " }).search).toBe("abc");
  });

  test("limits search to 100 characters after trim", () => {
    expect(QueryIntegrationWarehousePageSchema.parse({ search: "a".repeat(100) }).search).toBe("a".repeat(100));
    expect(QueryIntegrationWarehousePageSchema.parse({ search: ` ${"a".repeat(100)} ` }).search).toBe("a".repeat(100));
    expect(QueryIntegrationWarehousePageSchema.safeParse({ search: "a".repeat(101) }).success).toBe(false);
  });

  test("accepts every warehouse type and rejects an unknown one", () => {
    for (const type of WAREHOUSE_TYPE) expect(QueryIntegrationWarehousePageSchema.parse({ type }).type).toBe(type);
    expect(QueryIntegrationWarehousePageSchema.safeParse({ type: "finish_goods" }).success).toBe(false);
    expect(QueryIntegrationWarehousePageSchema.safeParse({ type: "OTHER" }).success).toBe(false);
  });

  test("accepts the three sort keys and both orders, and rejects others", () => {
    for (const sortBy of ["name", "created_at", "updated_at"] as const) {
      expect(QueryIntegrationWarehousePageSchema.parse({ sortBy }).sortBy).toBe(sortBy);
    }
    for (const sortOrder of ["asc", "desc"] as const) {
      expect(QueryIntegrationWarehousePageSchema.parse({ sortOrder }).sortOrder).toBe(sortOrder);
    }
    for (const bad of [{ sortBy: "slug" }, { sortBy: "id" }, { sortBy: "NAME" }, { sortOrder: "ASC" }, { sortOrder: "up" }]) {
      expect(QueryIntegrationWarehousePageSchema.safeParse(bad).success).toBe(false);
    }
  });

  test("rejects trash, stock_role, cursor, and every other extra key", () => {
    for (const extra of [
      { trash: "true" }, { trash: "false" }, { stock_role: "QC_INCOMING" }, { cursor: "abc" },
      { updated_since: STAMP }, { category_slug: "x" }, { unknown: "x" },
    ]) {
      const result = QueryIntegrationWarehousePageSchema.safeParse(extra);
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.issues[0]?.code).toBe("unrecognized_keys");
    }
  });

  test("reports an unknown key in Indonesian", () => {
    const result = QueryIntegrationWarehousePageSchema.safeParse({ trash: "true" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe("Parameter tidak dikenal");
  });

  test("exposes a DTO type with the parsed shape", () => {
    const dto: QueryIntegrationWarehousePageDTO = QueryIntegrationWarehousePageSchema.parse({ page: "2" });
    expect(dto.page).toBe(2);
  });
});

describe("ParamIntegrationWarehouseSchema", () => {
  test("accepts a slug of lowercase letters, digits, and hyphens", () => {
    const dto: ParamIntegrationWarehouseDTO = ParamIntegrationWarehouseSchema.parse({ slug: "gudang-utama-2" });
    expect(dto.slug).toBe("gudang-utama-2");
    expect(ParamIntegrationWarehouseSchema.safeParse({ slug: "a" }).success).toBe(true);
    expect(ParamIntegrationWarehouseSchema.safeParse({ slug: "a".repeat(255) }).success).toBe(true);
  });

  test("rejects an empty, long, or malformed slug", () => {
    for (const slug of ["", "a".repeat(256), "Gudang", "gudang utama", "gudang_utama", "gudang/utama", "gudang%2Futama", "..", "gudang\n"]) {
      expect(ParamIntegrationWarehouseSchema.safeParse({ slug }).success).toBe(false);
    }
    expect(ParamIntegrationWarehouseSchema.safeParse({}).success).toBe(false);
  });
});

describe("ResponseIntegrationWarehousePageRowSchema", () => {
  test("accepts a public row and keeps the exact keys", () => {
    const parsed: ResponseIntegrationWarehousePageRowDTO = ResponseIntegrationWarehousePageRowSchema.parse(row());
    expect(Object.keys(parsed).sort()).toEqual(["address", "latitude", "longitude", "name", "slug", "type", "updated_at"]);
  });

  test("accepts a null address, latitude, and longitude, and several types", () => {
    const parsed = ResponseIntegrationWarehousePageRowSchema.parse(
      row({ address: null, latitude: null, longitude: null, type: [...WAREHOUSE_TYPE] }),
    );
    expect(parsed).toMatchObject({ address: null, latitude: null, longitude: null });
  });

  test("requires at least one type and rejects an unknown type", () => {
    expect(ResponseIntegrationWarehousePageRowSchema.safeParse(row({ type: [] })).success).toBe(false);
    expect(ResponseIntegrationWarehousePageRowSchema.safeParse(row({ type: ["OTHER"] })).success).toBe(false);
    expect(ResponseIntegrationWarehousePageRowSchema.safeParse(row({ type: "FINISH_GOODS" })).success).toBe(false);
  });

  test("requires every field and rejects id, updated_by, deleted_at, stock_role, and created_at", () => {
    for (const key of Object.keys(row())) {
      const { [key]: _removed, ...partial } = row();
      expect(ResponseIntegrationWarehousePageRowSchema.safeParse(partial).success).toBe(false);
    }
    for (const extra of [
      { id: "1" }, { updated_by: "x" }, { deleted_at: null }, { stock_role: "QC_INCOMING" }, { created_at: STAMP },
    ]) {
      expect(ResponseIntegrationWarehousePageRowSchema.safeParse(row(extra)).success).toBe(false);
    }
  });

  test("rejects a non-numeric latitude and an invalid date", () => {
    expect(ResponseIntegrationWarehousePageRowSchema.safeParse(row({ latitude: "1" })).success).toBe(false);
    expect(ResponseIntegrationWarehousePageRowSchema.safeParse(row({ longitude: "1" })).success).toBe(false);
    expect(ResponseIntegrationWarehousePageRowSchema.safeParse(row({ updated_at: "not-a-date" })).success).toBe(false);
  });
});

describe("ResponseIntegrationWarehousePageSchema", () => {
  const page = (overrides: Record<string, unknown> = {}) => ({ items: [row()], total: 1, page: 1, take: 25, ...overrides });

  test("accepts a page of public rows", () => {
    const parsed: ResponseIntegrationWarehousePageDTO = ResponseIntegrationWarehousePageSchema.parse(page());
    expect(parsed.items).toHaveLength(1);
    expect(parsed).toMatchObject({ total: 1, page: 1, take: 25 });
  });

  test("accepts an empty out-of-range page that keeps the total", () => {
    expect(ResponseIntegrationWarehousePageSchema.safeParse(page({ items: [], total: 120, page: 9 })).success).toBe(true);
    expect(ResponseIntegrationWarehousePageSchema.safeParse(page({ items: [], total: 0 })).success).toBe(true);
  });

  test("rejects more items than take or than total", () => {
    expect(ResponseIntegrationWarehousePageSchema.safeParse(page({ items: [row(), row()], total: 2, take: 1 })).success).toBe(false);
    expect(ResponseIntegrationWarehousePageSchema.safeParse(page({ items: [row(), row()], total: 1, take: 25 })).success).toBe(false);
  });

  test("rejects out-of-range numbers and extra keys", () => {
    for (const bad of [
      { total: -1 }, { total: 1.5 }, { total: MAX_INT + 1 }, { page: 0 }, { page: MAX_INT + 1 },
      { take: 0 }, { take: 501 }, { cursor: "x" }, { query: {} },
    ]) {
      expect(ResponseIntegrationWarehousePageSchema.safeParse(page(bad)).success).toBe(false);
    }
  });

  test("limits items to 500", () => {
    const items = Array.from({ length: 501 }, () => row());
    expect(ResponseIntegrationWarehousePageSchema.safeParse(page({ items, total: 501, take: 500 })).success).toBe(false);
    const ok = Array.from({ length: 500 }, () => row());
    expect(ResponseIntegrationWarehousePageSchema.safeParse(page({ items: ok, total: 500, take: 500 })).success).toBe(true);
  });
});

describe("ResponseIntegrationWarehouseDetailSchema", () => {
  test("accepts a detail with outlets and keeps the exact keys", () => {
    const parsed: ResponseIntegrationWarehouseDetailDTO = ResponseIntegrationWarehouseDetailSchema.parse(detail());
    expect(Object.keys(parsed).sort()).toEqual([
      "address", "created_at", "latitude", "longitude", "name", "outlets", "slug", "stock_role", "type", "updated_at",
    ]);
    expect(Object.keys(parsed.outlets[0]!).sort()).toEqual(["code", "name", "priority", "slug", "type"]);
  });

  test("accepts a warehouse without outlets and with coordinates", () => {
    expect(ResponseIntegrationWarehouseDetailSchema.safeParse(detail({ outlets: [] })).success).toBe(true);
    expect(ResponseIntegrationWarehouseDetailSchema.safeParse(detail({ address: "Jl. A", latitude: -6.2, longitude: 106.8 })).success).toBe(true);
  });

  test("accepts every stock role and outlet type and rejects an unknown one", () => {
    for (const stock_role of INTEGRATION_WAREHOUSE_STOCK_ROLE) {
      expect(ResponseIntegrationWarehouseDetailSchema.safeParse(detail({ stock_role })).success).toBe(true);
    }
    for (const type of OUTLET_TYPE) {
      expect(ResponseIntegrationWarehouseDetailSchema.safeParse(detail({ outlets: [outlet({ type })] })).success).toBe(true);
    }
    expect(ResponseIntegrationWarehouseDetailSchema.safeParse(detail({ stock_role: "OTHER" })).success).toBe(false);
    expect(ResponseIntegrationWarehouseDetailSchema.safeParse(detail({ outlets: [outlet({ type: "OTHER" })] })).success).toBe(false);
  });

  test("requires every field and rejects id, updated_by, and deleted_at", () => {
    for (const key of Object.keys(detail())) {
      const { [key]: _removed, ...partial } = detail();
      expect(ResponseIntegrationWarehouseDetailSchema.safeParse(partial).success).toBe(false);
    }
    for (const extra of [{ id: "1" }, { updated_by: "x" }, { deleted_at: null }]) {
      expect(ResponseIntegrationWarehouseDetailSchema.safeParse(detail(extra)).success).toBe(false);
    }
  });

  test("rejects id, updated_by, deleted_at, and a missing field on an outlet", () => {
    for (const extra of [{ id: "1" }, { updated_by: "x" }, { deleted_at: null }]) {
      expect(ResponseIntegrationWarehouseDetailSchema.safeParse(detail({ outlets: [outlet(extra)] })).success).toBe(false);
    }
    for (const key of Object.keys(outlet())) {
      const { [key]: _removed, ...partial } = outlet();
      expect(ResponseIntegrationWarehouseDetailSchema.safeParse(detail({ outlets: [partial] })).success).toBe(false);
    }
  });

  test("requires an integer outlet priority", () => {
    expect(ResponseIntegrationWarehouseDetailSchema.safeParse(detail({ outlets: [outlet({ priority: 1.5 })] })).success).toBe(false);
    expect(ResponseIntegrationWarehouseDetailSchema.safeParse(detail({ outlets: [outlet({ priority: "1" })] })).success).toBe(false);
    expect(ResponseIntegrationWarehouseDetailSchema.safeParse(detail({ outlets: [outlet({ priority: 0 })] })).success).toBe(true);
  });

  test("limits outlets to 500", () => {
    expect(ResponseIntegrationWarehouseDetailSchema.safeParse(detail({ outlets: Array.from({ length: 500 }, () => outlet()) })).success).toBe(true);
    expect(ResponseIntegrationWarehouseDetailSchema.safeParse(detail({ outlets: Array.from({ length: 501 }, () => outlet()) })).success).toBe(false);
  });

  test("requires at least one type", () => {
    expect(ResponseIntegrationWarehouseDetailSchema.safeParse(detail({ type: [] })).success).toBe(false);
  });
});

describe("integration Warehouse stock role (ADR 0009)", () => {
  test("has its own two values, so the published OpenAPI enum does not change", () => {
    expect([...INTEGRATION_WAREHOUSE_STOCK_ROLE]).toEqual(["STANDARD", "QC_INCOMING"]);
    expect([...WarehouseStockRole]).toContain("IN_TRANSIT");
  });

  test("accepts STANDARD and QC_INCOMING and refuses IN_TRANSIT on the detail", () => {
    for (const role of ["STANDARD", "QC_INCOMING"]) {
      expect(ResponseIntegrationWarehouseDetailSchema.safeParse(detail({ stock_role: role })).success).toBe(true);
    }
    expect(ResponseIntegrationWarehouseDetailSchema.safeParse(detail({ stock_role: "IN_TRANSIT" })).success).toBe(false);
  });
});

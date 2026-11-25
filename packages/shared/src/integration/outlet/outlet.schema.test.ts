import { describe, expect, test } from "bun:test";
import { LIST_WINDOW_MESSAGE } from "../../lib/boundary.js";
import { OUTLET_TYPE } from "../../enums.js";
import {
  INTEGRATION_OUTLET_SUPPLIERS_MAX,
  ParamIntegrationOutletSchema,
  QueryIntegrationOutletPageSchema,
  ResponseIntegrationOutletDetailSchema,
  ResponseIntegrationOutletPageRowSchema,
  ResponseIntegrationOutletPageSchema,
  ResponseIntegrationOutletSupplierSchema,
  type ParamIntegrationOutletDTO,
  type QueryIntegrationOutletPageDTO,
  type ResponseIntegrationOutletDetailDTO,
  type ResponseIntegrationOutletPageDTO,
  type ResponseIntegrationOutletPageRowDTO,
  type ResponseIntegrationOutletSupplierDTO,
} from "./outlet.schema.js";

const MAX_INT = 2147483647;
const STAMP = "2026-01-01T00:00:00.000Z";

const supplier = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  slug: "gudang-utama", name: "Gudang Utama", priority: 1,
  ...overrides,
});

const row = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  slug: "outlet-a", code: "OUT001", name: "Outlet A", type: OUTLET_TYPE[0], phone: "021-555", updated_at: STAMP,
  suppliers: [supplier()],
  ...overrides,
});

const detail = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  slug: "outlet-a", code: "OUT001", name: "Outlet A", type: OUTLET_TYPE[0], phone: null, address: null,
  latitude: null, longitude: null, created_at: STAMP, updated_at: STAMP, suppliers: [supplier()],
  ...overrides,
});

describe("QueryIntegrationOutletPageSchema", () => {
  test("applies defaults for an empty query", () => {
    const parsed = QueryIntegrationOutletPageSchema.parse({});
    expect(parsed.page).toBe(1);
    expect(parsed.take).toBe(25);
    expect(parsed.search).toBeUndefined();
    expect(parsed.type).toBeUndefined();
    expect(parsed.sortBy).toBe("updated_at");
    expect(parsed.sortOrder).toBe("desc");
  });

  test("accepts string query values from the URL", () => {
    const parsed = QueryIntegrationOutletPageSchema.parse({
      page: "3", take: "50", search: "  kemang ", type: "POPUP", sortBy: "code", sortOrder: "asc",
    });
    expect(parsed).toMatchObject({ page: 3, take: 50, search: "kemang", type: "POPUP", sortBy: "code", sortOrder: "asc" });
  });

  test("accepts the exact take limits and rejects values outside them", () => {
    expect(QueryIntegrationOutletPageSchema.parse({ take: "1" }).take).toBe(1);
    expect(QueryIntegrationOutletPageSchema.parse({ take: "500" }).take).toBe(500);
    for (const take of ["0", "501", "-1", "2.5", "abc", "", "Infinity"]) {
      expect(QueryIntegrationOutletPageSchema.safeParse({ take }).success).toBe(false);
    }
  });

  test("rejects page below one and non-integer page", () => {
    expect(QueryIntegrationOutletPageSchema.parse({ page: "1" }).page).toBe(1);
    for (const page of ["0", "-1", "1.5", "abc", ""]) {
      expect(QueryIntegrationOutletPageSchema.safeParse({ page }).success).toBe(false);
    }
  });

  test("accepts a list window up to 10000 and rejects one above it (AB3)", () => {
    expect(QueryIntegrationOutletPageSchema.safeParse({ page: "10000", take: "1" }).success).toBe(true);
    for (const query of [{ page: "10001", take: "1" }, { page: "21", take: "500" }, { page: "401" }]) {
      const result = QueryIntegrationOutletPageSchema.safeParse(query);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0]?.path).toEqual(["page"]);
        expect(result.error.issues[0]?.message).toBe(LIST_WINDOW_MESSAGE);
      }
    }
    // take 500: the last page inside the window is 20. The default take 25 counts too: page 400 passes.
    expect(QueryIntegrationOutletPageSchema.safeParse({ page: "20", take: "500" }).success).toBe(true);
    expect(QueryIntegrationOutletPageSchema.safeParse({ page: "400" }).success).toBe(true);
  });

  test("rejects an exponent, an unsafe integer, and a 400-digit page on page (AB2)", () => {
    for (const page of ["1e9", "9007199254740993", "9".repeat(400)]) {
      const result = QueryIntegrationOutletPageSchema.safeParse({ page, take: "1" });
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.issues.some((issue) => issue.path[0] === "page")).toBe(true);
    }
  });

  test("omits a blank search and trims the rest", () => {
    expect(QueryIntegrationOutletPageSchema.parse({ search: "" }).search).toBeUndefined();
    expect(QueryIntegrationOutletPageSchema.parse({ search: "   " }).search).toBeUndefined();
    expect(QueryIntegrationOutletPageSchema.parse({ search: "  abc  " }).search).toBe("abc");
  });

  test("limits search to 100 characters after trim", () => {
    expect(QueryIntegrationOutletPageSchema.parse({ search: "a".repeat(100) }).search).toBe("a".repeat(100));
    expect(QueryIntegrationOutletPageSchema.parse({ search: ` ${"a".repeat(100)} ` }).search).toBe("a".repeat(100));
    expect(QueryIntegrationOutletPageSchema.safeParse({ search: "a".repeat(101) }).success).toBe(false);
  });

  test("accepts every outlet type and rejects an unknown one", () => {
    for (const type of OUTLET_TYPE) expect(QueryIntegrationOutletPageSchema.parse({ type }).type).toBe(type);
    expect(QueryIntegrationOutletPageSchema.safeParse({ type: "retail" }).success).toBe(false);
    expect(QueryIntegrationOutletPageSchema.safeParse({ type: "OTHER" }).success).toBe(false);
  });

  test("accepts the four sort keys and both orders, and rejects others", () => {
    for (const sortBy of ["code", "name", "type", "updated_at"] as const) {
      expect(QueryIntegrationOutletPageSchema.parse({ sortBy }).sortBy).toBe(sortBy);
    }
    for (const sortOrder of ["asc", "desc"] as const) {
      expect(QueryIntegrationOutletPageSchema.parse({ sortOrder }).sortOrder).toBe(sortOrder);
    }
    for (const bad of [
      { sortBy: "created_at" }, { sortBy: "slug" }, { sortBy: "id" }, { sortBy: "NAME" }, { sortOrder: "ASC" }, { sortOrder: "up" },
    ]) {
      expect(QueryIntegrationOutletPageSchema.safeParse(bad).success).toBe(false);
    }
  });

  test("rejects trash, updated_since, cursor, and every other extra key", () => {
    for (const extra of [
      { trash: "true" }, { trash: "false" }, { updated_since: STAMP }, { cursor: "abc" }, { stock_role: "QC_INCOMING" }, { unknown: "x" },
    ]) {
      const result = QueryIntegrationOutletPageSchema.safeParse(extra);
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.issues[0]?.code).toBe("unrecognized_keys");
    }
  });

  test("reports an unknown key in Indonesian", () => {
    const result = QueryIntegrationOutletPageSchema.safeParse({ trash: "true" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe("Parameter tidak dikenal");
  });

  test("exposes a DTO type with the parsed shape", () => {
    const dto: QueryIntegrationOutletPageDTO = QueryIntegrationOutletPageSchema.parse({ page: "2" });
    expect(dto.page).toBe(2);
  });
});

describe("ParamIntegrationOutletSchema", () => {
  test("accepts an outlet code as it is, without trimming", () => {
    const dto: ParamIntegrationOutletDTO = ParamIntegrationOutletSchema.parse({ code: "OUT-001" });
    expect(dto.code).toBe("OUT-001");
    expect(ParamIntegrationOutletSchema.safeParse({ code: "A" }).success).toBe(true);
    expect(ParamIntegrationOutletSchema.safeParse({ code: "A".repeat(50) }).success).toBe(true);
  });

  test("rejects whitespace and control characters (BR9 exact match)", () => {
    for (const code of ["A\u0000B", "A\tB", "A\nB", "A B", " OUT-001", "OUT-001 ", " OUT-001 ", "A\u007fB"]) {
      expect(ParamIntegrationOutletSchema.safeParse({ code }).success).toBe(false);
    }
  });

  test("rejects an empty, blank, or too long code and a missing or extra key", () => {
    for (const code of ["", "   ", "A".repeat(51)]) {
      expect(ParamIntegrationOutletSchema.safeParse({ code }).success).toBe(false);
    }
    expect(ParamIntegrationOutletSchema.safeParse({}).success).toBe(false);
    expect(ParamIntegrationOutletSchema.safeParse({ code: "OUT001", slug: "x" }).success).toBe(false);
  });
});

describe("ResponseIntegrationOutletSupplierSchema", () => {
  test("accepts a supplier and keeps the exact keys", () => {
    const parsed: ResponseIntegrationOutletSupplierDTO = ResponseIntegrationOutletSupplierSchema.parse(supplier());
    expect(Object.keys(parsed).sort()).toEqual(["name", "priority", "slug"]);
  });

  test("requires every field and an integer priority", () => {
    for (const key of Object.keys(supplier())) {
      const { [key]: _removed, ...partial } = supplier();
      expect(ResponseIntegrationOutletSupplierSchema.safeParse(partial).success).toBe(false);
    }
    expect(ResponseIntegrationOutletSupplierSchema.safeParse(supplier({ priority: 0 })).success).toBe(true);
    expect(ResponseIntegrationOutletSupplierSchema.safeParse(supplier({ priority: 1.5 })).success).toBe(false);
    expect(ResponseIntegrationOutletSupplierSchema.safeParse(supplier({ priority: "1" })).success).toBe(false);
  });

  test("rejects id, updated_by, deleted_at, and a warehouse type", () => {
    for (const extra of [{ id: "1" }, { updated_by: "x" }, { deleted_at: null }, { type: ["FINISH_GOODS"] }]) {
      expect(ResponseIntegrationOutletSupplierSchema.safeParse(supplier(extra)).success).toBe(false);
    }
  });
});

describe("ResponseIntegrationOutletPageRowSchema", () => {
  test("accepts a public row and keeps the exact keys", () => {
    const parsed: ResponseIntegrationOutletPageRowDTO = ResponseIntegrationOutletPageRowSchema.parse(row());
    expect(Object.keys(parsed).sort()).toEqual(["code", "name", "phone", "slug", "suppliers", "type", "updated_at"]);
  });

  test("accepts a null phone and a row without suppliers", () => {
    expect(ResponseIntegrationOutletPageRowSchema.parse(row({ phone: null })).phone).toBeNull();
    expect(ResponseIntegrationOutletPageRowSchema.safeParse(row({ suppliers: [] })).success).toBe(true);
  });

  test("accepts every outlet type and rejects an unknown one", () => {
    for (const type of OUTLET_TYPE) expect(ResponseIntegrationOutletPageRowSchema.safeParse(row({ type })).success).toBe(true);
    expect(ResponseIntegrationOutletPageRowSchema.safeParse(row({ type: "OTHER" })).success).toBe(false);
    expect(ResponseIntegrationOutletPageRowSchema.safeParse(row({ type: ["RETAIL"] })).success).toBe(false);
  });

  test("requires every field and rejects id, updated_by, deleted_at, address, and created_at", () => {
    for (const key of Object.keys(row())) {
      const { [key]: _removed, ...partial } = row();
      expect(ResponseIntegrationOutletPageRowSchema.safeParse(partial).success).toBe(false);
    }
    for (const extra of [
      { id: "1" }, { updated_by: "x" }, { deleted_at: null }, { address: "Jl. A" }, { created_at: STAMP },
    ]) {
      expect(ResponseIntegrationOutletPageRowSchema.safeParse(row(extra)).success).toBe(false);
    }
  });

  test("rejects an invalid date and a non-text phone", () => {
    expect(ResponseIntegrationOutletPageRowSchema.safeParse(row({ updated_at: "not-a-date" })).success).toBe(false);
    expect(ResponseIntegrationOutletPageRowSchema.safeParse(row({ phone: 123 })).success).toBe(false);
  });

  test("rejects id, updated_by, and a missing field on a supplier", () => {
    for (const extra of [{ id: "1" }, { updated_by: "x" }, { deleted_at: null }]) {
      expect(ResponseIntegrationOutletPageRowSchema.safeParse(row({ suppliers: [supplier(extra)] })).success).toBe(false);
    }
    for (const key of Object.keys(supplier())) {
      const { [key]: _removed, ...partial } = supplier();
      expect(ResponseIntegrationOutletPageRowSchema.safeParse(row({ suppliers: [partial] })).success).toBe(false);
    }
  });

  test("limits suppliers to 100", () => {
    expect(INTEGRATION_OUTLET_SUPPLIERS_MAX).toBe(100);
    const ok = Array.from({ length: 100 }, () => supplier());
    expect(ResponseIntegrationOutletPageRowSchema.safeParse(row({ suppliers: ok })).success).toBe(true);
    const over = Array.from({ length: 101 }, () => supplier());
    expect(ResponseIntegrationOutletPageRowSchema.safeParse(row({ suppliers: over })).success).toBe(false);
  });
});

describe("ResponseIntegrationOutletPageSchema", () => {
  const page = (overrides: Record<string, unknown> = {}) => ({ items: [row()], total: 1, page: 1, take: 25, ...overrides });

  test("accepts a page of public rows", () => {
    const parsed: ResponseIntegrationOutletPageDTO = ResponseIntegrationOutletPageSchema.parse(page());
    expect(parsed.items).toHaveLength(1);
    expect(parsed).toMatchObject({ total: 1, page: 1, take: 25 });
  });

  test("accepts an empty out-of-range page that keeps the total", () => {
    expect(ResponseIntegrationOutletPageSchema.safeParse(page({ items: [], total: 120, page: 9 })).success).toBe(true);
    expect(ResponseIntegrationOutletPageSchema.safeParse(page({ items: [], total: 0 })).success).toBe(true);
  });

  test("rejects more items than take or than total", () => {
    expect(ResponseIntegrationOutletPageSchema.safeParse(page({ items: [row(), row()], total: 2, take: 1 })).success).toBe(false);
    expect(ResponseIntegrationOutletPageSchema.safeParse(page({ items: [row(), row()], total: 1, take: 25 })).success).toBe(false);
  });

  test("rejects out-of-range numbers and extra keys", () => {
    for (const bad of [
      { total: -1 }, { total: 1.5 }, { total: MAX_INT + 1 }, { page: 0 }, { page: MAX_INT + 1 },
      { take: 0 }, { take: 501 }, { cursor: "x" }, { query: {} },
    ]) {
      expect(ResponseIntegrationOutletPageSchema.safeParse(page(bad)).success).toBe(false);
    }
  });

  test("limits items to 500", () => {
    const items = Array.from({ length: 501 }, () => row());
    expect(ResponseIntegrationOutletPageSchema.safeParse(page({ items, total: 501, take: 500 })).success).toBe(false);
    const ok = Array.from({ length: 500 }, () => row());
    expect(ResponseIntegrationOutletPageSchema.safeParse(page({ items: ok, total: 500, take: 500 })).success).toBe(true);
  });
});

describe("ResponseIntegrationOutletDetailSchema", () => {
  test("accepts a detail with suppliers and keeps the exact keys", () => {
    const parsed: ResponseIntegrationOutletDetailDTO = ResponseIntegrationOutletDetailSchema.parse(detail());
    expect(Object.keys(parsed).sort()).toEqual([
      "address", "code", "created_at", "latitude", "longitude", "name", "phone", "slug", "suppliers", "type", "updated_at",
    ]);
    expect(Object.keys(parsed.suppliers[0]!).sort()).toEqual(["name", "priority", "slug"]);
  });

  test("accepts an outlet without suppliers and with phone, address, and coordinates", () => {
    expect(ResponseIntegrationOutletDetailSchema.safeParse(detail({ suppliers: [] })).success).toBe(true);
    expect(ResponseIntegrationOutletDetailSchema.safeParse(
      detail({ phone: "021-555", address: "Jl. A", latitude: -6.2, longitude: 106.8 }),
    ).success).toBe(true);
  });

  test("accepts every outlet type and rejects an unknown one", () => {
    for (const type of OUTLET_TYPE) expect(ResponseIntegrationOutletDetailSchema.safeParse(detail({ type })).success).toBe(true);
    expect(ResponseIntegrationOutletDetailSchema.safeParse(detail({ type: "OTHER" })).success).toBe(false);
  });

  test("requires every field and rejects id, updated_by, and deleted_at", () => {
    for (const key of Object.keys(detail())) {
      const { [key]: _removed, ...partial } = detail();
      expect(ResponseIntegrationOutletDetailSchema.safeParse(partial).success).toBe(false);
    }
    for (const extra of [{ id: "1" }, { updated_by: "x" }, { deleted_at: null }]) {
      expect(ResponseIntegrationOutletDetailSchema.safeParse(detail(extra)).success).toBe(false);
    }
  });

  test("rejects a non-numeric latitude or longitude and an invalid date", () => {
    expect(ResponseIntegrationOutletDetailSchema.safeParse(detail({ latitude: "1" })).success).toBe(false);
    expect(ResponseIntegrationOutletDetailSchema.safeParse(detail({ longitude: "1" })).success).toBe(false);
    expect(ResponseIntegrationOutletDetailSchema.safeParse(detail({ created_at: "not-a-date" })).success).toBe(false);
    expect(ResponseIntegrationOutletDetailSchema.safeParse(detail({ updated_at: "not-a-date" })).success).toBe(false);
  });

  test("rejects id, updated_by, deleted_at, and a missing field on a supplier", () => {
    for (const extra of [{ id: "1" }, { updated_by: "x" }, { deleted_at: null }]) {
      expect(ResponseIntegrationOutletDetailSchema.safeParse(detail({ suppliers: [supplier(extra)] })).success).toBe(false);
    }
    for (const key of Object.keys(supplier())) {
      const { [key]: _removed, ...partial } = supplier();
      expect(ResponseIntegrationOutletDetailSchema.safeParse(detail({ suppliers: [partial] })).success).toBe(false);
    }
  });

  test("limits suppliers to 100", () => {
    expect(ResponseIntegrationOutletDetailSchema.safeParse(detail({ suppliers: Array.from({ length: 100 }, () => supplier()) })).success).toBe(true);
    expect(ResponseIntegrationOutletDetailSchema.safeParse(detail({ suppliers: Array.from({ length: 101 }, () => supplier()) })).success).toBe(false);
  });
});

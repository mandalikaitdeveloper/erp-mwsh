import { describe, expect, test } from "bun:test";
import {
  applyRmForecastBuffer,
  QueryRmForecastBufferSchema,
  ParamRmForecastBufferSchema,
  RequestRmForecastBufferSchema,
  RequestUpdateRmForecastBufferSchema,
  ResponseActiveRmForecastBufferSchema,
  ResponseListRmForecastBufferSchema,
  ResponseRmForecastBufferSchema,
} from "./buffer.schema.ts";

const unit = {
  id: 1,
  name: "Buffer Lebaran",
  percentage: 12.5,
  is_active: true,
  created_by: "a@b.c",
  updated_by: null,
  created_at: new Date("2026-11-03T00:00:00.000Z"),
  updated_at: "2026-11-03T00:00:00.000Z",
};

describe("buffer request create", () => {
  test("accepts a valid body and defaults is_active to false", () => {
    const parsed = RequestRmForecastBufferSchema.parse({ name: "Lebaran", percentage: 10 });
    expect(parsed.is_active).toBe(false);
  });

  test("trims the name", () => {
    expect(RequestRmForecastBufferSchema.parse({ name: "  Lebaran  ", percentage: 10 }).name).toBe("Lebaran");
  });

  test("rejects empty, blank, and too long names", () => {
    for (const name of ["", "   ", "x".repeat(101)]) {
      expect(RequestRmForecastBufferSchema.safeParse({ name, percentage: 10 }).success).toBe(false);
    }
    expect(RequestRmForecastBufferSchema.safeParse({ name: "x".repeat(100), percentage: 10 }).success).toBe(true);
  });

  test("percentage accepts 0.01 and 999.99, rejects 0, negative, 1000, 3 decimals, NaN, Infinity", () => {
    for (const percentage of [0.01, 10, 999.99]) {
      expect(RequestRmForecastBufferSchema.safeParse({ name: "a", percentage }).success).toBe(true);
    }
    for (const percentage of [0, -1, 1000, 1000.01, 1.234, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(RequestRmForecastBufferSchema.safeParse({ name: "a", percentage }).success).toBe(false);
    }
  });

  test("rejects a string percentage (no coercion)", () => {
    expect(RequestRmForecastBufferSchema.safeParse({ name: "a", percentage: "10" }).success).toBe(false);
  });

  test("rejects unknown fields (S10)", () => {
    for (const extra of [{ name_key: "a" }, { id: 1 }, { created_by: "x" }]) {
      expect(RequestRmForecastBufferSchema.safeParse({ name: "a", percentage: 1, ...extra }).success).toBe(false);
    }
  });
});

describe("buffer request update", () => {
  test("accepts each field alone", () => {
    expect(RequestUpdateRmForecastBufferSchema.safeParse({ name: "b" }).success).toBe(true);
    expect(RequestUpdateRmForecastBufferSchema.safeParse({ percentage: 5 }).success).toBe(true);
    expect(RequestUpdateRmForecastBufferSchema.safeParse({ is_active: true }).success).toBe(true);
  });

  test("rejects an empty body", () => {
    expect(RequestUpdateRmForecastBufferSchema.safeParse({}).success).toBe(false);
  });

  test("does not default is_active", () => {
    expect(RequestUpdateRmForecastBufferSchema.parse({ name: "b" })).toEqual({ name: "b" });
  });

  test("rejects unknown fields and bad values", () => {
    expect(RequestUpdateRmForecastBufferSchema.safeParse({ name: "b", name_key: "x" }).success).toBe(false);
    expect(RequestUpdateRmForecastBufferSchema.safeParse({ percentage: 0 }).success).toBe(false);
    expect(RequestUpdateRmForecastBufferSchema.safeParse({ name: " " }).success).toBe(false);
  });
});

describe("buffer param and query", () => {
  test("param id is a positive integer from a string", () => {
    expect(ParamRmForecastBufferSchema.parse({ id: "3" })).toEqual({ id: 3 });
    expect(ParamRmForecastBufferSchema.safeParse({ id: "0" }).success).toBe(false);
    expect(ParamRmForecastBufferSchema.safeParse({ id: "1.5" }).success).toBe(false);
    expect(ParamRmForecastBufferSchema.safeParse({ id: "abc" }).success).toBe(false);
  });

  test("query defaults and bounds", () => {
    expect(QueryRmForecastBufferSchema.parse({})).toEqual({ page: 1, take: 25 });
    expect(QueryRmForecastBufferSchema.parse({ page: "2", take: "100", search: " a ", is_active: "true" })).toEqual({
      page: 2,
      take: 100,
      search: "a",
      is_active: true,
    });
    expect(QueryRmForecastBufferSchema.parse({ is_active: "false" }).is_active).toBe(false);
    expect(QueryRmForecastBufferSchema.safeParse({ take: "501" }).success).toBe(false);
    expect(QueryRmForecastBufferSchema.safeParse({ page: "0" }).success).toBe(false);
    expect(QueryRmForecastBufferSchema.safeParse({ is_active: "maybe" }).success).toBe(false);
  });
});

describe("buffer responses", () => {
  test("unit parses, normalizes dates, and exposes no name_key", () => {
    const parsed = ResponseRmForecastBufferSchema.parse({ ...unit, name_key: "buffer lebaran" });
    expect(parsed.updated_at).toBeInstanceOf(Date);
    expect(Object.keys(parsed)).not.toContain("name_key");
    expect(Object.keys(parsed).sort()).toEqual(
      ["created_at", "created_by", "id", "is_active", "name", "percentage", "updated_at", "updated_by"],
    );
  });

  test("percentage is a number, not a string", () => {
    expect(ResponseRmForecastBufferSchema.safeParse({ ...unit, percentage: "12.50" }).success).toBe(false);
  });

  test("list uses the PaginatedResponse envelope", () => {
    const parsed = ResponseListRmForecastBufferSchema.parse({ items: [unit], total: 1, page: 1, take: 20, query: {} });
    expect(parsed.total).toBe(1);
    expect(parsed.items).toHaveLength(1);
    expect(ResponseListRmForecastBufferSchema.safeParse({ data: [unit], len: 1 }).success).toBe(false);
  });

  test("active is a unit or null", () => {
    expect(ResponseActiveRmForecastBufferSchema.parse(null)).toBeNull();
    expect(ResponseActiveRmForecastBufferSchema.parse(unit)?.id).toBe(1);
    expect(ResponseActiveRmForecastBufferSchema.safeParse(undefined).success).toBe(false);
  });
});

describe("applyRmForecastBuffer", () => {
  test.each([
    [1200, 1000, 10, 1300, 100],
    [0, 0, 10, 0, 0],
    [1200, 0, 10, 1200, 0],
    [1000, 1000, null, 1000, 0],
    [100, 5, 10, 101, 1],
    [1000, 1000, 999.99, 11000, 10000],
  ])("final %p base %p percentage %p -> final %p quantity %p", (final, base, percentage, expectedFinal, quantity) => {
    expect(applyRmForecastBuffer(final, base, percentage)).toEqual({ final: expectedFinal, buffer_quantity: quantity });
  });

  test("a non-finite result leaves the final unchanged", () => {
    expect(applyRmForecastBuffer(100, Number.NaN, 10)).toEqual({ final: 100, buffer_quantity: 0 });
  });
});

describe("percentage decimal message (BR10, AC16)", () => {
  test("refuses one decimal too many with the same message and accepts two decimals", () => {
    const tooLong = RequestRmForecastBufferSchema.safeParse({ name: "a", percentage: 1.234 });
    expect(tooLong.error?.issues.map((issue) => issue.message)).toContain("Persentase maksimal 2 angka desimal");
    expect(RequestRmForecastBufferSchema.safeParse({ name: "a", percentage: 1.23 }).success).toBe(true);
  });
});

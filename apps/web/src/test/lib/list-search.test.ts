import { describe, expect, test } from "vitest";
import { z } from "zod";
import { QueryQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { QueryItemStockOutletSchema } from "@erp/shared/warehouse/stock/outlet/outlet.schema";
import { parseListSearch } from "@/lib/list-search";

describe("parseListSearch", () => {
    test("keeps valid keys", () => {
        expect(parseListSearch(QueryItemStockOutletSchema, { take: "500", search: "name" })).toMatchObject({ take: 500, search: "name" });
    });

    test("defaults a bad key and keeps valid keys", () => {
        expect(parseListSearch(QueryItemStockOutletSchema, { take: "900", search: "name" })).toMatchObject({ take: 25, search: "name" });
    });

    test("drops page when the list window is exceeded", () => {
        expect(parseListSearch(QueryItemStockOutletSchema, { page: "21", take: "500" })).toMatchObject({ page: 1, take: 500 });
    });

    test("keeps incoming status when take is invalid", () => {
        expect(parseListSearch(QueryQCIncomingSchema, { status: "QUANTITY_CHECK", take: "900" })).toMatchObject({ status: "QUANTITY_CHECK", take: 25 });
    });

    test("keeps search after successive invalid take and page", () => {
        expect(parseListSearch(QueryItemStockOutletSchema, { take: "900", page: "500", search: "name" })).toMatchObject({ take: 25, page: 1, search: "name" });
    });

    test("retries when a later parse reveals another invalid key", () => {
        const schema = z.object({ take: z.number().default(25), page: z.number().default(1), sortBy: z.string().default("date") })
            .refine((value) => value.page < 100, { path: ["page"] });
        expect(parseListSearch(schema, { take: "bad", page: 500, sortBy: "name" })).toEqual({ take: 25, page: 1, sortBy: "name" });
    });

    test("falls back to empty input when an issue has no path", () => {
        const schema = z.object({ value: z.string().default("default") }).refine((value) => value.value !== "invalid");
        expect(parseListSearch(schema, { value: "invalid" })).toEqual({ value: "default" });
    });
});

const fieldSchema = z.object({
    search: z.string().optional(),
    code: z.string().optional(),
    page: z.number().int().min(1).default(1),
    mode: z.enum(["IN", "OUT"]).default("IN"),
    take: z.number().max(100).optional(),
});

describe("parseListSearch field by field", () => {
    test("keeps every valid key", () => {
        expect(parseListSearch(fieldSchema, { search: "GOR", code: "A1", page: 2, mode: "OUT", take: 50 })).toStrictEqual({
            search: "GOR",
            code: "A1",
            page: 2,
            mode: "OUT",
            take: 50,
        });
    });

    test("reads a number in a listed text key as text", () => {
        expect(parseListSearch(fieldSchema, { search: 30, code: 123 }, { textKeys: ["search", "code"] })).toMatchObject({
            search: "30",
            code: "123",
        });
    });

    test("keeps a number in a key that is not listed as text", () => {
        expect(parseListSearch(fieldSchema, { page: 7 }, { textKeys: ["search"] })).toMatchObject({ page: 7 });
    });

    test("drops a number in a key that is not listed as text, because the schema refuses it", () => {
        expect(parseListSearch(fieldSchema, { search: 30 }).search).toBeUndefined();
    });

    test("falls back to the default of an invalid field and keeps its valid siblings", () => {
        expect(parseListSearch(fieldSchema, { search: "GOR", page: "abc", mode: "BAD", take: 500 })).toStrictEqual({
            search: "GOR",
            page: 1,
            mode: "IN",
        });
    });

    test("drops a key the schema does not know", () => {
        expect(parseListSearch(fieldSchema, { foo: "bar", search: "GOR" })).toStrictEqual({ search: "GOR", page: 1, mode: "IN" });
    });

    test("does not let an undefined value overwrite a default", () => {
        const optionalMode = z.object({ mode: z.enum(["IN", "OUT"]).optional() });

        expect(parseListSearch(optionalMode, { mode: undefined }, { defaults: { mode: "IN" } })).toStrictEqual({ mode: "IN" });
    });

    test("uses the schema defaults when every field is invalid", () => {
        expect(parseListSearch(fieldSchema, { page: "x", mode: "BAD" })).toStrictEqual({ page: 1, mode: "IN" });
    });

    test("applies the defaults option to a missing or an invalid field", () => {
        const period = z.object({ year: z.number().int(), month: z.number().int().min(1).max(12) });
        const defaults = { year: 2026, month: 10 };

        expect(parseListSearch(period, { year: "x" }, { defaults })).toStrictEqual({ year: 2026, month: 10 });
        expect(parseListSearch(period, { month: 3 }, { defaults })).toStrictEqual({ year: 2026, month: 3 });
    });

    test("never throws when the defaults do not parse: it returns the default keys and undefined for the rest", () => {
        const required = z.object({ code: z.string(), page: z.number().int().default(1) });

        expect(parseListSearch(required, {})).toStrictEqual({ code: undefined, page: undefined });
        expect(parseListSearch(required, { page: "x" })).toStrictEqual({ code: undefined, page: undefined });
        expect(parseListSearch(required, { code: 5 }, { defaults: { page: 2 } })).toStrictEqual({ code: undefined, page: 2 });
    });

    test("keeps a valid key when a schema requires another key that the URL lacks", () => {
        const required = z.object({ issue: z.string(), page: z.number().int().default(1) });

        expect(parseListSearch(required, { page: 3, issue: "KEY" })).toStrictEqual({ issue: "KEY", page: 3 });
        expect(() => parseListSearch(required, { page: 3 })).not.toThrow();
    });
});

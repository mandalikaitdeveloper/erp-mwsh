import { describe, expect, it } from "vitest";
import { z } from "zod";
import { parseSearchFieldByField } from "@/lib/search-params";

const schema = z.object({
    search: z.string().optional(),
    code: z.string().optional(),
    page: z.number().int().min(1).default(1),
    mode: z.enum(["IN", "OUT"]).default("IN"),
    take: z.number().max(100).optional(),
});

describe("parseSearchFieldByField", () => {
    it("keeps every valid key", () => {
        expect(parseSearchFieldByField(schema, { search: "GOR", code: "A1", page: 2, mode: "OUT", take: 50 })).toStrictEqual({
            search: "GOR",
            code: "A1",
            page: 2,
            mode: "OUT",
            take: 50,
        });
    });

    it("reads a number in a listed text key as text", () => {
        expect(parseSearchFieldByField(schema, { search: 30, code: 123 }, { textKeys: ["search", "code"] })).toMatchObject({
            search: "30",
            code: "123",
        });
    });

    it("keeps a number in a key that is not listed as text", () => {
        expect(parseSearchFieldByField(schema, { page: 7 }, { textKeys: ["search"] })).toMatchObject({ page: 7 });
    });

    it("drops a number in a key that is not listed as text, because the schema refuses it", () => {
        expect(parseSearchFieldByField(schema, { search: 30 }).search).toBeUndefined();
    });

    it("falls back to the default of an invalid field and keeps its valid siblings", () => {
        expect(parseSearchFieldByField(schema, { search: "GOR", page: "abc", mode: "BAD", take: 500 })).toStrictEqual({
            search: "GOR",
            page: 1,
            mode: "IN",
        });
    });

    it("drops a key the schema does not know", () => {
        expect(parseSearchFieldByField(schema, { foo: "bar", search: "GOR" })).toStrictEqual({ search: "GOR", page: 1, mode: "IN" });
    });

    it("does not let an undefined value overwrite a default", () => {
        const optionalMode = z.object({ mode: z.enum(["IN", "OUT"]).optional() });

        expect(parseSearchFieldByField(optionalMode, { mode: undefined }, { defaults: { mode: "IN" } })).toStrictEqual({ mode: "IN" });
    });

    it("uses the schema defaults when every field is invalid", () => {
        expect(parseSearchFieldByField(schema, { page: "x", mode: "BAD" })).toStrictEqual({ page: 1, mode: "IN" });
    });

    it("applies the defaults option to a missing or an invalid field", () => {
        const period = z.object({ year: z.number().int(), month: z.number().int().min(1).max(12) });
        const defaults = { year: 2026, month: 10 };

        expect(parseSearchFieldByField(period, { year: "x" }, { defaults })).toStrictEqual({ year: 2026, month: 10 });
        expect(parseSearchFieldByField(period, { month: 3 }, { defaults })).toStrictEqual({ year: 2026, month: 3 });
    });

    it("throws when the defaults do not parse, so the loop never runs for ever", () => {
        const required = z.object({ code: z.string() });

        expect(() => parseSearchFieldByField(required, {})).toThrow();
    });
});

// @vitest-environment jsdom
import type { SearchSchemaInput } from "@tanstack/react-router";
import { describe, expect, test } from "vitest";

import { Route } from "@/app/(application)/warehouse/$slug/index";

function validateSearch(raw: Record<string, unknown>): Record<string, unknown> {
    const validate = Route.options.validateSearch;
    if (typeof validate !== "function") throw new Error("Expected the warehouse detail validateSearch function");
    return validate(raw as Record<string, unknown> & SearchSchemaInput) as Record<string, unknown>;
}

describe("warehouse detail route search (F2, opname_page)", () => {
    test("opname_page defaults to page 1", () => {
        expect(validateSearch({}).opname_page).toBe(1);
    });

    test("opname_page keeps a positive integer from the URL", () => {
        expect(validateSearch({ opname_page: "2" }).opname_page).toBe(2);
        expect(validateSearch({ opname_page: 3 }).opname_page).toBe(3);
    });

    test("opname_page falls back to page 1 for a value that is not a positive integer", () => {
        for (const raw of ["abc", "0", "-1", "2.5", ""]) {
            expect(validateSearch({ opname_page: raw }).opname_page).toBe(1);
        }
    });
});

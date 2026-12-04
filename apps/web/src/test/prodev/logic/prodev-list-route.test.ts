import { describe, expect, test } from "vitest";
import { Route } from "@/app/(application)/prodev/index";

function validateSearch(raw: Record<string, unknown>): Record<string, unknown> {
    const validate = Route.options.validateSearch;
    if (typeof validate !== "function") throw new Error("Expected the Prodev validateSearch function");
    return validate(raw) as Record<string, unknown>;
}

describe("Prodev list route search", () => {
    test("keeps take 500", () => {
        expect(validateSearch({ take: "500" }).take).toBe(500);
    });

    test("defaults invalid take and keeps search", () => {
        expect(validateSearch({ take: "900", search: "x" })).toMatchObject({ take: 25, search: "x" });
    });
});

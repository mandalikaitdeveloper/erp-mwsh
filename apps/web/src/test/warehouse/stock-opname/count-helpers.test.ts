import { describe, expect, it } from "vitest";
import { ApiClientError } from "@/lib/api";
import type { StockOpnameCountRowDTO } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import {
    buildValidatedCountRows,
    extractUncountedMessages,
    mapCountRowServerErrors,
} from "@/features/warehouse/stock-opname/components/detail/count-helpers";

describe("count-helpers (FQ01)", () => {
    describe("extractUncountedMessages", () => {
        it("returns an empty array when error body or details are malformed", () => {
            expect(extractUncountedMessages(new ApiClientError(422, "Error", null))).toEqual([]);
            expect(extractUncountedMessages(new ApiClientError(422, "Error", "not-an-object"))).toEqual([]);
            expect(extractUncountedMessages(new ApiClientError(422, "Error", { code: "STOCK_OPNAME_UNCOUNTED" }))).toEqual([]);
            expect(extractUncountedMessages(new ApiClientError(422, "Error", { details: "not-an-array" }))).toEqual([]);
        });

        it("extracts string and object messages while skipping malformed entries", () => {
            const error = new ApiClientError(422, "Ada item belum dihitung", {
                details: [
                    "FG-001 belum dihitung",
                    { message: "RM-002 belum dihitung" },
                    null,
                    42,
                    {},
                    { message: 999 },
                ],
            });
            expect(extractUncountedMessages(error)).toEqual([
                "FG-001 belum dihitung",
                "RM-002 belum dihitung",
            ]);
        });
    });

    describe("buildValidatedCountRows", () => {
        it("separates valid FG/RM drafts from invalid rows with field error messages", () => {
            const fgValidId = "11111111-1111-4111-8111-111111111111";
            const rmValidId = "22222222-2222-4222-8222-222222222222";
            const fgDecimalId = "33333333-3333-4333-8333-333333333333";
            const rmThreeDecimalsId = "44444444-4444-4444-8444-444444444444";
            const negativeId = "55555555-5555-4555-8555-555555555555";
            const emptyId = "66666666-6666-4666-8666-666666666666";

            const result = buildValidatedCountRows({
                [fgValidId]: { raw: "15", entity_type: "FG" },
                [rmValidId]: { raw: "12,55", entity_type: "RM" },
                [fgDecimalId]: { raw: "12.5", entity_type: "FG" },
                [rmThreeDecimalsId]: { raw: "1.234", entity_type: "RM" },
                [negativeId]: { raw: "-2", entity_type: "FG" },
                [emptyId]: { raw: "   ", entity_type: "RM" },
            });

            expect(result.validRows).toEqual([
                { item_id: fgValidId, entity_type: "FG", counted_qty: 15 },
                { item_id: rmValidId, entity_type: "RM", counted_qty: 12.55 },
            ]);
            expect(Object.keys(result.errors).sort()).toEqual(
                [fgDecimalId, rmThreeDecimalsId, negativeId, emptyId].sort(),
            );
            expect(result.errors[fgDecimalId]).toBe("Jumlah FG harus bilangan bulat");
            expect(result.errors[rmThreeDecimalsId]).toBe("Maksimal 2 angka desimal");
            expect(result.errors[negativeId]).toBe("Jumlah minimal 0");
            expect(result.errors[emptyId]).toBe("Masukkan angka yang valid");
        });
    });

    describe("mapCountRowServerErrors", () => {
        const submittedRows: StockOpnameCountRowDTO[] = [
            { item_id: "11111111-1111-4111-8111-111111111111", entity_type: "FG", counted_qty: 10 },
            { item_id: "22222222-2222-4222-8222-222222222222", entity_type: "RM", counted_qty: 2.5 },
        ];

        it("returns empty map for non-422 errors or malformed details", () => {
            expect(
                mapCountRowServerErrors(
                    new ApiClientError(409, "Conflict", { details: [{ path: "items.0.counted_qty", message: "Err" }] }),
                    submittedRows,
                ),
            ).toEqual({});
            expect(mapCountRowServerErrors(new ApiClientError(422, "Bad", null), submittedRows)).toEqual({});
            expect(mapCountRowServerErrors(new ApiClientError(422, "Bad", { details: "bad" }), submittedRows)).toEqual({});
        });

        it("maps string and array item error paths to row item_id and skips malformed or out-of-range issues", () => {
            const error = new ApiClientError(422, "Validasi gagal", {
                details: [
                    { path: "items.0.counted_qty", message: "FG harus bilangan bulat" },
                    { path: ["items", 1, "counted_qty"], message: "Maksimal 2 angka desimal" },
                    { path: "items.99.counted_qty", message: "Out of range" },
                    { path: "note", message: "Unrelated field" },
                    null,
                    { path: "items.0.counted_qty" },
                    { path: "items.0.counted_qty", message: 123 },
                ],
            });

            expect(mapCountRowServerErrors(error, submittedRows)).toEqual({
                "11111111-1111-4111-8111-111111111111": "FG harus bilangan bulat",
                "22222222-2222-4222-8222-222222222222": "Maksimal 2 angka desimal",
            });
        });
    });
});

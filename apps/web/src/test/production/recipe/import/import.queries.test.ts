import { skipToken } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { ApiClientError } from "@/lib/api";
import { ResponseProductionRecipeImportStatusSchema } from "@erp/shared/production/recipe/import/import.schema";
import { productionRecipeImportQueries } from "@/features/production/recipe/import/import.queries";
import { importStatusPollInterval } from "@/lib/import-status-poll";

const IMPORT_ID = "11111111-1111-4111-8111-111111111111";

function statusOf(state: "queued" | "active" | "completed" | "failed") {
    return ResponseProductionRecipeImportStatusSchema.parse({
        import_id: IMPORT_ID,
        state,
        progress: 0,
        attempts_made: 0,
        failed_reason: null,
        result: {
            import_id: IMPORT_ID, total_fg: 1, total_rows: 1, created: 0, replaced: 0, appended: 0, skipped_fg: 0,
            rows_applied: 0, rows_skipped: 0, not_created_pair_only: 0, groups: [], orphan_errors: [],
        },
    });
}

describe("production recipe import queries", () => {
    it("nests the preview key under the production recipe root", () => {
        expect(productionRecipeImportQueries.preview(IMPORT_ID).queryKey).toEqual(["production.recipe", "import", "preview", IMPORT_ID]);
    });

    it("skips the preview query until an import id exists", () => {
        expect(productionRecipeImportQueries.preview("").queryFn).toBe(skipToken);
    });

    it("nests the status key under the production recipe root", () => {
        expect(productionRecipeImportQueries.status(IMPORT_ID).queryKey).toEqual(["production.recipe", "import", "status", IMPORT_ID]);
    });

    it("polls every second while the job is queued or active", () => {
        expect(importStatusPollInterval({ data: statusOf("queued"), error: null })).toBe(1000);
        expect(importStatusPollInterval({ data: statusOf("active"), error: null })).toBe(1000);
    });

    it("stops polling when the job completed or failed", () => {
        expect(importStatusPollInterval({ data: statusOf("completed"), error: null })).toBe(false);
        expect(importStatusPollInterval({ data: statusOf("failed"), error: null })).toBe(false);
    });

    it("stops polling on 403 and 429", () => {
        expect(importStatusPollInterval({ data: undefined, error: new ApiClientError(403, "Akses ditolak") })).toBe(false);
        expect(importStatusPollInterval({ data: undefined, error: new ApiClientError(429, "Terlalu banyak permintaan") })).toBe(false);
    });

    it("keeps polling after a 500, because the error can recover", () => {
        expect(importStatusPollInterval({ data: undefined, error: new ApiClientError(500, "Server error") })).toBe(1000);
    });
});

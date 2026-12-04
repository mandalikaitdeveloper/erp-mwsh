import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClientError, apiFetch } from "@/lib/api";
import {
    ResponseProductionRecipeImportPreviewSchema,
    ResponseProductionRecipeImportStatusSchema,
} from "@erp/shared/production/recipe/import/import.schema";
import * as importService from "@/features/production/recipe/import/import.service";

vi.mock("@/lib/api", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/api")>()),
    apiFetch: vi.fn(),
}));

const apiFetchMock = vi.mocked(apiFetch);
const IMPORT_ID = "11111111-1111-4111-8111-111111111111";
const BASE = "/production/recipe/import";

// The preview the server sends, built through the shared schema so the fake keeps the wire shape.
function previewFixture() {
    return ResponseProductionRecipeImportPreviewSchema.parse({
        import_id: IMPORT_ID,
        payload_hash: "a".repeat(64),
        total_fg: 1,
        total_rows: 1,
        valid_fg: 1,
        invalid_fg: 0,
        orphan_rows: 0,
        warning_rows: 0,
        rows: [{
            row_number: 2, fg_sku: "GOR-30", rm_sku: "FO-AAA", quantity_text: "1.5", use_size_calc_text: "FALSE",
            status: "valid", errors: [], warnings: [],
        }],
        groups: [{
            fg_sku: "GOR-30", row_numbers: [2],
            items: [{ rm_sku: "FO-AAA", quantity: 1.5, use_size_calc: false, row_number: 2 }],
            errors: [], warnings: [],
        }],
        orphan_errors: [],
    });
}

function statusFixture(state: "queued" | "active" | "completed" | "failed") {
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

const csvFile = () => new File(["FG SKU,RM SKU,QUANTITY,USE SIZE CALC\n"], "resep.csv", { type: "text/csv" });

afterEach(() => {
    vi.clearAllMocks();
});

describe("production recipe import service", () => {
    it("posts the CSV file as the multipart field file to the preview route", async () => {
        apiFetchMock.mockResolvedValueOnce(previewFixture());
        const file = csvFile();

        await importService.preview(file);

        expect(apiFetchMock.mock.calls).toEqual([[`${BASE}/preview`, { method: "POST", formData: expect.any(FormData) }]]);
        const sent = apiFetchMock.mock.calls[0]?.[1]?.formData;
        expect(sent instanceof FormData && sent.get("file")).toBe(file);
    });

    it("lets the header refusal of the server reach the caller with its text", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(400, "Header wajib 'FG SKU' tidak ditemukan", { code: "INVALID_CSV_FORMAT" }));

        await expect(importService.preview(csvFile())).rejects.toMatchObject({
            status: 400,
            message: "Header wajib 'FG SKU' tidak ditemukan",
        });
    });

    it("reads the stored preview of one import id", async () => {
        apiFetchMock.mockResolvedValueOnce(previewFixture());

        await importService.getPreview(IMPORT_ID);

        expect(apiFetchMock.mock.calls).toEqual([[`${BASE}/preview/${IMPORT_ID}`]]);
    });

    it("refuses a preview response that the shared schema does not accept", async () => {
        apiFetchMock.mockResolvedValueOnce({ import_id: "bukan-uuid" });

        await expect(importService.getPreview(IMPORT_ID)).rejects.toThrow();
    });

    it("sends the import id and the mode as JSON to execute and returns the queued job", async () => {
        apiFetchMock.mockResolvedValueOnce({ import_id: IMPORT_ID, state: "queued" });

        const job = await importService.execute(IMPORT_ID, "replace");

        expect(apiFetchMock.mock.calls).toEqual([[`${BASE}/execute`, {
            method: "POST",
            json: { import_id: IMPORT_ID, mode: "replace" },
            throwOnUnknownOutcome: true,
        }]]);
        expect(job).toEqual({ import_id: IMPORT_ID, state: "queued" });
    });

    it("reads the job state and the result of one import id", async () => {
        apiFetchMock.mockResolvedValueOnce(statusFixture("completed"));

        const status = await importService.getStatus(IMPORT_ID);

        expect(apiFetchMock.mock.calls).toEqual([[`${BASE}/status/${IMPORT_ID}`]]);
        expect(status.state).toBe("completed");
    });
});

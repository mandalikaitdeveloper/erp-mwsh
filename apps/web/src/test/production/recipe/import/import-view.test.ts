import { describe, expect, it } from "vitest";
import {
    RECIPE_IMPORT_MODE_LABEL,
    canStartRecipeImport,
    importStepOf,
    previewIssueText,
    previewStatusLabel,
} from "@/features/production/recipe/import/import-view";

describe("recipe import view helpers", () => {
    it("labels the two modes in Indonesian, with no default mode", () => {
        expect(RECIPE_IMPORT_MODE_LABEL.replace).toBe("Ganti resep yang ada");
        expect(RECIPE_IMPORT_MODE_LABEL.append).toBe("Tambahkan bahan ke resep yang ada");
    });

    it("stays on step 1 until a preview exists", () => {
        expect(importStepOf({ hasPreview: false, submitted: false, jobState: undefined })).toBe(0);
    });

    it("moves to step 2 when the preview is shown and not yet submitted", () => {
        expect(importStepOf({ hasPreview: true, submitted: false, jobState: undefined })).toBe(1);
    });

    it("shows the process step while the job is queued or active", () => {
        expect(importStepOf({ hasPreview: true, submitted: true, jobState: "queued" })).toBe(2);
        expect(importStepOf({ hasPreview: true, submitted: true, jobState: "active" })).toBe(2);
    });

    it("shows the result step when the job completed or failed", () => {
        expect(importStepOf({ hasPreview: true, submitted: true, jobState: "completed" })).toBe(3);
        expect(importStepOf({ hasPreview: true, submitted: true, jobState: "failed" })).toBe(3);
    });

    it("allows the start only with a chosen mode and at least one valid FG", () => {
        expect(canStartRecipeImport({ mode: undefined, validFg: 2 })).toBe(false);
        expect(canStartRecipeImport({ mode: "replace", validFg: 0 })).toBe(false);
        expect(canStartRecipeImport({ mode: "replace", validFg: 2 })).toBe(true);
    });

    it("names the three row statuses of the preview in Indonesian", () => {
        expect(previewStatusLabel("valid")).toBe("Valid");
        expect(previewStatusLabel("warning")).toBe("Peringatan");
        expect(previewStatusLabel("skipped")).toBe("Dilewati");
    });

    it("joins the row errors and the pair warning in the Masalah column", () => {
        const text = previewIssueText({
            errors: [{ message: "Produk FG tidak ditemukan" }],
            warnings: [{ message: "Baris pair dilewati. SKU KTB-GOR sama dengan produknya." }],
        });

        expect(text).toBe("Produk FG tidak ditemukan; Baris pair dilewati. SKU KTB-GOR sama dengan produknya.");
    });
});

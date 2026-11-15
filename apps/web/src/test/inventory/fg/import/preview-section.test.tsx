/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { PreviewSection } from "@/features/inventory/fg/import/components/sections/preview-section";
import type { FGImportPreviewRow } from "@/features/inventory/fg/import/import.schema";

afterEach(cleanup);

const row = (overrides: Partial<FGImportPreviewRow> = {}): FGImportPreviewRow => ({
    sku: "FG_001", name: "Produk Satu", gender: "UNISEX", size: 100, category: "EDP", uom: "PCS",
    distribution_percentage: 0, safety_percentage: 0, is_others: undefined, z_value: null, lead_time: null,
    slug: null, errors: [], warnings: [], ...overrides,
});

function renderPreview(rows: FGImportPreviewRow[]) {
    return render(
        <PreviewSection
            data={{ total: rows.length, valid: rows.filter((item) => item.errors.length === 0).length, invalid: rows.filter((item) => item.errors.length > 0).length, rows }}
            isLoading={false}
            mode="update"
            isPending={false}
            canExecute
            onChangeMode={vi.fn()}
            onExecute={vi.fn()}
            onBack={vi.fn()}
        />,
    );
}

describe("Import FG preview (IM1b, ui.md Wording)", () => {
    test("the identity column header is SKU, not Kode", () => {
        renderPreview([row()]);
        expect(screen.getByRole("columnheader", { name: "SKU" })).toBeTruthy();
        expect(screen.queryByRole("columnheader", { name: "Kode" })).toBeNull();
    });

    test("shows the SKU of each row, also a row with an error", () => {
        renderPreview([row(), row({ sku: "FG_BAD", name: "Salah", errors: ["SKU sudah dipakai barang lain."] })]);
        expect(screen.getByText("FG_001")).toBeTruthy();
        expect(screen.getByText("FG_BAD")).toBeTruthy();
        expect(screen.getByText("• SKU sudah dipakai barang lain.")).toBeTruthy();
    });
});

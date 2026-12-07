/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import {
    ResponseProductionRecipeImportPreviewSchema,
    ResponseProductionRecipeImportStatusSchema,
} from "@erp/shared/production/recipe/import/import.schema";
import { RecipeImportPage } from "@/features/production/recipe/import/components/recipe-import-page";

const hooks = vi.hoisted(() => ({
    preview: { mutateAsync: vi.fn(), isPending: false, error: null as unknown },
    execute: { mutateAsync: vi.fn(), isPending: false },
    status: { data: undefined as unknown, isError: false, refetch: vi.fn() },
}));

vi.mock("@/features/production/recipe/import/use.import", () => ({
    useActionRecipeImport: () => hooks,
    useRecipeImportStatus: () => hooks.status,
}));

vi.mock("@tanstack/react-router", () => ({
    Link: ({ to, children, ...rest }: { to: string; children: ReactNode }) => <a href={to} {...rest}>{children}</a>,
}));

const IMPORT_ID = "11111111-1111-4111-8111-111111111111";
const PAIR_WARNING = "Baris pair dilewati. SKU KTB-GOR sama dengan produknya.";
const ROW_ERROR = "Produk FG tidak ditemukan";

type RowSpec = {
    row_number: number;
    fg_sku: string;
    rm_sku: string;
    status: "valid" | "warning" | "skipped";
    unit_text?: string;
    errors?: string[];
    warnings?: string[];
};

/** A preview built through the shared response schema, so the fake matches the wire shape. */
function previewOf(rows: RowSpec[], overrides: { valid_fg?: number; warning_rows?: number } = {}) {
    return ResponseProductionRecipeImportPreviewSchema.parse({
        import_id: IMPORT_ID,
        payload_hash: "b".repeat(64),
        total_fg: 2,
        total_rows: rows.length,
        valid_fg: overrides.valid_fg ?? 1,
        invalid_fg: 1,
        orphan_rows: 0,
        warning_rows: overrides.warning_rows ?? 0,
        rows: rows.map((row) => ({
            row_number: row.row_number,
            fg_sku: row.fg_sku,
            rm_sku: row.rm_sku,
            quantity_text: "1",
            ...(row.unit_text === undefined ? {} : { unit_text: row.unit_text }),
            use_size_calc_text: "FALSE",
            status: row.status,
            errors: (row.errors ?? []).map((message) => ({ row_number: row.row_number, message })),
            warnings: (row.warnings ?? []).map((message) => ({ row_number: row.row_number, message })),
        })),
        groups: [],
        orphan_errors: [],
    });
}

const DEFAULT_ROWS: RowSpec[] = [
    { row_number: 2, fg_sku: "GOR-30", rm_sku: "FO-AAA", status: "valid" },
    { row_number: 3, fg_sku: "KEM-GIF", rm_sku: "KTM-01", status: "skipped", errors: [ROW_ERROR] },
];

function statusOf(state: "queued" | "active" | "completed" | "failed", result: Record<string, number | string> = {}) {
    return ResponseProductionRecipeImportStatusSchema.parse({
        import_id: IMPORT_ID,
        state,
        progress: state === "completed" ? 100 : 50,
        attempts_made: 1,
        failed_reason: null,
        result: {
            import_id: IMPORT_ID, total_fg: 2, total_rows: 2, created: 0, replaced: 0, appended: 0, skipped_fg: 0,
            rows_applied: 0, rows_skipped: 0, not_created_pair_only: 0, groups: [], orphan_errors: [],
            ...result,
        },
    });
}

/** Chooses a CSV file and clicks Lihat Preview, the two steps of upload (ui.md → Import page). */
function uploadFile(container: HTMLElement) {
    const input = container.querySelector('input[type="file"]');
    if (!(input instanceof HTMLInputElement)) throw new Error("file input missing");
    fireEvent.change(input, { target: { files: [new File(["FG SKU\n"], "resep.csv", { type: "text/csv" })] } });
    fireEvent.click(screen.getByRole("button", { name: "Lihat Preview" }));
}

beforeAll(() => {
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.scrollIntoView = () => undefined;
});

beforeEach(() => {
    hooks.preview.error = null;
    hooks.preview.mutateAsync.mockReset();
    hooks.execute.mutateAsync.mockReset();
    hooks.status.data = undefined;
    hooks.status.isError = false;
});

afterEach(() => {
    cleanup();
});

describe("recipe import wizard", () => {
    it("shows the four steps and keeps Lihat Preview disabled until a file is chosen", () => {
        render(<RecipeImportPage />);

        for (const step of ["Unggah CSV", "Tinjau dan pilih mode", "Proses Import", "Hasil Import"]) {
            expect(screen.getByText(step)).toBeTruthy();
        }
        expect(screen.getByRole("button", { name: "Lihat Preview" }).hasAttribute("disabled")).toBe(true);
    });

    it.each([
        "Header wajib 'QUANTITY' tidak ditemukan",
        "Header wajib 'FG SKU' tidak ditemukan",
    ])("shows the header refusal of the server in an Alert: %s", (message) => {
        hooks.preview.error = new ApiClientError(400, message, { code: "INVALID_CSV_FORMAT" });

        render(<RecipeImportPage />);

        expect(screen.getByText(message)).toBeTruthy();
    });

    it("names the required headers and the ignored columns on the upload step (ui.md Import page)", () => {
        render(<RecipeImportPage />);

        expect(screen.getByText("Header wajib: FG SKU, RM SKU, QUANTITY, dan USE SIZE CALC.")).toBeTruthy();
        expect(screen.getByText("Kolom DESCRIPTION, FG NAME, FG UNIT, RM NAME, dan RM UNIT diabaikan.")).toBeTruthy();
    });

    it("shows the size limit in words when the server answers 413", () => {
        hooks.preview.error = new ApiClientError(413, "Payload Too Large", { code: "PAYLOAD_TOO_LARGE" });

        render(<RecipeImportPage />);

        expect(screen.getByText("File melebihi 10 MiB atau 50.000 baris. Pecah file, lalu unggah lagi.")).toBeTruthy();
    });

    it("lists the file counters and shows each row error in the Masalah column", async () => {
        hooks.preview.mutateAsync.mockResolvedValueOnce(previewOf(DEFAULT_ROWS));
        const { container } = render(<RecipeImportPage />);

        uploadFile(container);

        expect(await screen.findByText(ROW_ERROR)).toBeTruthy();
        expect(screen.getByText("Masalah")).toBeTruthy();
        for (const label of ["Total FG", "Total baris", "FG valid", "FG dilewati", "Tanpa kode", "Baris pair dilewati"]) {
            expect(screen.getByText(label)).toBeTruthy();
        }
        expect(screen.getByText("Detail data tidak valid (dilewati)")).toBeTruthy();
    });

    it("AC100: shows the column Unit after Quantity with the raw cell, and satuan item for an empty cell or no column", async () => {
        const rows: RowSpec[] = [
            { row_number: 2, fg_sku: "KTP-GOR", rm_sku: "KA-0.6MM", status: "valid", unit_text: "pcs ktp" },
            { row_number: 3, fg_sku: "KTP-GOR", rm_sku: "KA-0.4MM", status: "valid", unit_text: "" },
            { row_number: 4, fg_sku: "KTP-GOR", rm_sku: "BTL-30", status: "valid" },
        ];
        hooks.preview.mutateAsync.mockResolvedValueOnce(previewOf(rows));
        const { container } = render(<RecipeImportPage />);

        uploadFile(container);

        await screen.findByText("pcs ktp");
        const headers = screen.getAllByRole("columnheader").map((header) => header.textContent);
        expect(headers.indexOf("Unit")).toBe(headers.indexOf("Quantity") + 1);
        expect(screen.getAllByText("satuan item")).toHaveLength(2);
    });

    it("AC101: shows the unit error of a row at its row with the server text", async () => {
        const unitError = "Satuan 'PCS KTB' tidak ada di konversi KA-0.6MM";
        const rows: RowSpec[] = [
            { row_number: 2, fg_sku: "KTP-GOR", rm_sku: "KA-0.6MM", status: "skipped", unit_text: "PCS KTB", errors: [unitError] },
        ];
        hooks.preview.mutateAsync.mockResolvedValueOnce(previewOf(rows, { valid_fg: 0 }));
        const { container } = render(<RecipeImportPage />);

        uploadFile(container);

        expect((await screen.findAllByText(unitError)).length).toBeGreaterThan(0);
        expect(screen.getByText("PCS KTB")).toBeTruthy();
    });

    it("shows the pair warning on its line and keeps the group valid", async () => {
        const rows: RowSpec[] = [
            { row_number: 2, fg_sku: "KTB-GOR", rm_sku: "KTB-GOR", status: "warning", warnings: [PAIR_WARNING] },
            { row_number: 3, fg_sku: "KTB-GOR", rm_sku: "KA-0.4MM", status: "valid" },
        ];
        hooks.preview.mutateAsync.mockResolvedValueOnce(previewOf(rows, { warning_rows: 1 }));
        const { container } = render(<RecipeImportPage />);

        uploadFile(container);

        expect(await screen.findByText(PAIR_WARNING)).toBeTruthy();
        expect(screen.getAllByText("Peringatan").length).toBeGreaterThan(0);
        expect(screen.queryByText("Detail data tidak valid (dilewati)")).toBeNull();
    });

    it("starts the import only after a mode is chosen, because the mode has no default", async () => {
        hooks.preview.mutateAsync.mockResolvedValueOnce(previewOf(DEFAULT_ROWS));
        hooks.execute.mutateAsync.mockResolvedValueOnce({ import_id: IMPORT_ID, state: "queued" });
        const { container } = render(<RecipeImportPage />);
        uploadFile(container);
        const start = await screen.findByRole("button", { name: "Mulai Import" });

        expect(start.hasAttribute("disabled")).toBe(true);
        expect(screen.getByRole("combobox", { name: "Mode Import" }).textContent).not.toContain("Ganti resep yang ada");

        fireEvent.click(screen.getByRole("combobox", { name: "Mode Import" }));
        fireEvent.click(await screen.findByRole("option", { name: "Ganti resep yang ada" }));
        fireEvent.click(screen.getByRole("button", { name: "Mulai Import" }));

        expect(hooks.execute.mutateAsync.mock.calls).toEqual([[{ importId: IMPORT_ID, mode: "replace" }]]);
    });

    it("sends one execute request when Mulai Import is clicked twice before the first answer (FS10)", async () => {
        hooks.preview.mutateAsync.mockResolvedValueOnce(previewOf(DEFAULT_ROWS));
        hooks.execute.mutateAsync.mockReturnValue(new Promise(() => undefined));
        const { container } = render(<RecipeImportPage />);
        uploadFile(container);
        await screen.findByRole("button", { name: "Mulai Import" });

        fireEvent.click(screen.getByRole("combobox", { name: "Mode Import" }));
        fireEvent.click(await screen.findByRole("option", { name: "Ganti resep yang ada" }));
        const start = screen.getByRole("button", { name: "Mulai Import" });
        fireEvent.click(start);
        fireEvent.click(start);

        expect(hooks.execute.mutateAsync.mock.calls).toHaveLength(1);
    });

    it("shows the uncertain notice when the answer of execute is lost, and keeps Mulai Import for a check (FS12)", async () => {
        hooks.preview.mutateAsync.mockResolvedValueOnce(previewOf(DEFAULT_ROWS));
        hooks.execute.mutateAsync.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")));
        const { container } = render(<RecipeImportPage />);
        uploadFile(container);
        await screen.findByRole("button", { name: "Mulai Import" });

        fireEvent.click(screen.getByRole("combobox", { name: "Mode Import" }));
        fireEvent.click(await screen.findByRole("option", { name: "Ganti resep yang ada" }));
        fireEvent.click(screen.getByRole("button", { name: "Mulai Import" }));

        expect(await screen.findByText("Status import belum pasti")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Mulai Import" })).toBeTruthy();
    });

    it("shows the result counters, including the recipes not created for a pair-only group (AC47)", async () => {
        hooks.preview.mutateAsync.mockResolvedValueOnce(previewOf(DEFAULT_ROWS));
        hooks.execute.mutateAsync.mockResolvedValueOnce({ import_id: IMPORT_ID, state: "queued" });
        hooks.status.data = statusOf("completed", { created: 3, not_created_pair_only: 1 });
        const { container } = render(<RecipeImportPage />);
        uploadFile(container);
        fireEvent.click(await screen.findByRole("combobox", { name: "Mode Import" }));
        fireEvent.click(await screen.findByRole("option", { name: "Tambahkan bahan ke resep yang ada" }));
        fireEvent.click(screen.getByRole("button", { name: "Mulai Import" }));

        const notCreated = await screen.findByText("Resep tidak dibuat (hanya baris pair)");
        expect(notCreated.parentElement?.textContent).toContain("1");
        expect(screen.getByText("FG dibuat").parentElement?.textContent).toContain("3");
        // The header and the result step both link back to Resep (ui.md → Import page).
        expect(screen.getAllByRole("link", { name: "Kembali ke Resep" }).length).toBeGreaterThan(1);
        expect(screen.getByRole("button", { name: "Import File Baru" })).toBeTruthy();
    });

    it("shows the failed-job text when the job failed", async () => {
        hooks.preview.mutateAsync.mockResolvedValueOnce(previewOf(DEFAULT_ROWS));
        hooks.execute.mutateAsync.mockResolvedValueOnce({ import_id: IMPORT_ID, state: "queued" });
        hooks.status.data = statusOf("failed");
        const { container } = render(<RecipeImportPage />);
        uploadFile(container);
        fireEvent.click(await screen.findByRole("combobox", { name: "Mode Import" }));
        fireEvent.click(await screen.findByRole("option", { name: "Ganti resep yang ada" }));
        fireEvent.click(screen.getByRole("button", { name: "Mulai Import" }));

        expect(await screen.findByText("Import gagal. Sebagian data mungkin sudah diterapkan.")).toBeTruthy();
    });
});

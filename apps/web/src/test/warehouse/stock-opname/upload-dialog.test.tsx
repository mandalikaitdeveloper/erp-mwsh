/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import type { StockOpnameReturnedSaveSlot } from "@/features/warehouse/stock-opname/use.stock-opname";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider as JotaiProvider } from "jotai";
import { ApiClientError } from "@/lib/api";

const { previewMock, saveCountsMock, roundMock, submitMock, resendMock, statusMock, slotSpy } = vi.hoisted(() => ({
    slotSpy: vi.fn(),
    previewMock: vi.fn(),
    saveCountsMock: vi.fn(),
    roundMock: vi.fn(() => 1),
    submitMock: vi.fn(),
    resendMock: vi.fn(),
    statusMock: vi.fn(() => "idle"),
}));

vi.mock("@/features/warehouse/stock-opname/use.stock-opname", () => ({
    useActionSaveReturnedStockOpnameCounts: (slug: string, slot: unknown) => {
        slotSpy(slug, slot);
        return { status: statusMock(), submit: submitMock, resend: resendMock, isSaving: false, canResend: true, acknowledge: vi.fn(), checkData: vi.fn() };
    },
    useStockOpname: () => ({ opname: { stock_domain: "ITEM", count_round: roundMock() } }),
    useActionStockOpname: () => ({
        previewCounts: { mutateAsync: previewMock, isPending: false },
        saveCounts: { mutateAsync: saveCountsMock, isPending: false },
    }),
}));

import { StockOpnameUploadDialog } from "@/features/warehouse/stock-opname/components/detail/upload-dialog";

beforeEach(() => {
    roundMock.mockReturnValue(1);
    statusMock.mockReturnValue("idle");
    submitMock.mockReset();
    resendMock.mockReset();
    previewMock.mockReset();
    saveCountsMock.mockReset();
});

afterEach(() => {
    cleanup();
});

describe("StockOpnameUploadDialog", () => {
    it("requires a correction reason for a returned round", async () => {
        roundMock.mockReturnValue(2);
        previewMock.mockResolvedValue({ valid: [{ line_id: "11111111-1111-4111-8111-111111111111", sku: "A", counted_qty: 2 }], valid_count: 1, rejected: [] });
        render(<StockOpnameUploadDialog slug="so-1" open onOpenChange={vi.fn()} onApplied={vi.fn()} />);
        fireEvent.change(screen.getByLabelText("Pilih file CSV"), { target: { files: [new File(["a"], "a.csv")] } });
        await screen.findByText(/1 baris valid/);
        fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));
        expect(screen.getByText("Alasan koreksi wajib diisi")).toBeDefined();
        expect(saveCountsMock).not.toHaveBeenCalled();
        fireEvent.change(screen.getByLabelText(/Alasan koreksi/), { target: { value: "Koreksi" } });
        submitMock.mockResolvedValue({ sent: true });
        fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));
        await waitFor(() => expect(submitMock).toHaveBeenCalledWith({ items: [{ line_id: "11111111-1111-4111-8111-111111111111", counted_qty: 2 }], reason: "Koreksi" }));
    });

    it("saves round one ITEM counts without an idempotency key", async () => {
        previewMock.mockResolvedValue({ valid: [{ line_id: "11111111-1111-4111-8111-111111111111", counted_qty: 2 }], valid_count: 1, rejected: [] });
        saveCountsMock.mockResolvedValue({});
        render(<StockOpnameUploadDialog slug="so-1" open onOpenChange={vi.fn()} onApplied={vi.fn()} />);
        fireEvent.change(screen.getByLabelText("Pilih file CSV"), { target: { files: [new File(["a"], "a.csv")] } });
        await screen.findByText(/1 baris valid/);
        fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));
        await waitFor(() => expect(saveCountsMock).toHaveBeenCalledWith({ slug: "so-1", body: { items: [{ line_id: "11111111-1111-4111-8111-111111111111", counted_qty: 2 }] } }));
    });

    it("keeps an uncertain upload attempt after closing and reopening", async () => {
        roundMock.mockReturnValue(2);
        previewMock.mockResolvedValue({ valid: [{ line_id: "11111111-1111-4111-8111-111111111111", counted_qty: 2 }], valid_count: 1, rejected: [] });
        submitMock.mockRejectedValue(new Error("lost"));
        const onOpenChange = vi.fn();
        const view = render(<StockOpnameUploadDialog slug="so-1" open onOpenChange={onOpenChange} onApplied={vi.fn()} />);
        fireEvent.change(screen.getByLabelText("Pilih file CSV"), { target: { files: [new File(["a"], "a.csv")] } });
        await screen.findByText(/1 baris valid/);
        fireEvent.change(screen.getByLabelText(/Alasan koreksi/), { target: { value: "Koreksi" } });
        fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
        statusMock.mockReturnValue("uncertain");
        view.rerender(<StockOpnameUploadDialog slug="so-1" open onOpenChange={onOpenChange} onApplied={vi.fn()} />);
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        view.rerender(<StockOpnameUploadDialog slug="so-1" open={false} onOpenChange={onOpenChange} onApplied={vi.fn()} />);
        view.rerender(<StockOpnameUploadDialog slug="so-1" open onOpenChange={onOpenChange} onApplied={vi.fn()} />);
        expect(screen.getByLabelText(/Alasan koreksi/)).toHaveProperty("value", "Koreksi");
        resendMock.mockResolvedValue({ sent: true });
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(resendMock).toHaveBeenCalledTimes(1));
    });

    it("saves a returned round through the slot that the page supplies (FS12)", () => {
        const { result } = renderHook((): StockOpnameReturnedSaveSlot => useCommandAttemptSlot());
        render(<StockOpnameUploadDialog slug="so-1" open slot={result.current} onOpenChange={vi.fn()} onApplied={vi.fn()} />);
        expect(slotSpy).toHaveBeenCalledWith("so-1", result.current);
    });

    it("shows CSV rules and Excel SKU text instructions before file selection", () => {
        render(<StockOpnameUploadDialog slug="so-1" open onOpenChange={vi.fn()} onApplied={vi.fn()} />);
        expect(getComputedStyle(screen.getByText("Aturan file CSV")).visibility).toBe("visible");
        expect(screen.getByText(/Dapatkan Data.*Jangan deteksi tipe data/i)).toBeDefined();
        expect(screen.getByText(/preview tidak dapat mendeteksi perubahan itu/i)).toBeDefined();
    });

    it("previews CSV valid and rejected rows, then applies valid rows with Terapkan (AC15, AC16)", async () => {
        const itemId = "11111111-1111-4111-8111-111111111111";
        previewMock.mockResolvedValueOnce({
            valid: [{ item_id: itemId, entity_type: "FG", code: "F1", counted_qty: 12 }],
            valid_count: 1,
            rejected: [{ line: 3, code: "F9", reason: "Kode tidak ditemukan pada opname ini" }],
        });
        saveCountsMock.mockResolvedValueOnce({ slug: "so-202611-00001" });

        const onOpenChange = vi.fn();
        const onApplied = vi.fn();
        const store = createStore();
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

        render(
            <JotaiProvider store={store}>
                <QueryClientProvider client={qc}>
                    <StockOpnameUploadDialog
                        slug="so-202611-00001"
                        open
                        onOpenChange={onOpenChange}
                        onApplied={onApplied}
                    />
                </QueryClientProvider>
            </JotaiProvider>,
        );

        const file = new File(
            [`code,name,entity_type,counted_qty,item_id\nF1,Prod 1,FG,12,${itemId}\nF9,Unknown,FG,5,\n`],
            "so.csv",
            { type: "text/csv" },
        );
        const input = screen.getByLabelText("Pilih file CSV");
        fireEvent.change(input, { target: { files: [file] } });

        await waitFor(() => {
            expect(screen.getByText(/1 baris valid/i)).toBeDefined();
            expect(screen.getByText(/1 baris ditolak/i)).toBeDefined();
            expect(screen.getByText("F9")).toBeDefined();
            expect(screen.getByText("Kode tidak ditemukan pada opname ini")).toBeDefined();
        });

        fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));

        await waitFor(() => {
            expect(saveCountsMock).toHaveBeenCalledWith({
                slug: "so-202611-00001",
                body: { items: [{ item_id: itemId, entity_type: "FG", counted_qty: 12 }] },
            });
            expect(onApplied).toHaveBeenCalledTimes(1);
            expect(onOpenChange).toHaveBeenCalledWith(false);
        });
    });

    it("shows 413 size limit message and keeps dialog open on preview 413 (FQ02)", async () => {
        previewMock.mockRejectedValueOnce(new ApiClientError(413, "Payload too large", { code: "PAYLOAD_TOO_LARGE" }));

        const onOpenChange = vi.fn();
        const onApplied = vi.fn();
        const store = createStore();
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

        render(
            <JotaiProvider store={store}>
                <QueryClientProvider client={qc}>
                    <StockOpnameUploadDialog
                        slug="so-202611-00001"
                        open
                        onOpenChange={onOpenChange}
                        onApplied={onApplied}
                    />
                </QueryClientProvider>
            </JotaiProvider>,
        );

        const file = new File(["code,name,entity_type,counted_qty,item_id\nF1,Prod 1,FG,12,id-1\n"], "big.csv", {
            type: "text/csv",
        });
        fireEvent.change(screen.getByLabelText("Pilih file CSV"), { target: { files: [file] } });

        await waitFor(() => {
            expect(screen.getByText("Ukuran file melebihi batas maksimum 1 MB.")).toBeDefined();
        });
        expect(screen.getByText("Upload hitungan CSV")).toBeDefined();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
        expect(onApplied).not.toHaveBeenCalled();
    });

    it("shows server and fallback messages on preview errors and keeps dialog open (FQ02)", async () => {
        previewMock
            .mockRejectedValueOnce(new ApiClientError(422, "Header CSV tidak sesuai template"))
            .mockRejectedValueOnce(new Error("Network error"));

        const onOpenChange = vi.fn();
        const onApplied = vi.fn();
        const store = createStore();
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

        render(
            <JotaiProvider store={store}>
                <QueryClientProvider client={qc}>
                    <StockOpnameUploadDialog
                        slug="so-202611-00001"
                        open
                        onOpenChange={onOpenChange}
                        onApplied={onApplied}
                    />
                </QueryClientProvider>
            </JotaiProvider>,
        );

        const input = screen.getByLabelText("Pilih file CSV");
        const badHeaderFile = new File(["wrong,header\n"], "bad.csv", { type: "text/csv" });
        fireEvent.change(input, { target: { files: [badHeaderFile] } });

        await waitFor(() => {
            expect(screen.getByText("Header CSV tidak sesuai template")).toBeDefined();
        });
        expect(onOpenChange).not.toHaveBeenCalledWith(false);

        const retryFile = new File(["code,name,entity_type,counted_qty,item_id\nF1,Prod 1,FG,10,id-1\n"], "retry.csv", {
            type: "text/csv",
        });
        fireEvent.change(input, { target: { files: [retryFile] } });

        await waitFor(() => {
            expect(screen.getByText("Gagal memproses file CSV. Periksa format file lalu coba lagi.")).toBeDefined();
        });
        expect(screen.getByText("Upload hitungan CSV")).toBeDefined();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });

    it("shows error message and keeps dialog open when Terapkan fails (FQ02)", async () => {
        const itemId = "11111111-1111-4111-8111-111111111111";
        previewMock.mockResolvedValueOnce({
            valid: [{ item_id: itemId, entity_type: "FG", code: "F1", counted_qty: 12 }],
            valid_count: 1,
            rejected: [],
        });
        saveCountsMock
            .mockRejectedValueOnce(new ApiClientError(409, "Status stock opname sudah berubah"))
            .mockRejectedValueOnce(new Error("Unexpected failure"));

        const onOpenChange = vi.fn();
        const onApplied = vi.fn();
        const store = createStore();
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

        render(
            <JotaiProvider store={store}>
                <QueryClientProvider client={qc}>
                    <StockOpnameUploadDialog
                        slug="so-202611-00001"
                        open
                        onOpenChange={onOpenChange}
                        onApplied={onApplied}
                    />
                </QueryClientProvider>
            </JotaiProvider>,
        );

        const file = new File([`code,name,entity_type,counted_qty,item_id\nF1,Prod 1,FG,12,${itemId}\n`], "so.csv", {
            type: "text/csv",
        });
        fireEvent.change(screen.getByLabelText("Pilih file CSV"), { target: { files: [file] } });

        await waitFor(() => {
            expect(screen.getByText(/1 baris valid/i)).toBeDefined();
        });

        fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));
        await waitFor(() => {
            expect(screen.getByText("Status stock opname sudah berubah")).toBeDefined();
        });
        expect(screen.getByText("Upload hitungan CSV")).toBeDefined();
        expect(onApplied).not.toHaveBeenCalled();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);

        fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));
        await waitFor(() => {
            expect(screen.getByText("Gagal menerapkan hitungan CSV.")).toBeDefined();
        });
        expect(onApplied).not.toHaveBeenCalled();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });
});

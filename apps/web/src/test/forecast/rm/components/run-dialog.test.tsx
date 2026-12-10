// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const runMock = vi.fn();
const getRunStatusMock = vi.fn();
vi.mock("@/features/forecast/rm/rm.service", () => ({
    run: (...a: unknown[]) => runMock(...a),
    getRunStatus: (...a: unknown[]) => getRunStatusMock(...a),
}));

import { RunForecastRmDialog } from "@/features/forecast/rm/components/run-dialog";

function renderDialog(onOpenChange = vi.fn(), item?: { item_id: string; sku: string; name: string }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
        <QueryClientProvider client={qc}>
            <RunForecastRmDialog open onOpenChange={onOpenChange} {...item} />
        </QueryClientProvider>,
    );
    return { onOpenChange };
}

describe("RunForecastRmDialog", () => {
    beforeEach(() => {
        Element.prototype.scrollIntoView = vi.fn();
        vi.stubGlobal("ResizeObserver", class {
            observe() {}
            unobserve() {}
            disconnect() {}
        });
        runMock.mockReset();
        getRunStatusMock.mockReset();
    });

    afterEach(() => vi.unstubAllGlobals());

    test("a per-item run shows the SKU and name, without the RM wording", () => {
        renderDialog(vi.fn(), { item_id: "0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e6f", sku: "RM-001", name: "Alkohol" });
        expect(screen.getByText("Run Forecast RM — RM-001 · Alkohol")).toBeTruthy();
        expect(screen.getByText("Jalankan forecasting engine untuk item ini.")).toBeTruthy();
        expect(screen.queryByText(/untuk RM ini/)).toBeNull();
    });

    test("the global run says all eligible items, not RM (BR1)", () => {
        renderDialog();
        expect(screen.getByText("Jalankan forecasting engine untuk semua item eligible.")).toBeTruthy();
    });

    test("submits and calls forecastRmService.run", async () => {
        runMock.mockResolvedValue({ jobId: "job-1", state: "queued" });
        getRunStatusMock.mockResolvedValue({
            jobId: "job-1",
            state: "queued",
            progress: { processed_rm_count: 0, processed_record_count: 0 },
        });
        renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        await waitFor(() => expect(runMock).toHaveBeenCalled());
        expect(runMock.mock.calls[0][0]).toMatchObject({ model_used: "AUTO", horizon: 12 });
    });

    test("shows live progress while active and blocks the close button", async () => {
        runMock.mockResolvedValue({ jobId: "job-2", state: "queued" });
        getRunStatusMock.mockResolvedValue({
            jobId: "job-2",
            state: "active",
            progress: { processed_rm_count: 2, processed_record_count: 40 },
        });
        renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        await waitFor(() => expect(screen.getByText(/2 RM \/ 40 record diproses/i)).toBeTruthy());
        expect(screen.queryByRole("button", { name: /^batal$/i })).toBeNull();
    });

    test("invalidates the list and auto-closes on completed", async () => {
        runMock.mockResolvedValue({ jobId: "job-3", state: "queued" });
        getRunStatusMock.mockResolvedValue({
            jobId: "job-3",
            state: "completed",
            progress: { processed_rm_count: 5, processed_record_count: 100 },
            result: {
                message: "5 RM berhasil diproses",
                processed_rm_count: 5,
                processed_record_count: 100,
                skipped_rm_count: 0,
                skipped_items: [],
            },
        });
        const { onOpenChange } = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        await waitFor(() => expect(screen.getByText(/5 RM berhasil diproses/i)).toBeTruthy());
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false), { timeout: 2000 });
    });

    test("lists the skipped SKUs and stays open until Tutup (S3b-2)", async () => {
        runMock.mockResolvedValue({ jobId: "job-5", state: "queued" });
        getRunStatusMock.mockResolvedValue({
            jobId: "job-5",
            state: "completed",
            progress: { processed_rm_count: 4, processed_record_count: 80 },
            result: { message: "4 RM berhasil diproses", processed_rm_count: 4, processed_record_count: 80, skipped_rm_count: 2, skipped_items: ["R1-SKU", "R2-SKU"] },
        });
        const { onOpenChange } = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        const list = await screen.findByRole("list", { name: /item yang dilewati/i });
        expect(list.textContent).toContain("R1-SKU");
        expect(list.textContent).toContain("R2-SKU");
        await new Promise((resolve) => setTimeout(resolve, 1100));
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
        fireEvent.click(screen.getByRole("button", { name: /^tutup$/i }));
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    test("shows the error and stays open until Tutup is clicked on failed", async () => {
        runMock.mockResolvedValue({ jobId: "job-4", state: "queued" });
        getRunStatusMock.mockResolvedValue({
            jobId: "job-4",
            state: "failed",
            progress: { processed_rm_count: 0, processed_record_count: 0 },
            error: "Forecast engine gagal konek ke model server",
        });
        const { onOpenChange } = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        await waitFor(() => expect(screen.getByText(/forecast engine gagal konek/i)).toBeTruthy());
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
        fireEvent.click(screen.getByRole("button", { name: /^tutup$/i }));
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });
    test("model options exclude persisted Percentage marker", () => {
        renderDialog();
        fireEvent.click(screen.getByRole("combobox", { name: /^model$/i }));
        expect(screen.queryByRole("option", { name: /percentage/i })).toBeNull();
        expect(screen.getByRole("option", { name: "AUTO" })).toBeTruthy();
    });

});

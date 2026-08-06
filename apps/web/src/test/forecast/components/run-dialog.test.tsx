// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const runMock = vi.fn();
const getRunStatusMock = vi.fn();
vi.mock("@/features/forecast/forecast.service", () => ({
    run: (...a: unknown[]) => runMock(...a),
    getRunStatus: (...a: unknown[]) => getRunStatusMock(...a),
}));

import { RunForecastDialog } from "@/features/forecast/components/run-dialog";

function renderDialog(onOpenChange = vi.fn()) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
        <QueryClientProvider client={qc}>
            <RunForecastDialog open onOpenChange={onOpenChange} />
        </QueryClientProvider>,
    );
    return { onOpenChange };
}

describe("RunForecastDialog", () => {
    beforeEach(() => {
        runMock.mockReset();
        getRunStatusMock.mockReset();
    });

    test("submits and calls forecastService.run", async () => {
        runMock.mockResolvedValue({ jobId: "job-1", state: "queued" });
        getRunStatusMock.mockResolvedValue({
            jobId: "job-1",
            state: "queued",
            progress: { processed_fg_count: 0, processed_record_count: 0 },
        });
        renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        await waitFor(() => expect(runMock).toHaveBeenCalled());
    });

    test("shows live progress while active and blocks the close button", async () => {
        runMock.mockResolvedValue({ jobId: "job-2", state: "queued" });
        getRunStatusMock.mockResolvedValue({
            jobId: "job-2",
            state: "active",
            progress: { processed_fg_count: 3, processed_record_count: 60 },
        });
        renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        await waitFor(() => expect(screen.getByText(/3 FG \/ 60 record diproses/i)).toBeTruthy());
        expect(screen.queryByRole("button", { name: /close/i })).toBeNull();
    });

    test("invalidates the list and auto-closes on completed", async () => {
        runMock.mockResolvedValue({ jobId: "job-3", state: "queued" });
        getRunStatusMock.mockResolvedValue({
            jobId: "job-3",
            state: "completed",
            progress: { processed_fg_count: 4, processed_record_count: 80 },
            result: {
                message: "4 FG berhasil diproses",
                processed_fg_count: 4,
                processed_record_count: 80,
                skipped_fg_count: 0,
                skipped_fgs: [],
            },
        });
        const { onOpenChange } = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        await waitFor(() => expect(screen.getByText(/4 FG berhasil diproses/i)).toBeTruthy());
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false), { timeout: 2000 });
    });

    test("shows the error and stays open until Tutup is clicked on failed", async () => {
        runMock.mockResolvedValue({ jobId: "job-4", state: "queued" });
        getRunStatusMock.mockResolvedValue({
            jobId: "job-4",
            state: "failed",
            progress: { processed_fg_count: 0, processed_record_count: 0 },
            error: "Forecast engine gagal konek ke model server",
        });
        const { onOpenChange } = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        await waitFor(() => expect(screen.getByText(/forecast engine gagal konek/i)).toBeTruthy());
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
        fireEvent.click(screen.getByRole("button", { name: /^tutup$/i }));
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });
});

// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const runMock = vi.fn();
const getRunStatusMock = vi.fn();
const settingsMock = vi.fn();
vi.mock("@/features/forecast/settings/use.settings", () => ({
    useRunForecastSettings: () => settingsMock(),
}));
vi.mock("@/features/forecast/forecast.service", () => ({
    run: (...a: unknown[]) => runMock(...a),
    getRunStatus: (...a: unknown[]) => getRunStatusMock(...a),
}));

import { RunForecastDialog } from "@/features/forecast/components/run-dialog";

function renderDialog(onOpenChange = vi.fn(), fg_slug?: string) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = render(
        <QueryClientProvider client={qc}>
            <RunForecastDialog open onOpenChange={onOpenChange} fg_slug={fg_slug} fg_name="FG Test" />
        </QueryClientProvider>,
    );
    return { onOpenChange, qc, ...view };
}

describe("RunForecastDialog", () => {
    test("regression: polling errors must not trap dialog in queued state", async () => {
        runMock.mockResolvedValue({ jobId: "poll-error", state: "queued" });
        getRunStatusMock.mockRejectedValue(new Error("Status transport unavailable"));
        renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        await waitFor(() => expect(getRunStatusMock).toHaveBeenCalled());
        await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/status|gagal|unavailable/i));
    });
    test("status retry uses GET only and dismissing retains the unknown job for recovery", async () => {
        runMock.mockResolvedValue({ jobId: "retry-job", state: "queued" });
        getRunStatusMock.mockRejectedValue(new Error("Status unavailable"));
        const { onOpenChange, qc, rerender } = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        expect(onOpenChange).toHaveBeenCalledWith(false);
        rerender(<QueryClientProvider client={qc}><RunForecastDialog open onOpenChange={onOpenChange} /></QueryClientProvider>);
        expect(screen.queryByRole("button", { name: /run forecast/i })).toBeNull();
        getRunStatusMock.mockResolvedValue({ jobId: "retry-job", state: "active", progress: { processed_fg_count: 2, processed_record_count: 10 } });
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        await waitFor(() => expect(screen.getByText(/2 FG \/ 10 record/i)).toBeTruthy());
        expect(getRunStatusMock).toHaveBeenLastCalledWith("retry-job");
        expect(runMock).toHaveBeenCalledOnce();
        getRunStatusMock.mockRejectedValue(new Error("Status unavailable again"));
        await act(async () => { await qc.invalidateQueries({ queryKey: ["forecast", "run", "retry-job"] }); });
        await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
        expect(screen.queryByText("Forecast sedang berjalan")).toBeNull();
        expect(screen.getByRole("button", { name: "Tutup" })).toBeTruthy();
    });

    beforeEach(() => {
        Element.prototype.scrollIntoView = vi.fn();
        vi.stubGlobal("ResizeObserver", class {
            observe() {}
            unobserve() {}
            disconnect() {}
        });
        runMock.mockReset();
        getRunStatusMock.mockReset();
        settingsMock.mockReturnValue({ data: { forecast_method: "MODEL", fg_forecast_active: true }, isPending: false, isError: false });
    });

    afterEach(() => vi.unstubAllGlobals());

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
        expect(runMock.mock.calls[0][0]).toMatchObject({ model_used: "AUTO", horizon: 12 });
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
    test("Percentage hides model and submits group target without model_used", async () => {
        settingsMock.mockReturnValue({ data: { forecast_method: "PERCENTAGE", fg_forecast_active: true }, isPending: false, isError: false });
        runMock.mockResolvedValue({ jobId: "percentage", state: "queued" });
        getRunStatusMock.mockResolvedValue({ jobId: "percentage", state: "queued", progress: { processed_fg_count: 0, processed_record_count: 0 } });
        renderDialog(vi.fn(), "fg-test");
        expect(screen.queryByText(/^Model$/)).toBeNull();
        expect(screen.getByText(/seluruh anggota grup/i)).toBeTruthy();
        expect(screen.getByText(/draft.*diganti/i)).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        await waitFor(() => expect(runMock).toHaveBeenCalled());
        expect(runMock.mock.calls[0][0]).toMatchObject({ fg_slug: "fg-test", horizon: 12 });
        expect(runMock.mock.calls[0][0]).not.toHaveProperty("model_used");
    });

    test.each(["loading", "error"])("blocks submission when settings %s", async (state) => {
        settingsMock.mockReturnValue({ data: undefined, isPending: state === "loading", isError: state === "error", refetch: vi.fn() });
        renderDialog();
        const submit = screen.getByRole("button", { name: /run forecast/i });
        expect(submit.hasAttribute("disabled")).toBe(true);
        fireEvent.click(submit);
        expect(runMock).not.toHaveBeenCalled();
        expect(screen.getByText(state === "loading" ? /memuat pengaturan/i : /gagal memuat pengaturan/i)).toBeTruthy();
    });

    test("blocks stale cached settings during refresh and after refresh failure", () => {
        settingsMock.mockReturnValue({ data: { forecast_method: "MODEL", fg_forecast_active: true }, isPending: false, isFetching: true, isError: false });
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const { rerender } = render(<QueryClientProvider client={client}><RunForecastDialog open onOpenChange={vi.fn()} /></QueryClientProvider>);
        expect(screen.getByRole("button", { name: /run forecast/i }).hasAttribute("disabled")).toBe(true);
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        expect(runMock).not.toHaveBeenCalled();
        settingsMock.mockReturnValue({ data: { forecast_method: "MODEL", fg_forecast_active: true }, isPending: false, isFetching: false, isError: true, refetch: vi.fn() });
        rerender(<QueryClientProvider client={client}><RunForecastDialog open onOpenChange={vi.fn()} /></QueryClientProvider>);
        expect(screen.getByRole("alert").textContent).toContain("Gagal memuat");
        expect(screen.getByRole("button", { name: /run forecast/i }).hasAttribute("disabled")).toBe(true);
    });

    test("inactive Percentage uses MODEL choices and unchanged payload", async () => {
        settingsMock.mockReturnValue({ data: { forecast_method: "PERCENTAGE", fg_forecast_active: false }, isPending: false, isError: false });
        runMock.mockResolvedValue({ jobId: "fallback", state: "queued" });
        getRunStatusMock.mockResolvedValue({ jobId: "fallback", state: "queued", progress: { processed_fg_count: 0, processed_record_count: 0 } });
        renderDialog();
        expect(screen.getByText(/^Model$/)).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        await waitFor(() => expect(runMock).toHaveBeenCalled());
        expect(runMock.mock.calls[0][0]).toHaveProperty("model_used", "AUTO");
    });

    test("keeps skip reasons visible until explicit close", async () => {
        runMock.mockResolvedValue({ jobId: "skip", state: "queued" });
        getRunStatusMock.mockResolvedValue({
            jobId: "skip", state: "completed", progress: { processed_fg_count: 0, processed_record_count: 0 },
            result: { message: "FG dilewati", processed_fg_count: 0, processed_record_count: 0, skipped_fg_count: 1, skipped_fgs: ["FG Test"], skipped_details: [{ fg: "FG Test", reason: "GROWTH_NOT_CONFIGURED" }] },
        });
        const { onOpenChange } = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        await waitFor(() => expect(screen.getByText(/growth bulan mulai belum dikonfigurasi/i)).toBeTruthy());
        await new Promise((resolve) => setTimeout(resolve, 1100));
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
        fireEvent.click(screen.getByRole("button", { name: /^tutup$/i }));
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    test("rejects a generated period beyond 2100 and accepts a final valid month", async () => {
        runMock.mockResolvedValue({ jobId: "boundary", state: "queued" });
        getRunStatusMock.mockResolvedValue({ jobId: "boundary", state: "queued", progress: { processed_fg_count: 0, processed_record_count: 0 } });
        renderDialog();
        fireEvent.click(screen.getByRole("combobox", { name: /tahun mulai/i }));
        fireEvent.click(screen.getByRole("option", { name: "2100" }));
        fireEvent.click(screen.getByRole("combobox", { name: /bulan mulai/i }));
        fireEvent.click(screen.getByRole("option", { name: "Des" }));
        fireEvent.click(screen.getByRole("combobox", { name: /^horizon/i }));
        fireEvent.click(screen.getByRole("option", { name: "2 Bulan" }));
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        await waitFor(() => expect(screen.getByText("Periode forecast harus berada antara tahun 2000 dan 2100")).toBeTruthy());
        expect(runMock).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("combobox", { name: /^horizon/i }));
        fireEvent.click(screen.getByRole("option", { name: "1 Bulan" }));
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        await waitFor(() => expect(runMock).toHaveBeenCalledWith(expect.objectContaining({ start_year: 2100, start_month: 12, horizon: 1 })));
    });

    test("model options exclude persisted Percentage marker", () => {
        renderDialog();
        fireEvent.click(screen.getByRole("combobox", { name: /^model$/i }));
        expect(screen.queryByRole("option", { name: /percentage/i })).toBeNull();
        expect(screen.getByRole("option", { name: "AUTO" })).toBeTruthy();
    });

});

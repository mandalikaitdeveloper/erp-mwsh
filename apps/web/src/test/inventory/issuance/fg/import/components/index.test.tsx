/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const navigate = vi.fn();

vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        useNavigate: () => navigate,
    };
});

vi.mock("@/features/inventory/issuance/fg/import/use.import", () => ({
    useFormFGIssuanceImportUpload: vi.fn(),
    useFormFGIssuanceImportExecute: vi.fn(),
    useFGIssuanceImportStatus: vi.fn(),
}));

vi.mock("@/features/inventory/issuance/fg/use.issuance", () => ({
    useActiveChannels: () => ({ options: [{ value: "ALL", label: "ALL" }], isLoading: false }),
}));

import { ProgressPanel } from "@/features/inventory/issuance/fg/import/components/progress-panel";
import { IssuanceImport } from "@/features/inventory/issuance/fg/import/components";
import * as hooks from "@/features/inventory/issuance/fg/import/use.import";
import { ApiClientError } from "@/lib/api";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";

const previewResult = {
    import_id: "11111111-1111-4111-8111-111111111111",
    total: 1,
    valid: 1,
    invalid: 0,
    created_at: 0,
    rows: [{ code: "FG-001", qty: 10, errors: [] }],
};

function mockInitialHooks() {
    vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
        mutate: vi.fn(),
        isPending: false,
        isError: false,
        error: null,
    } as never);
    vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({
        mutateAsync: vi.fn(),
        isPending: false,
        isError: false,
        error: null,
    } as never);
    vi.mocked(hooks.useFGIssuanceImportStatus).mockReturnValue({
        data: undefined,
        isLoading: false,
        isError: false,
        isFetching: false,
        error: null,
        refetch: vi.fn(),
    } as never);
}

describe("IssuanceImport", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockInitialHooks();
        navigate.mockReset();
    });

    test("renders the four-step wizard and returns to the issuance list", () => {
        render(<IssuanceImport />);

        expect(screen.getByRole("heading", { name: "Import Pengeluaran FG" })).toBeTruthy();
        expect(document.querySelector('[aria-current="step"]')?.textContent).toContain("Upload");
        expect(screen.getByText("Upload")).toBeTruthy();
        expect(screen.getByText("Preview")).toBeTruthy();
        expect(screen.getByText("Proses")).toBeTruthy();
        expect(screen.getByText("Selesai")).toBeTruthy();

        fireEvent.click(screen.getByRole("button", { name: "Kembali" }));
        expect(navigate).toHaveBeenCalledWith({
            to: "/inventory/issuance/fg",
            search: { page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" },
        });
    });

    test("shows CSV rules before file selection", () => {
        render(<IssuanceImport />);
        expect(getComputedStyle(screen.getByText("Aturan file CSV")).visibility).toBe("visible");
    });

    test("exposes an accessible CSV input", () => {
        render(<IssuanceImport />);

        const input = screen.getByLabelText("File CSV Pengeluaran FG");
        expect(input.getAttribute("accept")).toContain(".csv");
    });

    test("rejects a non-CSV file without requesting preview", () => {
        const mutate = vi.fn();
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
            mutate,
            isPending: false,
            isError: false,
            error: null,
        } as never);

        render(<IssuanceImport />);
        fireEvent.change(screen.getByLabelText("File CSV Pengeluaran FG"), {
            target: { files: [new File(["x"], "issuance.xlsx", { type: "application/vnd.ms-excel" })] },
        });

        expect(mutate).not.toHaveBeenCalled();
        expect(screen.getAllByRole("alert").at(-1)?.textContent).toContain("Unggah file CSV");
    });

    test("rejects a file larger than 10 MB without requesting preview", () => {
        const mutate = vi.fn();
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
            mutate,
            isPending: false,
            isError: false,
            error: null,
        } as never);
        const file = new File(["CODE,QTY"], "issuance.csv", { type: "text/csv" });
        Object.defineProperty(file, "size", { value: 10 * 1024 * 1024 + 1 });

        render(<IssuanceImport />);
        fireEvent.change(screen.getByLabelText("File CSV Pengeluaran FG"), {
            target: { files: [file] },
        });

        expect(mutate).not.toHaveBeenCalled();
        expect(screen.getAllByRole("alert").at(-1)?.textContent).toContain("Ukuran file melebihi batas 10 MB");
    });

    test("ignores dropped files while preview upload is pending", () => {
        const mutate = vi.fn();
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
            mutate,
            isPending: true,
            isError: false,
            error: null,
        } as never);

        render(<IssuanceImport />);
        fireEvent.drop(screen.getByTestId("fg-issuance-import-dropzone"), {
            dataTransfer: {
                files: [new File(["CODE,QTY\nFG-001,10"], "issuance.csv", { type: "text/csv" })],
            },
        });

        expect(mutate).not.toHaveBeenCalled();
    });

    test("shows an upload API error and stays on the upload step", () => {
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
            mutate: vi.fn(),
            isPending: false,
            isError: true,
            error: new ApiClientError(400, "Format CSV tidak valid"),
        } as never);

        render(<IssuanceImport />);

        expect(screen.getAllByRole("alert").at(-1)?.textContent).toContain("Format CSV tidak valid");
        expect(screen.getByLabelText("File CSV Pengeluaran FG")).toBeTruthy();
    });

    test("opens preview when a CSV file is dropped", async () => {
        const mutate = vi.fn((_file, options) => options.onSuccess(previewResult));
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
            mutate,
            isPending: false,
            isError: false,
            error: null,
        } as never);

        render(<IssuanceImport />);
        fireEvent.drop(screen.getByTestId("fg-issuance-import-dropzone"), {
            dataTransfer: {
                files: [new File(["CODE,QTY\nFG-001,10"], "issuance.csv", { type: "text/csv" })],
            },
        });

        await waitFor(() => expect(screen.getByText("1 Valid")).toBeTruthy());
        expect(screen.getByText("Preview").className).toContain("text-primary");
    });

    test("renders summary badges and row status labels after upload", async () => {
        const mutate = vi.fn((_file, options) => options.onSuccess(previewResult));
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
            mutate,
            isPending: false,
            isError: false,
            error: null,
        } as never);

        render(<IssuanceImport />);
        fireEvent.drop(screen.getByTestId("fg-issuance-import-dropzone"), {
            dataTransfer: {
                files: [new File(["CODE,QTY\nFG-001,10"], "issuance.csv", { type: "text/csv" })],
            },
        });

        await waitFor(() => expect(screen.getByText("1 Baris")).toBeTruthy());
        expect(screen.getByText("1 Valid")).toBeTruthy();
        expect(screen.queryByText("0 Invalid")).toBeNull();
        expect(screen.getByLabelText("Baris valid")).toBeTruthy();
        expect(screen.getByText("FG-001")).toBeTruthy();
        expect(screen.getByText("10")).toBeTruthy();
        expect(screen.getByLabelText("Periode")).toBeTruthy();
        expect(screen.getByText("Channel")).toBeTruthy();
        // Single mode renders the Channel field: three-column grid keeps the
        // action buttons in their own wide column (no overlap with Periode).
        expect(screen.getByTestId("fg-import-execute-grid").className).toContain("lg:grid-cols-[11rem_11rem_1fr]");
    });

    test("renders invalid preview rows and each validation message", async () => {
        const invalidPreview = {
            ...previewResult,
            total: 1,
            valid: 0,
            invalid: 1,
            rows: [{ code: "FG-X", qty: 0, errors: ["FG tidak ditemukan", "CODE duplikat"] }],
        };
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
            mutate: vi.fn((_file, options) => options.onSuccess(invalidPreview)),
            isPending: false,
            isError: false,
            error: null,
        } as never);

        render(<IssuanceImport />);
        fireEvent.change(screen.getByLabelText("File CSV Pengeluaran FG"), {
            target: { files: [new File(["CODE,QTY\nFG-X,0"], "issuance.csv", { type: "text/csv" })] },
        });

        expect(await screen.findByText("1 Invalid")).toBeTruthy();
        expect(screen.getByLabelText("Baris tidak valid")).toBeTruthy();
        expect(screen.getByText("FG tidak ditemukan")).toBeTruthy();
        expect(screen.getByText("CODE duplikat")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Jalankan Import" }).hasAttribute("disabled")).toBe(true);
    });

    test("returns to upload when Ganti File is selected", async () => {
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
            mutate: vi.fn((_file, options) => options.onSuccess(previewResult)),
            isPending: false,
            isError: false,
            error: null,
        } as never);

        render(<IssuanceImport />);
        fireEvent.change(screen.getByLabelText("File CSV Pengeluaran FG"), {
            target: { files: [new File(["CODE,QTY\nFG-001,10"], "issuance.csv", { type: "text/csv" })] },
        });
        fireEvent.click(await screen.findByRole("button", { name: "Ganti File" }));

        expect(screen.getByLabelText("File CSV Pengeluaran FG")).toBeTruthy();
        expect(document.querySelector('[aria-current="step"]')?.textContent).toContain("Upload");
    });

    async function enterExecuteStep() {
        fireEvent.change(screen.getByLabelText("File CSV Pengeluaran FG"), {
            target: { files: [new File(["CODE,QTY\nFG-001,10"], "issuance.csv", { type: "text/csv" })] },
        });
        await screen.findByRole("button", { name: "Jalankan Import" });
        fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));
        await waitFor(() => expect(screen.getByText("Proses").className).toContain("text-primary"));
    }

    test("shows a failed job reason and allows restart", async () => {
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
            mutate: vi.fn((_file, options) => options.onSuccess(previewResult)),
            isPending: false,
            isError: false,
            error: null,
        } as never);
        vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({
            mutateAsync: vi.fn().mockResolvedValue({ import_id: previewResult.import_id, jobId: "job-1", state: "queued" }),
            isPending: false,
            isError: false,
            error: null,
        } as never);
        const view = render(<IssuanceImport />);
        await enterExecuteStep();
        vi.mocked(hooks.useFGIssuanceImportStatus).mockReturnValue({
            data: { import_id: previewResult.import_id, state: "failed", progress: 65, failedReason: "Worker berhenti" },
            isLoading: false,
            isError: false,
            isFetching: false,
            error: null,
            refetch: vi.fn(),
        } as never);
        view.rerender(<IssuanceImport />);

        expect(await screen.findByText("Worker berhenti")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Mulai Import Baru" }));
        expect(screen.getByLabelText("File CSV Pengeluaran FG")).toBeTruthy();
    });

    test("moves to result and renders all completion warnings", async () => {
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
            mutate: vi.fn((_file, options) => options.onSuccess(previewResult)),
            isPending: false,
            isError: false,
            error: null,
        } as never);
        vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({
            mutateAsync: vi.fn().mockResolvedValue({ import_id: previewResult.import_id, jobId: "job-1", state: "queued" }),
            isPending: false,
            isError: false,
            error: null,
        } as never);
        const view = render(<IssuanceImport />);
        await enterExecuteStep();
        vi.mocked(hooks.useFGIssuanceImportStatus).mockReturnValue({
            data: {
                import_id: previewResult.import_id,
                state: "completed",
                progress: 100,
                result: {
                    import_id: previewResult.import_id,
                    year: 2026,
                    month: 7,
                    channel_code: "ALL",
                    total: 3,
                    applied: 1,
                    skipped: 2,
                    warnings: ["Peringatan pertama", "Peringatan kedua"],
                },
            },
            isLoading: false,
            isError: false,
            isFetching: false,
            error: null,
            refetch: vi.fn(),
        } as never);
        view.rerender(<IssuanceImport />);

        await waitFor(() => expect(screen.getByText("Selesai").className).toContain("text-primary"));
        expect(screen.getByText("1")).toBeTruthy();
        expect(screen.getByText("Diterapkan")).toBeTruthy();
        expect(screen.getByText("2")).toBeTruthy();
        expect(screen.getByText("Dilewati")).toBeTruthy();
        expect(screen.getByText("Peringatan pertama")).toBeTruthy();
        expect(screen.getByText("Peringatan kedua")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Mulai Import Baru" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Kembali ke Pengeluaran FG" })).toBeTruthy();
    });

    test("shows recovery when a completed job has no result", async () => {
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
            mutate: vi.fn((_file, options) => options.onSuccess(previewResult)),
            isPending: false,
            isError: false,
            error: null,
        } as never);
        vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({
            mutateAsync: vi.fn().mockResolvedValue({ import_id: previewResult.import_id, jobId: "job-1", state: "queued" }),
            isPending: false,
            isError: false,
            error: null,
        } as never);
        const view = render(<IssuanceImport />);
        await enterExecuteStep();
        vi.mocked(hooks.useFGIssuanceImportStatus).mockReturnValue({
            data: { import_id: previewResult.import_id, state: "completed", progress: 100 },
            isLoading: false,
            isError: false,
            isFetching: false,
            error: null,
            refetch: vi.fn(),
        } as never);
        view.rerender(<IssuanceImport />);

        expect(await screen.findByText("Hasil import tidak tersedia")).toBeTruthy();
        expect(screen.queryByText("Memproses... 100%")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Mulai Import Baru" }));
        expect(screen.getByLabelText("File CSV Pengeluaran FG")).toBeTruthy();
    });

    test("retries when the status query fails", async () => {
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
            mutate: vi.fn((_file, options) => options.onSuccess(previewResult)),
            isPending: false,
            isError: false,
            error: null,
        } as never);
        vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({
            mutateAsync: vi.fn().mockResolvedValue({ import_id: previewResult.import_id, jobId: "job-1", state: "queued" }),
            isPending: false,
            isError: false,
            error: null,
        } as never);
        const refetch = vi.fn();
        const view = render(<IssuanceImport />);
        await enterExecuteStep();
        vi.mocked(hooks.useFGIssuanceImportStatus).mockReturnValue({
            data: undefined,
            isLoading: false,
            isError: true,
            isFetching: false,
            error: new Error("Koneksi putus"),
            refetch,
        } as never);
        view.rerender(<IssuanceImport />);

        expect(screen.getByText("Koneksi putus")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        expect(refetch).toHaveBeenCalledTimes(1);
    });

    test("shows loading while the initial status request is pending", async () => {
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
            mutate: vi.fn((_file, options) => options.onSuccess(previewResult)),
            isPending: false,
            isError: false,
            error: null,
        } as never);
        vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({
            mutateAsync: vi.fn().mockResolvedValue({ import_id: previewResult.import_id, jobId: "job-1", state: "queued" }),
            isPending: false,
            isError: false,
            error: null,
        } as never);
        const view = render(<IssuanceImport />);
        await enterExecuteStep();
        vi.mocked(hooks.useFGIssuanceImportStatus).mockReturnValue({
            data: undefined,
            isLoading: true,
            isError: false,
            isFetching: true,
            error: null,
            refetch: vi.fn(),
        } as never);
        view.rerender(<IssuanceImport />);

        expect(screen.getByText("Memuat status import...")).toBeTruthy();
    });

    test("offers retry and restart when status data is unavailable", async () => {
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
            mutate: vi.fn((_file, options) => options.onSuccess(previewResult)),
            isPending: false,
            isError: false,
            error: null,
        } as never);
        vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({
            mutateAsync: vi.fn().mockResolvedValue({ import_id: previewResult.import_id, jobId: "job-1", state: "queued" }),
            isPending: false,
            isError: false,
            error: null,
        } as never);
        const refetch = vi.fn();
        const view = render(<IssuanceImport />);
        await enterExecuteStep();
        vi.mocked(hooks.useFGIssuanceImportStatus).mockReturnValue({
            data: undefined,
            isLoading: false,
            isError: false,
            isFetching: false,
            error: null,
            refetch,
        } as never);
        view.rerender(<IssuanceImport />);

        expect(screen.getByText("Status import belum tersedia")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        expect(refetch).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByRole("button", { name: "Mulai Import Baru" }));
        expect(screen.getByLabelText("File CSV Pengeluaran FG")).toBeTruthy();
    });

    test("allows restart from an unknown status", async () => {
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
            mutate: vi.fn((_file, options) => options.onSuccess(previewResult)),
            isPending: false,
            isError: false,
            error: null,
        } as never);
        vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({
            mutateAsync: vi.fn().mockResolvedValue({ import_id: previewResult.import_id, jobId: "job-1", state: "queued" }),
            isPending: false,
            isError: false,
            error: null,
        } as never);
        const view = render(<IssuanceImport />);
        await enterExecuteStep();
        vi.mocked(hooks.useFGIssuanceImportStatus).mockReturnValue({
            data: { import_id: previewResult.import_id, state: "unknown", progress: 0 },
            isLoading: false,
            isError: false,
            isFetching: false,
            error: null,
            refetch: vi.fn(),
        } as never);
        view.rerender(<IssuanceImport />);

        expect(screen.getByText("Status import tidak diketahui")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Mulai Import Baru" }));
        expect(screen.getByLabelText("File CSV Pengeluaran FG")).toBeTruthy();
    });

    test("keeps preview open and shows a non-field execute error", async () => {
        const upload = vi.fn((_file, options) => options.onSuccess(previewResult));
        const execute = vi.fn().mockRejectedValue(new ApiClientError(409, "Import masih diproses"));
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
            mutate: upload,
            isPending: false,
            isError: false,
            error: null,
        } as never);
        vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({
            mutateAsync: execute,
            isPending: false,
            isError: true,
            error: new ApiClientError(409, "Import masih diproses"),
        } as never);

        render(<IssuanceImport />);
        fireEvent.change(screen.getByLabelText("File CSV Pengeluaran FG"), {
            target: { files: [new File(["CODE,QTY\nFG-001,10"], "issuance.csv", { type: "text/csv" })] },
        });
        await screen.findByRole("button", { name: "Jalankan Import" });
        fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));

        expect((await screen.findByRole("alert")).textContent).toContain("Import masih diproses");
        expect(screen.getByRole("button", { name: "Jalankan Import" })).toBeTruthy();
    });
    test("multi preview hides selector and submits only import ID and period", async () => {
        const multi = { ...previewResult, mode: "multi", source_rows: 1, empty_cells: 1, channels: [{ code: "ONLINE", name: "Online" }, { code: "OFFLINE", name: "Offline" }], rows: [{ code: "FG-001", qty: 0, errors: [], channel_code: "ONLINE", source_row: 2 }] };
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({ mutate: vi.fn((_file, options) => options.onSuccess(multi)), isPending: false, isError: false, error: null } as never);
        const execute = vi.fn().mockResolvedValue({ import_id: previewResult.import_id, jobId: "job", state: "queued" });
        vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({ mutateAsync: execute, isPending: false } as never);
        render(<IssuanceImport />);
        fireEvent.change(screen.getByLabelText("File CSV Pengeluaran FG"), { target: { files: [new File(["SKU,ONLINE,OFFLINE\nFG-001,0,"], "multi.csv")] } });
        expect(await screen.findByText("1 Entry Tulis")).toBeTruthy();
        expect(screen.getByText("1 Baris CSV")).toBeTruthy();
        expect(screen.getByText("1 Sel Kosong")).toBeTruthy();
        expect(screen.queryByRole("combobox")).toBeNull();
        // Multi mode has no Channel field: keep the action column wide so the
        // buttons do not overlap the Periode control.
        expect(screen.getByTestId("fg-import-execute-grid").className).toContain("lg:grid-cols-[11rem_1fr]");
        fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));
        const latest = latestClosedPeriod();
        await waitFor(() => expect(execute).toHaveBeenCalledWith({ import_id: previewResult.import_id, year: latest.year, month: latest.month }));
    });

    test("preview defaults to the latest closed period and caps the picker there", async () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date("2026-11-12T05:00:00Z"));
        try {
            vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({ mutate: vi.fn((_file, options) => options.onSuccess(previewResult)), isPending: false } as never);
            render(<IssuanceImport />);
            fireEvent.change(screen.getByLabelText("File CSV Pengeluaran FG"), {
                target: { files: [new File(["CODE,QTY\nFG-001,10"], "issuance.csv", { type: "text/csv" })] },
            });
            await screen.findByRole("button", { name: "Jalankan Import" });

            fireEvent.click(screen.getByRole("button", { name: "Oktober 2026" }));
            expect((screen.getByRole("button", { name: "Okt" }) as HTMLButtonElement).disabled).toBe(false);
            expect((screen.getByRole("button", { name: "Nov" }) as HTMLButtonElement).disabled).toBe(true);
            expect((screen.getByRole("button", { name: "Tahun berikutnya" }) as HTMLButtonElement).disabled).toBe(true);
        } finally {
            vi.useRealTimers();
        }
    });

    test("legacy preview still submits its selected channel", async () => {
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({ mutate: vi.fn((_file, options) => options.onSuccess(previewResult)), isPending: false } as never);
        const execute = vi.fn().mockResolvedValue({ import_id: previewResult.import_id, jobId: "job", state: "queued" });
        vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({ mutateAsync: execute, isPending: false } as never);
        render(<IssuanceImport />);
        await enterExecuteStep();
        expect(execute).toHaveBeenCalledWith({ import_id: previewResult.import_id, year: latestClosedPeriod().year, month: latestClosedPeriod().month, channel_code: "ALL" });
    });

    test("multi result displays actual channels, period and empty cells", () => {
        vi.mocked(hooks.useFGIssuanceImportStatus).mockReturnValue({ data: { import_id: previewResult.import_id, state: "completed", progress: 100, result: { import_id: previewResult.import_id, year: 2026, month: 7, total: 2, applied: 1, skipped: 1, warnings: [], mode: "multi", channel_codes: ["ONLINE", "OFFLINE"], source_rows: 2, empty_cells: 2 } }, isLoading: false, isError: false } as never);
        render(<ProgressPanel importId={previewResult.import_id} phase="result" onCompleted={vi.fn()} onRestart={vi.fn()} onBack={vi.fn()} />);
        expect(screen.getByText("Periode: 07/2026")).toBeTruthy();
        expect(screen.getByText("Channel: ONLINE, OFFLINE")).toBeTruthy();
        expect(screen.getByText("2 Baris CSV · 2 Entry Tulis · 2 Sel Kosong (tidak diubah)")).toBeTruthy();
        expect(screen.queryByText(/Channel: ALL/)).toBeNull();
    });

});

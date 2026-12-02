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

// The wizard shows only while RM Issuance is enabled (BR4); the info page is tested in components/rm-issuance-disabled.test.tsx.
vi.mock("@/features/auth/use.auth", () => ({ useRmIssuanceEnabled: () => true }));

vi.mock("@/features/inventory/issuance/rm/import/use.import", () => ({
    useFormRMIssuanceImportUpload: vi.fn(),
    useFormRMIssuanceImportExecute: vi.fn(),
    useRMIssuanceImportStatus: vi.fn(),
}));

vi.mock("@/features/inventory/issuance/rm/use.issuance", () => ({
    useActiveChannels: () => ({ options: [{ value: "ALL", label: "ALL" }], isLoading: false }),
}));

import { RMIssuanceImport } from "@/features/inventory/issuance/rm/import/components";
import * as hooks from "@/features/inventory/issuance/rm/import/use.import";
import { ApiClientError } from "@/lib/api";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";

const previewResult = {
    import_id: "11111111-1111-4111-8111-111111111111",
    total: 1,
    valid: 1,
    invalid: 0,
    created_at: 0,
    rows: [{ barcode: "RM-001", qty: 1.5, errors: [] }],
};

function mockInitialHooks() {
    vi.mocked(hooks.useFormRMIssuanceImportUpload).mockReturnValue({
        mutate: vi.fn(),
        isPending: false,
        isError: false,
        error: null,
    } as never);
    vi.mocked(hooks.useFormRMIssuanceImportExecute).mockReturnValue({
        mutateAsync: vi.fn(),
        isPending: false,
        isError: false,
        error: null,
    } as never);
    vi.mocked(hooks.useRMIssuanceImportStatus).mockReturnValue({
        data: undefined,
        isLoading: false,
        isError: false,
        isFetching: false,
        error: null,
        refetch: vi.fn(),
    } as never);
}

describe("RMIssuanceImport", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockInitialHooks();
        navigate.mockReset();
    });

    test("renders the four-step wizard and returns to the issuance list", () => {
        render(<RMIssuanceImport />);

        expect(screen.getByRole("heading", { name: "Import Pengeluaran RM" })).toBeTruthy();
        expect(document.querySelector('[aria-current="step"]')?.textContent).toContain("Upload");
        expect(screen.getByText("Upload")).toBeTruthy();
        expect(screen.getByText("Preview")).toBeTruthy();
        expect(screen.getByText("Proses")).toBeTruthy();
        expect(screen.getByText("Selesai")).toBeTruthy();

        fireEvent.click(screen.getByRole("button", { name: "Kembali" }));
        expect(navigate).toHaveBeenCalledWith({
            to: "/inventory/issuance/rm",
            search: { page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" },
        });
    });

    test("shows CSV rules before file selection", () => {
        render(<RMIssuanceImport />);
        expect(getComputedStyle(screen.getByText("Aturan file CSV")).visibility).toBe("visible");
    });

    test("exposes an accessible CSV input", () => {
        render(<RMIssuanceImport />);

        const input = screen.getByLabelText("File CSV Pengeluaran RM");
        expect(input.getAttribute("accept")).toContain(".csv");
    });

    test("rejects a non-CSV file without requesting preview", () => {
        const mutate = vi.fn();
        vi.mocked(hooks.useFormRMIssuanceImportUpload).mockReturnValue({
            mutate,
            isPending: false,
            isError: false,
            error: null,
        } as never);

        render(<RMIssuanceImport />);
        fireEvent.change(screen.getByLabelText("File CSV Pengeluaran RM"), {
            target: { files: [new File(["x"], "issuance.xlsx", { type: "application/vnd.ms-excel" })] },
        });

        expect(mutate).not.toHaveBeenCalled();
        expect(screen.getAllByRole("alert").at(-1)?.textContent).toContain("Unggah file CSV");
    });

    test("rejects a file larger than 10 MB without requesting preview", () => {
        const mutate = vi.fn();
        vi.mocked(hooks.useFormRMIssuanceImportUpload).mockReturnValue({
            mutate,
            isPending: false,
            isError: false,
            error: null,
        } as never);
        const file = new File(["BARCODE,QTY"], "issuance.csv", { type: "text/csv" });
        Object.defineProperty(file, "size", { value: 10 * 1024 * 1024 + 1 });

        render(<RMIssuanceImport />);
        fireEvent.change(screen.getByLabelText("File CSV Pengeluaran RM"), {
            target: { files: [file] },
        });

        expect(mutate).not.toHaveBeenCalled();
        expect(screen.getAllByRole("alert").at(-1)?.textContent).toContain("Ukuran file melebihi batas 10 MB");
    });

    test("ignores dropped files while preview upload is pending", () => {
        const mutate = vi.fn();
        vi.mocked(hooks.useFormRMIssuanceImportUpload).mockReturnValue({
            mutate,
            isPending: true,
            isError: false,
            error: null,
        } as never);

        render(<RMIssuanceImport />);
        fireEvent.drop(screen.getByTestId("rm-issuance-import-dropzone"), {
            dataTransfer: {
                files: [new File(["BARCODE,QTY\nRM-001,1.5"], "issuance.csv", { type: "text/csv" })],
            },
        });

        expect(mutate).not.toHaveBeenCalled();
    });

    test("shows an upload API error and stays on the upload step", () => {
        vi.mocked(hooks.useFormRMIssuanceImportUpload).mockReturnValue({
            mutate: vi.fn(),
            isPending: false,
            isError: true,
            error: new ApiClientError(400, "Format CSV tidak valid"),
        } as never);

        render(<RMIssuanceImport />);

        expect(screen.getAllByRole("alert").at(-1)?.textContent).toContain("Format CSV tidak valid");
        expect(screen.getByLabelText("File CSV Pengeluaran RM")).toBeTruthy();
    });

    test("opens preview when a CSV file is dropped", async () => {
        const mutate = vi.fn((_file, options) => options.onSuccess(previewResult));
        vi.mocked(hooks.useFormRMIssuanceImportUpload).mockReturnValue({
            mutate,
            isPending: false,
            isError: false,
            error: null,
        } as never);

        render(<RMIssuanceImport />);
        fireEvent.drop(screen.getByTestId("rm-issuance-import-dropzone"), {
            dataTransfer: {
                files: [new File(["BARCODE,QTY\nRM-001,1.5"], "issuance.csv", { type: "text/csv" })],
            },
        });

        await waitFor(() => expect(screen.getByText("1 Valid")).toBeTruthy());
        expect(screen.getByText("Preview").className).toContain("text-primary");
    });

    test("renders summary badges and row status labels after upload", async () => {
        const mutate = vi.fn((_file, options) => options.onSuccess(previewResult));
        vi.mocked(hooks.useFormRMIssuanceImportUpload).mockReturnValue({
            mutate,
            isPending: false,
            isError: false,
            error: null,
        } as never);

        render(<RMIssuanceImport />);
        fireEvent.drop(screen.getByTestId("rm-issuance-import-dropzone"), {
            dataTransfer: {
                files: [new File(["BARCODE,QTY\nRM-001,1.5"], "issuance.csv", { type: "text/csv" })],
            },
        });

        await waitFor(() => expect(screen.getByText("1 Baris")).toBeTruthy());
        expect(screen.getByText("1 Valid")).toBeTruthy();
        expect(screen.queryByText("0 Invalid")).toBeNull();
        expect(screen.getByLabelText("Baris valid")).toBeTruthy();
        expect(screen.getByText("RM-001")).toBeTruthy();
        expect(screen.getByText("1.5")).toBeTruthy();
        expect(screen.getByLabelText("Periode")).toBeTruthy();
        expect(screen.getByText("Channel")).toBeTruthy();
    });

    test("preview defaults to the latest closed period and caps the picker there", async () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date("2026-11-12T05:00:00Z"));
        try {
            vi.mocked(hooks.useFormRMIssuanceImportUpload).mockReturnValue({
                mutate: vi.fn((_file, options) => options.onSuccess(previewResult)),
                isPending: false,
            } as never);
            render(<RMIssuanceImport />);
            fireEvent.change(screen.getByLabelText("File CSV Pengeluaran RM"), {
                target: { files: [new File(["BARCODE,QTY\nRM-001,1.5"], "issuance.csv", { type: "text/csv" })] },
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

    test("execute sends the latest closed period by default", async () => {
        const execute = vi.fn().mockResolvedValue({ import_id: previewResult.import_id, jobId: "job", state: "queued" });
        vi.mocked(hooks.useFormRMIssuanceImportUpload).mockReturnValue({
            mutate: vi.fn((_file, options) => options.onSuccess(previewResult)),
            isPending: false,
        } as never);
        vi.mocked(hooks.useFormRMIssuanceImportExecute).mockReturnValue({ mutateAsync: execute, isPending: false } as never);
        render(<RMIssuanceImport />);
        fireEvent.change(screen.getByLabelText("File CSV Pengeluaran RM"), {
            target: { files: [new File(["BARCODE,QTY\nRM-001,1.5"], "issuance.csv", { type: "text/csv" })] },
        });
        await screen.findByRole("button", { name: "Jalankan Import" });
        fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));

        const latest = latestClosedPeriod();
        await waitFor(() => expect(execute).toHaveBeenCalledWith({ import_id: previewResult.import_id, year: latest.year, month: latest.month, channel_code: "ALL" }));
    });

    test("renders invalid preview rows and each validation message", async () => {
        const invalidPreview = {
            ...previewResult,
            total: 1,
            valid: 0,
            invalid: 1,
            rows: [{ barcode: "RM-X", qty: 0, errors: ["RM tidak ditemukan", "Qty tidak valid"] }],
        };
        vi.mocked(hooks.useFormRMIssuanceImportUpload).mockReturnValue({
            mutate: vi.fn((_file, options) => options.onSuccess(invalidPreview)),
            isPending: false,
            isError: false,
            error: null,
        } as never);

        render(<RMIssuanceImport />);
        fireEvent.change(screen.getByLabelText("File CSV Pengeluaran RM"), {
            target: { files: [new File(["BARCODE,QTY\nRM-X,0"], "issuance.csv", { type: "text/csv" })] },
        });

        expect(await screen.findByText("1 Invalid")).toBeTruthy();
        expect(screen.getByLabelText("Baris tidak valid")).toBeTruthy();
        expect(screen.getByText("RM tidak ditemukan")).toBeTruthy();
        expect(screen.getByText("Qty tidak valid")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Jalankan Import" }).hasAttribute("disabled")).toBe(true);
    });

    test("returns to upload when Ganti File is selected", async () => {
        vi.mocked(hooks.useFormRMIssuanceImportUpload).mockReturnValue({
            mutate: vi.fn((_file, options) => options.onSuccess(previewResult)),
            isPending: false,
            isError: false,
            error: null,
        } as never);

        render(<RMIssuanceImport />);
        fireEvent.change(screen.getByLabelText("File CSV Pengeluaran RM"), {
            target: { files: [new File(["BARCODE,QTY\nRM-001,1.5"], "issuance.csv", { type: "text/csv" })] },
        });
        fireEvent.click(await screen.findByRole("button", { name: "Ganti File" }));

        expect(screen.getByLabelText("File CSV Pengeluaran RM")).toBeTruthy();
        expect(document.querySelector('[aria-current="step"]')?.textContent).toContain("Upload");
    });
});

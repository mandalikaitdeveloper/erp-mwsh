/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/features/inventory/fg/issuance/import/use.import", () => ({
    useFormFGIssuanceImportUpload: vi.fn(),
    useFormFGIssuanceImportExecute: vi.fn(),
    useFGIssuanceImportStatus: vi.fn(),
}));

vi.mock("@/features/inventory/fg/issuance/use.issuance", () => ({
    useActiveChannels: () => ({ options: [{ value: "ALL", label: "ALL" }], isLoading: false }),
}));

import { IssuanceImport } from "@/features/inventory/fg/issuance/import/components";
import * as hooks from "@/features/inventory/fg/issuance/import/use.import";

const previewResult = {
    import_id: "11111111-1111-4111-8111-111111111111",
    total: 1,
    valid: 1,
    invalid: 0,
    created_at: 0,
    rows: [{ code: "FG-001", qty: 10, errors: [] }],
};

describe("IssuanceImport", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(hooks.useFGIssuanceImportStatus).mockReturnValue({ data: undefined } as never);
    });

    test("shows the upload panel first", () => {
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({ mutate: vi.fn(), isPending: false, isError: false } as never);
        vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({ mutateAsync: vi.fn(), isPending: false, isError: false } as never);

        render(<IssuanceImport />);

        expect(screen.getByText("Pilih File")).toBeTruthy();
    });

    test("transitions to the preview table after a successful upload", async () => {
        const uploadMutate = vi.fn((_file, options) => options.onSuccess(previewResult));
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({ mutate: uploadMutate, isPending: false, isError: false } as never);
        vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({ mutateAsync: vi.fn(), isPending: false, isError: false } as never);

        render(<IssuanceImport />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        fireEvent.change(input, { target: { files: [new File(["CODE,QTY\nFG-001,10"], "x.csv", { type: "text/csv" })] } });

        await waitFor(() => expect(screen.getByText(/1 baris valid/)).toBeTruthy());
        expect(screen.getByRole("button", { name: "Ganti File" })).toBeTruthy();
    });

    test("returns to upload when Ganti File is selected", async () => {
        const uploadMutate = vi.fn((_file, options) => options.onSuccess(previewResult));
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({ mutate: uploadMutate, isPending: false, isError: false } as never);
        vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({ mutateAsync: vi.fn(), isPending: false, isError: false } as never);

        render(<IssuanceImport />);
        fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
            target: { files: [new File(["CODE,QTY\nFG-001,10"], "x.csv", { type: "text/csv" })] },
        });
        await waitFor(() => screen.getByRole("button", { name: "Ganti File" }));
        fireEvent.click(screen.getByRole("button", { name: "Ganti File" }));

        expect(screen.getByRole("button", { name: "Pilih File" })).toBeTruthy();
    });

    test("transitions to the progress panel after execute succeeds", async () => {
        const uploadMutate = vi.fn((_file, options) => options.onSuccess(previewResult));
        const executeMutate = vi.fn().mockResolvedValue({ import_id: previewResult.import_id, jobId: "job-1", state: "queued" });
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({ mutate: uploadMutate, isPending: false, isError: false } as never);
        vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({ mutateAsync: executeMutate, isPending: false, isError: false } as never);
        vi.mocked(hooks.useFGIssuanceImportStatus).mockReturnValue({ data: { import_id: previewResult.import_id, state: "active", progress: 40 } } as never);

        render(<IssuanceImport />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        fireEvent.change(input, { target: { files: [new File(["CODE,QTY\nFG-001,10"], "x.csv", { type: "text/csv" })] } });
        await waitFor(() => screen.getByText("Jalankan Import"));
        fireEvent.click(screen.getByText("Jalankan Import"));

        await waitFor(() => expect(screen.getByText(/Memproses/)).toBeTruthy());
    });

    test("renders loading, query error with retry, and unknown status", () => {
        const uploadMutate = vi.fn((_file, options) => options.onSuccess(previewResult));
        const executeMutate = vi.fn().mockResolvedValue({ import_id: previewResult.import_id, jobId: "job-1", state: "queued" });
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({ mutate: uploadMutate, isPending: false, isError: false } as never);
        vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({ mutateAsync: executeMutate, isPending: false, isError: false } as never);
        const refetch = vi.fn();
        vi.mocked(hooks.useFGIssuanceImportStatus).mockReturnValue({ data: undefined, isLoading: true, isError: false, refetch } as never);

        const { rerender } = render(<IssuanceImport />);
        fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
            target: { files: [new File(["CODE,QTY\nFG-001,10"], "x.csv", { type: "text/csv" })] },
        });
        fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));
        return waitFor(() => expect(screen.getByText("Memuat status import...")).toBeTruthy()).then(() => {
            vi.mocked(hooks.useFGIssuanceImportStatus).mockReturnValue({ data: undefined, isLoading: false, isError: true, error: new Error("Koneksi putus"), refetch } as never);
            rerender(<IssuanceImport />);
            expect(screen.getByText("Koneksi putus")).toBeTruthy();
            fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
            expect(refetch).toHaveBeenCalledTimes(1);

            vi.mocked(hooks.useFGIssuanceImportStatus).mockReturnValue({ data: { import_id: previewResult.import_id, state: "unknown", progress: 0 }, isLoading: false, isError: false, refetch } as never);
            rerender(<IssuanceImport />);
            expect(screen.getByText("Status import tidak diketahui")).toBeTruthy();
        });
    });

    test("renders every completion warning and starts a new import", async () => {
        const uploadMutate = vi.fn((_file, options) => options.onSuccess(previewResult));
        const executeMutate = vi.fn().mockResolvedValue({ import_id: previewResult.import_id, jobId: "job-1", state: "queued" });
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({ mutate: uploadMutate, isPending: false, isError: false } as never);
        vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({ mutateAsync: executeMutate, isPending: false, isError: false } as never);
        vi.mocked(hooks.useFGIssuanceImportStatus).mockReturnValue({
            data: {
                import_id: previewResult.import_id,
                state: "completed",
                progress: 100,
                result: { applied: 1, skipped: 2, warnings: ["Peringatan pertama", "Peringatan kedua"] },
            },
            isLoading: false,
            isError: false,
            refetch: vi.fn(),
        } as never);

        render(<IssuanceImport />);
        fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
            target: { files: [new File(["CODE,QTY\nFG-001,10"], "x.csv", { type: "text/csv" })] },
        });
        await waitFor(() => screen.getByRole("button", { name: "Jalankan Import" }));
        fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));

        await waitFor(() => expect(screen.getByText("Peringatan pertama")).toBeTruthy());
        expect(screen.getByText("Peringatan kedua")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Mulai Import Baru" }));
        expect(screen.getByRole("button", { name: "Pilih File" })).toBeTruthy();
    });
});

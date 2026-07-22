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
    import_id: "job-1",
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
        vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({ mutate: vi.fn(), isPending: false, isError: false } as never);

        render(<IssuanceImport />);

        expect(screen.getByText("Pilih File")).toBeTruthy();
    });

    test("transitions to the preview table after a successful upload", async () => {
        const uploadMutate = vi.fn((_file, options) => options.onSuccess(previewResult));
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({ mutate: uploadMutate, isPending: false, isError: false } as never);
        vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({ mutate: vi.fn(), isPending: false, isError: false } as never);

        render(<IssuanceImport />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        fireEvent.change(input, { target: { files: [new File(["CODE,QTY\nFG-001,10"], "x.csv", { type: "text/csv" })] } });

        await waitFor(() => expect(screen.getByText(/1 baris valid/)).toBeTruthy());
    });

    test("transitions to the progress panel after execute succeeds", async () => {
        const uploadMutate = vi.fn((_file, options) => options.onSuccess(previewResult));
        const executeMutate = vi.fn((_body, options) => options.onSuccess({ import_id: "job-1", jobId: "job-1", state: "queued" }));
        vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({ mutate: uploadMutate, isPending: false, isError: false } as never);
        vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({ mutate: executeMutate, isPending: false, isError: false } as never);
        vi.mocked(hooks.useFGIssuanceImportStatus).mockReturnValue({ data: { import_id: "job-1", state: "active", progress: 40 } } as never);

        render(<IssuanceImport />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        fireEvent.change(input, { target: { files: [new File(["CODE,QTY\nFG-001,10"], "x.csv", { type: "text/csv" })] } });
        await waitFor(() => screen.getByText("Jalankan Import"));
        fireEvent.click(screen.getByText("Jalankan Import"));

        await waitFor(() => expect(screen.getByText(/Memproses/)).toBeTruthy());
    });
});

/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { createStore, Provider } from "jotai";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { rmIssuanceDisabledAtom } from "@/features/auth/auth.store";
import { seedRmIssuance } from "../rm-issuance-flag";

const navigate = vi.fn();
vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        useNavigate: () => navigate,
        Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
    };
});

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => true, hasAny: () => true, hasAll: () => true }),
}));

vi.mock("@/features/inventory/issuance/rm/use.issuance", () => ({
    useActionIssuanceReport: () => ({ exportCsvSnapshot: vi.fn(), printPdfSnapshot: vi.fn(), isPending: false }),
    useActionIssuanceRekapReport: () => ({ exportCsvSnapshot: vi.fn(), printPdfSnapshot: vi.fn(), isPending: false }),
    buildIssuanceReportRequest: vi.fn(),
    buildIssuanceRekapReportRequest: vi.fn(),
    useRMIssuanceTableState: vi.fn(),
    useRMIssuanceQuery: vi.fn(),
    useRMIssuanceRekapTableState: vi.fn(),
    useRMIssuanceRekapQuery: vi.fn(),
    useActionRMIssuance: vi.fn(),
    useActiveChannels: vi.fn(),
    useAllChannels: vi.fn(),
    useFormRMIssuance: vi.fn(),
    useRMIssuanceRekap: vi.fn(),
}));

vi.mock("@/features/inventory/issuance/rm/import/use.import", () => ({
    useFormRMIssuanceImportUpload: vi.fn(),
    useFormRMIssuanceImportExecute: vi.fn(),
    useRMIssuanceImportStatus: vi.fn(),
}));

import { RMIssuanceList } from "@/features/inventory/issuance/rm/components";
import { RMIssuanceRekap } from "@/features/inventory/issuance/rm/components/rekap";
import { RMIssuanceImport } from "@/features/inventory/issuance/rm/import/components";
import { RMIssuanceDisabled } from "@/features/auth/components/rm-issuance-disabled";
import * as issuanceHooks from "@/features/inventory/issuance/rm/use.issuance";
import * as importHooks from "@/features/inventory/issuance/rm/import/use.import";

const INFO = "RM Issuance nonaktif karena FG Forecast aktif";
const PREVIEW = {
    import_id: "11111111-1111-4111-8111-111111111111",
    total: 1,
    valid: 1,
    invalid: 0,
    created_at: 0,
    rows: [{ rm_slug: "rm-1", barcode: "RM-001", qty: 1.5, errors: [] }],
};

function renderWith(ui: ReactNode, enabled: boolean | undefined) {
    const store = createStore();
    seedRmIssuance(store, enabled);
    const view = render(<Provider store={store}>{ui}</Provider>);
    return { store, ...view };
}

function expectInfoPageOnly() {
    expect(screen.getByRole("alert").textContent).toContain(INFO);
    expect(screen.getByRole("alert").textContent).toContain("Kebutuhan RM dihitung dari FG Forecast dan BOM.");
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
}

beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(issuanceHooks.useRMIssuanceTableState).mockReturnValue({
        search: "", setSearch: vi.fn(), sortBy: "total_qty", sortOrder: "desc", onSort: vi.fn(),
        queryParams: { take: 10, page: 1, sortBy: "total_qty", sortOrder: "desc" },
        patch: vi.fn(), setPage: vi.fn(), setPageSize: vi.fn(), setChannel: vi.fn(), setStartPeriod: vi.fn(), setEndPeriod: vi.fn(),
        resetFilters: vi.fn(), hasActiveFilters: false, channel_code: undefined,
    } as never);
    vi.mocked(issuanceHooks.useRMIssuanceQuery).mockReturnValue({
        data: [], meta: { items: [], total: 0, page: 1, take: 10 }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn(),
    } as never);
    vi.mocked(issuanceHooks.useRMIssuanceRekapTableState).mockReturnValue({
        search: "", setSearch: vi.fn(), sortBy: "total_qty", sortOrder: "desc", onSort: vi.fn(),
        queryParams: { year: 2026, month: 7, page: 1, take: 25, sortBy: "total_qty", sortOrder: "desc" },
        patch: vi.fn(), setPage: vi.fn(), setPageSize: vi.fn(), setPeriod: vi.fn(), resetFilters: vi.fn(), hasActiveFilters: false,
    } as never);
    vi.mocked(issuanceHooks.useRMIssuanceRekapQuery).mockReturnValue({
        data: [], meta: { items: [], total: 0, year: 2026, month: 7 }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn(),
    } as never);
    vi.mocked(issuanceHooks.useActionRMIssuance).mockReturnValue({
        lock: { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false },
        exportCsv: { mutate: vi.fn(), isPending: false },
        exportRekapCsv: { mutate: vi.fn(), isPending: false },
    } as never);
    vi.mocked(issuanceHooks.useActiveChannels).mockReturnValue({ options: [{ value: "ALL", label: "ALL" }], isLoading: false, isError: false });
    vi.mocked(issuanceHooks.useAllChannels).mockReturnValue({ channels: [], isLoading: false, isError: false });
    vi.mocked(issuanceHooks.useFormRMIssuance).mockReturnValue({ saveBulk: { mutateAsync: vi.fn(), isPending: false } } as never);
    vi.mocked(issuanceHooks.useRMIssuanceRekap).mockReturnValue({ data: undefined, isLoading: false, isError: false } as never);
    vi.mocked(importHooks.useFormRMIssuanceImportUpload).mockReturnValue({ mutate: vi.fn(), isPending: false, isError: false, error: null } as never);
    vi.mocked(importHooks.useFormRMIssuanceImportExecute).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never);
    vi.mocked(importHooks.useRMIssuanceImportStatus).mockReturnValue({
        data: undefined, isLoading: false, isError: false, isFetching: false, error: null, refetch: vi.fn(),
    } as never);
});

describe("RMIssuanceDisabled (BR4, AC12)", () => {
    test("is an info Alert with the heading and no action", () => {
        render(<RMIssuanceDisabled title="Pengeluaran RM" />);

        expect(screen.getByRole("heading", { name: "Pengeluaran RM" })).toBeTruthy();
        expectInfoPageOnly();
    });

    test("shows the title it receives", () => {
        render(<RMIssuanceDisabled title="Item RM" />);

        expect(screen.getByRole("heading", { name: "Item RM" })).toBeTruthy();
        expectInfoPageOnly();
    });
});

describe("AC12: flag false shows the info page on all three URLs and runs no query", () => {
    test.each([undefined, false])("/inventory/issuance/rm with the flag %s", (flag) => {
        renderWith(<RMIssuanceList />, flag);

        expectInfoPageOnly();
        expect(issuanceHooks.useRMIssuanceQuery).not.toHaveBeenCalled();
        expect(issuanceHooks.useRMIssuanceTableState).not.toHaveBeenCalled();
        expect(issuanceHooks.useActiveChannels).not.toHaveBeenCalled();
    });

    test("/inventory/issuance/rm/rekap", () => {
        renderWith(<RMIssuanceRekap />, false);

        expectInfoPageOnly();
        expect(issuanceHooks.useRMIssuanceRekapQuery).not.toHaveBeenCalled();
        expect(issuanceHooks.useRMIssuanceRekapTableState).not.toHaveBeenCalled();
    });

    test("/inventory/issuance/rm/import without an import in progress", () => {
        renderWith(<RMIssuanceImport />, false);

        expectInfoPageOnly();
        expect(importHooks.useFormRMIssuanceImportUpload).not.toHaveBeenCalled();
        expect(importHooks.useRMIssuanceImportStatus).not.toHaveBeenCalled();
    });

    test("flag true: the list and the rekap render their own screens, not the info page", () => {
        const list = renderWith(<RMIssuanceList />, true);
        expect(screen.queryByText(INFO)).toBeNull();
        expect(screen.getByRole("button", { name: /Catat/ })).toBeTruthy();
        list.unmount();

        renderWith(<RMIssuanceRekap />, true);
        expect(screen.queryByText(INFO)).toBeNull();
        expect(issuanceHooks.useRMIssuanceRekapQuery).toHaveBeenCalled();
    });

    test("the list turns into the info page when the flag turns false while it is open", () => {
        const { store } = renderWith(<RMIssuanceList />, true);
        expect(screen.getByRole("button", { name: /Catat/ })).toBeTruthy();

        act(() => store.set(rmIssuanceDisabledAtom));

        expectInfoPageOnly();
    });
});

describe("import wizard while the flag turns false", () => {
    function dropCsv() {
        fireEvent.drop(screen.getByTestId("rm-issuance-import-dropzone"), {
            dataTransfer: { files: [new File(["BARCODE,QTY\nRM-001,1.5"], "issuance.csv", { type: "text/csv" })] },
        });
    }

    test("a preview that is open turns into the info page (nothing was queued)", () => {
        vi.mocked(importHooks.useFormRMIssuanceImportUpload).mockReturnValue({
            mutate: vi.fn((_file, options) => options.onSuccess(PREVIEW)), isPending: false, isError: false, error: null,
        } as never);
        const { store } = renderWith(<RMIssuanceImport />, true);
        dropCsv();
        expect(screen.getByRole("button", { name: "Jalankan Import" })).toBeTruthy();

        act(() => store.set(rmIssuanceDisabledAtom));

        expectInfoPageOnly();
    });

    test("AC36: the panel of a queued import keeps 'Import dibatalkan' after the flag turns false, and offers no restart", () => {
        const execute = vi.fn().mockResolvedValue({ import_id: PREVIEW.import_id, jobId: "job", state: "queued" });
        vi.mocked(importHooks.useFormRMIssuanceImportUpload).mockReturnValue({
            mutate: vi.fn((_file, options) => options.onSuccess(PREVIEW)), isPending: false, isError: false, error: null,
        } as never);
        vi.mocked(importHooks.useFormRMIssuanceImportExecute).mockReturnValue({ mutateAsync: execute, isPending: false } as never);
        vi.mocked(importHooks.useRMIssuanceImportStatus).mockReturnValue({
            data: { import_id: PREVIEW.import_id, state: "active", progress: 10 },
            isLoading: false, isError: false, isFetching: false, error: null, refetch: vi.fn(),
        } as never);
        const { store, rerender } = renderWith(<RMIssuanceImport />, true);
        dropCsv();
        fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));

        return screen.findByText(/Memproses/).then(() => {
            // the worker rejected the job; the flag turns false in the same session
            vi.mocked(importHooks.useRMIssuanceImportStatus).mockReturnValue({
                data: { import_id: PREVIEW.import_id, state: "failed", progress: 0, failedReason: "RM_ISSUANCE_DISABLED", attemptsMade: 1 },
                isLoading: false, isError: false, isFetching: false, error: null, refetch: vi.fn(),
            } as never);
            act(() => store.set(rmIssuanceDisabledAtom));
            rerender(<Provider store={store}><RMIssuanceImport /></Provider>);

            expect(screen.getByText("Import dibatalkan: RM Issuance nonaktif karena FG Forecast aktif.")).toBeTruthy();
            expect(screen.queryByRole("button", { name: /Mulai Import Baru/ })).toBeNull();
            expect(screen.queryByText(INFO)).toBeNull();
            expect(screen.getByRole("button", { name: "Kembali" })).toBeTruthy();
        });
    });

    test("a failed import with another reason keeps the restart button", () => {
        vi.mocked(importHooks.useRMIssuanceImportStatus).mockReturnValue({
            data: { import_id: PREVIEW.import_id, state: "failed", progress: 0, failedReason: "IMPORT_FAILED" },
            isLoading: false, isError: false, isFetching: false, error: null, refetch: vi.fn(),
        } as never);
        const execute = vi.fn().mockResolvedValue({ import_id: PREVIEW.import_id, jobId: "job", state: "queued" });
        vi.mocked(importHooks.useFormRMIssuanceImportUpload).mockReturnValue({
            mutate: vi.fn((_file, options) => options.onSuccess(PREVIEW)), isPending: false, isError: false, error: null,
        } as never);
        vi.mocked(importHooks.useFormRMIssuanceImportExecute).mockReturnValue({ mutateAsync: execute, isPending: false } as never);
        renderWith(<RMIssuanceImport />, true);
        dropCsv();
        fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));

        return screen.findByRole("button", { name: /Mulai Import Baru/ });
    });
});

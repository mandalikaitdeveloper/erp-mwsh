/** @vitest-environment jsdom */
import type { AnchorHTMLAttributes, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const channelHooks = vi.hoisted(() => ({
    useIssuanceChannelQuery: vi.fn(),
    useIssuanceChannelTableState: vi.fn(),
    useActionIssuanceChannel: vi.fn(),
}));
const fgHooks = vi.hoisted(() => ({
    useIssuanceQuery: vi.fn(),
    useIssuanceTableState: vi.fn(),
    useActiveChannels: vi.fn(),
    useActionIssuanceReport: vi.fn(),
    buildIssuanceReportRequest: vi.fn(),
    useIssuanceRekapQuery: vi.fn(),
    useIssuanceRekapTableState: vi.fn(),
    useAllChannels: vi.fn(),
    useActionIssuanceRekapReport: vi.fn(),
    buildIssuanceRekapReportRequest: vi.fn(),
}));
const rmHooks = vi.hoisted(() => ({
    useRMIssuanceQuery: vi.fn(),
    useRMIssuanceTableState: vi.fn(),
    useRMIssuanceRekapQuery: vi.fn(),
    useRMIssuanceRekapTableState: vi.fn(),
    useActiveChannels: vi.fn(),
    useAllChannels: vi.fn(),
    useActionRMIssuance: vi.fn(),
    useActionIssuanceReport: vi.fn(),
    useActionIssuanceRekapReport: vi.fn(),
    buildIssuanceReportRequest: vi.fn(),
    buildIssuanceRekapReportRequest: vi.fn(),
}));

vi.mock("@/features/inventory/issuance/channel/use.channel", () => channelHooks);
vi.mock("@/features/inventory/issuance/fg/use.issuance", () => fgHooks);
vi.mock("@/features/inventory/issuance/rm/use.issuance", () => rmHooks);
vi.mock("@/features/inventory/issuance/channel/components/channel-form-dialog", () => ({ ChannelFormDialog: () => null }));
vi.mock("@/features/inventory/issuance/fg/components/form/bulk-save-dialog", () => ({ BulkSaveDialog: () => null }));
vi.mock("@/features/inventory/issuance/fg/components/form/lock-dialog", () => ({ LockDialog: () => null }));
vi.mock("@/features/inventory/issuance/rm/components/form/bulk-save-dialog", () => ({ BulkSaveDialog: () => null }));
vi.mock("@/features/inventory/issuance/rm/components/form/lock-dialog", () => ({ LockDialog: () => null }));
vi.mock("@/features/auth/use.auth", () => ({ useRmIssuanceEnabled: () => true }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => true, hasAny: () => true, hasAll: () => true }),
}));
vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => vi.fn(),
    Link: ({ children, to, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { children: ReactNode; to: string }) => (
        <a href={to} {...props}>{children}</a>
    ),
}));

import { ChannelManager } from "@/features/inventory/issuance/channel/components";
import { IssuanceList } from "@/features/inventory/issuance/fg/components";
import { IssuanceRekap } from "@/features/inventory/issuance/fg/components/rekap";
import { RMIssuanceList } from "@/features/inventory/issuance/rm/components";
import { RMIssuanceRekap } from "@/features/inventory/issuance/rm/components/rekap";

const refetch = vi.fn();

function failedQuery() {
    return { data: [], meta: undefined, isLoading: false, isFetching: false, isError: true, refetch };
}

function tableState(queryParams: Record<string, unknown>) {
    return {
        search: "", setSearch: vi.fn(), sortBy: "total_qty", sortOrder: "desc", onSort: vi.fn(),
        queryParams, patch: vi.fn(), setPage: vi.fn(), setPageSize: vi.fn(), setPeriod: vi.fn(), setActive: vi.fn(),
        setChannel: vi.fn(), resetFilters: vi.fn(), hasActiveFilters: false, is_active: undefined, channel_code: undefined,
    };
}

const reportActions = { exportCsvSnapshot: vi.fn(), printPdfSnapshot: vi.fn(), isPending: false };
const rekapQueryParams = { year: 2026, month: 7, page: 1, take: 25, sortBy: "total_qty", sortOrder: "desc" };

beforeEach(() => {
    channelHooks.useIssuanceChannelQuery.mockReturnValue(failedQuery());
    channelHooks.useIssuanceChannelTableState.mockReturnValue(tableState({ page: 1, take: 20 }));
    channelHooks.useActionIssuanceChannel.mockReturnValue({ deleteChannel: { mutate: vi.fn(), isPending: false } });

    fgHooks.useIssuanceQuery.mockReturnValue(failedQuery());
    fgHooks.useIssuanceTableState.mockReturnValue(tableState({ take: 10, page: 1, sortBy: "total_qty", sortOrder: "desc" }));
    fgHooks.useActiveChannels.mockReturnValue({ options: [], isLoading: false, isError: false });
    fgHooks.useActionIssuanceReport.mockReturnValue(reportActions);
    fgHooks.useIssuanceRekapQuery.mockReturnValue(failedQuery());
    fgHooks.useIssuanceRekapTableState.mockReturnValue(tableState(rekapQueryParams));
    fgHooks.useAllChannels.mockReturnValue({ channels: [], isLoading: false, isError: false });
    fgHooks.useActionIssuanceRekapReport.mockReturnValue(reportActions);

    rmHooks.useRMIssuanceQuery.mockReturnValue(failedQuery());
    rmHooks.useRMIssuanceTableState.mockReturnValue(tableState({ take: 10, page: 1, sortBy: "total_qty", sortOrder: "desc" }));
    rmHooks.useRMIssuanceRekapQuery.mockReturnValue(failedQuery());
    rmHooks.useRMIssuanceRekapTableState.mockReturnValue(tableState(rekapQueryParams));
    rmHooks.useActiveChannels.mockReturnValue({ options: [], isLoading: false, isError: false });
    rmHooks.useAllChannels.mockReturnValue({ channels: [], isLoading: false, isError: false });
    rmHooks.useActionRMIssuance.mockReturnValue({
        lock: { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false },
        exportCsv: { mutate: vi.fn(), isPending: false },
        exportRekapCsv: { mutate: vi.fn(), isPending: false },
    });
    rmHooks.useActionIssuanceReport.mockReturnValue(reportActions);
    rmHooks.useActionIssuanceRekapReport.mockReturnValue(reportActions);
});

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

// Rows 12 to 15 of the design table D3 (BR3). The page title and the filters stay outside the error branch.
const SCREENS: Array<{ name: string; Screen: () => ReactNode; title: string; text: string; filter: string }> = [
    {
        name: "Channel Pengeluaran FG",
        Screen: ChannelManager,
        title: "Channel Pengeluaran FG",
        text: "Gagal memuat data channel pengeluaran FG. Silakan coba lagi.",
        filter: "Aktif",
    },
    {
        name: "Pengeluaran FG",
        Screen: IssuanceList,
        title: "Pengeluaran FG",
        text: "Gagal memuat data pengeluaran FG. Silakan coba lagi.",
        filter: "Cari nama produk...",
    },
    {
        name: "Rekap Pengeluaran FG",
        Screen: IssuanceRekap,
        title: "Rekap Pengeluaran FG",
        text: "Gagal memuat data rekap pengeluaran FG. Silakan coba lagi.",
        filter: "Cari nama produk...",
    },
    {
        name: "Pengeluaran RM",
        Screen: RMIssuanceList,
        title: "Pengeluaran RM",
        text: "Gagal memuat data pengeluaran RM. Silakan coba lagi.",
        filter: "Cari nama atau barcode...",
    },
    {
        name: "Rekap Pengeluaran RM",
        Screen: RMIssuanceRekap,
        title: "Rekap Pengeluaran RM",
        text: "Gagal memuat data rekap pengeluaran RM. Silakan coba lagi.",
        filter: "Cari nama atau barcode...",
    },
];

describe("issuance list screens show an in-table load error (BR3)", () => {
    for (const { name, Screen, title, text, filter } of SCREENS) {
        it(`${name}: shows the exact text and keeps the page title and the filters`, () => {
            render(<Screen />);

            expect(screen.getByText(text)).toBeTruthy();
            expect(screen.getByRole("heading", { level: 1, name: title })).toBeTruthy();
            if (filter.startsWith("Cari")) expect(screen.getByPlaceholderText(filter)).toBeTruthy();
            else expect(screen.getByRole("button", { name: filter })).toBeTruthy();
        });

        it(`${name}: Coba Lagi calls refetch of the screen query`, () => {
            render(<Screen />);

            fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));

            expect(refetch).toHaveBeenCalledTimes(1);
        });
    }
});

describe("FG issuance list keeps its table during a background refetch (FU04)", () => {
    it("shows the table, not the skeleton, while data is fetching again", () => {
        fgHooks.useIssuanceQuery.mockReturnValue({ data: [], meta: { total: 0 }, isLoading: false, isFetching: true, isError: false, refetch });
        const { container } = render(<IssuanceList />);

        expect(container.querySelector('[data-slot="skeleton"]')).toBeNull();
        expect(screen.queryByText("Gagal memuat data pengeluaran FG. Silakan coba lagi.")).toBeNull();
    });

    it("shows the skeleton on the first load", () => {
        fgHooks.useIssuanceQuery.mockReturnValue({ data: [], meta: undefined, isLoading: true, isFetching: true, isError: false, refetch });
        const { container } = render(<IssuanceList />);

        expect(container.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    });
});

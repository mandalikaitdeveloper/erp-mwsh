/** @vitest-environment jsdom */
import type { AnchorHTMLAttributes, ReactNode } from "react";
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/features/inventory/issuance/rm/use.issuance", () => ({
    useActionIssuanceReport: () => ({ exportCsvSnapshot: vi.fn(), printPdfSnapshot: vi.fn(), isPending: false }),
    useActionIssuanceRekapReport: () => ({ exportCsvSnapshot: vi.fn(), printPdfSnapshot: vi.fn(), isPending: false }),
    buildIssuanceReportRequest: vi.fn(),
    buildIssuanceRekapReportRequest: vi.fn(),
    useRMIssuanceRekapQuery: vi.fn(),
    useRMIssuanceRekapTableState: vi.fn(),
    useActionRMIssuance: vi.fn(),
    useAllChannels: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => vi.fn(),
    Link: ({ children, to, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { children: ReactNode; to: string }) => (
        <a href={to} {...props}>{children}</a>
    ),
}));

// The rekap screen shows only while RM Issuance is enabled (BR4); the info page is tested in rm-issuance-disabled.test.tsx.
vi.mock("@/features/auth/use.auth", () => ({ useRmIssuanceEnabled: () => true }));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => true, hasAny: () => true, hasAll: () => true }),
}));

import { RMIssuanceRekap } from "@/features/inventory/issuance/rm/components/rekap";
import * as hooks from "@/features/inventory/issuance/rm/use.issuance";

const sampleRow = {
    rm_slug: "rm-1", rm_barcode: "RM-1", rm_name: "Material 1", rm_unit: "L",
    channels: [{ channel_code: "WEB", channel_name: "Web", qty: 5.5 }],
    total_qty: 5.5, locked_at: null, locked_by: null,
};

describe("RMIssuanceRekap", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(hooks.useRMIssuanceRekapQuery).mockReturnValue({
            data: [sampleRow],
            meta: { items: [sampleRow], total: 42, page: 1, take: 25, year: 2026, month: 7 },
            isLoading: false, isFetching: false, isError: false, refetch: vi.fn(),
        } as never);
        vi.mocked(hooks.useRMIssuanceRekapTableState).mockReturnValue({
            search: "", setSearch: vi.fn(), sortBy: "total_qty", sortOrder: "desc", onSort: vi.fn(),
            queryParams: { year: 2026, month: 7, page: 1, take: 25, sortBy: "total_qty", sortOrder: "desc" },
            patch: vi.fn(), setPage: vi.fn(), setPageSize: vi.fn(), setPeriod: vi.fn(),
            resetFilters: vi.fn(), hasActiveFilters: false,
        } as never);
        vi.mocked(hooks.useActionRMIssuance).mockReturnValue({
            lock: { mutate: vi.fn(), isPending: false } as never,
            exportCsv: { mutate: vi.fn(), isPending: false } as never,
            exportRekapCsv: { mutate: vi.fn(), isPending: false } as never,
        });
        vi.mocked(hooks.useAllChannels).mockReturnValue({
            channels: [{ id: 1, code: "WEB", name: "Web", is_active: true, created_at: new Date() }],
            isLoading: false,
            isError: false,
        });
    });

    test("renders exactly one search input", () => {
        render(<RMIssuanceRekap />);
        expect(screen.getAllByPlaceholderText("Cari nama atau barcode...")).toHaveLength(1);
    });

    test("renders the total count for pagination", () => {
        render(<RMIssuanceRekap />);
        expect(screen.getByText(/42/)).toBeTruthy();
    });

    test("renders the pivoted channel column from the rekap data", () => {
        render(<RMIssuanceRekap />);
        expect(screen.getByText("Web")).toBeTruthy();
    });
});

/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, test, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";

const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (perm: string) => permissionState.permissions.has(perm),
        hasAny: (perms: string[]) => perms.some((p) => permissionState.permissions.has(p)),
        hasAll: (perms: string[]) => perms.every((p) => permissionState.permissions.has(p)),
    }),
}));

const groupsMock = { items: [
    { id: "g-1", name: "Parfum A", is_others: false, version: 1, member_count: 2, warning_count: 0, totals: { edar: 100, acuan: 100 }, updated_at: new Date() },
], total: 1, page: 1, take: 25, query: {} };

const groupMock = {
    id: "g-1", name: "Parfum A", is_others: false, version: 1,
    members: [
        { fg_slug: "fg-1", fg_code: "FG001", fg_name: "Parfum A EDP", role: "ANCHOR" as const, mirror_source_fg_slug: null, reference_distribution_percentage: 50, distribution_percentage: 50, is_forecast_eligible: true },
    ],
    diagnostics: [],
    totals: { edar: 100, acuan: 100 },
    created_at: new Date(), updated_at: new Date(),
};

vi.mock("@/features/forecast/settings/use.settings", () => ({
    useGroups: () => ({ data: groupsMock, isLoading: false, isError: false }),
    useGroup: (id: string | undefined) => ({
        data: id ? groupMock : undefined,
        isLoading: false, isError: false,
    }),
    useGroupsQuery: () => ({
        data: groupsMock.items, meta: groupsMock, isLoading: false, isError: false,
    }),
    useFgOptionsQuery: () => ({
        data: [
            { fg_slug: "fg-new", fg_code: "FG999", fg_name: "New FG", status: "ACTIVE" },
        ],
        meta: { total: 1, page: 1, take: 25, query: {} },
        isLoading: false,
        isError: false,
    }),
    useFormSettingsGroup: () => ({
        create: { mutate: vi.fn(), isPending: false },
        update: { mutate: vi.fn(), isPending: false },
        remove: { mutate: vi.fn(), isPending: false },
    }),
    useGroupTableState: () => ({
        search: "", setSearch: vi.fn(),
        queryParams: { page: 1, take: 25 },
        setPage: vi.fn(), setPageSize: vi.fn(),
    }),
    useActionSettingsBootstrap: () => ({
        preview: { mutate: vi.fn(), isPending: false, data: undefined },
        confirm: { mutate: vi.fn(), isPending: false, data: undefined },
    }),
}));

import { GroupWorkspace } from "@/features/forecast/settings/components/group-workspace";

const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
const store = createStore();
function wrapper({ children }: { children: ReactNode }) {
    return (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
}

describe("GroupWorkspace", () => {
    beforeEach(() => {
        permissionState.permissions = new Set(["forecast:read", "forecast:settings"]);
    });

    test("renders group list and workspace title", () => {
        render(<GroupWorkspace />, { wrapper });
        expect(screen.getByText("Parfum A")).toBeTruthy();
        expect(screen.getByText(/Grup FG/i)).toBeTruthy();
    });

    test("shows bootstrap button", () => {
        render(<GroupWorkspace />, { wrapper });
        const btn = screen.getByRole("button", { name: /saran grup/i });
        expect(btn).toBeTruthy();
    });

    test("shows create group button", () => {
        render(<GroupWorkspace />, { wrapper });
        const btn = screen.getByRole("button", { name: /buat grup/i });
        expect(btn).toBeTruthy();
    });

    test("selecting a group shows detail editor", () => {
        render(<GroupWorkspace />, { wrapper });
        fireEvent.click(screen.getByText("Parfum A"));
        expect(screen.getByText("FG001")).toBeTruthy();
    });

    test("adds a searched FG to the local draft", () => {
        render(<GroupWorkspace />, { wrapper });
        fireEvent.click(screen.getByText("Parfum A"));
        const searchInput = screen.getByPlaceholderText(/cari finish good/i);
        fireEvent.change(searchInput, { target: { value: "new" } });
        fireEvent.click(screen.getByRole("button", { name: /tambah/i }));
        expect(screen.getByRole("button", { name: /sudah ada/i })).toBeTruthy();
    });

    test("renders without crashing when no data", () => {
        render(<GroupWorkspace />, { wrapper });
        expect(screen.getByText("Parfum A")).toBeTruthy();
    });
});
/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, expect, test, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { ApiClientError } from "@/lib/api";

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
        { fg_slug: "fg-1", fg_code: "FG001", fg_name: "Parfum A EDP", role: "ANCHOR" as const, mirror_source_fg_slug: null, reference_distribution_percentage: 50, distribution_percentage: 50, safety_percentage: 20, is_forecast_eligible: true },
        { fg_slug: "fg-2", fg_code: "FG002", fg_name: "Parfum A EDP 2ml", role: "MIRROR" as const, mirror_source_fg_slug: "fg-1", reference_distribution_percentage: 50, distribution_percentage: 50, safety_percentage: 25, is_forecast_eligible: true },
    ],
    diagnostics: [],
    totals: { edar: 100, acuan: 100 },
    created_at: new Date(), updated_at: new Date(),
};

const groupFormState = vi.hoisted(() => {
    const state = {
        conflict: false,
        updateMutate: vi.fn(),
        refetchGroup: vi.fn(),
        reset: () => {
            state.conflict = false;
        },
    };
    return state;
});

const groupsQueryState = vi.hoisted(() => ({
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
}));

vi.mock("@/features/forecast/settings/use.settings", () => ({
    useGroups: () => ({ data: groupsMock, isLoading: false, isError: false }),
    useGroup: (id: string | undefined) => ({
        data: id ? groupMock : undefined,
        isLoading: false, isError: false,
        refetch: groupFormState.refetchGroup,
    }),
    useGroupsQuery: () => ({
        data: groupsMock.items,
        meta: groupsMock,
        isLoading: groupsQueryState.isLoading,
        isError: groupsQueryState.isError,
        isFetching: groupsQueryState.isFetching,
        refetch: groupsQueryState.refetch,
    }),
    useFgOptionsQuery: () => ({
        data: [
            {
                fg_slug: "fg-new",
                fg_code: "FG999",
                fg_name: "New FG",
                status: "ACTIVE",
                reference_distribution_percentage: 75,
                distribution_percentage: 80,
                safety_percentage: 25,
            },
        ],
        meta: { total: 1, page: 1, take: 25, query: {} },
        isLoading: false,
        isError: false,
    }),
    useFormSettingsGroup: () => ({
        create: { mutate: vi.fn(), isPending: false },
        update: {
            mutate: groupFormState.updateMutate,
            isPending: false,
            get isError() {
                return groupFormState.conflict;
            },
            get error() {
                return groupFormState.conflict
                    ? new ApiClientError(409, "Forecast group version sudah berubah")
                    : undefined;
            },
            reset: groupFormState.reset,
        },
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
        groupFormState.conflict = false;
        groupFormState.updateMutate.mockReset();
        groupFormState.refetchGroup.mockReset();
        groupsQueryState.isLoading = false;
        groupsQueryState.isError = false;
        groupsQueryState.isFetching = false;
        groupsQueryState.refetch.mockReset();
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

    test("seeds manually added FG from persisted percentages before save", () => {
        render(<GroupWorkspace />, { wrapper });
        fireEvent.click(screen.getByText("Parfum A"));
        const searchInput = screen.getByPlaceholderText(/cari finish good/i);
        fireEvent.change(searchInput, { target: { value: "new" } });
        fireEvent.click(screen.getByRole("button", { name: /tambah/i }));
        fireEvent.click(screen.getByRole("button", { name: /simpan grup/i }));

        expect(groupFormState.updateMutate).toHaveBeenCalledWith({
            id: "g-1",
            body: expect.objectContaining({
                members: expect.arrayContaining([
                    expect.objectContaining({
                        fg_slug: "fg-new",
                        reference_distribution_percentage: 75,
                        distribution_percentage: 80,
                        safety_percentage: 25,
                    }),
                ]),
            }),
        });
    });

    test("save submits role, mirror, ACUAN, EDAR, SAFETY, is_others, and reason", () => {
        render(<GroupWorkspace />, { wrapper });
        fireEvent.click(screen.getByText("Parfum A"));
        fireEvent.change(screen.getByLabelText(/alasan perubahan/i), {
            target: { value: "Review konfigurasi grup" },
        });
        fireEvent.click(screen.getByRole("button", { name: /simpan grup/i }));

        expect(groupFormState.updateMutate).toHaveBeenCalledWith({
            id: "g-1",
            body: {
                name: "Parfum A",
                is_others: false,
                version: 1,
                reason: "Review konfigurasi grup",
                members: [
                    {
                        fg_slug: "fg-1",
                        role: "ANCHOR",
                        mirror_source_fg_slug: null,
                        reference_distribution_percentage: 50,
                        distribution_percentage: 50,
                        safety_percentage: 20,
                    },
                    {
                        fg_slug: "fg-2",
                        role: "MIRROR",
                        mirror_source_fg_slug: "fg-1",
                        reference_distribution_percentage: 50,
                        distribution_percentage: 50,
                        safety_percentage: 25,
                    },
                ],
            },
        });
    });

    test("renders without crashing when no data", () => {
        render(<GroupWorkspace />, { wrapper });
        expect(screen.getByText("Parfum A")).toBeTruthy();
    });

    test("shows a panel-level skeleton during the initial load", () => {
        groupsQueryState.isLoading = true;
        const { container } = render(<GroupWorkspace />, { wrapper });
        expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
    });

    test("shows an error state with a retry action that refetches the group list", () => {
        groupsQueryState.isError = true;
        render(<GroupWorkspace />, { wrapper });
        expect(screen.getByText("Grup FG gagal dimuat.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: /coba lagi/i }));
        expect(groupsQueryState.refetch).toHaveBeenCalled();
    });

    test("shows a conflict banner with reload and keep options on a 409 update", () => {
        const { rerender } = render(<GroupWorkspace />, { wrapper });
        fireEvent.click(screen.getByText("Parfum A"));
        groupFormState.conflict = true;
        rerender(<GroupWorkspace />);
        expect(screen.getByText("Grup diubah oleh pengguna lain")).toBeTruthy();
        expect(
            screen.getByRole("button", { name: /pertahankan perubahanku/i }),
        ).toBeTruthy();
        expect(
            screen.getByRole("button", { name: /muat ulang data terbaru/i }),
        ).toBeTruthy();
    });

    test("keep draft dismisses the banner and preserves local edits", () => {
        const { rerender } = render(<GroupWorkspace />, { wrapper });
        fireEvent.click(screen.getByText("Parfum A"));
        groupFormState.conflict = true;
        rerender(<GroupWorkspace />);
        expect(screen.getByText("Grup diubah oleh pengguna lain")).toBeTruthy();
        fireEvent.click(
            screen.getByRole("button", { name: /pertahankan perubahanku/i }),
        );
        rerender(<GroupWorkspace />);
        expect(screen.queryByText("Grup diubah oleh pengguna lain")).toBeNull();
        expect(screen.getByText("FG001")).toBeTruthy();
    });

    test("reload latest refetches the aggregate and reinitializes the draft", async () => {
        const freshGroup = {
            id: "g-1",
            name: "Parfum A v2",
            is_others: false,
            version: 2,
            members: [
                {
                    fg_slug: "fg-2",
                    fg_code: "FG002",
                    fg_name: "Parfum A Hampers",
                    role: "ANCHOR" as const,
                    mirror_source_fg_slug: null,
                    reference_distribution_percentage: 100,
                    distribution_percentage: 100,
                    safety_percentage: 20,
                    is_forecast_eligible: true,
                },
            ],
            diagnostics: [],
            totals: { edar: 100, acuan: 100 },
            created_at: new Date(),
            updated_at: new Date(),
        };
        groupFormState.refetchGroup.mockResolvedValue({ data: freshGroup });
        const { rerender } = render(<GroupWorkspace />, { wrapper });
        fireEvent.click(screen.getByText("Parfum A"));
        groupFormState.conflict = true;
        rerender(<GroupWorkspace />);
        fireEvent.click(
            screen.getByRole("button", { name: /muat ulang data terbaru/i }),
        );
        await waitFor(() => expect(groupFormState.refetchGroup).toHaveBeenCalled());
        await waitFor(() => expect(screen.getByText("FG002")).toBeTruthy());
        expect(screen.queryByText("Grup diubah oleh pengguna lain")).toBeNull();
    });
});

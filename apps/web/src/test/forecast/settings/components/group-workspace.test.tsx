/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { describe, expect, test, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { ApiClientError } from "@/lib/api";
import type { ResponseForecastGroupDTO } from "@erp/shared/forecast/settings/group.schema";

const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (perm: string) => permissionState.permissions.has(perm),
        hasAny: (perms: string[]) => perms.some((p) => permissionState.permissions.has(p)),
        hasAll: (perms: string[]) => perms.every((p) => permissionState.permissions.has(p)),
    }),
}));

const groupsMock = { items: [
    { id: "g-1", name: "Parfum A", version: 1, member_count: 2, warning_count: 0, totals: { edar: 100, acuan: 100 }, updated_at: new Date() },
], total: 1, page: 1, take: 25, query: {} };

const groupMock: ResponseForecastGroupDTO = {
    id: "g-1", name: "Parfum A", version: 1,
    members: [
        { item_id: "11111111-1111-4111-8111-111111111111", sku: "FG001", name: "Parfum A EDP", role: "MAIN_BOTTLE" as const, reference_distribution_percentage: 50, distribution_percentage: 50, safety_percentage: 20, is_forecast_eligible: true },
        { item_id: "22222222-2222-4222-8222-222222222222", sku: "FG002", name: "Parfum A EDP 2ml", role: "VIAL" as const, reference_distribution_percentage: 50, distribution_percentage: 50, safety_percentage: 25, is_forecast_eligible: true },
    ],
    diagnostics: [],
    totals: { edar: 100, acuan: 100 },
    created_at: new Date(), updated_at: new Date(),
};

const groupFormState = vi.hoisted(() => {
    const state = {
        conflict: false,
        updateMutate: vi.fn(),
        removeMutate: vi.fn(),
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

const groupQueryState = vi.hoisted(() => ({
    data: undefined as typeof groupMock | undefined,
    isLoading: false,
    isError: false,
}));

vi.mock("@/features/forecast/settings/use.settings", () => ({
    useGroups: () => ({ data: groupsMock, isLoading: false, isError: false }),
    useGroup: (id: string | undefined) => ({
        data: id ? groupQueryState.data : undefined,
        isLoading: Boolean(id) && groupQueryState.isLoading,
        isError: Boolean(id) && groupQueryState.isError,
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
    useItemOptionsQuery: () => ({
        data: [
            {
                item_id: "99999999-9999-4999-8999-999999999999",
                sku: "FG999",
                name: "New FG",
                status: "ACTIVE",
                reference_distribution_percentage: 40,
                distribution_percentage: 35,
                safety_percentage: 15,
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
        remove: { mutate: groupFormState.removeMutate, isPending: false },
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
    test("regression: stale draft must keep original aggregate version", () => {
        const { rerender } = render(<GroupWorkspace />, { wrapper });
        fireEvent.click(screen.getByText("Parfum A"));
        fireEvent.change(screen.getByLabelText(/nama grup/i), { target: { value: "Local draft" } });
        groupQueryState.data = { ...groupMock, version: 2, name: "Other actor update", members: groupMock.members.map(m => ({ ...m, safety_percentage: 30 })) };
        rerender(<GroupWorkspace />);
        fireEvent.click(screen.getByRole("button", { name: /simpan grup/i }));
        expect(groupFormState.updateMutate.mock.calls[0]?.[0]).toEqual({ id: "g-1", body: expect.objectContaining({ name: "Local draft", version: 1, members: expect.arrayContaining([expect.objectContaining({ item_id: "11111111-1111-4111-8111-111111111111", safety_percentage: 20 })]) }) });
    });
    test("own save replaces the entire draft baseline including version", () => {
        render(<GroupWorkspace />, { wrapper });
        fireEvent.click(screen.getByText("Parfum A"));
        fireEvent.change(screen.getByLabelText(/nama grup/i), { target: { value: "My saved name" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan grup/i }));
        const options = groupFormState.updateMutate.mock.calls[0]?.[1] as { onSuccess: (saved: ResponseForecastGroupDTO) => void };
        act(() => options.onSuccess({ ...groupMock, name: "My saved name", version: 2 }));
        fireEvent.click(screen.getByRole("button", { name: /simpan grup/i }));
        expect(groupFormState.updateMutate.mock.calls[1]?.[0].body).toMatchObject({ name: "My saved name", version: 2 });
    });

    test("preserves edits typed during save while advancing only the own saved version", () => {
        render(<GroupWorkspace />, { wrapper });
        fireEvent.click(screen.getByText("Parfum A"));
        fireEvent.click(screen.getByRole("button", { name: /simpan grup/i }));
        const options = groupFormState.updateMutate.mock.calls[0]?.[1] as { onSuccess: (saved: ResponseForecastGroupDTO) => void };
        fireEvent.change(screen.getByLabelText(/nama grup/i), { target: { value: "Later edit" } });
        fireEvent.change(screen.getByLabelText("SAFETY Parfum A EDP"), { target: { value: "35" } });
        act(() => options.onSuccess({ ...groupMock, version: 2 }));
        expect((screen.getByLabelText(/nama grup/i) as HTMLInputElement).value).toBe("Later edit");
        fireEvent.click(screen.getByRole("button", { name: /simpan grup/i }));
        expect(groupFormState.updateMutate.mock.calls[1]?.[0].body).toMatchObject({ name: "Later edit", version: 2, members: expect.arrayContaining([expect.objectContaining({ safety_percentage: 35 })]) });
    });

    test("pending reload cannot overwrite a new group creation draft", async () => {
        let finish: (value: { data: ResponseForecastGroupDTO }) => void = () => {};
        groupFormState.refetchGroup.mockReturnValue(new Promise<{ data: ResponseForecastGroupDTO }>((resolve) => { finish = resolve; }));
        const { rerender } = render(<GroupWorkspace />, { wrapper });
        fireEvent.click(screen.getByText("Parfum A"));
        groupFormState.conflict = true; rerender(<GroupWorkspace />);
        fireEvent.click(screen.getByRole("button", { name: /muat ulang data terbaru/i }));
        fireEvent.click(screen.getByRole("button", { name: /buat grup/i }));
        fireEvent.change(screen.getByLabelText(/nama grup/i), { target: { value: "New group draft" } });
        await act(async () => finish({ data: { ...groupMock, version: 2 } }));
        expect((screen.getByLabelText(/nama grup/i) as HTMLInputElement).value).toBe("New group draft");
    });

    test("delete completion does not clear a later creation draft", () => {
        render(<GroupWorkspace />, { wrapper });
        fireEvent.click(screen.getByText("Parfum A"));
        fireEvent.click(screen.getByRole("button", { name: /hapus grup/i }));
        const options = groupFormState.removeMutate.mock.calls[0]?.[1] as { onSuccess: () => void };
        fireEvent.click(screen.getByRole("button", { name: /buat grup/i }));
        fireEvent.change(screen.getByLabelText(/nama grup/i), { target: { value: "New draft" } });
        act(() => options.onSuccess());
        expect((screen.getByLabelText(/nama grup/i) as HTMLInputElement).value).toBe("New draft");
    });

    beforeEach(() => {
        permissionState.permissions = new Set(["forecast:read", "forecast:settings"]);
        groupFormState.conflict = false;
        groupFormState.updateMutate.mockReset();
        groupFormState.removeMutate.mockReset();
        groupFormState.refetchGroup.mockReset();
        groupsQueryState.isLoading = false;
        groupsQueryState.isError = false;
        groupsQueryState.isFetching = false;
        groupsQueryState.refetch.mockReset();
        groupQueryState.data = groupMock;
        groupQueryState.isLoading = false;
        groupQueryState.isError = false;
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

    test("does not show or save the prior draft while a newly selected detail loads", () => {
        const { rerender } = render(<GroupWorkspace />, { wrapper });
        fireEvent.click(screen.getByText("Parfum A"));
        expect(screen.getByText("FG001")).toBeTruthy();

        groupQueryState.data = undefined;
        groupQueryState.isLoading = true;
        rerender(<GroupWorkspace />);

        expect(screen.queryByText("FG001")).toBeNull();
        expect(screen.getByText("Memuat detail grup...")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /simpan grup/i })).toBeNull();
    });

    test("shows text-only detail error and does not expose stale draft or save", () => {
        const { rerender } = render(<GroupWorkspace />, { wrapper });
        fireEvent.click(screen.getByText("Parfum A"));
        groupQueryState.data = undefined;
        groupQueryState.isError = true;
        rerender(<GroupWorkspace />);

        expect(screen.getByText("Detail grup gagal dimuat.")).toBeTruthy();
        expect(screen.queryByText("FG001")).toBeNull();
        expect(screen.queryByRole("button", { name: /simpan grup/i })).toBeNull();
        expect(screen.queryByRole("button", { name: /coba lagi/i })).toBeNull();
    });

    // Group diagnostics are hidden by user decision (2026-12-08); the API still returns them.
    test("does not render group diagnostics", () => {
        groupQueryState.data = {
            ...groupMock,
            diagnostics: [{ code: "EDAR_TOTAL_NOT_100" as const, severity: "WARNING" as const, details: "Total EDAR Main Bottle tidak sama dengan 100%" }],
        };
        render(<GroupWorkspace />, { wrapper });
        fireEvent.click(screen.getByText("Parfum A"));
        expect(screen.getByText("FG001")).toBeTruthy();
        expect(screen.queryByText("Total EDAR Main Bottle tidak sama dengan 100%")).toBeNull();
    });

    test("disables and guards save while a visible required percentage is blank", () => {
        render(<GroupWorkspace />, { wrapper });
        fireEvent.click(screen.getByText("Parfum A"));
        const safety = screen.getByLabelText("SAFETY Parfum A EDP");
        fireEvent.change(safety, { target: { value: "" } });

        const save = screen.getByRole("button", { name: /simpan grup/i }) as HTMLButtonElement;
        expect(save.disabled).toBe(true);
        fireEvent.click(save);
        expect(groupFormState.updateMutate).not.toHaveBeenCalled();
    });

    test("disables and guards save while a visible percentage exceeds the contract", () => {
        render(<GroupWorkspace />, { wrapper });
        fireEvent.click(screen.getByText("Parfum A"));
        fireEvent.change(screen.getByLabelText("SAFETY Parfum A EDP"), {
            target: { value: "1000" },
        });

        const save = screen.getByRole("button", { name: /simpan grup/i }) as HTMLButtonElement;
        expect(save.disabled).toBe(true);
        fireEvent.click(save);
        expect(groupFormState.updateMutate).not.toHaveBeenCalled();
    });

    test("adds a searched FG to the local draft", () => {
        render(<GroupWorkspace />, { wrapper });
        fireEvent.click(screen.getByText("Parfum A"));
        const searchInput = screen.getByPlaceholderText(/cari finish good/i);
        fireEvent.change(searchInput, { target: { value: "new" } });
        fireEvent.click(screen.getByRole("button", { name: /tambah/i }));
        expect(screen.getByRole("button", { name: /sudah ada/i })).toBeTruthy();
    });

    test("adds an FG item by item_id seeded with its stored percentages before save (AC8)", () => {
        render(<GroupWorkspace />, { wrapper });
        fireEvent.click(screen.getByText("Parfum A"));
        const searchInput = screen.getByPlaceholderText(/cari finish good/i);
        fireEvent.change(searchInput, { target: { value: "new" } });
        fireEvent.click(screen.getByRole("button", { name: /tambah/i }));
        fireEvent.click(screen.getByRole("button", { name: /simpan grup/i }));

        expect(groupFormState.updateMutate.mock.calls[0]?.[0]).toEqual({
            id: "g-1",
            body: expect.objectContaining({
                members: expect.arrayContaining([
                    expect.objectContaining({
                        item_id: "99999999-9999-4999-8999-999999999999",
                        reference_distribution_percentage: 40,
                        distribution_percentage: 35,
                        safety_percentage: 15,
                    }),
                ]),
            }),
        });
    });

    test("save submits role, ACUAN, EDAR, SAFETY, and reason", () => {
        render(<GroupWorkspace />, { wrapper });
        fireEvent.click(screen.getByText("Parfum A"));
        fireEvent.change(screen.getByLabelText(/alasan perubahan/i), {
            target: { value: "Review konfigurasi grup" },
        });
        fireEvent.click(screen.getByRole("button", { name: /simpan grup/i }));

        expect(groupFormState.updateMutate.mock.calls[0]?.[0]).toEqual({
            id: "g-1",
            body: {
                name: "Parfum A",
                version: 1,
                reason: "Review konfigurasi grup",
                members: [
                    {
                        item_id: "11111111-1111-4111-8111-111111111111",
                        role: "MAIN_BOTTLE",
                        reference_distribution_percentage: 50,
                        distribution_percentage: 50,
                        safety_percentage: 20,
                    },
                    {
                        item_id: "22222222-2222-4222-8222-222222222222",
                        role: "VIAL",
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

    test("shows an error state without a retry action", () => {
        groupsQueryState.isError = true;
        render(<GroupWorkspace />, { wrapper });
        expect(screen.getByText("Grup FG gagal dimuat.")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /coba lagi/i })).toBeNull();
        expect(groupsQueryState.refetch).not.toHaveBeenCalled();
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
        const freshGroup: ResponseForecastGroupDTO = {
            id: "g-1",
            name: "Parfum A v2",
            version: 2,
            members: [
                {
                    item_id: "22222222-2222-4222-8222-222222222222",
                    sku: "FG002",
                    name: "Parfum A Hampers",
                    role: "MAIN_BOTTLE" as const,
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

    test("reload latest resets invalid visible fields to authoritative values and enables Save", async () => {
        const freshGroup: ResponseForecastGroupDTO = {
            ...groupMock,
            version: 2,
            members: groupMock.members.map((member) => ({
                ...member,
                safety_percentage: 30,
            })),
        };
        groupFormState.refetchGroup.mockResolvedValue({ data: freshGroup });
        const { rerender } = render(<GroupWorkspace />, { wrapper });
        fireEvent.click(screen.getByText("Parfum A"));
        fireEvent.change(screen.getByLabelText("SAFETY Parfum A EDP"), { target: { value: "" } });
        expect((screen.getByRole("button", { name: /simpan grup/i }) as HTMLButtonElement).disabled).toBe(true);

        groupFormState.conflict = true;
        rerender(<GroupWorkspace />);
        fireEvent.click(screen.getByRole("button", { name: /muat ulang data terbaru/i }));

        await waitFor(() => expect(screen.getByLabelText("SAFETY Parfum A EDP")).toHaveProperty("value", "30"));
        expect((screen.getByRole("button", { name: /simpan grup/i }) as HTMLButtonElement).disabled).toBe(false);
    });
});

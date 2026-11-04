/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { PERMISSIONS } from "@/shared/permissions";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import type { ResponseRmForecastBufferDTO } from "@erp/shared/forecast/rm/buffer.schema";

const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (perm: string) => permissionState.permissions.has(perm),
        hasAny: (perms: string[]) => perms.some((p) => permissionState.permissions.has(p)),
        hasAll: (perms: string[]) => perms.every((p) => permissionState.permissions.has(p)),
    }),
}));

const tableState = vi.hoisted(() => ({
    search: "",
    setSearch: vi.fn(),
    queryParams: { page: 1, take: 20, search: undefined as string | undefined, is_active: undefined as boolean | undefined },
    setIsActive: vi.fn(),
    setPage: vi.fn(),
    setPageSize: vi.fn(),
}));

const hookState = vi.hoisted(() => ({
    data: undefined as unknown,
    isLoading: false,
    isError: false,
}));

const activateMock = vi.fn();
const deactivateMock = vi.fn();
const removeMock = vi.fn();

vi.mock("@/features/forecast/rm/use.buffer", () => ({
    useForecastBuffers: () => ({ data: hookState.data, isLoading: hookState.isLoading, isError: hookState.isError }),
    useActionForecastBuffer: () => ({
        activate: { mutateAsync: activateMock, isPending: false },
        deactivate: { mutateAsync: deactivateMock, isPending: false },
        remove: { mutateAsync: removeMock, isPending: false },
    }),
    useFormForecastBuffer: () => ({
        create: { mutateAsync: vi.fn(), isPending: false },
        update: { mutateAsync: vi.fn(), isPending: false },
    }),
}));

vi.mock("@/features/forecast/settings/use.settings", () => ({
    useBufferTableState: () => tableState,
}));

import { BufferSection } from "@/features/forecast/settings/components/buffer-section";

const row = (over: Partial<ResponseRmForecastBufferDTO>): ResponseRmForecastBufferDTO => ({
    id: 1,
    name: "Normal",
    percentage: 10,
    is_active: true,
    created_by: null,
    updated_by: null,
    created_at: new Date("2026-11-03T00:00:00Z"),
    updated_at: new Date("2026-11-03T00:00:00Z"),
    ...over,
});

const items = [row({ id: 1, name: "Normal", percentage: 10, is_active: true }), row({ id: 2, name: "Lebaran", percentage: 25.5, is_active: false })];

function renderSection(): { store: ReturnType<typeof createStore> } {
    const store = createStore();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = (ui: ReactNode) => (
        <JotaiProvider store={store}>
            <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
        </JotaiProvider>
    );
    render(wrapper(<BufferSection />));
    return { store };
}

describe("BufferSection", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions.clear();
        permissionState.permissions.add(PERMISSIONS.forecast.read);
        tableState.queryParams = { page: 1, take: 20, search: undefined, is_active: undefined };
        hookState.data = { items, total: 2, page: 1, take: 20, query: {} };
        hookState.isLoading = false;
        hookState.isError = false;
    });

    test("shows the no-effect info line, names, and comma-decimal percentages", () => {
        renderSection();

        expect(screen.getByText("Buffer hanya berlaku saat Forecast FG non-aktif.")).toBeTruthy();
        expect(screen.getByText("Normal")).toBeTruthy();
        expect(screen.getByText("25,5%")).toBeTruthy();
        expect(screen.getByText("10%")).toBeTruthy();
    });

    test("hides create, switch, edit, and delete without forecast:rm:buffer", () => {
        renderSection();

        expect(screen.queryByRole("button", { name: /Tambah Buffer/i })).toBeNull();
        expect(screen.queryByRole("switch", { name: /Aktifkan Lebaran/i })).toBeNull();
        expect(screen.queryByRole("button", { name: "Edit Lebaran" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Hapus Lebaran" })).toBeNull();
    });

    test("shows the controls with forecast:rm:buffer", () => {
        permissionState.permissions.add(PERMISSIONS.forecastRm.buffer);
        renderSection();

        expect(screen.getByRole("button", { name: /Tambah Buffer/i })).toBeTruthy();
        expect(screen.getByRole("switch", { name: "Aktifkan Lebaran" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Edit Lebaran" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Hapus Lebaran" })).toBeTruthy();
    });

    test("switch on an inactive row sends activate", async () => {
        permissionState.permissions.add(PERMISSIONS.forecastRm.buffer);
        activateMock.mockResolvedValueOnce({});
        renderSection();

        fireEvent.click(screen.getByRole("switch", { name: "Aktifkan Lebaran" }));

        await waitFor(() => expect(activateMock).toHaveBeenCalledWith(2));
    });

    test("switch on the active row sends deactivate", async () => {
        permissionState.permissions.add(PERMISSIONS.forecastRm.buffer);
        deactivateMock.mockResolvedValueOnce({});
        renderSection();

        fireEvent.click(screen.getByRole("switch", { name: "Aktifkan Normal" }));

        await waitFor(() => expect(deactivateMock).toHaveBeenCalledWith(1));
    });

    test("switch reverts and toasts when the PATCH fails", async () => {
        permissionState.permissions.add(PERMISSIONS.forecastRm.buffer);
        activateMock.mockRejectedValueOnce(new ApiClientError(409, "Buffer aktif berubah, muat ulang"));
        const { store } = renderSection();
        const toggle = screen.getByRole("switch", { name: "Aktifkan Lebaran" });

        fireEvent.click(toggle);

        await waitFor(() =>
            expect(store.get(errorAtom)).toEqual({ message: "Buffer aktif berubah, muat ulang" }),
        );
        expect(toggle.getAttribute("aria-checked")).toBe("false");
    });

    test("disables every switch while one toggle is pending", async () => {
        permissionState.permissions.add(PERMISSIONS.forecastRm.buffer);
        let release: (value: unknown) => void = () => {};
        activateMock.mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
        renderSection();

        fireEvent.click(screen.getByRole("switch", { name: "Aktifkan Lebaran" }));

        await waitFor(() =>
            expect((screen.getByRole("switch", { name: "Aktifkan Normal" }) as HTMLButtonElement).disabled).toBe(true),
        );
        release({});
        await waitFor(() =>
            expect((screen.getByRole("switch", { name: "Aktifkan Normal" }) as HTMLButtonElement).disabled).toBe(false),
        );
    });

    test("delete confirm of the active buffer warns that none stays active", async () => {
        permissionState.permissions.add(PERMISSIONS.forecastRm.buffer);
        renderSection();

        fireEvent.click(screen.getByRole("button", { name: "Hapus Normal" }));

        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByText("Hapus buffer Normal?")).toBeTruthy();
        expect(within(dialog).getByText(/Tidak ada buffer aktif setelah ini\./)).toBeTruthy();
    });

    test("delete confirm of an inactive buffer has no active-buffer warning", async () => {
        permissionState.permissions.add(PERMISSIONS.forecastRm.buffer);
        renderSection();

        fireEvent.click(screen.getByRole("button", { name: "Hapus Lebaran" }));

        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByText("Hapus buffer Lebaran?")).toBeTruthy();
        expect(within(dialog).queryByText(/Tidak ada buffer aktif setelah ini/)).toBeNull();
    });

    test("confirming delete calls remove with the id", async () => {
        permissionState.permissions.add(PERMISSIONS.forecastRm.buffer);
        removeMock.mockResolvedValueOnce(undefined);
        renderSection();

        fireEvent.click(screen.getByRole("button", { name: "Hapus Lebaran" }));
        const dialog = await screen.findByRole("dialog");
        fireEvent.click(within(dialog).getByRole("button", { name: "Hapus" }));

        await waitFor(() => expect(removeMock).toHaveBeenCalledWith(2));
    });

    test("shows the empty state", () => {
        hookState.data = { items: [], total: 0, page: 1, take: 20, query: {} };
        renderSection();

        expect(screen.getByText("Belum ada buffer forecast RM")).toBeTruthy();
    });

    test("shows the error state", () => {
        hookState.data = undefined;
        hookState.isError = true;
        renderSection();

        expect(screen.getByText("Gagal memuat data buffer forecast RM.")).toBeTruthy();
    });
});

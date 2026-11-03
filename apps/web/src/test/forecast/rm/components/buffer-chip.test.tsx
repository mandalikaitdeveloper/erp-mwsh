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

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, search }: { children: ReactNode; to: string; search?: Record<string, unknown> }) => (
        <a href={`${to}?section=${String(search?.section)}`}>{children}</a>
    ),
}));

const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (perm: string) => permissionState.permissions.has(perm),
        hasAny: (perms: string[]) => perms.some((p) => permissionState.permissions.has(p)),
        hasAll: (perms: string[]) => perms.every((p) => permissionState.permissions.has(p)),
    }),
}));

const hookState = vi.hoisted(() => ({
    active: null as unknown,
    choices: undefined as unknown,
}));

const activateMock = vi.fn();
const deactivateMock = vi.fn();
const refetchActiveMock = vi.fn();
const refetchChoicesMock = vi.fn();

vi.mock("@/features/forecast/rm/use.buffer", () => ({
    useForecastBufferActive: () => ({ data: hookState.active, refetch: refetchActiveMock }),
    useForecastBufferChoices: () => ({ data: hookState.choices, refetch: refetchChoicesMock }),
    useActionForecastBuffer: () => ({
        activate: { mutateAsync: activateMock, isPending: false },
        deactivate: { mutateAsync: deactivateMock, isPending: false },
        remove: { mutateAsync: vi.fn(), isPending: false },
    }),
}));

import { BufferChip } from "@/features/forecast/rm/components/buffer-chip";

const buffer = (over: Partial<ResponseRmForecastBufferDTO>): ResponseRmForecastBufferDTO => ({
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

const normal = buffer({ id: 1, name: "Normal", percentage: 10, is_active: true });
const lebaran = buffer({ id: 2, name: "Lebaran", percentage: 25.5, is_active: false });

function renderChip(): { store: ReturnType<typeof createStore> } {
    const store = createStore();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
        <JotaiProvider store={store}>
            <QueryClientProvider client={queryClient}>
                <BufferChip />
            </QueryClientProvider>
        </JotaiProvider>,
    );
    return { store };
}

describe("BufferChip", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions.clear();
        permissionState.permissions.add(PERMISSIONS.forecast.read);
        hookState.active = normal;
        hookState.choices = { items: [normal, lebaran], total: 2, page: 1, take: 100, query: {} };
        refetchActiveMock.mockResolvedValue({ data: normal });
    });

    test("shows the active buffer name and percentage", () => {
        renderChip();

        expect(screen.getByText("Buffer aktif: Normal 10%")).toBeTruthy();
    });

    test("shows Tanpa buffer when none is active", () => {
        hookState.active = null;
        renderChip();

        expect(screen.getByText("Tanpa buffer")).toBeTruthy();
    });

    test("is read-only without forecast:rm:buffer (no dialog trigger)", () => {
        renderChip();

        expect(screen.queryByRole("button", { name: /Buffer aktif: Normal 10%/ })).toBeNull();
        expect(screen.getByText("Buffer aktif: Normal 10%")).toBeTruthy();
    });

    test("opens the picker dialog with forecast:rm:buffer", async () => {
        permissionState.permissions.add(PERMISSIONS.forecastRm.buffer);
        renderChip();

        fireEvent.click(screen.getByRole("button", { name: /Buffer aktif: Normal 10%/ }));

        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByText("Buffer Forecast RM")).toBeTruthy();
        expect(within(dialog).getByRole("radio", { name: "Normal 10%" })).toBeTruthy();
        expect(within(dialog).getByRole("radio", { name: "Lebaran 25,5%" })).toBeTruthy();
        expect(within(dialog).getByRole("radio", { name: "Tanpa buffer" })).toBeTruthy();
    });

    test("preselects the active buffer", async () => {
        permissionState.permissions.add(PERMISSIONS.forecastRm.buffer);
        renderChip();

        fireEvent.click(screen.getByRole("button", { name: /Buffer aktif: Normal 10%/ }));

        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByRole("radio", { name: "Normal 10%" }).getAttribute("aria-checked")).toBe("true");
        expect(within(dialog).getByRole("radio", { name: "Lebaran 25,5%" }).getAttribute("aria-checked")).toBe("false");
    });

    test("shows the Kelola buffer link only with forecast:read", async () => {
        permissionState.permissions.add(PERMISSIONS.forecastRm.buffer);
        renderChip();
        fireEvent.click(screen.getByRole("button", { name: /Buffer aktif: Normal 10%/ }));

        const dialog = await screen.findByRole("dialog");
        const link = within(dialog).getByRole("link", { name: "Kelola buffer" });
        expect(link.getAttribute("href")).toBe("/forecast/settings?section=buffer");
    });

    test("hides the Kelola buffer link without forecast:read", async () => {
        permissionState.permissions.delete(PERMISSIONS.forecast.read);
        permissionState.permissions.add(PERMISSIONS.forecastRm.buffer);
        renderChip();
        fireEvent.click(screen.getByRole("button", { name: /Buffer aktif: Normal 10%/ }));

        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).queryByRole("link", { name: "Kelola buffer" })).toBeNull();
    });

    test("picking another buffer and saving sends activate for that id", async () => {
        permissionState.permissions.add(PERMISSIONS.forecastRm.buffer);
        activateMock.mockResolvedValueOnce({});
        renderChip();
        fireEvent.click(screen.getByRole("button", { name: /Buffer aktif: Normal 10%/ }));
        const dialog = await screen.findByRole("dialog");

        fireEvent.click(within(dialog).getByRole("radio", { name: "Lebaran 25,5%" }));
        fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(activateMock).toHaveBeenCalledWith(2));
        expect(deactivateMock).not.toHaveBeenCalled();
    });

    test("Tanpa buffer and saving deactivates the active buffer", async () => {
        permissionState.permissions.add(PERMISSIONS.forecastRm.buffer);
        deactivateMock.mockResolvedValueOnce({});
        renderChip();
        fireEvent.click(screen.getByRole("button", { name: /Buffer aktif: Normal 10%/ }));
        const dialog = await screen.findByRole("dialog");

        fireEvent.click(within(dialog).getByRole("radio", { name: "Tanpa buffer" }));
        fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(deactivateMock).toHaveBeenCalledWith(1));
        expect(activateMock).not.toHaveBeenCalled();
    });

    test("Tanpa buffer with a stale active id sends no PATCH, toasts, and keeps the dialog open", async () => {
        permissionState.permissions.add(PERMISSIONS.forecastRm.buffer);
        refetchActiveMock.mockResolvedValueOnce({ data: lebaran });
        const { store } = renderChip();
        fireEvent.click(screen.getByRole("button", { name: /Buffer aktif: Normal 10%/ }));
        const dialog = await screen.findByRole("dialog");

        fireEvent.click(within(dialog).getByRole("radio", { name: "Tanpa buffer" }));
        fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(store.get(errorAtom)).toEqual({ message: "Buffer aktif berubah, muat ulang" }));
        expect(deactivateMock).not.toHaveBeenCalled();
        expect(screen.getByRole("dialog")).toBeTruthy();
    });

    test("Tanpa buffer with the active buffer already gone closes with no request", async () => {
        permissionState.permissions.add(PERMISSIONS.forecastRm.buffer);
        refetchActiveMock.mockResolvedValueOnce({ data: null });
        renderChip();
        fireEvent.click(screen.getByRole("button", { name: /Buffer aktif: Normal 10%/ }));
        const dialog = await screen.findByRole("dialog");

        fireEvent.click(within(dialog).getByRole("radio", { name: "Tanpa buffer" }));
        fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(deactivateMock).not.toHaveBeenCalled();
    });

    test("saving without a change sends no request", async () => {
        permissionState.permissions.add(PERMISSIONS.forecastRm.buffer);
        renderChip();
        fireEvent.click(screen.getByRole("button", { name: /Buffer aktif: Normal 10%/ }));
        const dialog = await screen.findByRole("dialog");

        fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(activateMock).not.toHaveBeenCalled();
        expect(deactivateMock).not.toHaveBeenCalled();
    });

    test("409 on save toasts and refetches the active buffer and the choices", async () => {
        permissionState.permissions.add(PERMISSIONS.forecastRm.buffer);
        activateMock.mockRejectedValueOnce(new ApiClientError(409, "Buffer aktif berubah, muat ulang"));
        const { store } = renderChip();
        fireEvent.click(screen.getByRole("button", { name: /Buffer aktif: Normal 10%/ }));
        const dialog = await screen.findByRole("dialog");

        fireEvent.click(within(dialog).getByRole("radio", { name: "Lebaran 25,5%" }));
        fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

        await waitFor(() =>
            expect(store.get(errorAtom)).toEqual({ message: "Buffer aktif berubah, muat ulang" }),
        );
        expect(refetchActiveMock).toHaveBeenCalledTimes(1);
        expect(refetchChoicesMock).toHaveBeenCalledTimes(1);
        expect(screen.getByRole("dialog")).toBeTruthy();
    });
});

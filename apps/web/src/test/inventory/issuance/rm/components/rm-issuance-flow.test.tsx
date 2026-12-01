/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { rmIssuanceEnabledAtom } from "@/features/auth/auth.store";
import { errorAtom } from "@/shared/store";
import { PERMISSIONS } from "@/shared/permissions";
import { seedRmIssuance, makeIssuanceUser } from "../rm-issuance-flag";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);
Element.prototype.scrollIntoView = vi.fn();

vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        useSearch: () => ({}),
        useNavigate: () => vi.fn(),
        Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
    };
});

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => true, hasAny: () => true, hasAll: () => true }),
}));

const issuanceService = vi.hoisted(() => ({
    list: vi.fn(),
    rekap: vi.fn(),
    saveBulk: vi.fn(),
    lock: vi.fn(),
    exportCsv: vi.fn(),
    exportRekapCsv: vi.fn(),
    exportReportCsv: vi.fn(),
    report: vi.fn(),
    exportRekapReportCsv: vi.fn(),
    rekapReport: vi.fn(),
}));
vi.mock("@/features/inventory/issuance/rm/issuance.service", () => issuanceService);

const channelService = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock("@/features/inventory/issuance/channel/channel.service", () => channelService);

import * as authService from "@/features/auth/auth.service";
import { RMIssuanceList } from "@/features/inventory/issuance/rm/components";

const INFO = "RM Issuance nonaktif karena FG Forecast aktif";
const ROW = {
    rm_slug: "pkg-box-50",
    rm_barcode: "PKG-BOX-50",
    rm_name: "Kotak 50ml",
    rm_unit: "PCS",
    period_qtys: [],
    channels: [],
    total_qty: 0,
    locked_at: null,
    locked_by: null,
    updated_at: new Date("2026-10-01"),
};
const disabled = () =>
    new ApiClientError(409, INFO, { success: false, code: "RM_ISSUANCE_DISABLED" });

function renderList() {
    const store = createStore();
    seedRmIssuance(store, true, [PERMISSIONS.inventory.rmIssuanceRead]);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>
            <Provider store={store}>{children}</Provider>
        </QueryClientProvider>
    );
    render(<RMIssuanceList />, { wrapper });
    return { store };
}

beforeEach(() => {
    issuanceService.list.mockResolvedValue({ items: [ROW], total: 1, page: 1, take: 10 });
    issuanceService.rekap.mockResolvedValue({ items: [], total: 0, year: 2026, month: 10 });
    channelService.list.mockResolvedValue({
        items: [{ id: 1, code: "WEB", name: "Web", is_active: true, created_at: new Date() }],
        total: 1,
        page: 1,
        take: 100,
    });
    vi.spyOn(authService, "me").mockResolvedValue({ account: makeIssuanceUser(false) } as never);
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
});

describe("AC28: a dialog opened while RM Issuance was enabled, then another session turns FG Forecast active", () => {
    test("save: the API answers 409, the dialog closes, and the page shows the info page", async () => {
        issuanceService.saveBulk.mockRejectedValue(disabled());
        const { store } = renderList();
        fireEvent.click(await screen.findByRole("button", { name: /Catat/ }));
        fireEvent.click(await screen.findByRole("button", { name: "Pilih material RM" }));
        fireEvent.click(await screen.findByText("PKG-BOX-50 — Kotak 50ml"));
        // The dialog loads the stored qty of the picked RM and resets the form with it; type after that.
        await waitFor(() => expect(issuanceService.rekap).toHaveBeenCalledWith(expect.objectContaining({ rm_slug: "pkg-box-50" })));
        await waitFor(() => expect(screen.queryByText("Memuat channel...")).toBeNull());
        const qty = (await screen.findAllByRole("spinbutton"))[0]!;
        fireEvent.change(qty, { target: { value: "12" } });

        fireEvent.click(screen.getByRole("button", { name: /Simpan/ }));

        await waitFor(() => expect(issuanceService.saveBulk).toHaveBeenCalledTimes(1));
        expect(await screen.findByText(/RM Issuance nonaktif karena FG Forecast aktif\./)).toBeTruthy();
        expect(store.get(rmIssuanceEnabledAtom)).toBe(false);
        expect(store.get(errorAtom).message).toBe(INFO);
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(screen.queryByRole("table")).toBeNull();
        expect(screen.queryByRole("button", { name: /Catat/ })).toBeNull();
    });

    test.each(["lock", "unlock"] as const)("%s: the API answers 409 and the page shows the info page", async (action) => {
        issuanceService.lock.mockRejectedValue(disabled());
        const { store } = renderList();
        fireEvent.click(await screen.findByRole("button", { name: /^Kunci$/ }));
        fireEvent.click(await screen.findByRole("button", { name: "Pilih material RM" }));
        fireEvent.click(await screen.findByText("PKG-BOX-50 — Kotak 50ml"));
        if (action === "unlock") fireEvent.click(screen.getByRole("button", { name: /Buka Kunci/ }));

        fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));

        await waitFor(() => expect(issuanceService.lock).toHaveBeenCalledWith(expect.objectContaining({ rm_slug: "pkg-box-50", action })));
        expect(await screen.findByText(/RM Issuance nonaktif karena FG Forecast aktif\./)).toBeTruthy();
        expect(store.get(rmIssuanceEnabledAtom)).toBe(false);
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(screen.queryByRole("table")).toBeNull();
    });
});

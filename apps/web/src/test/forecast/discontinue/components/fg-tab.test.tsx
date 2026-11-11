/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PERMISSIONS } from "@/shared/permissions";
import { fgRow, makeTable, PERIOD, withUser } from "./discontinue.fixtures";

const mocks = vi.hoisted(() => ({
    useDiscontinueFg: vi.fn(),
    resetMutateAsync: vi.fn(),
    saveMutateAsync: vi.fn(),
}));
vi.mock("@/features/forecast/discontinue/use.discontinue", () => ({
    useDiscontinueFg: mocks.useDiscontinueFg,
    useActionDiscontinueAnchorReset: () => ({ mutateAsync: mocks.resetMutateAsync, isPending: false }),
    // The dialogs mount only after a click.
    useDiscontinueLoss: () => ({ data: undefined, isLoading: true, isError: false }),
    useFormDiscontinueAnchor: () => ({ save: { mutateAsync: mocks.saveMutateAsync, isPending: false } }),
}));

import { FgTab } from "@/features/forecast/discontinue/components/fg-tab";

const query = (data: ReturnType<typeof fgRow>[] | undefined, state: { isLoading?: boolean; isError?: boolean; error?: Error } = {}) => ({
    data: data ? { items: data, total: data.length, page: 1, take: 20, query: {} } : undefined,
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
    ...state,
});

function renderTab(permissions: Parameters<typeof withUser>[0]) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<QueryClientProvider client={qc}>{withUser(permissions, <FgTab table={makeTable()} />)}</QueryClientProvider>);
}

const READ = [PERMISSIONS.forecastRm.read];
const ADJUST = [PERMISSIONS.forecastRm.read, PERMISSIONS.forecastRm.adjust];

afterEach(() => vi.resetAllMocks());

describe("FgTab", () => {
    it("labels a valid anchor, an invalid anchor, and a missing anchor", () => {
        mocks.useDiscontinueFg.mockReturnValue(query([
            fgRow({ fg_slug: "fg-1", fg_code: "FG-1" }),
            fgRow({ fg_slug: "fg-2", fg_code: "FG-2", anchor: { rm_slug: "rm-lama", rm_name: "RM Lama", quantity: 3, equivalent_fg: 0, valid: false } }),
            fgRow({ fg_slug: "fg-3", fg_code: "FG-3", anchor: null }),
        ]));

        renderTab(READ);

        expect(screen.getByText("Valid")).toBeTruthy();
        expect(screen.getByText("Anchor tidak valid")).toBeTruthy();
        expect(screen.getByText("Belum ada anchor")).toBeTruthy();
    });

    it("hides the anchor and reset buttons from a user without forecast:rm:adjust", () => {
        mocks.useDiscontinueFg.mockReturnValue(query([fgRow()]));

        renderTab(READ);

        expect(screen.getByRole("button", { name: "Cek kerugian" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Ubah anchor" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
    });

    it("shows the anchor and reset buttons to a user with forecast:rm:adjust", () => {
        mocks.useDiscontinueFg.mockReturnValue(query([fgRow(), fgRow({ fg_slug: "fg-3", fg_code: "FG-3", anchor: null })]));

        renderTab(ADJUST);

        expect(screen.getByRole("button", { name: "Ubah anchor" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Atur anchor" })).toBeTruthy();
        expect(screen.getAllByRole("button", { name: "Reset" })).toHaveLength(1);
    });

    it("resets the anchor of that FG and period after the confirm dialog", async () => {
        mocks.useDiscontinueFg.mockReturnValue(query([fgRow()]));
        mocks.resetMutateAsync.mockResolvedValueOnce({ reset: true });

        renderTab(ADJUST);
        fireEvent.click(screen.getByRole("button", { name: "Reset" }));
        fireEvent.click(await screen.findByRole("button", { name: "Reset anchor" }));

        await waitFor(() => expect(mocks.resetMutateAsync.mock.calls).toEqual([[{ fgSlug: "fg-aurora", period: PERIOD }]]));
    });

    it("keeps the period of the click in the anchor dialog header and request when the month changes", async () => {
        mocks.useDiscontinueFg.mockReturnValue(query([fgRow()]));
        mocks.saveMutateAsync.mockResolvedValueOnce(fgRow());
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const ui = (table: ReturnType<typeof makeTable>) => (
            <QueryClientProvider client={qc}>{withUser(ADJUST, <FgTab table={table} />)}</QueryClientProvider>
        );
        const { rerender } = render(ui(makeTable()));

        fireEvent.click(screen.getByRole("button", { name: "Ubah anchor" }));
        expect((await screen.findByText(/FG-1 · Aurora/)).textContent).toContain("Nov 2026");
        rerender(ui(makeTable({ period: { month: 12, year: 2026 } })));
        expect(screen.getByText(/FG-1 · Aurora/).textContent).toContain("Nov 2026");
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(mocks.saveMutateAsync.mock.calls).toEqual([[{ fg_slug: "fg-aurora", month: 11, year: 2026, anchor_rm_slug: "rm-alkohol", quantity: 10 }]]));
    });

    it("names the period in the reset confirm dialog and resets that period", async () => {
        mocks.useDiscontinueFg.mockReturnValue(query([fgRow()]));
        mocks.resetMutateAsync.mockResolvedValueOnce({ reset: true });

        renderTab(ADJUST);
        fireEvent.click(screen.getByRole("button", { name: "Reset" }));
        expect(await screen.findByText("Anchor FG-1 bulan Nov 2026 dihapus. Kebutuhan RM FG ini menjadi 0.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Reset anchor" }));

        await waitFor(() => expect(mocks.resetMutateAsync.mock.calls).toEqual([[{ fgSlug: "fg-aurora", period: PERIOD }]]));
    });

    it("shows the empty state", () => {
        mocks.useDiscontinueFg.mockReturnValue(query([]));

        renderTab(READ);

        expect(screen.getByText("Tidak ada FG Discontinue dengan resep yang bisa dihitung.")).toBeTruthy();
    });

    it("shows the server error with a reload button", () => {
        const refetch = vi.fn();
        mocks.useDiscontinueFg.mockReturnValue({ ...query(undefined, { isError: true, error: new Error("Periode tidak valid") }), refetch });

        renderTab(READ);
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));

        expect(screen.getByRole("alert").textContent).toContain("Periode tidak valid");
        expect(refetch).toHaveBeenCalled();
    });
});

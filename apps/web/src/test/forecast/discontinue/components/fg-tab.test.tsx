/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PERMISSIONS } from "@/shared/permissions";
import { ALKOHOL_ITEM_ID, FG_ITEM_ID, fgRow, makeTable, PERIOD, withUser } from "./discontinue.fixtures";

const mocks = vi.hoisted(() => ({
    useDiscontinueFg: vi.fn(),
    resetMutateAsync: vi.fn(),
    saveMutateAsync: vi.fn(),
    useDiscontinueLoss: vi.fn(),
}));
vi.mock("@/features/forecast/discontinue/use.discontinue", () => ({
    useDiscontinueFg: mocks.useDiscontinueFg,
    useActionDiscontinueAnchorReset: () => ({ mutateAsync: mocks.resetMutateAsync, isPending: false }),
    // The dialogs mount only after a click.
    useDiscontinueLoss: mocks.useDiscontinueLoss,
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

const ID_2 = "4f9dae12-5061-4273-8e3f-4a5b6c7d8e9f";
const ID_3 = "5a0ebf23-6172-4384-9f40-5b6c7d8e9fa0";

describe("FgTab", () => {
    it("AC16: shows the headers SKU, NAMA, MATERIAL ANCHOR, and the quantity with its stock unit", () => {
        mocks.useDiscontinueFg.mockReturnValue(query([fgRow()]));

        renderTab(READ);

        const headers = screen.getAllByRole("columnheader").map((cell) => cell.textContent?.trim());
        expect(headers.slice(0, 4)).toEqual(["SKU", "NAMA", "MATERIAL ANCHOR", "KUANTITAS ANCHOR"]);
        const cells = screen.getByText("FG-1").closest("tr")?.querySelectorAll("td") ?? [];
        expect(cells[headers.indexOf("MATERIAL ANCHOR")]?.textContent).toBe("Alkohol");
        expect(cells[headers.indexOf("KUANTITAS ANCHOR")]?.textContent).toBe("10 KG");
        expect(headers).not.toContain("KODE FG");
        expect(headers).not.toContain("RM ANCHOR");
    });

    it("labels a valid anchor, an invalid anchor, and a missing anchor", () => {
        mocks.useDiscontinueFg.mockReturnValue(query([
            fgRow({ item_id: FG_ITEM_ID, sku: "FG-1" }),
            fgRow({ item_id: ID_2, sku: "FG-2", anchor: { item_id: ID_3, sku: "RM-9", name: "RM Lama", uom: "KG", quantity: 3, equivalent_fg: 0, valid: false } }),
            fgRow({ item_id: ID_3, sku: "FG-3", anchor: null }),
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
        mocks.useDiscontinueFg.mockReturnValue(query([fgRow(), fgRow({ item_id: ID_3, sku: "FG-3", anchor: null })]));

        renderTab(ADJUST);

        expect(screen.getByRole("button", { name: "Ubah anchor" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Atur anchor" })).toBeTruthy();
        expect(screen.getAllByRole("button", { name: "Reset" })).toHaveLength(1);
    });

    it("resets the anchor of that FG item and period after the confirm dialog (DELETE /anchors/:fg_item_id)", async () => {
        mocks.useDiscontinueFg.mockReturnValue(query([fgRow()]));
        mocks.resetMutateAsync.mockResolvedValueOnce({ reset: true });

        renderTab(ADJUST);
        fireEvent.click(screen.getByRole("button", { name: "Reset" }));
        fireEvent.click(await screen.findByRole("button", { name: "Reset anchor" }));

        await waitFor(() => expect(mocks.resetMutateAsync.mock.calls).toEqual([[{ fgItemId: FG_ITEM_ID, period: PERIOD }]]));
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

        await waitFor(() => expect(mocks.saveMutateAsync.mock.calls).toEqual([[{ fg_item_id: FG_ITEM_ID, month: 11, year: 2026, anchor_item_id: ALKOHOL_ITEM_ID, quantity: 10 }]]));
    });

    it("keeps the period of the click in the loss dialog title and query when the month changes (FD09)", () => {
        mocks.useDiscontinueFg.mockReturnValue(query([fgRow()]));
        mocks.useDiscontinueLoss.mockReturnValue({ data: undefined, isLoading: true, isError: false, error: null });
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const ui = (table: ReturnType<typeof makeTable>) => (
            <QueryClientProvider client={qc}>{withUser(READ, <FgTab table={table} />)}</QueryClientProvider>
        );
        const { rerender } = render(ui(makeTable()));

        fireEvent.click(screen.getByRole("button", { name: "Cek kerugian" }));
        rerender(ui(makeTable({ period: { month: 12, year: 2026 } })));

        expect(screen.getByText(/FG-1 · Aurora/).textContent).toContain("Nov 2026");
        expect(screen.getByText(/FG-1 · Aurora/).textContent).not.toContain("Des 2026");
        expect(mocks.useDiscontinueLoss.mock.calls.every((call) => call[0] === FG_ITEM_ID && call[1].month === 11 && call[1].year === 2026)).toBe(true);
    });

    it("names the period in the reset confirm dialog and resets that period", async () => {
        mocks.useDiscontinueFg.mockReturnValue(query([fgRow()]));
        mocks.resetMutateAsync.mockResolvedValueOnce({ reset: true });

        renderTab(ADJUST);
        fireEvent.click(screen.getByRole("button", { name: "Reset" }));
        expect(await screen.findByText("Anchor FG-1 bulan Nov 2026 dihapus. Kebutuhan material FG ini menjadi 0.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Reset anchor" }));

        await waitFor(() => expect(mocks.resetMutateAsync.mock.calls).toEqual([[{ fgItemId: FG_ITEM_ID, period: PERIOD }]]));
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

/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);
Element.prototype.scrollIntoView = vi.fn();

const listMock = vi.hoisted(() => vi.fn());
vi.mock("@/features/inventory/issuance/rm/issuance.service", () => ({
    list: listMock,
    rekap: vi.fn(),
}));
// The picker must not read the master RM list.
const masterRmList = vi.hoisted(() => vi.fn());
vi.mock("@/features/inventory/rm/rm.service", () => ({ list: masterRmList, detail: vi.fn() }));

import { RmIssuancePicker } from "@/features/inventory/issuance/rm/components/form/rm-issuance-picker";

type FakeRow = { rm_slug: string; rm_barcode: string; rm_name: string; rm_unit: string | null };

const ROWS: FakeRow[] = [
    { rm_slug: "pkg-box-50", rm_barcode: "PKG-BOX-50", rm_name: "Kotak 50ml", rm_unit: "PCS" },
    { rm_slug: "rm-alkohol-01", rm_barcode: "RM-001", rm_name: "Alkohol 96%", rm_unit: "L" },
];

/** The RM Issuance list endpoint: `search` matches the name or the barcode, case-insensitive contains (be T7). */
function fakeIssuanceList(params: { search?: string }) {
    const needle = params.search?.toLowerCase();
    const items = needle
        ? ROWS.filter((row) => row.rm_name.toLowerCase().includes(needle) || row.rm_barcode.toLowerCase().includes(needle))
        : ROWS;
    // reason: the picker reads only slug, barcode, name, and unit of each row.
    return Promise.resolve({ items, total: items.length, page: 1, take: 50 } as never);
}

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

beforeEach(() => {
    listMock.mockImplementation(fakeIssuanceList);
});

afterEach(() => {
    vi.clearAllMocks();
});

describe("RmIssuancePicker (BR1, AC29)", () => {
    test("reads the RM Issuance list, name ascending, 50 per page, and never the master RM list", async () => {
        render(<RmIssuancePicker value="" onChange={vi.fn()} />, { wrapper });
        fireEvent.click(screen.getByRole("button"));

        await screen.findByText("PKG-BOX-50 — Kotak 50ml");

        expect(listMock.mock.calls).toEqual([
            [{ search: undefined, take: 50, sortBy: "rm_name", sortOrder: "asc" }],
        ]);
        expect(masterRmList).not.toHaveBeenCalled();
    });

    test("AC29: typing box-50 sends the search and shows PKG-BOX-50 (Kotak 50ml)", async () => {
        render(<RmIssuancePicker value="" onChange={vi.fn()} />, { wrapper });
        fireEvent.click(screen.getByRole("button"));
        await screen.findByText("RM-001 — Alkohol 96%");

        fireEvent.change(screen.getByPlaceholderText("Cari barcode atau nama..."), { target: { value: "box-50" } });

        await waitFor(() => expect(listMock).toHaveBeenLastCalledWith({ search: "box-50", take: 50, sortBy: "rm_name", sortOrder: "asc" }));
        expect(await screen.findByText("PKG-BOX-50 — Kotak 50ml")).toBeTruthy();
        await waitFor(() => expect(screen.queryByText("RM-001 — Alkohol 96%")).toBeNull());
    });

    test("picking a row sends its slug and keeps its label while the row is outside the next 50 hits", async () => {
        const onChange = vi.fn();
        const { rerender } = render(<RmIssuancePicker value="" onChange={onChange} />, { wrapper });
        fireEvent.click(screen.getByRole("button"));

        fireEvent.click(await screen.findByText("PKG-BOX-50 — Kotak 50ml"));

        expect(onChange).toHaveBeenCalledWith("pkg-box-50");
        listMock.mockImplementation(() => Promise.resolve({ items: [], total: 0, page: 1, take: 50 } as never));
        rerender(<RmIssuancePicker value="pkg-box-50" onChange={onChange} />);
        expect(screen.getByRole("button").textContent).toContain("PKG-BOX-50 — Kotak 50ml");
    });

    test("no hit shows 'Tidak ada RM'", async () => {
        listMock.mockImplementation(() => Promise.resolve({ items: [], total: 0, page: 1, take: 50 } as never));
        render(<RmIssuancePicker value="" onChange={vi.fn()} />, { wrapper });
        fireEvent.click(screen.getByRole("button"));

        expect(await screen.findByText("Tidak ada RM")).toBeTruthy();
    });

    test("a disabled picker (preset RM) reads no list and shows the slug", () => {
        render(<RmIssuancePicker value="rm-alkohol-01" onChange={vi.fn()} disabled />, { wrapper });

        expect(listMock).not.toHaveBeenCalled();
        expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByRole("button").textContent).toContain("rm-alkohol-01");
    });
});

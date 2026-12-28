// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { ResponsePurchaseTrackingListSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { row } from "./fixtures";
import { ALL_CATEGORIES_WRITER_PERMISSIONS, render, signInWith } from "./render-with-store";

const feedMock = vi.fn((_query: unknown) => feed);
let feed: Record<string, unknown>;
const router = vi.hoisted(() => ({ search: {} as Record<string, unknown> }));
let onSearchChange: (search: unknown) => void = () => undefined;

vi.mock("@/features/purchase/tracking/use.tracking", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/purchase/tracking/use.tracking")>()),
    useTrackingHistoryFeed: (query: unknown) => feedMock(query),
}));
// The Radix select has its own tests: a native stand-in keeps the option list and the change handler.
vi.mock("@/components/ui/select", async () => {
    const { createContext, useContext } = await import("react");
    const Ctx = createContext<(value: string) => void>(() => undefined);
    return {
        Select: ({ value, onValueChange, children }: { value: string; onValueChange: (value: string) => void; children: ReactNode }) => (
            <Ctx.Provider value={onValueChange}><div data-testid="status-select" data-value={value}>{children}</div></Ctx.Provider>
        ),
        SelectTrigger: ({ children }: { children: ReactNode }) => <div>{children}</div>,
        SelectValue: () => null,
        SelectContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
        SelectItem: ({ value, children }: { value: string; children: ReactNode }) => {
            const change = useContext(Ctx);
            return <button type="button" role="option" aria-selected="false" onClick={() => change(value)}>{children}</button>;
        },
    };
});
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children }: { children: ReactNode }) => <a href="#">{children}</a>,
    getRouteApi: () => ({
        useSearch: () => router.search,
        useNavigate: () => (options: { search: (previous: Record<string, unknown>) => Record<string, unknown> }) => {
            onSearchChange(options.search(router.search));
            return Promise.resolve();
        },
    }),
    useRouter: () => ({ state: { location: { searchStr: "" } } }),
    useRouterState: ({ select }: { select: (value: { location: { searchStr: string } }) => unknown }) => select({ location: { searchStr: "" } }),
}));

import { TrackingList } from "@/features/purchase/tracking/components/tracking-list";

const page = (items: Record<string, unknown>[]) =>
    ResponsePurchaseTrackingListSchema.parse({ items: items.map((entry) => row(entry)), total: items.length, page: 1, take: 50, query: { tab: "history", page: 1, take: 50 } });

function renderHistory(search: Record<string, unknown> = { tab: "history" }) {
    const spy = vi.fn();
    onSearchChange = spy;
    router.search = { ...search };
    render(<TrackingList />, { store: signInWith(ALL_CATEGORIES_WRITER_PERMISSIONS) });
    return spy;
}

beforeEach(() => {
    onSearchChange = () => undefined;
    feedMock.mockClear();
    feed = {
        data: { pages: [page([{ tracking_status: "COMPLETED", status: "RECEIVED" }])] },
        isLoading: false, isError: false, isFetching: false, hasNextPage: false, isFetchingNextPage: false,
        fetchNextPage: vi.fn(), refetch: vi.fn(),
    };
    vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } });
});
afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe("Riwayat: column Status Tracking (BR1)", () => {
    test("the column Status Tracking replaces Status PO and shows the tracking status pill", () => {
        renderHistory();
        const headers = screen.getAllByRole("columnheader").map((header) => header.textContent);
        expect(headers).toEqual(["Nomor PO", "Supplier", "Kategori", "Status Tracking", "Status Pembayaran", "ETA", "ATA", "Keterangan"]);
        const cell = within(screen.getAllByRole("row")[1] as HTMLElement).getAllByRole("cell")[3] as HTMLElement;
        expect(within(cell).getByText("Selesai")).toBeTruthy();
    });

    test("a cancelled PO shows Dibatalkan", () => {
        feed = { ...feed, data: { pages: [page([{ tracking_status: "CANCELLED", status: "CANCELLED" }])] } };
        renderHistory();
        const cell = within(screen.getAllByRole("row")[1] as HTMLElement).getAllByRole("cell")[3] as HTMLElement;
        expect(within(cell).getByText("Dibatalkan")).toBeTruthy();
    });
});

describe("Riwayat: status filter Selesai and Dibatalkan (BR1)", () => {
    test("offers Semua status, Selesai and Dibatalkan only", () => {
        renderHistory();
        const options = within(screen.getByTestId("status-select")).getAllByRole("option").map((option) => option.textContent);
        expect(options).toEqual(["Semua status", "Selesai", "Dibatalkan"]);
    });

    test("picking Selesai writes tracking_status COMPLETED and clears the old status", () => {
        const onChange = renderHistory({ tab: "history", category: "LOCAL" });
        fireEvent.click(screen.getByRole("option", { name: "Selesai" }));
        expect(onChange).toHaveBeenCalledWith({ tab: "history", category: "LOCAL", tracking_status: "COMPLETED", status: undefined });
    });

    test("picking Semua status clears the filter, and the select shows the card filter of the URL", () => {
        const onChange = renderHistory({ tab: "history", tracking_status: "CANCELLED" });
        expect(screen.getByTestId("status-select").getAttribute("data-value")).toBe("CANCELLED");
        fireEvent.click(screen.getByRole("option", { name: "Semua status" }));
        expect(onChange).toHaveBeenCalledWith({ tab: "history", tracking_status: undefined, status: undefined });
    });

    test("the history feed gets the filter, and an empty list names the filter", () => {
        feed = { ...feed, data: { pages: [page([])] } };
        renderHistory({ tab: "history", tracking_status: "COMPLETED" });
        expect(feedMock).toHaveBeenCalledWith({ tab: "history", category: "FRAGRANCE", tracking_status: "COMPLETED" });
        expect(screen.getByText("Tidak ada PO yang cocok dengan filter")).toBeTruthy();
    });
});

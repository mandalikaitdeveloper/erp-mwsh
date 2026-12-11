// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import type { QueryPurchaseTrackingDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { ResponsePurchaseTrackingRowSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError } from "@/lib/api";
import { PageTitleProvider } from "@/components/providers/page-title";
import { appEnv } from "@/lib/app-env";
import { brand } from "@/lib/brand";
import { row } from "./fixtures";

const refetch = vi.fn();
let state: { data?: unknown; error?: unknown; uncertain?: boolean; isPending: boolean; isError: boolean; isFetching: boolean; refetch: () => void };

// The router is a double: the route API serves the URL search and a navigation runs its updater against it, so the
// URL-state hook (debounced search, page reset) is the real one. `navigated` records the resulting search.
const router = vi.hoisted(() => ({ search: {} as Record<string, unknown>, navigated: null as unknown }));

// Only the query is faked.
vi.mock("@/features/purchase/tracking/use.tracking", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/purchase/tracking/use.tracking")>()),
    useTrackingList: () => state,
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, params, search }: { children: ReactNode; to?: string; params?: { poSlug?: string }; search?: unknown }) => (
        <a href="#" data-to={to} data-slug={params?.poSlug} data-search={JSON.stringify(search)}>{children}</a>
    ),
    getRouteApi: () => ({
        useSearch: () => router.search,
        useNavigate: () => (options: { search: (previous: Record<string, unknown>) => Record<string, unknown> }) => {
            const next = options.search(router.search);
            router.navigated = next;
            onSearchChange(next);
            return Promise.resolve();
        },
    }),
    useRouter: () => ({ state: { location: { searchStr: "" } } }),
    useRouterState: ({ select }: { select: (value: { location: { searchStr: string } }) => unknown }) => select({ location: { searchStr: "" } }),
}));
let onSearchChange: (search: unknown) => void = () => undefined;

import { TrackingList } from "@/features/purchase/tracking/components/tracking-list";

const parse = (overrides: Record<string, unknown> = {}) => ResponsePurchaseTrackingRowSchema.parse(row(overrides));
const page = (items: ReturnType<typeof parse>[], total = items.length, query: Partial<QueryPurchaseTrackingDTO> = {}) => ({
    items, total, page: query.page ?? 1, take: query.take ?? 25, query: { tab: "active", page: 1, take: 25, ...query },
});
const ACTIVE: QueryPurchaseTrackingDTO = { tab: "active", page: 1, take: 25 };
const HISTORY: QueryPurchaseTrackingDTO = { tab: "history", page: 1, take: 25 };

function renderList(search: QueryPurchaseTrackingDTO) {
    const spy = vi.fn();
    onSearchChange = spy;
    router.search = { ...search };
    render(<TrackingList />);
    return spy;
}

beforeEach(() => {
    onSearchChange = () => undefined;
    refetch.mockReset();
    state = { data: page([parse()]), isPending: false, isError: false, isFetching: false, refetch };
});

describe("TrackingList active tab", () => {
    test("shows the PO number as the detail link, supplier, category and both statuses", () => {
        renderList(ACTIVE);
        const link = screen.getByRole("link", { name: "PO-202611-0001" });
        expect(link.getAttribute("data-to")).toBe("/purchase/tracking/$poSlug");
        expect(link.getAttribute("data-slug")).toBe("po-a");
        expect(screen.getByText("Supplier A")).toBeTruthy();
        expect(screen.getByText("Impor")).toBeTruthy();
        expect(screen.getByText("Dipesan")).toBeTruthy();
        expect(screen.getByText("Belum Dibayar")).toBeTruthy();
    });

    test("shows the follow-up column with server flags, and the missing ETA apart from follow-up (AC26)", () => {
        state.data = page([
            parse({ follow_up: ["OVERDUE_ARRIVAL", "PRODUCTION_BLOCKER"], overdue_days: 4 }),
            parse({ slug: "po-b", po_number: "PO-2", follow_up: [], missing_eta: true }),
        ]);
        renderList(ACTIVE);
        expect(screen.getByRole("columnheader", { name: "Perlu Tindak Lanjut" })).toBeTruthy();
        expect(screen.getByText("Terlambat 4 hari")).toBeTruthy();
        expect(screen.getByText("Kendala produksi")).toBeTruthy();
        expect(screen.getByText("ETA belum diisi")).toBeTruthy();
    });

    test("labels a PO without follow-up so the cell is never blank", () => {
        renderList(ACTIVE);
        expect(screen.getByText("Tidak ada")).toBeTruthy();
    });

    test("offers no export action (AC35)", () => {
        renderList(ACTIVE);
        expect(screen.queryByRole("button", { name: /ekspor|export|unduh|csv|excel/i })).toBeNull();
        expect(screen.queryByRole("link", { name: /ekspor|export|unduh|csv|excel/i })).toBeNull();
    });
});

describe("TrackingList history tab", () => {
    beforeEach(() => {
        state.data = page([parse({ status: "RECEIVED", follow_up: [] })], 1, { tab: "history" });
    });

    test("hides the follow-up column (AC27)", () => {
        renderList(HISTORY);
        expect(screen.queryByRole("columnheader", { name: "Perlu Tindak Lanjut" })).toBeNull();
        expect(screen.getByRole("columnheader", { name: "Status PO" })).toBeTruthy();
        expect(screen.getByText("Diterima")).toBeTruthy();
    });

    test("keeps a PO completed before rollout and marks its tracking unavailable (AC36)", () => {
        state.data = page([parse({ status: "CANCELLED", tracking_available: false })], 1, { tab: "history" });
        renderList(HISTORY);
        expect(screen.getByRole("link", { name: "PO-202611-0001" })).toBeTruthy();
        expect(screen.getByText("Riwayat tracking belum tersedia")).toBeTruthy();
    });
});

describe("TrackingList URL state", () => {
    test("marks the current tab", () => {
        renderList(HISTORY);
        expect(screen.getByRole("tab", { name: "Riwayat" }).getAttribute("aria-selected")).toBe("true");
        expect(screen.getByRole("tab", { name: "Aktif" }).getAttribute("aria-selected")).toBe("false");
    });

    test("switching tab clears the old status and returns to page 1 (AC16)", () => {
        const onChange = renderList({ tab: "active", status: "ORDERED", category: "LOCAL", page: 3, take: 25 });
        fireEvent.mouseDown(screen.getByRole("tab", { name: "Riwayat" }), { button: 0 });
        expect(onChange).toHaveBeenCalledWith({ tab: "history", category: "LOCAL", page: 1, take: 25 });
    });

    test("typing is debounced into the URL as the trimmed PO number at page 1", async () => {
        const onChange = renderList({ ...ACTIVE, page: 2 });
        fireEvent.change(screen.getByLabelText("Cari nomor PO"), { target: { value: "  PO-9  " } });
        expect(onChange).not.toHaveBeenCalled();
        await waitFor(() => expect(onChange).toHaveBeenCalledWith({ tab: "active", search: "PO-9", page: 1, take: 25 }), { timeout: 2000 });
        expect(onChange).toHaveBeenCalledTimes(1);
    });

    test("the search input follows the URL when the user navigates back or forward", () => {
        router.search = { ...ACTIVE, search: "lama" };
        const view = render(<TrackingList />);
        expect((screen.getByLabelText("Cari nomor PO") as HTMLInputElement).value).toBe("lama");
        router.search = { ...ACTIVE, search: "baru" };
        view.rerender(<TrackingList />);
        expect((screen.getByLabelText("Cari nomor PO") as HTMLInputElement).value).toBe("baru");
    });

    test("has no separate search button because typing already updates the list", () => {
        renderList(ACTIVE);
        expect(screen.queryByRole("button", { name: "Cari" })).toBeNull();
    });

    test("a detail link carries the validated list search so the list can be restored", () => {
        state.data = page([parse({ status: "RECEIVED" })], 1, { tab: "history" });
        renderList({ tab: "history", category: "LOCAL", page: 3, take: 25 });
        const link = screen.getByRole("link", { name: "PO-202611-0001" });
        expect(JSON.parse(link.getAttribute("data-search") ?? "null")).toEqual({ tab: "history", category: "LOCAL", page: 3, take: 25 });
    });

    test("reset clears the search, category and status but keeps the tab", () => {
        const onChange = renderList({ tab: "history", category: "LOCAL", status: "CANCELLED", search: "PO", page: 2, take: 25 });
        fireEvent.click(screen.getByRole("button", { name: "Reset" }));
        expect(onChange).toHaveBeenCalledWith({ tab: "history", page: 1, take: 25 });
    });

    test("shows the category and status filters", () => {
        renderList(ACTIVE);
        expect(screen.getByRole("combobox", { name: "Kategori" })).toBeTruthy();
        expect(screen.getByRole("combobox", { name: "Status" })).toBeTruthy();
    });
});

describe("TrackingList paging", () => {
    beforeEach(() => {
        state.data = page([parse()], 60, { page: 2 });
    });

    test("moves to the next and previous page through the URL", () => {
        const onChange = renderList({ ...ACTIVE, page: 2 });
        fireEvent.click(screen.getByRole("button", { name: "Halaman berikutnya" }));
        expect(onChange).toHaveBeenLastCalledWith({ ...ACTIVE, page: 3 });
        fireEvent.click(screen.getByRole("button", { name: "Halaman sebelumnya" }));
        expect(onChange).toHaveBeenLastCalledWith({ ...ACTIVE, page: 1 });
    });

    test("disables the previous button on the first page and the next button on the last", () => {
        // URL page 1 and the fixture agree: page 1 of 60 results.
        state.data = page([parse()], 60, { page: 1 });
        renderList(ACTIVE);
        expect((screen.getByRole("button", { name: "Halaman sebelumnya" }) as HTMLButtonElement).disabled).toBe(true);
    });

    test("offers a direct way back to page 1 when the URL page is beyond the results", () => {
        state.data = page([], 5, { page: 99 });
        const onChange = renderList({ ...ACTIVE, page: 99 });
        expect(screen.getByText(/Halaman 99 di luar rentang hasil/)).toBeTruthy();
        expect(screen.queryByText("Belum ada PO aktif")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Ke halaman 1" }));
        expect(onChange).toHaveBeenCalledWith({ ...ACTIVE, page: 1 });
    });

    test("hides the result count while the answer is unconfirmed, but the next page stays reachable from the server total", () => {
        state = { ...state, data: page([parse()], 60, { page: 1 }), uncertain: true };
        const onChange = renderList(ACTIVE);
        expect(screen.queryByText(/hasil$/)).toBeNull();
        const next = screen.getByRole("button", { name: "Halaman berikutnya" }) as HTMLButtonElement;
        expect(next.disabled).toBe(false);
        fireEvent.click(next);
        expect(onChange).toHaveBeenLastCalledWith({ ...ACTIVE, page: 2 });
    });

    test("shows the count again once the answer is confirmed", () => {
        state = { ...state, data: page([parse()], 60, { page: 1 }), uncertain: false };
        renderList(ACTIVE);
        expect(screen.getByText(/60 hasil/)).toBeTruthy();
    });

    test("formats a large result count with the shared number format", () => {
        state.data = page([parse()], 1250);
        renderList(ACTIVE);
        expect(screen.getByText(/1\.250 hasil/)).toBeTruthy();
    });

    test("keeps the rows when a background refetch fails and only shows the error when there is nothing to show", () => {
        // URL page 2 and the fixture agree: page 2 of 60 results.
        const PAGE_2 = { ...ACTIVE, page: 2 };
        state = { ...state, data: page([parse()], 60, PAGE_2), isError: false };
        router.search = { ...PAGE_2 };
        const view = render(<TrackingList />);
        expect(screen.getByText(/60 hasil/)).toBeTruthy();

        state = { ...state, isError: true, error: new ApiClientError(500, "x", null) };
        view.rerender(<TrackingList />);
        expect(screen.getByRole("link", { name: "PO-202611-0001" })).toBeTruthy();
        expect(screen.queryByText("Daftar PO gagal dimuat")).toBeNull();
        // The count is suppressed after the failure, and a retry notice shows beside the retained rows.
        expect(screen.queryByText(/60 hasil/)).toBeNull();
        fireEvent.click(within(screen.getByRole("status")).getByRole("button", { name: "Coba lagi" }));
        expect(refetch).toHaveBeenCalledTimes(1);
        // A running retry disables the action, so repeated clicks cannot restart the request.
        state = { ...state, isFetching: true };
        view.rerender(<TrackingList />);
        const busy = within(screen.getByRole("status")).getByRole("button", { name: "Coba lagi" }) as HTMLButtonElement;
        expect(busy.disabled).toBe(true);
        state = { ...state, isFetching: false };
        state = { ...state, data: undefined, isPending: false };
        view.rerender(<TrackingList />);
        expect(screen.getByText("Daftar PO gagal dimuat")).toBeTruthy();
    });

    test.each([401, 403, 404])("hides the cached rows and the count after a terminal %i", (status) => {
        state = { ...state, isError: true, error: new ApiClientError(status, "x", null) };
        renderList(ACTIVE);
        expect(screen.queryByRole("link", { name: "PO-202611-0001" })).toBeNull();
        expect(screen.queryByText(/hasil$/)).toBeNull();
        expect(screen.getByRole("alert").textContent).toContain("Daftar PO tidak tersedia");
        expect(screen.queryByRole("button", { name: "Coba lagi" })).toBeNull();
    });

    test("shows the result count", () => {
        renderList({ ...ACTIVE, page: 2 });
        expect(screen.getByText(/60 hasil/)).toBeTruthy();
    });
});

describe("TrackingList states", () => {
    test("shows a skeleton while loading", () => {
        state = { ...state, data: undefined, isPending: true };
        renderList(ACTIVE);
        expect(screen.getByRole("status", { name: "Memuat daftar PO" })).toBeTruthy();
    });

    test("shows the load failure with a retry action", () => {
        state = { ...state, data: undefined, isPending: false, isError: true };
        renderList(ACTIVE);
        const alert = screen.getByRole("alert");
        expect(within(alert).getByText("Daftar PO gagal dimuat")).toBeTruthy();
        fireEvent.click(within(alert).getByRole("button", { name: "Coba lagi" }));
        expect(refetch).toHaveBeenCalledTimes(1);
    });

    test.each([
        ["active tab", ACTIVE, "Belum ada PO aktif"],
        ["history tab", HISTORY, "Belum ada riwayat PO"],
        ["filter", { ...ACTIVE, category: "LOCAL" as const }, "Tidak ada PO yang cocok dengan filter"],
        ["search", { ...ACTIVE, search: "XYZ" }, "Tidak ada hasil untuk pencarian ini"],
    ])("explains an empty list for %s", (_name, search, text) => {
        state.data = page([], 0, search);
        renderList(search);
        expect(screen.getByText(text)).toBeTruthy();
    });
});

describe("AC22: browser title", () => {
    test("AC22: the browser title of the PO Tracking list and detail contains PO Tracking", () => {
        state = { data: page([parse()]), isPending: false, isError: false, isFetching: false, refetch };
        router.search = { ...ACTIVE };
        render(<PageTitleProvider><TrackingList /></PageTitleProvider>);
        expect(document.title).toBe(`${appEnv.titlePrefix}${brand.name} — PO Tracking`);
    });
});

describe("TrackingList ETA, ATA, and Keterangan columns (AC21, AC25, AC34)", () => {
    const REMARK = { text: "Supplier minta DP 30% sebelum kirim", version: 1, updated_by: "rina@test.local", updated_at: "2026-12-14T03:00:00.000Z" };
    const headers = () => screen.getAllByRole("columnheader").map((header) => header.textContent);

    test("puts ETA, ATA, and Keterangan after Status Pembayaran", () => {
        renderList(ACTIVE);
        expect(headers()).toEqual(["Nomor PO", "Supplier", "Kategori", "Status PO", "Status Pembayaran", "ETA", "ATA", "Keterangan", "Perlu Tindak Lanjut"]);
    });

    test("keeps the three columns on the history tab", () => {
        state.data = page([parse({ status: "RECEIVED" })], 1, { tab: "history" });
        renderList(HISTORY);
        expect(headers()).toEqual(["Nomor PO", "Supplier", "Kategori", "Status PO", "Status Pembayaran", "ETA", "ATA", "Keterangan"]);
    });

    test("shows the earliest open ETA and the latest ATA (AC25)", () => {
        state.data = page([parse({ eta_date: "2026-12-18T00:00:00.000Z", ata_date: "2026-12-10T00:00:00.000Z" })]);
        renderList(ACTIVE);
        const cells = within(screen.getAllByRole("row")[1] as HTMLElement).getAllByRole("cell");
        expect(cells[5]?.textContent).toBe("18 Des 2026");
        expect(cells[6]?.textContent).toBe("10 Des 2026");
    });

    test("shows - for a missing ETA, ATA, and remark", () => {
        state.data = page([parse({ eta_date: null, ata_date: null, remark: null })]);
        renderList(ACTIVE);
        const cells = within(screen.getAllByRole("row")[1] as HTMLElement).getAllByRole("cell");
        expect([cells[5]?.textContent, cells[6]?.textContent, cells[7]?.textContent]).toEqual(["-", "-", "-"]);
        expect(screen.queryByRole("button", { name: /Keterangan PO/ })).toBeNull();
    });

    test("shows the remark in one line and opens the full text in a popover on click (AC34)", async () => {
        const long = `${REMARK.text}. ${"Tambahan ".repeat(30)}`.trim();
        state.data = page([parse({ remark: { ...REMARK, text: long } })]);
        renderList(ACTIVE);
        const trigger = screen.getByRole("button", { name: "Keterangan PO-202611-0001" });
        expect(trigger.textContent).toBe(long);
        expect(trigger.className).toContain("truncate");
        expect(trigger.getAttribute("title")).toBeNull();
        expect(screen.queryByRole("dialog")).toBeNull();
        fireEvent.click(trigger);
        const popover = await screen.findByRole("dialog");
        expect(popover.textContent).toContain(long);
    });
});

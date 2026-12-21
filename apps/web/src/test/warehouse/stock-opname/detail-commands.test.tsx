/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { ReactNode } from "react";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import type {
    ResponseStockOpnameDTO,
    ResponseStockOpnameItemDTO,
    ResponseStockOpnameItemOptionDTO,
} from "@erp/shared/warehouse/stock-opname/stock-opname.schema";

// jsdom has neither ResizeObserver nor scrollIntoView; the cmdk list of the item picker needs both.
class ResizeObserverMock {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);
Element.prototype.scrollIntoView = vi.fn();

// The command hooks stay real (FS12 slot, key layer, outcome); only the service and the read hooks are faked.
vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        useNavigate: () => vi.fn(),
        useBlocker: (options: { disabled?: boolean; enableBeforeUnload?: boolean }) => {
            state.blocker = options;
            return { status: "idle", proceed: vi.fn(), reset: vi.fn() };
        },
        Link: ({ to, children, ...props }: { to: string; children: ReactNode }) => <a href={to} {...props}>{children}</a>,
    };
});
vi.mock("@/features/auth/use.permissions", () => {
    const has = (key: string) => ["warehouse:opname:read", "warehouse:opname:write"].includes(key);
    return { usePermissions: () => ({ has, hasAny: (keys: string[]) => keys.some(has), hasAll: (keys: string[]) => keys.every(has), isSuperAdmin: false }) };
});
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/features/warehouse/stock-opname/stock-opname.service", () => ({
    addItem: vi.fn(),
    correctCounts: vi.fn(),
    saveCounts: vi.fn(),
    detail: vi.fn(),
    items: vi.fn(),
    corrections: vi.fn(),
    itemOptions: vi.fn(),
}));

const state = vi.hoisted(() => ({
    opname: null as ResponseStockOpnameDTO | null,
    items: [] as ResponseStockOpnameItemDTO[],
    options: [] as ResponseStockOpnameItemOptionDTO[],
    blocker: null as { disabled?: boolean; enableBeforeUnload?: boolean } | null,
}));
const idle = () => ({ mutateAsync: vi.fn(), isPending: false });

vi.mock("@/features/warehouse/stock-opname/use.stock-opname", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/warehouse/stock-opname/use.stock-opname")>();
    return {
        ...actual,
        useStockOpname: () => ({ opname: state.opname, opnames: undefined, isLoading: false, isFetching: false, isError: false, error: null, refetch: vi.fn() }),
        useStockOpnameItems: () => ({ items: state.items, total: state.items.length, loadedPages: 1, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn(), isLoading: false, isFetching: false, isError: false, error: null, refetch: vi.fn() }),
        useStockOpnameCorrections: () => ({ data: { total: 0, items: [] }, isLoading: false, isError: false, refetch: vi.fn() }),
        useStockOpnameItemOptions: () => ({ data: state.options, isLoading: false, isError: false }),
        useStockOpnameItemTableState: () => ({
            search: "", setSearch: vi.fn(), outsideOnly: false, setOutsideOnly: vi.fn(), uncountedOnly: false, setUncountedOnly: vi.fn(),
            sortBy: "group" as const, sortOrder: "asc" as const, onSort: vi.fn(), resetFilters: vi.fn(), hasActiveFilters: false,
            queryParams: { search: undefined, outside_only: false, uncounted_only: false, sortBy: "group" as const, sortOrder: "asc" as const },
        }),
        useActionStockOpname: () => ({
            start: idle(), saveCounts: idle(), downloadTemplate: idle(), previewCounts: idle(), finish: idle(), post: idle(), approve: idle(), returnOpname: idle(), cancel: idle(),
            postIdempotencyKey: "11111111-1111-4111-8111-111111111111", resetPostIdempotencyKey: vi.fn(),
            approveIdempotencyKey: "22222222-2222-4222-8222-222222222222", resetApproveIdempotencyKey: vi.fn(),
        }),
    };
});

import * as service from "@/features/warehouse/stock-opname/stock-opname.service";
import { StockOpnameDetail } from "@/features/warehouse/stock-opname/components/detail";

const LINE_ID = "33333333-3333-4333-8333-333333333333";
const OPTION_ID = "44444444-4444-4444-8444-444444444444";
const COUNTED: ResponseStockOpnameDTO = {
    slug: "so-1",
    document_number: "SO-1",
    status: "COUNTED",
    stock_domain: "ITEM",
    warehouse: { slug: "gfg-sby", name: "Gudang FG SBY", type: ["FINISH_GOODS"] },
    scheduled_on: "2026-12-01",
    stock_period: null,
    count_month: null,
    count_round: 1,
    tolerance_pct: 2,
    pic: { id: "acc-pic", name: "Budi PJ" },
    created_by: "planner@erp.local",
    started_at: new Date("2026-12-01T08:00:00Z"),
    finished_at: new Date("2026-12-01T09:00:00Z"),
    posted_at: null,
    cancelled_at: null,
    cancel_reason: null,
    updated_at: new Date("2026-12-01T09:00:00Z"),
    summary: { item_count: 1, counted_count: 1, outside_count: 0, accuracy_pct: 100 },
    decisions: [],
    next_steps: [],
};
const LINE: ResponseStockOpnameItemDTO = {
    id: LINE_ID, sku: "SKU-1", item_type: "RM", name: "Bahan A", counted_qty: 3, counted_at: new Date("2026-12-01T08:30:00Z"),
    system_qty: 3, difference: 0, difference_pct: 0, within_tolerance: true,
} as ResponseStockOpnameItemDTO; // reason: an ITEM line carries sku and item_type instead of the LEGACY entity_type and code
const OPTION: ResponseStockOpnameItemOptionDTO = { id: OPTION_ID, sku: "SKU-9", name: "Bahan B", item_type: "RM", cutoff_good_qty: null };

function renderDetail() {
    const store = createStore();
    const user: AuthUser = { id: "acc-pic", email: "pj@erp.local", status: "ACTIVE", role: "STAFF", is_system: false, permissions: ["warehouse:opname:read", "warehouse:opname:write"], profile: { first_name: "PJ", last_name: null, photo: null } };
    store.set(currentUserAtom, user);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    // A fresh element per call, so `rerender(tree())` re-renders the page with the same store and query client.
    const tree = () => <JotaiProvider store={store}><QueryClientProvider client={qc}><StockOpnameDetail slug="so-1" /></QueryClientProvider></JotaiProvider>;
    return { ...render(tree()), tree };
}

const lost = () => new ApiOutcomeUnknownError("network", new Error("lost"));

beforeEach(() => {
    state.opname = COUNTED;
    state.items = [LINE];
    state.options = [OPTION];
});
afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

async function pickOption() {
    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.click(await screen.findByText("SKU-9 — Bahan B (RM)"));
}
// The table has its own "Hitungan" column header; the dialog field is the one inside the dialog.
const dialogCount = () => within(screen.getByRole("dialog")).getByLabelText(/^Hitungan/);

describe("add item attempt lives in the page (FS10, FS12, FQ08)", () => {
    it("resends the same key after the dialog closes while the outcome is uncertain", async () => {
        vi.mocked(service.addItem).mockRejectedValueOnce(lost()).mockResolvedValueOnce({} as never);
        renderDetail();
        fireEvent.click(screen.getByRole("button", { name: "Tambah barang" }));
        await pickOption();
        fireEvent.change(dialogCount(), { target: { value: "2" } });
        fireEvent.click(screen.getByRole("button", { name: "Tambah" }));
        await screen.findByRole("button", { name: "Kirim Ulang" });

        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        fireEvent.click(await screen.findByRole("button", { name: "Tutup" }));
        await waitFor(() => expect(screen.queryByText("Tambah barang", { selector: "h2" })).toBeNull());

        fireEvent.click(screen.getByRole("button", { name: "Tambah barang" }));
        fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(service.addItem).toHaveBeenCalledTimes(2));
        const [first, second] = vi.mocked(service.addItem).mock.calls;
        expect(first?.[0]).toBe("so-1");
        expect(second?.[1]).toEqual(first?.[1]);
        expect(first?.[1]).toEqual({ item_id: OPTION_ID, counted_qty: 2, idempotency_key: expect.stringMatching(/^[0-9a-f-]{36}$/) });
    });

    it("blocks Batal while the first send runs", async () => {
        vi.mocked(service.addItem).mockReturnValueOnce(new Promise(() => undefined));
        renderDetail();
        fireEvent.click(screen.getByRole("button", { name: "Tambah barang" }));
        await pickOption();
        fireEvent.change(dialogCount(), { target: { value: "2" } });
        fireEvent.click(screen.getByRole("button", { name: "Tambah" }));
        await waitFor(() => expect(screen.getByRole("button", { name: "Batal" })).toHaveProperty("disabled", true));
    });
});

describe("correction mode (FS10, FS12, FQ08)", () => {
    async function startCorrection(value = "5") {
        const view = renderDetail();
        fireEvent.click(screen.getByRole("button", { name: "Koreksi hitungan" }));
        fireEvent.change(screen.getByLabelText("Hitungan SKU-1"), { target: { value } });
        fireEvent.change(screen.getByLabelText(/Alasan koreksi/), { target: { value: "Salah hitung" } });
        return view;
    }

    it("sends the changed lines with the shared reason and a key", async () => {
        vi.mocked(service.correctCounts).mockResolvedValueOnce({} as never);
        await startCorrection();
        fireEvent.click(screen.getByRole("button", { name: "Simpan koreksi" }));
        await waitFor(() => expect(service.correctCounts).toHaveBeenCalledTimes(1));
        expect(vi.mocked(service.correctCounts).mock.calls[0]?.[0]).toBe("so-1");
        expect(vi.mocked(service.correctCounts).mock.calls[0]?.[1]).toEqual({
            items: [{ line_id: LINE_ID, counted_qty: 5 }],
            reason: "Salah hitung",
            idempotency_key: expect.stringMatching(/^[0-9a-f-]{36}$/),
        });
    });

    it("shows a 422 detail on its row and keeps the draft", async () => {
        vi.mocked(service.correctCounts).mockRejectedValueOnce(new ApiClientError(422, "Data tidak valid", { details: [{ path: ["items", 0, "counted_qty"], message: "Hitungan tidak valid" }] }));
        await startCorrection();
        fireEvent.click(screen.getByRole("button", { name: "Simpan koreksi" }));
        expect(await screen.findByText("Hitungan tidak valid")).toBeDefined();
        expect((screen.getByLabelText("Hitungan SKU-1") as HTMLInputElement).value).toBe("5");
    });

    it("asks before it discards the drafts and leaves the mode on Buang", async () => {
        await startCorrection();
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(await screen.findByText("Buang perubahan?")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Buang" }));
        await waitFor(() => expect(screen.queryByLabelText(/Alasan koreksi/)).toBeNull());
        expect(screen.getByRole("button", { name: "Koreksi hitungan" })).toBeDefined();
    });

    it("leaves the mode on Tutup while uncertain and resends the same attempt after re-entry", async () => {
        vi.mocked(service.correctCounts).mockRejectedValueOnce(lost()).mockResolvedValueOnce({} as never);
        await startCorrection();
        fireEvent.click(screen.getByRole("button", { name: "Simpan koreksi" }));
        await screen.findByRole("button", { name: "Kirim Ulang" });
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(await screen.findByText("Tutup tanpa memastikan status?")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        await waitFor(() => expect(screen.queryByLabelText(/Alasan koreksi/)).toBeNull());
        expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Koreksi hitungan" }));
        expect((screen.getByLabelText("Hitungan SKU-1") as HTMLInputElement).value).toBe("5");
        expect((screen.getByLabelText(/Alasan koreksi/) as HTMLTextAreaElement).value).toBe("Salah hitung");
        fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(service.correctCounts).toHaveBeenCalledTimes(2));
        const [first, second] = vi.mocked(service.correctCounts).mock.calls;
        expect(second?.[1]).toEqual(first?.[1]);
    });

    it("clears the held drafts and the reason when the status ends the correction after Tutup", async () => {
        vi.mocked(service.correctCounts).mockRejectedValueOnce(lost());
        const { rerender, tree } = await startCorrection();
        fireEvent.click(screen.getByRole("button", { name: "Simpan koreksi" }));
        await screen.findByRole("button", { name: "Kirim Ulang" });
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        fireEvent.click(await screen.findByRole("button", { name: "Tutup" }));
        await waitFor(() => expect(screen.queryByLabelText(/Alasan koreksi/)).toBeNull());
        expect(state.blocker?.disabled).toBe(false);

        state.opname = { ...COUNTED, status: "POSTED" };
        rerender(tree());
        await waitFor(() => expect(state.blocker?.disabled).toBe(true));
        expect(state.blocker?.enableBeforeUnload).toBe(false);

        state.opname = COUNTED;
        rerender(tree());
        fireEvent.click(screen.getByRole("button", { name: "Koreksi hitungan" }));
        expect((screen.getByLabelText("Hitungan SKU-1") as HTMLInputElement).value).toBe("3");
        expect((screen.getByLabelText(/Alasan koreksi/) as HTMLTextAreaElement).value).toBe("");
    });
});

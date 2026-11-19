// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { PERMISSIONS } from "@/shared/permissions";
import { PurchaseOrderListSearchSchema } from "@/features/purchase/po/po-list.schema";

const readyMock = vi.fn();
const refetchMock = vi.fn();
const heldPermissions = new Set<string>();
let readyState: { data?: unknown; isLoading: boolean; isError: boolean; isFetching?: boolean; isPlaceholderData?: boolean };

vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({
    has: (permission: string) => heldPermissions.has(permission),
    hasAll: (permissions: readonly string[]) => permissions.every((permission) => heldPermissions.has(permission)),
}) }));
vi.mock("@/components/ui/usage/table.skeleton", () => ({ TableSkeleton: () => <div data-testid="table-skeleton" /> }));
vi.mock("@/features/purchase/po/candidates/use.candidates", () => ({
    useReadyWorkOrders: (query: unknown) => { readyMock(query); return { ...readyState, refetch: refetchMock }; },
}));
vi.mock("@/features/purchase/po/candidates/components/rm-supplier-compare-dialog", () => ({
    RmSupplierCompareDialog: (props: { open: boolean; canDraft?: boolean; refreshing?: boolean; rmSlug: string | null; scope?: string; workOrderId?: number; workOrderVersion?: number; defaultQty: number; remainingQty?: number; month?: number; year?: number; onAdded?: (po: unknown) => void }) =>
        props.open ? (
            <div role="dialog" aria-label="Bandingkan Supplier" data-props={JSON.stringify({ canDraft: props.canDraft, refreshing: props.refreshing, rm: props.rmSlug, scope: props.scope, wo: props.workOrderId, version: props.workOrderVersion, qty: props.defaultQty, remaining: props.remainingQty, month: props.month, year: props.year })}>
                <button onClick={() => props.onAdded?.({ slug: "po-new", category: props.scope })}>Tambahkan stub</button>
            </div>
        ) : null,
}));

import { ReadyWorkOrderSection } from "@/features/purchase/po/candidates/components/ready-work-order-section";

const wo = (over: Record<string, unknown> = {}) => ({
    rm_slug: "kertas", rm_code: "RM-1", rm_name: "Kertas", uom: "KG", month: 11, year: 2026, approved_qty: 100,
    category: "LOCAL", work_order_id: 7, work_order_version: 3, work_order_source: { kind: "GENERAL" },
    allocated_qty: 20, remaining_qty: 80, ...over,
});
const page = (items: unknown[], over: Record<string, unknown> = {}) => ({ items, total: items.length, page: 1, take: 25, query: { page: 1, take: 25 }, ...over });

const patch = vi.fn();
const draftReady = vi.fn();
const parseSearch = (search: Record<string, unknown> = {}) => PurchaseOrderListSearchSchema.parse(search);
const renderSection = (search: Record<string, unknown> = {}) => render(<ReadyWorkOrderSection search={parseSearch(search)} onPatch={patch} onDraftReady={draftReady} />);

beforeEach(() => {
    for (const mock of [readyMock, refetchMock, patch, draftReady]) mock.mockReset();
    readyState = { data: page([wo()]), isLoading: false, isError: false };
    heldPermissions.clear();
    for (const permission of ["purchase:po:local:read", "purchase:po:local:write", PERMISSIONS.master.chargeCategoryRead, "supplier:read", "warehouse:read", "inventory:rm:read"]) heldPermissions.add(permission);
});
afterEach(cleanup);

describe("WO Siap Dibeli rows (AC1, AC29)", () => {
    test("shows the design columns and one row per ready WO", () => {
        readyState = { data: page([wo(), wo({ rm_slug: "bergamot", rm_name: "Bergamot", rm_code: "RM-2", category: "FRAGRANCE", work_order_id: 8, work_order_source: { kind: "PRODEV", projection_id: "00000000-0000-4000-8000-000000000000", name: "Seri A", fg_names: ["FG1"], finished: false }, approved_qty: 50, allocated_qty: 0, remaining_qty: 50 })]), isLoading: false, isError: false };
        renderSection();
        const table = screen.getByRole("table");
        for (const name of ["Kode Material", "Kategori", "Sumber WO", "Disetujui", "Dialokasikan", "Sisa"]) expect(within(table).getByRole("columnheader", { name })).toBeDefined();
        expect(within(table).getAllByRole("row")).toHaveLength(3);
        expect(within(table).getByText("Prodev · Seri A · FG1")).toBeDefined();
        expect(within(table).getByText("General")).toBeDefined();
    });

    test("has its own loading, error with retry, and empty states", () => {
        readyState = { data: undefined, isLoading: true, isError: false };
        renderSection();
        expect(screen.getByTestId("table-skeleton")).toBeDefined();
        cleanup();
        readyState = { data: undefined, isLoading: false, isError: true };
        renderSection();
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(refetchMock).toHaveBeenCalledTimes(1);
        cleanup();
        readyState = { data: page([]), isLoading: false, isError: false };
        renderSection({ wo_search: "xyz" });
        expect(screen.getByText("Tidak ada WO yang cocok dengan pencarian")).toBeDefined();
        cleanup();
        renderSection();
        expect(screen.getByText("Belum ada WO siap dibeli pada periode ini")).toBeDefined();
    });

    test("shows the current business month in the period field when the URL has none", () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date("2026-11-19T03:00:00.000Z"));
        try {
            renderSection();
            expect(screen.getByRole("button", { name: /November 2026/i })).toBeDefined();
        } finally {
            vi.useRealTimers();
        }
    });
});

describe("default period is the ERP business month (Asia/Jakarta)", () => {
    test.each([
        ["2026-11-30T18:30:00.000Z", /Desember 2026/i],
        ["2026-11-19T03:00:00.000Z", /November 2026/i],
        ["2026-12-31T16:59:00.000Z", /Desember 2026/i],
    ])("at %s the period field shows %s", (instant, label) => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date(instant));
        try {
            renderSection();
            expect(screen.getByRole("button", { name: label })).toBeDefined();
        } finally {
            vi.useRealTimers();
        }
    });
});

describe("WO paging on the server", () => {
    test("pager moves one page at a time, bounded by the total", () => {
        readyState = { data: page([wo()], { total: 60, page: 2 }), isLoading: false, isError: false };
        renderSection({ wo_page: 2 });
        expect(screen.getByText("Halaman 2 dari 3")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Berikutnya" }));
        expect(patch).toHaveBeenLastCalledWith({ wo_page: 3 });
        fireEvent.click(screen.getByRole("button", { name: "Sebelumnya" }));
        expect(patch).toHaveBeenLastCalledWith({ wo_page: 1 });
    });

    test("the first page disables Sebelumnya and the last page disables Berikutnya", () => {
        readyState = { data: page([wo()], { total: 30, page: 1 }), isLoading: false, isError: false };
        renderSection();
        expect((screen.getByRole("button", { name: "Sebelumnya" }) as HTMLButtonElement).disabled).toBe(true);
        cleanup();
        readyState = { data: page([wo()], { total: 30, page: 2 }), isLoading: false, isError: false };
        renderSection({ wo_page: 2 });
        expect((screen.getByRole("button", { name: "Berikutnya" }) as HTMLButtonElement).disabled).toBe(true);
    });

    test("a new period resets the page", () => {
        renderSection({ wo_page: 3, wo_month: 11, wo_year: 2026 });
        fireEvent.click(screen.getByRole("button", { name: /November 2026/i }));
        fireEvent.click(screen.getByRole("button", { name: /^Mei$|^Mei / }));
        expect(patch).toHaveBeenCalledWith(expect.objectContaining({ wo_month: 5, wo_page: undefined }));
    });
});

describe("WO search follows the URL (Back button)", () => {
    const ui = (search: Record<string, unknown>) => <ReadyWorkOrderSection search={parseSearch(search)} onPatch={patch} onDraftReady={draftReady} />;

    test("an external URL value replaces the text, also while a typed edit waits for its debounce, and the stale edit is not written back", () => {
        vi.useFakeTimers();
        try {
            const view = render(ui({ wo_search: "kertas", wo_page: 3 }));
            const input = screen.getByLabelText("Cari material WO") as HTMLInputElement;
            fireEvent.change(input, { target: { value: "kertas lem" } });
            view.rerender(ui({ wo_search: "bergamot" }));
            expect(input.value).toBe("bergamot");
            act(() => { vi.advanceTimersByTime(1500); });
            expect(patch).not.toHaveBeenCalled();
        } finally {
            vi.useRealTimers();
        }
    });

    test("a typed edit commits once, clears an empty text, and resets the WO page", () => {
        vi.useFakeTimers();
        try {
            render(ui({ wo_search: "kertas", wo_page: 3 }));
            fireEvent.change(screen.getByLabelText("Cari material WO"), { target: { value: "" } });
            act(() => { vi.advanceTimersByTime(1500); });
            expect(patch).toHaveBeenCalledTimes(1);
            expect(patch).toHaveBeenCalledWith({ wo_search: undefined, wo_page: undefined });
        } finally {
            vi.useRealTimers();
        }
    });
});

describe("allocation conflict: the choice follows the refreshed row", () => {
    test("the dialog gets the new remaining quantity and WO version after a refresh", () => {
        const view = renderSection();
        fireEvent.click(screen.getByRole("button", { name: "Pilih supplier" }));
        readyState = { data: page([wo({ remaining_qty: 30, work_order_version: 4 })]), isLoading: false, isError: false, isFetching: true };
        view.rerender(<ReadyWorkOrderSection search={parseSearch()} onPatch={patch} onDraftReady={draftReady} />);
        const props = JSON.parse(screen.getByRole("dialog", { name: "Bandingkan Supplier" }).getAttribute("data-props") ?? "{}");
        expect(props).toMatchObject({ remaining: 30, version: 4, qty: 30, refreshing: true });
    });

    test("a WO that is no longer eligible closes the choice and says so", () => {
        const view = renderSection();
        fireEvent.click(screen.getByRole("button", { name: "Pilih supplier" }));
        readyState = { data: page([]), isLoading: false, isError: false, isFetching: false };
        view.rerender(<ReadyWorkOrderSection search={parseSearch()} onPatch={patch} onDraftReady={draftReady} />);
        expect(screen.queryByRole("dialog", { name: "Bandingkan Supplier" })).toBeNull();
        expect(screen.getByText("WO ini tidak lagi tersedia untuk dibeli. Pilih WO lain.")).toBeDefined();
    });

    test("while the list still loads, a missing row is not yet a verdict", () => {
        const view = renderSection();
        fireEvent.click(screen.getByRole("button", { name: "Pilih supplier" }));
        readyState = { data: page([]), isLoading: false, isError: false, isFetching: true };
        view.rerender(<ReadyWorkOrderSection search={parseSearch()} onPatch={patch} onDraftReady={draftReady} />);
        expect(screen.queryByText(/tidak lagi tersedia/)).toBeNull();
    });
});

describe("a settled page that is empty must not strand the buyer (G)", () => {
    test("an out-of-range page keeps the pager, says the page is empty, and Sebelumnya goes back inside the range", () => {
        readyState = { data: page([], { total: 30, page: 5 }), isLoading: false, isError: false };
        renderSection({ wo_page: 5 });
        expect(screen.getByText("Tidak ada WO pada halaman ini")).toBeDefined();
        expect(screen.queryByText("Belum ada WO siap dibeli pada periode ini")).toBeNull();
        expect(screen.getByText("Halaman 5 dari 2")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Sebelumnya" }));
        expect(patch).toHaveBeenLastCalledWith({ wo_page: 2 });
    });

    test("an empty list on a page after page 1 (the last WO was allocated) still has a way back", () => {
        readyState = { data: page([], { total: 0, page: 3 }), isLoading: false, isError: false };
        renderSection({ wo_page: 3 });
        expect(screen.getByText("Belum ada WO siap dibeli pada periode ini")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Sebelumnya" }));
        expect(patch).toHaveBeenLastCalledWith({ wo_page: 1 });
    });

    test("an empty first page needs no pager", () => {
        readyState = { data: page([], { total: 0, page: 1 }), isLoading: false, isError: false };
        renderSection();
        expect(screen.queryByRole("button", { name: "Sebelumnya" })).toBeNull();
    });
});

describe("hand-off to a persisted draft (AC1, AC3)", () => {
    test("Pilih supplier opens the comparison with the WO identity, remaining quantity and period", () => {
        renderSection();
        fireEvent.click(screen.getByRole("button", { name: "Pilih supplier" }));
        const dialog = screen.getByRole("dialog", { name: "Bandingkan Supplier" });
        expect(JSON.parse(dialog.getAttribute("data-props") ?? "{}")).toMatchObject({
            rm: "kertas", scope: "LOCAL", wo: 7, version: 3, qty: 80, remaining: 80, month: 11, year: 2026,
        });
    });

    test("a saved draft closes the choice and hands the persisted draft to the page", () => {
        renderSection();
        fireEvent.click(screen.getByRole("button", { name: "Pilih supplier" }));
        fireEvent.click(screen.getByRole("button", { name: "Tambahkan stub" }));
        expect(draftReady).toHaveBeenCalledWith({ slug: "po-new", category: "LOCAL" });
    });

    test("a reader may compare suppliers; only the draft capability of the row's category lets the dialog add (G)", () => {
        readyState = { data: page([wo(), wo({ rm_slug: "bergamot", rm_name: "Bergamot", category: "IMPORT", work_order_id: 8 })]), isLoading: false, isError: false };
        heldPermissions.add("purchase:po:import:read");
        renderSection();
        const buttons = screen.getAllByRole("button", { name: "Pilih supplier" });
        expect(buttons).toHaveLength(2);
        fireEvent.click(buttons[1]!);
        expect(JSON.parse(screen.getByRole("dialog", { name: "Bandingkan Supplier" }).getAttribute("data-props") ?? "{}")).toMatchObject({ scope: "IMPORT", canDraft: false });
        cleanup();
        renderSection();
        fireEvent.click(screen.getAllByRole("button", { name: "Pilih supplier" })[0]!);
        expect(JSON.parse(screen.getByRole("dialog", { name: "Bandingkan Supplier" }).getAttribute("data-props") ?? "{}")).toMatchObject({ scope: "LOCAL", canDraft: true });
    });

    test("a row of a category the reader cannot read offers no comparison", () => {
        readyState = { data: page([wo({ category: "IMPORT" })]), isLoading: false, isError: false };
        renderSection();
        expect(screen.queryByRole("button", { name: "Pilih supplier" })).toBeNull();
    });
});

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { PERMISSIONS } from "@/shared/permissions";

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
    RmSupplierCompareDialog: (props: { open: boolean; rmSlug: string | null; scope?: string; workOrderId?: number; workOrderVersion?: number; defaultQty: number; remainingQty?: number; month?: number; year?: number; onAdded?: (po: unknown) => void }) =>
        props.open ? (
            <div role="dialog" aria-label="Bandingkan Supplier" data-props={JSON.stringify({ rm: props.rmSlug, scope: props.scope, wo: props.workOrderId, version: props.workOrderVersion, qty: props.defaultQty, remaining: props.remainingQty, month: props.month, year: props.year })}>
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
const renderSection = (search: Record<string, unknown> = {}) => render(<ReadyWorkOrderSection search={search as never} onPatch={patch} onDraftReady={draftReady} />);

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
        renderSection({ wo_page: 3 });
        fireEvent.click(screen.getByRole("button", { name: /November|Pilih bulan|Oktober/i }));
        fireEvent.click(screen.getByRole("button", { name: /^Mei$|^Mei / }));
        expect(patch).toHaveBeenCalledWith(expect.objectContaining({ wo_month: 5, wo_page: undefined }));
    });
});

describe("hand-off to a persisted draft (AC1, AC3)", () => {
    test("Pilih supplier opens the comparison with the WO identity, remaining quantity and period", () => {
        renderSection();
        fireEvent.click(screen.getByRole("button", { name: "Pilih supplier" }));
        const dialog = screen.getByRole("dialog", { name: "Bandingkan Supplier" });
        expect(JSON.parse(dialog.getAttribute("data-props") ?? "{}")).toEqual({
            rm: "kertas", scope: "LOCAL", wo: 7, version: 3, qty: 80, remaining: 80, month: 11, year: 2026,
        });
    });

    test("a saved draft closes the choice and hands the persisted draft to the page", () => {
        renderSection();
        fireEvent.click(screen.getByRole("button", { name: "Pilih supplier" }));
        fireEvent.click(screen.getByRole("button", { name: "Tambahkan stub" }));
        expect(draftReady).toHaveBeenCalledWith({ slug: "po-new", category: "LOCAL" });
    });

    test("no draft capability means no Pilih supplier button for that category", () => {
        heldPermissions.delete(PERMISSIONS.purchase.localWrite);
        renderSection();
        expect(screen.queryByRole("button", { name: "Pilih supplier" })).toBeNull();
        expect(screen.getByRole("cell", { name: /Kertas/ })).toBeDefined();
    });
});

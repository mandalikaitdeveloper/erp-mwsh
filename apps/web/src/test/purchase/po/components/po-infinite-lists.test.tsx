// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

const tableRows: unknown[] = [];
const estimateFlags: Array<boolean | undefined> = [];
const data = { pages: [{ items: [{ slug: "a" }, { slug: "b" }], total: 2, page: 1, take: 25 }] };

vi.mock("@/features/purchase/po/use.po", () => ({
    toPurchaseOrderLineQuery: vi.fn(),
    usePurchaseOrderLinesInfinite: vi.fn(),
    // The same data object each call, like TanStack Query between renders without a change.
    usePurchaseOrderInfinite: () => ({
        data, isLoading: false, isError: false, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn(), refetch: vi.fn(),
    }),
}));
vi.mock("@/features/purchase/po/components/po-list-table", () => ({
    PurchaseOrderListTable: ({ rows, showEstimate }: { rows: unknown[]; showEstimate?: boolean }) => {
        tableRows.push(rows);
        estimateFlags.push(showEstimate);
        return null;
    },
}));
vi.mock("@/features/purchase/po/components/po-list-card", () => ({ PurchaseOrderListCard: () => null }));
import { PurchaseOrderInfiniteDocumentList } from "@/features/purchase/po/components/po-infinite-lists";

afterEach(() => {
    cleanup();
    tableRows.length = 0;
});

describe("PurchaseOrderInfiniteDocumentList", () => {
    test("BR14: shows the Estimasi Selesai column only for the open scope", () => {
        render(<PurchaseOrderInfiniteDocumentList query={{ scope: "open" }} emptyTitle="Kosong" />);
        expect(estimateFlags.at(-1)).toBe(true);
        cleanup();
        render(<PurchaseOrderInfiniteDocumentList query={{ status: "DRAFT" }} emptyTitle="Kosong" />);
        expect(estimateFlags.at(-1)).toBe(false);
    });

    test("BR14: shows the Estimasi Selesai column on the tab Ordered only", () => {
        render(<PurchaseOrderInfiniteDocumentList query={{ tab: "ordered" }} emptyTitle="Kosong" />);
        expect(estimateFlags.at(-1)).toBe(true);
        cleanup();
        for (const tab of ["draft", "waiting_approval", "revision", "cancelled"] as const) {
            render(<PurchaseOrderInfiniteDocumentList query={{ tab }} emptyTitle="Kosong" />);
            expect(estimateFlags.at(-1)).toBe(false);
            cleanup();
        }
    });

    test("keeps the same rows array while the loaded pages do not change", () => {
        const view = render(<PurchaseOrderInfiniteDocumentList query={{}} emptyTitle="Kosong" />);
        view.rerender(<PurchaseOrderInfiniteDocumentList query={{}} emptyTitle="Kosong" />);
        expect(tableRows.length).toBeGreaterThanOrEqual(2);
        expect(new Set(tableRows).size).toBe(1);
        expect((tableRows[0] as ResponsePurchaseOrderDTO[]).length).toBe(2);
    });
});

describe("PurchaseOrderInfiniteDocumentList count (ui.md Tab counts)", () => {
    test("shows the list total of the active tab as PO (N) above the table and the cards", () => {
        const view = render(<PurchaseOrderInfiniteDocumentList query={{ tab: "draft" }} emptyTitle="Kosong" />);
        expect(view.getByText("PO (2)")).toBeDefined();
    });
});

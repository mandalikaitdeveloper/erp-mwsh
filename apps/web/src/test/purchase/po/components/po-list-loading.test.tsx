// @vitest-environment jsdom
// ui.md → States: the first load of the PO list shows a table skeleton, not the empty state and not a count.
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/features/purchase/po/use.po", () => ({
    toPurchaseOrderLineQuery: vi.fn(),
    usePurchaseOrderLinesInfinite: vi.fn(),
    usePurchaseOrderInfinite: () => ({
        data: undefined, isLoading: true, isError: false, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn(), refetch: vi.fn(),
    }),
}));
import { PurchaseOrderInfiniteDocumentList } from "@/features/purchase/po/components/po-infinite-lists";

afterEach(cleanup);

describe("PurchaseOrderInfiniteDocumentList first load", () => {
    test("renders the table skeleton while the first page loads, with no count and no empty state", () => {
        const { container } = render(<PurchaseOrderInfiniteDocumentList query={{ tab: "draft" }} emptyTitle="Belum ada PO" />);
        expect(container.querySelector("table")).not.toBeNull();
        expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
        expect(screen.queryByText("Belum ada PO")).toBeNull();
        expect(screen.queryByText(/^PO \(/)).toBeNull();
    });
});

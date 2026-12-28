// @vitest-environment jsdom
// BB60: the first page of the PO list fails to load. The list shows its error and "Coba lagi" calls the refetch.
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const refetch = vi.fn();

vi.mock("@/features/purchase/po/use.po", () => ({
    toPurchaseOrderLineQuery: vi.fn(),
    usePurchaseOrderLinesInfinite: vi.fn(),
    usePurchaseOrderInfinite: () => ({
        data: undefined, isLoading: false, isError: true, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn(), refetch,
    }),
}));
import { PurchaseOrderInfiniteDocumentList } from "@/features/purchase/po/components/po-infinite-lists";

afterEach(() => {
    cleanup();
    refetch.mockReset();
});

describe("PurchaseOrderInfiniteDocumentList read error (BB60)", () => {
    test("a failed first page shows the error, and Coba lagi calls the refetch", () => {
        render(<PurchaseOrderInfiniteDocumentList query={{ tab: "draft" }} emptyTitle="Kosong" />);
        expect(screen.getByText("Gagal memuat daftar PO")).toBeDefined();
        expect(screen.queryByText("Kosong")).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(refetch).toHaveBeenCalledTimes(1);
    });
});

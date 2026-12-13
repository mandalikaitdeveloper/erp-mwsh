// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { buildLedgerPurchaseOrder } from "../fixtures";

const row = {
    ...buildLedgerPurchaseOrder({ terms: [{ amount: 1000 }] }),
    slug: "po-a",
    estimated_completion_date: new Date("2027-03-31T00:00:00.000Z"),
};
const data = { pages: [{ items: [row], total: 1, page: 1, take: 25 }] };

vi.mock("@/features/purchase/po/use.po", () => ({
    toPurchaseOrderLineQuery: vi.fn(),
    usePurchaseOrderLinesInfinite: vi.fn(),
    usePurchaseOrderInfinite: () => ({
        data, isLoading: false, isError: false, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn(), refetch: vi.fn(),
    }),
}));
// The table is the wide mode; the real card is the narrow mode under test.
vi.mock("@/features/purchase/po/components/po-list-table", () => ({ PurchaseOrderListTable: () => null }));
vi.mock("@/features/purchase/po/components/po-items-dialog", () => ({ PurchaseOrderItemsDialog: () => null }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: ReactNode }) => <a>{children}</a> }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true, hasAll: () => true }) }));

import { PurchaseOrderInfiniteDocumentList } from "@/features/purchase/po/components/po-infinite-lists";

afterEach(cleanup);

describe("narrow PO list (cards) and Estimasi Selesai (BR14)", () => {
    test("scope open: the card shows Estimasi Selesai with the date", () => {
        render(<PurchaseOrderInfiniteDocumentList query={{ scope: "open" }} emptyTitle="Kosong" />);
        expect(screen.getByText("Estimasi Selesai").parentElement?.textContent).toContain("31/03/2027");
    });

    test("another scope: the card shows no Estimasi Selesai", () => {
        render(<PurchaseOrderInfiniteDocumentList query={{ scope: "lifecycle" }} emptyTitle="Kosong" />);
        expect(screen.queryByText("Estimasi Selesai")).toBeNull();
        expect(screen.queryByText("31/03/2027")).toBeNull();
    });
});

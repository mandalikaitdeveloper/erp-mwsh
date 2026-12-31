// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

const service = vi.hoisted(() => ({ bulkSubmit: vi.fn() }));
const held = new Set<string>();
const rows = ["po-1", "po-2", "po-3"].map((slug, index) => ({
    slug, version: index + 1, category: "LOCAL", po_number: null, status: "DRAFT", source: "MANUAL", priority_summary: null,
    supplier: { name: `Supplier ${index + 1}`, code: null }, po_date: "2026-12-01", created_at: "2026-12-01T00:00:00.000Z", currency: "IDR", item_count: 1,
    correction_requested: false, blocker_count: 0, estimated_completion_date: null,
    ordered_qty: 10, net_received_qty: 0, open_qty: 10, total_amount: 1000, total_amount_idr: 1000,
})) as unknown as ResponsePurchaseOrderDTO[];

vi.mock("@/features/purchase/po/po.service", () => service);
vi.mock("@/features/purchase/po/use.po", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/purchase/po/use.po")>();
    return {
        ...actual,
        toPurchaseOrderLineQuery: vi.fn(),
        usePurchaseOrderLinesInfinite: vi.fn(),
        usePurchaseOrderInfinite: () => ({
            data: { pages: [{ items: rows, total: rows.length, page: 1, take: 25 }] },
            isLoading: false, isError: false, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn(), refetch: vi.fn(),
        }),
        usePurchaseApprovalPolicy: () => ({ policy: { po_approval_enabled: true, revision: "persisted:3" }, isReady: true, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() }),
    };
});
// The desktop table is not under test here: its selection toolbar would add a second action.
vi.mock("@/features/purchase/po/components/po-list-table", () => ({ PurchaseOrderListTable: () => null }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to }: { children?: ReactNode; to?: string }) => <a data-to={to}>{children}</a> }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({
    has: (key: string) => held.has(key),
    hasAll: () => true,
}) }));

import { PurchaseOrderInfiniteDocumentList } from "@/features/purchase/po/components/po-infinite-lists";

function renderList(selectable: boolean, query: { tab: "draft" | "ordered" } = { tab: "draft" }) {
    return render(
        <Provider store={createStore()}>
            <QueryClientProvider client={new QueryClient()}>
                <PurchaseOrderInfiniteDocumentList query={query} emptyTitle="Kosong" selectable={selectable} />
            </QueryClientProvider>
        </Provider>,
    );
}

beforeEach(() => {
    held.clear();
    held.add("purchase:po:local:order");
    service.bulkSubmit.mockReset();
});
afterEach(cleanup);

describe("PO cards on small screens (AC14, ui.md: a checkbox in each card)", () => {
    test("a card on Draft has a checkbox", () => {
        renderList(true);
        expect(screen.getAllByRole("checkbox")).toHaveLength(3);
    });

    test("a card on Ordered has no checkbox and the list has no bulk action", () => {
        renderList(false, { tab: "ordered" });
        expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
        expect(screen.queryByRole("button", { name: /Ajukan Persetujuan/ })).toBeNull();
    });

    test("with nothing selected there is no action", () => {
        renderList(true);
        expect(screen.queryByRole("button", { name: /Ajukan Persetujuan/ })).toBeNull();
    });

    test("selecting two cards shows 'Ajukan Persetujuan (2)' and opens the Ajukan dialog", () => {
        renderList(true);
        const boxes = screen.getAllByRole("checkbox");
        fireEvent.click(boxes[0]);
        fireEvent.click(boxes[2]);
        const action = screen.getByRole("button", { name: "Ajukan Persetujuan (2)" });
        fireEvent.click(action);
        expect(screen.getByText("Ajukan 2 PO untuk persetujuan?")).toBeDefined();
    });

    test("'Hapus pilihan' clears the selection", () => {
        renderList(true);
        fireEvent.click(screen.getAllByRole("checkbox")[0]);
        fireEvent.click(screen.getByRole("button", { name: "Hapus pilihan" }));
        expect(screen.queryByRole("button", { name: /Ajukan Persetujuan/ })).toBeNull();
    });

    test("a new query (tab, search, filter) starts with no selection", () => {
        const view = renderList(true);
        fireEvent.click(screen.getAllByRole("checkbox")[0]);
        expect(screen.getByRole("button", { name: "Ajukan Persetujuan (1)" })).toBeDefined();
        // The list page keys the list by its query, so a new query mounts a new list.
        view.unmount();
        renderList(true);
        expect(screen.queryByRole("button", { name: /Ajukan Persetujuan/ })).toBeNull();
    });
});

describe("PO card identifier without a po_number", () => {
    test("distinguishes drafts by slug and includes the supplier in each checkbox name", () => {
        renderList(true);
        for (const row of rows) {
            expect(screen.getByText(`Draft ${row.slug}`)).toBeDefined();
            expect(screen.getByRole("checkbox", { name: `Pilih Draft ${row.slug} ${row.supplier.name}` })).toBeDefined();
        }
        expect(screen.queryByText("Draf (belum bernomor)")).toBeNull();
    });
});

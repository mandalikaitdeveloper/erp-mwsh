/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { toPurchaseOrderLineQuery, usePurchaseOrderItemOptions } from "@/features/purchase/po/use.po";

const apiFetchMock = vi.mocked(apiFetch);
const ITEM_ID = "3f2b8a10-6c1d-4e55-9a7b-0d4c2e1f8a90";
const option = {
    item_id: ITEM_ID, sku: "SKU-A", name: "Item A", item_type: "RM", unit: { id: 4, name: "PCS" },
    units: [{ unit_id: 4, name: "PCS", ratio: { n: "1", d: "1" } }, { unit_id: 5, name: "ROLL", ratio: { n: "500", d: "1" } }],
    master_price: 120, master_currency: "IDR",
};

const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
);

beforeEach(() => apiFetchMock.mockReset());

describe("usePurchaseOrderItemOptions (the line picker, BR1, BR18)", () => {
    test("asks the item options endpoint with the supplier, the search and the take", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [option] });
        const { result } = renderHook(() => usePurchaseOrderItemOptions({ supplierSlug: "sup-a", search: "SKU", take: 20 }), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(apiFetchMock).toHaveBeenCalledTimes(1);
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/item-options", { searchParams: { supplier_slug: "sup-a", search: "SKU", take: 20 } });
        expect(result.current.options).toHaveLength(1);
        expect(result.current.options[0]).toMatchObject({ item_id: ITEM_ID, sku: "SKU-A" });
        expect(apiFetchMock.mock.calls.map(([path]) => String(path)).some((path) => path.includes("/inventory/rm"))).toBe(false);
    });

    test("makes no request before a supplier is chosen", () => {
        const { result } = renderHook(() => usePurchaseOrderItemOptions({ supplierSlug: undefined }), { wrapper });
        expect(apiFetchMock).not.toHaveBeenCalled();
        expect(result.current.options).toEqual([]);
    });

    test("makes no request while disabled", () => {
        renderHook(() => usePurchaseOrderItemOptions({ supplierSlug: "sup-a", enabled: false }), { wrapper });
        expect(apiFetchMock).not.toHaveBeenCalled();
    });

    test("the key holds the supplier, the search and the take", () => {
        expect(purchasePoKeys.itemOptions({ supplier_slug: "sup-a", search: "x", take: 50 })).toEqual([
            "purchase-po", "item-options", { supplier_slug: "sup-a", search: "x", take: 50 },
        ]);
    });
});

describe("toPurchaseOrderLineQuery", () => {
    test("carries item_id to the line query and never rm_slug", () => {
        const line = toPurchaseOrderLineQuery({ item_id: ITEM_ID, scope: "open" }, "ORDERED");
        expect(line).toMatchObject({ item_id: ITEM_ID, status: "ORDERED" });
        expect(line).not.toHaveProperty("rm_slug");
    });
});

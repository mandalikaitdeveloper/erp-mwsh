// @vitest-environment jsdom
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { ResponseItemOptionDTO } from "@erp/shared/purchase/item/item-options.schema";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import { poQueries, purchasePoKeys } from "@/features/purchase/po/po.queries";
import { usePurchaseOrderItemOptions } from "@/features/purchase/po/use.po";

const apiFetchMock = apiFetch as Mock<typeof apiFetch>;

const option: ResponseItemOptionDTO = {
    slug: "kertas-a4", sku: "GEN-1", name: "Kertas A4", unit: "rim", item_kind: "GENERAL", roles: [],
    suppliers: [{ supplier_slug: "sup-a", supplier_name: "Supplier A", currency: "IDR", unit_price: 5000, is_preferred: true, lead_time: null }],
};

function wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
    apiFetchMock.mockReset();
});

describe("PO line item picker (IM15, IM26)", () => {
    it("reads GET /purchase/items/options with the supplier, the search, and take 50", async () => {
        apiFetchMock.mockResolvedValueOnce([option]);
        const { result } = renderHook(() => usePurchaseOrderItemOptions("sup-a", "kertas"), { wrapper });

        await waitFor(() => expect(result.current.data).toEqual([option]));
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/items/options", { searchParams: { supplier_slug: "sup-a", search: "kertas", take: 50 } }]]);
    });

    it("sends no request while no supplier is chosen", () => {
        const { result } = renderHook(() => usePurchaseOrderItemOptions(undefined, ""), { wrapper });

        expect(result.current.data).toEqual([]);
        expect(apiFetchMock).not.toHaveBeenCalled();
    });

    it("drops an empty search from the request", async () => {
        apiFetchMock.mockResolvedValueOnce([]);
        renderHook(() => usePurchaseOrderItemOptions("sup-a", ""), { wrapper });

        await waitFor(() => expect(apiFetchMock).toHaveBeenCalled());
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/items/options", { searchParams: { supplier_slug: "sup-a", search: undefined, take: 50 } }]]);
    });

    it("keys the query by supplier and search, and sets no retry (L165)", () => {
        const options = poQueries.itemOptions({ supplier_slug: "sup-a", search: "k" });
        expect(options.queryKey).toEqual(purchasePoKeys.itemOptions({ supplier_slug: "sup-a", search: "k" }));
        expect(options.queryKey).not.toEqual(purchasePoKeys.itemOptions({ supplier_slug: "sup-b", search: "k" }));
        expect("retry" in options).toBe(false);
    });
});

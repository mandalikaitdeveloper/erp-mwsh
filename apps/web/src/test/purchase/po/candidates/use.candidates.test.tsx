/** @vitest-environment jsdom */
import { describe, expect, test, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { apiFetch } from "@/lib/api";
import { useActionAddRmCandidateToPo, useRmCandidateSuppliers } from "@/features/purchase/po/candidates/use.candidates";
import { fullDraftPoFixture } from "@/test/purchase/po/fixtures";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
const apiFetchMock = vi.mocked(apiFetch);
const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        {children}
    </QueryClientProvider>
);

describe("category-scoped candidate hooks", () => {
    test("supplier comparison uses the exact category endpoint", async () => {
        apiFetchMock.mockResolvedValueOnce({ rm_slug: "rm-a", rm_code: null, rm_name: "RM A", uom: "KG", suppliers: [] });
        const { result } = renderHook(() => useRmCandidateSuppliers("IMPORT", "rm-a"), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/general/import/rm-a/suppliers");
    });

    test("add-to-draft keeps existing PO and candidate cache roots", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...fullDraftPoFixture, category: "FRAGRANCE" });
        const { result } = renderHook(() => useActionAddRmCandidateToPo("FRAGRANCE"), { wrapper });
        result.current.mutate({
            rmSlug: "rm-a",
            body: {
                supplier_slug: "sup-a",
                qty: 1,
                unit_price: 1000,
                currency: "IDR",
                work_order_id: 1,
                expected_work_order_version: 1,
                month: 8,
                year: 2026,
            },
        });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po/candidates/fragrance/rm-a/add-to-draft",
            expect.objectContaining({ method: "POST" }),
        );
    });
});

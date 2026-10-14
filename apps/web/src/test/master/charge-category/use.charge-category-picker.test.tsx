// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
const listMock = vi.fn().mockResolvedValue({ items: [
    { id: 1, slug: "freight", name: "Freight", treatment: "LANDED_COST", billed_by: "THIRD_PARTY", default_charge_type: "FIXED", default_percent_value: null, is_active: true, is_system: false, created_at: new Date(), updated_at: new Date() },
    { id: 3, slug: "legacy-other", name: "Biaya lain (legacy)", treatment: "LANDED_COST", billed_by: "SUPPLIER", default_charge_type: null, default_percent_value: null, is_active: true, is_system: true, created_at: new Date(), updated_at: new Date() },
], total: 2, page: 1, take: 500, query: {} });
vi.mock("@/features/master/charge-category/charge-category.service", () => ({ list: (...args: unknown[]) => listMock(...args) }));
import { useChargeCategorySelector } from "@/features/master/charge-category/use.charge-category-picker";

const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;

describe("useChargeCategorySelector", () => {
    test("fetches active categories only and appends the PO's own categories from its charge rows", async () => {
        const { result } = renderHook(() => useChargeCategorySelector({ extraOptions: [{ slug: "retired", name: "Retired", treatment: "INPUT_VAT", billed_by: "SUPPLIER" }] }), { wrapper });
        await waitFor(() => expect(result.current.options.length).toBe(3));
        expect(listMock).toHaveBeenCalledWith({ is_active: true, sortBy: "name", sortOrder: "asc", take: 500 });
        expect(result.current.options.map((option) => option.value)).toEqual(["freight", "legacy-other", "retired"]);
        expect(result.current.options[0]?.description).toBe("Landed cost · Pihak ketiga");
        expect(result.current.bySlug.get("retired")?.billed_by).toBe("SUPPLIER");
    });
    test("does not duplicate an active category that the PO also carries", async () => {
        const { result } = renderHook(() => useChargeCategorySelector({ extraOptions: [{ slug: "freight", name: "Freight", treatment: "LANDED_COST", billed_by: "THIRD_PARTY" }] }), { wrapper });
        await waitFor(() => expect(result.current.options.length).toBe(2));
    });
    test("an active category the PO already carries uses the PO's snapshot classification but keeps master defaults", async () => {
        const { result } = renderHook(() => useChargeCategorySelector({ extraOptions: [{ slug: "freight", name: "Freight", treatment: "PREPAID_TAX", billed_by: "SUPPLIER" }] }), { wrapper });
        await waitFor(() => expect(result.current.options.length).toBe(2));
        expect(result.current.bySlug.get("freight")).toMatchObject({ treatment: "PREPAID_TAX", billed_by: "SUPPLIER", default_charge_type: "FIXED" });
        expect(result.current.options[0]?.description).toBe("Pajak dibayar di muka · Supplier");
    });
});


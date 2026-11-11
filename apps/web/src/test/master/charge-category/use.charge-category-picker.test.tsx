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
    const masterRow = (treatment: "DISCOUNT" | "LANDED_COST", billed_by: "SUPPLIER" | "THIRD_PARTY") => ({
        items: [{ id: 9, slug: "diskon", name: "Diskon", treatment, billed_by, default_charge_type: null, default_percent_value: null, is_active: true, is_system: false, created_at: new Date(), updated_at: new Date() }],
        total: 1, page: 1, take: 500, query: {},
    });
    // po-discount BR8, AC23: the master pair wins when the master treatment is DISCOUNT.
    test("a master DISCOUNT replaces the PO's LANDED_COST and THIRD_PARTY snapshot pair", async () => {
        listMock.mockResolvedValueOnce(masterRow("DISCOUNT", "SUPPLIER"));
        const { result } = renderHook(() => useChargeCategorySelector({ extraOptions: [{ slug: "diskon", name: "Diskon", treatment: "LANDED_COST", billed_by: "THIRD_PARTY" }] }), { wrapper });
        await waitFor(() => expect(result.current.bySlug.get("diskon")?.treatment).toBe("DISCOUNT"));
        expect(result.current.bySlug.get("diskon")?.billed_by).toBe("SUPPLIER");
        expect(result.current.options[0]?.description).toBe("Diskon · Supplier");
    });
    // po-discount BR8, AC24: the master pair also wins when only the snapshot treatment is DISCOUNT.
    test("a DISCOUNT snapshot gives way to the master pair LANDED_COST", async () => {
        listMock.mockResolvedValueOnce(masterRow("LANDED_COST", "THIRD_PARTY"));
        const { result } = renderHook(() => useChargeCategorySelector({ extraOptions: [{ slug: "diskon", name: "Diskon", treatment: "DISCOUNT", billed_by: "SUPPLIER" }] }), { wrapper });
        await waitFor(() => expect(result.current.bySlug.get("diskon")?.treatment).toBe("LANDED_COST"));
        expect(result.current.bySlug.get("diskon")?.billed_by).toBe("THIRD_PARTY");
    });
});


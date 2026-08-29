import { describe, test, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as candidatesService from "@/features/purchase/po/candidates/candidates.service";

const apiFetchMock = vi.mocked(apiFetch);

beforeEach(() => {
    apiFetchMock.mockReset();
});

describe("candidates.service", () => {
    test("listCandidates calls GET /purchase/po/candidates with query params", async () => {
        apiFetchMock.mockResolvedValueOnce([
            { rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG", month: 8, year: 2026, approved_qty: 100 },
        ]);
        const result = await candidatesService.listCandidates({ month: 8, year: 2026 });
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates", {
            searchParams: { month: 8, year: 2026 },
        });
        expect(result).toHaveLength(1);
        expect(result[0]?.rm_slug).toBe("rm-a");
    });

    test("listSuppliers calls GET /purchase/po/candidates/:rm_slug/suppliers", async () => {
        apiFetchMock.mockResolvedValueOnce({
            rm_slug: "rm-a",
            rm_code: "RM-A",
            rm_name: "RM A",
            uom: "KG",
            suppliers: [
                { supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: 10, lead_time: 7, is_preferred: true },
            ],
        });
        const result = await candidatesService.listSuppliers("rm-a");
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/rm-a/suppliers");
        expect(result.suppliers[0]?.supplier_slug).toBe("sup-a");
    });
});

describe("bucket candidate services", () => {
    const bucketRow = {
        rm_slug: "rm-a",
        rm_code: "RM-A",
        rm_name: "RM A",
        uom: "KG",
        month: 8,
        year: 2026,
        approved_qty: 10,
        supplier_slug: "sup-a",
        supplier_name: "Supplier A",
        source: "LOCAL",
    };

    test("listFragranceCandidates calls the fragrance endpoint and parses bucket rows", async () => {
        apiFetchMock.mockResolvedValueOnce([bucketRow]);

        const result = await candidatesService.listFragranceCandidates({ month: 8, year: 2026 });

        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/fragrance", {
            searchParams: { month: 8, year: 2026 },
        });
        expect(result).toEqual([bucketRow]);
    });

    test("listGeneralLocalCandidates calls the general/local endpoint and parses bucket rows", async () => {
        apiFetchMock.mockResolvedValueOnce([bucketRow]);

        const result = await candidatesService.listGeneralLocalCandidates({ month: 8, year: 2026 });

        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/general/local", {
            searchParams: { month: 8, year: 2026 },
        });
        expect(result).toEqual([bucketRow]);
    });

    test("listGeneralImportCandidates calls the general/import endpoint and parses bucket rows", async () => {
        const importRow = { ...bucketRow, source: "IMPORT" };
        apiFetchMock.mockResolvedValueOnce([importRow]);

        const result = await candidatesService.listGeneralImportCandidates({ month: 8, year: 2026 });

        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/general/import", {
            searchParams: { month: 8, year: 2026 },
        });
        expect(result).toEqual([importRow]);
    });

    test("bucket services reject rows missing supplier fields", async () => {
        apiFetchMock.mockResolvedValueOnce([{
            rm_slug: "rm-a",
            rm_code: null,
            rm_name: "RM A",
            uom: null,
            month: 8,
            year: 2026,
            approved_qty: 10,
        }]);

        await expect(candidatesService.listFragranceCandidates({ month: 8, year: 2026 })).rejects.toThrow();
    });

    test("bucket services reject rows with an invalid supplier source", async () => {
        apiFetchMock.mockResolvedValueOnce([{ ...bucketRow, source: "OTHER" }]);

        await expect(candidatesService.listGeneralLocalCandidates({ month: 8, year: 2026 })).rejects.toThrow();
    });
});

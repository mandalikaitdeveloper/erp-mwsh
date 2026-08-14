import { describe, test, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as rmCandidatesService from "@/features/purchase/po/rm-candidates/rm-candidates.service";

const apiFetchMock = vi.mocked(apiFetch);

beforeEach(() => {
    apiFetchMock.mockReset();
});

describe("rm-candidates.service", () => {
    test("listCandidates calls GET /purchase/po/rm-candidates with query params", async () => {
        apiFetchMock.mockResolvedValueOnce([
            { rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG", month: 8, year: 2026, approved_qty: 100 },
        ]);
        const result = await rmCandidatesService.listCandidates({ month: 8, year: 2026 });
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/rm-candidates", {
            searchParams: { month: 8, year: 2026 },
        });
        expect(result).toHaveLength(1);
        expect(result[0]?.rm_slug).toBe("rm-a");
    });

    test("listSuppliers calls GET /purchase/po/rm-candidates/:rm_slug/suppliers", async () => {
        apiFetchMock.mockResolvedValueOnce({
            rm_slug: "rm-a",
            rm_code: "RM-A",
            rm_name: "RM A",
            uom: "KG",
            suppliers: [
                { supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: 10, lead_time: 7, is_preferred: true },
            ],
        });
        const result = await rmCandidatesService.listSuppliers("rm-a");
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/rm-candidates/rm-a/suppliers");
        expect(result.suppliers[0]?.supplier_slug).toBe("sup-a");
    });
});
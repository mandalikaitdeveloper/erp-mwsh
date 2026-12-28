import { describe, test, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as candidatesService from "@/features/purchase/po/candidates/candidates.service";
import { WO_SINGLE_APPROVAL_FIELDS } from "../fixtures";

const apiFetchMock = vi.mocked(apiFetch);

beforeEach(() => {
    apiFetchMock.mockReset();
});

const KEY = "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f";
const ITEM_ID = "3f2b8a10-6c1d-4e55-9a7b-0d4c2e1f8a90";
const ITEM_FIELDS = {
    item: { id: ITEM_ID, sku: "SKU-A", name: "Item A", type: "RM" as const },
    item_unit: { id: 4, name: "KG" },
};
// T34 (BR18): a candidate or bucket row adds the required line unit, ratio, and item-unit quantity.
const ROW_FIELDS = { ...ITEM_FIELDS, unit: { id: 4, name: "KG" }, item_unit_ratio: { n: "1", d: "1" }, item_unit_qty: 10 };

describe("candidates.service", () => {
    test("listCandidateByCategory calls the scoped endpoint and parses bucket rows", async () => {
        apiFetchMock.mockResolvedValueOnce([
            {
                ...ROW_FIELDS, month: 8, year: 2026,
                approved_qty: 100, work_order_id: 1, work_order_version: 1, work_order_released: true, work_order_status: "APPROVED",
                work_order_quantity: 100, correction: null, supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL",
                unit_price: 1000, currency: "IDR", min_buy: 10, locked_rate: null,
            },
        ]);
        const result = await candidatesService.listCandidateByCategory("LOCAL", { month: 8, year: 2026 });
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/general/local", {
            searchParams: { month: 8, year: 2026 },
        });
        expect(result).toHaveLength(1);
        expect(result[0]?.item?.id).toBe(ITEM_ID);
        expect(result[0]?.item?.sku).toBe("SKU-A");
    });

    test("listSuppliers calls GET /purchase/po/candidates/:item_id/suppliers", async () => {
        apiFetchMock.mockResolvedValueOnce({
            ...ITEM_FIELDS,
            suppliers: [
                { supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: 10, lead_time: 7, is_preferred: true, merge_draft: null },
            ],
        });
        const result = await candidatesService.listCandidateSuppliers("LOCAL", ITEM_ID);
        expect(apiFetchMock).toHaveBeenCalledWith(`/purchase/po/candidates/general/local/${ITEM_ID}/suppliers`);
        expect(result.suppliers[0]?.supplier_slug).toBe("sup-a");
    });

    test("fragrance supplier comparison and action stay on scoped endpoints", async () => {
        const compare = {
            ...ITEM_FIELDS,
            suppliers: [{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: 10, lead_time: 7, is_preferred: true, merge_draft: null }],
        };
        apiFetchMock.mockResolvedValueOnce(compare).mockResolvedValueOnce({
            ...WO_SINGLE_APPROVAL_FIELDS,
            slug: "po-a", po_number: null, supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" }, category: "FRAGRANCE", source: "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: 1, exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false, version: 1, po_date: "2026-08-31T00:00:00.000Z", expected_delivery_date: null, notes: null, total_amount: 1000, total_amount_idr: 1000, supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000, subtotal_amount: 1000, subtotal_amount_idr: 1000, payment_status: "UNPAID", ordered_by: null, ordered_at: null, cancelled_by: null, cancelled_at: null, created_by: "buyer@test.local", updated_by: "buyer@test.local", created_at: "2026-08-31T00:00:00.000Z", updated_at: "2026-08-31T00:00:00.000Z", item_count: 1, ordered_qty: 1, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: 1,
        });

        await candidatesService.listCandidateSuppliers("FRAGRANCE", ITEM_ID);
        await candidatesService.addCandidateToDraft("FRAGRANCE", ITEM_ID, {
            supplier_slug: "sup-a", qty: 1, unit_price: 1000, currency: "IDR",
            work_order_id: 1, expected_work_order_version: 1, month: 8, year: 2026, idempotency_key: KEY,
        });

        expect(apiFetchMock).toHaveBeenNthCalledWith(1, `/purchase/po/candidates/fragrance/${ITEM_ID}/suppliers`);
        // A lost answer must reach the outcome layer (DS-M07, P1-R1-F4).
        expect(apiFetchMock).toHaveBeenNthCalledWith(2, `/purchase/po/candidates/fragrance/${ITEM_ID}/add-to-draft`, {
            method: "POST",
            json: {
                supplier_slug: "sup-a", qty: 1, unit_price: 1000, currency: "IDR",
                work_order_id: 1, expected_work_order_version: 1, month: 8, year: 2026, idempotency_key: KEY,
            },
            throwOnUnknownOutcome: true,
        });
        expect(apiFetchMock.mock.calls.map(([path]) => path)).not.toContain("/purchase/po");
        expect(apiFetchMock.mock.calls.some(([path]) => String(path).startsWith("/purchase/po/po-"))).toBe(false);
    });

    test("scoped fragrance action rejects a malformed PO response", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "po-a" });

        await expect(candidatesService.addCandidateToDraft("FRAGRANCE", ITEM_ID, {
            supplier_slug: "sup-a",
            qty: 1,
            unit_price: 1000,
            currency: "IDR",
            work_order_id: 1,
            expected_work_order_version: 1,
            month: 8,
            year: 2026,
            idempotency_key: KEY,
        })).rejects.toThrow();
    });
});

describe("bucket candidate services", () => {
    const bucketRow = {
        ...ROW_FIELDS,
        month: 8,
        year: 2026,
        approved_qty: 10,
        work_order_id: 1,
        work_order_version: 1,
        work_order_released: true, work_order_status: "APPROVED" as const,
        work_order_quantity: 10,
        correction: null,
        supplier_slug: "sup-a",
        supplier_name: "Supplier A",
        source: "LOCAL" as const,
        unit_price: 1000,
        currency: "IDR" as const,
        min_buy: 10, locked_rate: null,
    };

    test("listCandidateByCategory calls the fragrance endpoint and parses bucket rows", async () => {
        apiFetchMock.mockResolvedValueOnce([bucketRow]);

        const result = await candidatesService.listCandidateByCategory("FRAGRANCE", { month: 8, year: 2026 });

        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/fragrance", {
            searchParams: { month: 8, year: 2026 },
        });
        expect(result).toEqual([bucketRow]);
    });

    test("listCandidateByCategory calls the general/local endpoint and parses bucket rows", async () => {
        apiFetchMock.mockResolvedValueOnce([bucketRow]);

        const result = await candidatesService.listCandidateByCategory("LOCAL", { month: 8, year: 2026 });

        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/general/local", {
            searchParams: { month: 8, year: 2026 },
        });
        expect(result).toEqual([bucketRow]);
    });

    test("listCandidateByCategory calls the general/import endpoint and parses bucket rows", async () => {
        const importRow = { ...bucketRow, source: "IMPORT" as const };
        apiFetchMock.mockResolvedValueOnce([importRow]);

        const result = await candidatesService.listCandidateByCategory("IMPORT", { month: 8, year: 2026 });

        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/general/import", {
            searchParams: { month: 8, year: 2026 },
        });
        expect(result).toEqual([importRow]);
    });

    test("bucket services reject rows missing supplier fields", async () => {
        apiFetchMock.mockResolvedValueOnce([{
            ...ITEM_FIELDS,
            month: 8,
            year: 2026,
            idempotency_key: KEY,
            approved_qty: 10,
            work_order_id: 1,
            work_order_version: 1,
            work_order_released: true, work_order_status: "APPROVED",
            work_order_quantity: 10,
        }]);

        await expect(candidatesService.listCandidateByCategory("FRAGRANCE", { month: 8, year: 2026 })).rejects.toThrow();
    });

    test("bucket services reject rows with an invalid supplier source", async () => {
        apiFetchMock.mockResolvedValueOnce([{ ...bucketRow, source: "OTHER" }]);

        await expect(candidatesService.listCandidateByCategory("LOCAL", { month: 8, year: 2026 })).rejects.toThrow();
    });
});

describe("candidate Work Order approval and correction services", () => {
    test("approveCandidateWorkOrder POSTs the scoped approve endpoint and parses the Work Order", async () => {
        apiFetchMock.mockResolvedValueOnce({ id: 7, version: 2, status: "APPROVED", quantity: 120, approved_by: "kepala@test.local", approved_at: "2026-08-15T00:00:00.000Z" });
        const result = await candidatesService.approveCandidateWorkOrder("IMPORT", "item a", { work_order_id: 7, expected_version: 1, month: 8, year: 2026 });
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/general/import/item%20a/work-order/approve", {
            method: "POST", json: { work_order_id: 7, expected_version: 1, month: 8, year: 2026 },
        });
        expect(result).toMatchObject({ id: 7, version: 2, status: "APPROVED", approved_by: "kepala@test.local" });
        expect(result.approved_at).toBeInstanceOf(Date);
    });

    test("approveCandidateWorkOrder rejects an unversioned request before calling the API", async () => {
        expect(() => candidatesService.approveCandidateWorkOrder("LOCAL", ITEM_ID, { work_order_id: 7, expected_version: 0, month: 8, year: 2026 })).toThrow();
        expect(apiFetchMock).not.toHaveBeenCalled();
    });

    test("saveCandidateCorrection PUTs the scoped correction endpoint and parses null clears", async () => {
        apiFetchMock.mockResolvedValueOnce({ quantity: null, reason: "Dibatalkan", version: 2, updated_by: "staff@test.local", updated_at: "2026-08-15T00:00:00.000Z" });
        const result = await candidatesService.saveCandidateCorrection("FRAGRANCE", ITEM_ID, { month: 8, year: 2026, quantity: null, reason: "Dibatalkan", expected_version: 1 });
        expect(apiFetchMock).toHaveBeenCalledWith(`/purchase/po/candidates/fragrance/${ITEM_ID}/correction`, {
            method: "PUT", json: { month: 8, year: 2026, quantity: null, reason: "Dibatalkan", expected_version: 1 },
        });
        expect(result).toMatchObject({ quantity: null, reason: "Dibatalkan", version: 2 });
    });

    test("deleteCandidateCorrection DELETEs the scoped correction endpoint with the expected version", async () => {
        apiFetchMock.mockResolvedValueOnce({ message: "Usulan koreksi dihapus" });
        const result = await candidatesService.deleteCandidateCorrection("LOCAL", "item a", { month: 8, year: 2026, expected_version: 2 });
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/general/local/item%20a/correction", {
            method: "DELETE", json: { month: 8, year: 2026, expected_version: 2 },
        });
        expect(result).toEqual({ message: "Usulan koreksi dihapus" });
        expect(() => candidatesService.deleteCandidateCorrection("LOCAL", ITEM_ID, { month: 8, year: 2026, expected_version: 0 })).toThrow();
    });
});

import { describe, test, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn(), apiFetchBlob: vi.fn() }));

import { apiFetch, apiFetchBlob } from "@/lib/api";
import * as forecastRmService from "@/features/forecast/rm/rm.service";

const apiFetchMock = vi.mocked(apiFetch);
const apiFetchBlobMock = vi.mocked(apiFetchBlob);

describe("forecastRmService", () => {
    beforeEach(() => {
        apiFetchMock.mockReset();
        apiFetchBlobMock.mockReset();
    });

    test("unfinalize sends the exact period and parses the count", async () => {
        apiFetchMock.mockResolvedValueOnce({ count: 0 });
        expect(await forecastRmService.unfinalize({ month: 9, year: 2026 })).toEqual({ count: 0 });
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/rm/unfinalize", { method: "PATCH", json: { month: 9, year: 2026 } });
        apiFetchMock.mockResolvedValueOnce({ count: -1 });
        await expect(forecastRmService.unfinalize({ month: 9, year: 2026 })).rejects.toThrow();
    });

    test("exportCsv() calls the forecast export endpoint with query filters", async () => {
        apiFetchBlobMock.mockResolvedValue(new Blob(["RM_SLUG\r\n"]));
        await forecastRmService.exportCsv({ is_others: true, horizon: 4 });
        expect(apiFetchBlobMock).toHaveBeenCalledWith(
            "/forecast/rm/export",
            expect.objectContaining({
                searchParams: expect.objectContaining({ is_others: true, horizon: 4 }),
            }),
        );
    });

    test("list() calls GET /forecast/rm with normalized params", async () => {
        apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        await forecastRmService.list({ page: 1, take: 25 });
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/rm", expect.objectContaining({ searchParams: expect.any(Object) }));
    });

    test("list() rejects items that violate the shared response schema", async () => {
        apiFetchMock.mockResolvedValue({ items: [{ rm_slug: "invalid" }], total: 1, page: 1, take: 25, query: {} } as never);
        await expect(forecastRmService.list({ page: 1, take: 25 })).rejects.toThrow();
    });

    test("list() does not forward the removed recipe params", async () => {
        apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        await forecastRmService.list({ page: 1, take: 25 } as never);
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/forecast/rm",
            expect.objectContaining({ searchParams: expect.not.objectContaining({ recipe_sales_months: expect.anything(), recipe_horizon_months: expect.anything() }) }),
        );
    });

    test("run() POSTs to /forecast/rm/run", async () => {
        apiFetchMock.mockResolvedValue({ jobId: "job-1", state: "queued" } as never);
        await forecastRmService.run({ start_month: 1, start_year: 2026 });
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/rm/run", expect.objectContaining({ method: "POST" }));
    });

    test("resetByRm() DELETEs /forecast/rm/reset/:rm_slug", async () => {
        apiFetchMock.mockResolvedValue({ forecast: 0, safety_stock: 0, skipped_count: 0 } as never);
        await forecastRmService.resetByRm("kain-katun", { month: 1, year: 2026 });
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/rm/reset/kain-katun", expect.objectContaining({ method: "DELETE" }));
    });

    test("saveWorkOrder() PUTs the period, quantity, expected id and version", async () => {
        apiFetchMock.mockResolvedValue({ status: "DRAFT", quantity: 1250, id: 1, version: 1 } as never);
        await forecastRmService.saveWorkOrder({
            rm_slug: "kain-katun",
            month: 1,
            year: 2026,
            work_order_quantity: 1250,
            expected_work_order_id: null,
            expected_version: 0,
        });
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/forecast/rm/workorder",
            expect.objectContaining({
                method: "PUT",
                json: expect.objectContaining({
                    rm_slug: "kain-katun",
                    work_order_quantity: 1250,
                    expected_work_order_id: null,
                    expected_version: 0,
                }),
            }),
        );
    });

    test("approveWorkOrder() and resetWorkOrder() use the versioned keys", async () => {
        apiFetchMock.mockResolvedValue({ status: "APPROVED", quantity: 1250, id: 1, version: 2 } as never);
        await forecastRmService.approveWorkOrder({
            rm_slug: "kain-katun",
            month: 1,
            year: 2026,
            work_order_id: 1,
            expected_version: 1,
        });
        await forecastRmService.resetWorkOrder("kain-katun", {
            month: 1,
            year: 2026,
            work_order_id: 1,
            expected_version: 2,
        });
        expect(apiFetchMock).toHaveBeenNthCalledWith(
            1,
            "/forecast/rm/workorder/approve",
            expect.objectContaining({
                method: "PATCH",
                json: { rm_slug: "kain-katun", month: 1, year: 2026, work_order_id: 1, expected_version: 1 },
            }),
        );
        expect(apiFetchMock).toHaveBeenNthCalledWith(
            2,
            "/forecast/rm/workorder/kain-katun",
            expect.objectContaining({
                method: "DELETE",
                searchParams: expect.objectContaining({ month: 1, year: 2026, work_order_id: 1, expected_version: 2 }),
            }),
        );
    });

    test("saveCorrection() PUTs the correction and parses response", async () => {
        apiFetchMock.mockResolvedValue({
            quantity: 50,
            reason: "Tambahan buffer",
            version: 1,
            updated_by: "planner@example.com",
            updated_at: "2026-10-10T00:00:00.000Z",
        });
        const res = await forecastRmService.saveCorrection("kain-katun", {
            month: 8,
            year: 2026,
            quantity: 50,
            reason: "Tambahan buffer",
            expected_version: 0,
        });
        expect(res).toEqual({
            quantity: 50,
            reason: "Tambahan buffer",
            version: 1,
            updated_by: "planner@example.com",
            updated_at: new Date("2026-10-10T00:00:00.000Z"),
        });
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/forecast/rm/correction/kain-katun",
            expect.objectContaining({
                method: "PUT",
                json: {
                    month: 8,
                    year: 2026,
                    quantity: 50,
                    reason: "Tambahan buffer",
                    expected_version: 0,
                },
            }),
        );
    });

    test("saveCorrection() handles clearing correction (quantity: null)", async () => {
        apiFetchMock.mockResolvedValue({
            quantity: null,
            reason: null,
            version: 2,
            updated_by: "planner@example.com",
            updated_at: "2026-10-10T00:00:00.000Z",
        });
        const res = await forecastRmService.saveCorrection("kain-katun", {
            month: 8,
            year: 2026,
            quantity: null,
            reason: null,
            expected_version: 1,
        });
        expect(res?.quantity).toBeNull();
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/forecast/rm/correction/kain-katun",
            expect.objectContaining({
                method: "PUT",
                json: expect.objectContaining({ quantity: null }),
            }),
        );
    });

    test("getWorkOrderHistory() GETs history with query and parses items", async () => {
        apiFetchMock.mockResolvedValue({
            items: [{
                id: "history-1",
                work_order_id: 1,
                type: "CORRECTION_UPDATED",
                before: null,
                after: { quantity: 50, version: 1 },
                reason: "Tambahan",
                created_by: "planner@example.com",
                created_at: "2026-10-10T00:00:00.000Z",
            }],
            total: 1,
            page: 1,
            take: 25,
            query: { month: 8, year: 2026 },
        });
        const res = await forecastRmService.getWorkOrderHistory("kain-katun", { month: 8, year: 2026, page: 1, take: 25 });
        expect(res.items[0]?.type).toBe("CORRECTION_UPDATED");
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/forecast/rm/workorder/kain-katun/history",
            expect.objectContaining({
                searchParams: expect.objectContaining({ month: 8, year: 2026 }),
            }),
        );
    });

    test("getWorkOrderHistory() rejects items violating shared history schema", async () => {
        apiFetchMock.mockResolvedValue({
            items: [{ id: "bad-1", type: "UNKNOWN_TYPE" }],
            total: 1,
            page: 1,
            take: 25,
            query: { month: 8, year: 2026 },
        });
        await expect(
            forecastRmService.getWorkOrderHistory("kain-katun", { month: 8, year: 2026 }),
        ).rejects.toThrow();
    });

    test("listWorkOrders() calls GET /forecast/rm/workorders and parses items", async () => {
        apiFetchMock.mockResolvedValue({
            items: [{
                work_order_id: 1,
                rm_slug: "kain-katun",
                rm_code: "KK",
                rm_name: "Kain Katun",
                uom: "M",
                month: 8,
                year: 2026,
                status: "APPROVED",
                approved_qty: 100,
                draft_reserved_qty: 0,
                ordered_covered_qty: 0,
                reserved_qty: 0,
                remaining_qty: 100,
                coverage: "OPEN",
                preferred_supplier: {
                    slug: "sup-a", code: "SUP-A", name: "Supplier A",
                    currency: "IDR", unit_price: 1000, min_buy: 1, lead_time: 7,
                },
            }],
            total: 1, page: 1, take: 25,
            query: { page: 1, take: 25 },
        } as never);
        const result = await forecastRmService.listWorkOrders({ page: 1, take: 25 });
        expect(result.items[0]!.coverage).toBe("OPEN");
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/forecast/rm/workorders",
            expect.objectContaining({ searchParams: expect.any(Object) }),
        );
    });

    test("listWorkOrders() rejects an item that violates the shared schema", async () => {
        apiFetchMock.mockResolvedValue({
            items: [{ work_order_id: 1, coverage: "BROKEN" }],
            total: 1, page: 1, take: 25, query: {},
        } as never);
        await expect(forecastRmService.listWorkOrders({ page: 1, take: 25 })).rejects.toThrow();
    });

    test("list() does not send po_months over the wire — it is UI-only state", async () => {
        apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        await forecastRmService.list({ page: 1, take: 25, po_months: 3 });
        const [, options] = apiFetchMock.mock.calls.at(-1)!;
        expect(options?.searchParams).not.toHaveProperty("po_months");
    });

    test("listOpenPo() GETs the drill-down endpoint with the period", async () => {
        apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        await forecastRmService.listOpenPo("kain-katun", { month: 7, year: 2026, page: 1, take: 25 });
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/forecast/rm/kain-katun/open-po",
            expect.objectContaining({ searchParams: expect.objectContaining({ month: 7, year: 2026 }) }),
        );
    });

    test("listOpenPo() rejects items that violate the shared response schema", async () => {
        apiFetchMock.mockResolvedValue({ items: [{ po_slug: "x" }], total: 1, page: 1, take: 25, query: {} } as never);
        await expect(
            forecastRmService.listOpenPo("kain-katun", { month: 7, year: 2026 }),
        ).rejects.toThrow();
    });
});

describe("planning list and export filters", () => {
    test("list forwards group and visibility", async () => {
        apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
        await forecastRmService.list({ group: "FP_IMPORT", visibility: "HIDDEN" });
        expect(apiFetchMock).toHaveBeenLastCalledWith("/forecast/rm", { searchParams: expect.objectContaining({ group: "FP_IMPORT", visibility: "HIDDEN" }) });
    });
    test("table export forwards ordered columns, selection and PO horizon", async () => {
        apiFetchBlobMock.mockResolvedValue(new Blob());
        const params = { export_mode: "table" as const, export_columns: "rm_name,rm_code", selected_rm_slugs: "a,b", po_months: 6, group: "FFO" as const, visibility: "ALL" as const };
        await forecastRmService.exportCsv(params);
        expect(apiFetchBlobMock).toHaveBeenLastCalledWith("/forecast/rm/export", { searchParams: expect.objectContaining(params), headers: { Accept: "text/csv" } });
    });
    test("legacy export omits UI-only PO horizon", async () => {
        apiFetchBlobMock.mockResolvedValue(new Blob());
        await forecastRmService.exportCsv({ is_others: true, po_months: 6 });
        expect(apiFetchBlobMock.mock.calls.at(-1)?.[1]?.searchParams).not.toHaveProperty("po_months");
    });
});

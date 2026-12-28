import { describe, test, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn(), apiFetchBlob: vi.fn() }));

import { apiFetch, apiFetchBlob } from "@/lib/api";
import * as forecastRmService from "@/features/forecast/rm/rm.service";
import { recommendationPrintColumns } from "@/features/forecast/rm/recommendation-state";
import { buildRmPlanningTableReportRequest } from "@/features/forecast/rm/use.planning-report";

const ITEM = "0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e6f";
const ITEM_B = "1a7b6d3f-9c2e-4d4b-8f80-2b3c4d5e6f70";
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

    test("approveItemWorkOrder posts the item endpoint with the parsed body", async () => {
        const result = { id: 7, version: 4, status: "APPROVED", quantity: 120, approved_by: "a@b.c", approved_at: null };
        apiFetchMock.mockResolvedValueOnce(result);
        await forecastRmService.approveItemWorkOrder(ITEM, { work_order_id: 7, expected_version: 3, month: 8, year: 2026 });
        expect(apiFetchMock.mock.calls).toEqual([
            [`/forecast/rm/workorder/${ITEM}/approve`, { method: "POST", json: { work_order_id: 7, expected_version: 3, month: 8, year: 2026 } }],
        ]);
    });

    test("approveItemWorkOrder refuses an invalid body before any request", async () => {
        await expect(async () => forecastRmService.approveItemWorkOrder(ITEM, { work_order_id: 0, expected_version: 3, month: 8, year: 2026 })).rejects.toThrow();
        expect(apiFetchMock).not.toHaveBeenCalled();
    });

    test("saveItemCorrection puts and deleteItemCorrection deletes on the item correction path", async () => {
        apiFetchMock.mockResolvedValueOnce({ quantity: 90, reason: null, version: 3, updated_by: null, updated_at: null });
        await forecastRmService.saveItemCorrection(ITEM, { month: 8, year: 2026, quantity: 90, reason: null, expected_version: 2 });
        apiFetchMock.mockResolvedValueOnce({ message: "ok" });
        await forecastRmService.deleteItemCorrection(ITEM, { month: 8, year: 2026, expected_version: 3 });
        expect(apiFetchMock.mock.calls).toEqual([
            [`/forecast/rm/workorder/${ITEM}/correction`, { method: "PUT", json: { month: 8, year: 2026, quantity: 90, reason: null, expected_version: 2 } }],
            [`/forecast/rm/workorder/${ITEM}/correction`, { method: "DELETE", json: { month: 8, year: 2026, expected_version: 3 } }],
        ]);
    });

    test("report adds model_used after name for the master print only, and keeps sku and name for the group print", async () => {
        apiFetchMock.mockResolvedValue({} as never);
        const send = (query: object, columns: ("sku" | "name")[]) =>
            forecastRmService.report({ scope: "ALL", query, columns }).catch(() => undefined);
        await send({}, ["sku", "name"]);
        await send({ is_others: true }, ["sku", "name"]);
        await send({}, ["sku"]);
        const columns = apiFetchMock.mock.calls.map((call) => (call[1] as { json: { columns: string[] } }).json.columns);
        expect(columns).toEqual([["sku", "name", "model_used"], ["sku", "name"], ["sku"]]);
        const groupRequest = buildRmPlanningTableReportRequest({ query: { group: "FFO" }, columnIds: recommendationPrintColumns(["sku", "name", "net_stock"]), selectedItemIds: [] });
        expect(groupRequest.columns).toEqual(expect.arrayContaining(["sku", "name"]));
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

    test("list() forwards the Priority filter to the request (AC3, BR2)", async () => {
        apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        await forecastRmService.list({ page: 1, take: 25, group: "FFO", priority: "NON_PRIORITY" });
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/forecast/rm",
            expect.objectContaining({ searchParams: expect.objectContaining({ group: "FFO", priority: "NON_PRIORITY" }) }),
        );
    });

    test("list() rejects items that violate the shared response schema", async () => {
        apiFetchMock.mockResolvedValue({ items: [{ rm_slug: "invalid" }, { item_id: "not-a-guid" }], total: 1, page: 1, take: 25, query: {} } as never);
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

    test("resetByRm() DELETEs /forecast/rm/reset/:item_id", async () => {
        apiFetchMock.mockResolvedValue({ forecast: 0, safety_stock: 0, skipped_count: 0 } as never);
        await forecastRmService.resetByRm(ITEM, { month: 1, year: 2026 });
        expect(apiFetchMock).toHaveBeenCalledWith(`/forecast/rm/reset/${ITEM}`, expect.objectContaining({ method: "DELETE" }));
    });

    test("saveWorkOrder() PUTs the period, quantity, expected id and version", async () => {
        apiFetchMock.mockResolvedValue({ status: "DRAFT", quantity: 1250, id: 1, version: 1 } as never);
        await forecastRmService.saveWorkOrder({
            item_id: ITEM,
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
                    item_id: ITEM,
                    work_order_quantity: 1250,
                    expected_work_order_id: null,
                    expected_version: 0,
                }),
            }),
        );
    });

    test("resetWorkOrder() uses the versioned keys", async () => {
        apiFetchMock.mockResolvedValue({ status: "APPROVED", quantity: 1250, id: 1, version: 2 } as never);
        await forecastRmService.resetWorkOrder(ITEM, {
            month: 1,
            year: 2026,
            work_order_id: 1,
            expected_version: 2,
        });
        expect(apiFetchMock).toHaveBeenNthCalledWith(
            1,
            `/forecast/rm/workorder/${ITEM}`,
            expect.objectContaining({
                method: "DELETE",
                searchParams: expect.objectContaining({ month: 1, year: 2026, work_order_id: 1, expected_version: 2 }),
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
        const res = await forecastRmService.getWorkOrderHistory(ITEM, { month: 8, year: 2026, page: 1, take: 25 });
        expect(res.items[0]?.type).toBe("CORRECTION_UPDATED");
        expect(apiFetchMock).toHaveBeenCalledWith(
            `/forecast/rm/workorder/${ITEM}/history`,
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
            forecastRmService.getWorkOrderHistory(ITEM, { month: 8, year: 2026 }),
        ).rejects.toThrow();
    });

    test("listWorkOrders() calls GET /forecast/rm/workorders and parses items", async () => {
        apiFetchMock.mockResolvedValue({
            items: [{
                work_order_id: 1,
                item_id: ITEM,
                sku: "KK",
                name: "Kain Katun",
                item_type: "RM",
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
        await forecastRmService.listOpenPo(ITEM, { month: 7, year: 2026, page: 1, take: 25 });
        expect(apiFetchMock).toHaveBeenCalledWith(
            `/forecast/rm/${ITEM}/open-po`,
            expect.objectContaining({ searchParams: expect.objectContaining({ month: 7, year: 2026 }) }),
        );
    });

    test("listOpenPo() rejects items that violate the shared response schema", async () => {
        apiFetchMock.mockResolvedValue({ items: [{ po_slug: "x" }], total: 1, page: 1, take: 25, query: {} } as never);
        await expect(
            forecastRmService.listOpenPo(ITEM, { month: 7, year: 2026 }),
        ).rejects.toThrow();
    });
});

const modelHistoryItem = {
    year: 2026,
    month: 11,
    previous_model: "THETA",
    previous_mape: 18.5,
    best_model: "ETS",
    best_mape: 16,
    chosen_model: "ETS",
    chosen_mape: 16,
    reason: "MARGIN",
    margin_used: 2,
    threshold_used: null,
    updated_at: "2026-11-30T08:00:00.000Z",
};
const modelHistory = (items: unknown[]) => ({ item_id: ITEM, sku: "RM-001", name: "Kain Katun", item_type: "RM", items });

describe("getModelHistory", () => {
    beforeEach(() => apiFetchMock.mockReset());

    test("GETs the model-history endpoint of one RM and parses the shared response", async () => {
        apiFetchMock.mockResolvedValue(modelHistory([modelHistoryItem]) as never);
        const result = await forecastRmService.getModelHistory(ITEM);
        expect(apiFetchMock).toHaveBeenCalledTimes(1);
        expect(apiFetchMock).toHaveBeenCalledWith(`/forecast/rm/${ITEM}/model-history`);
        expect(result.items[0]).toMatchObject({ month: 11, chosen_model: "ETS", reason: "MARGIN", margin_used: 2, threshold_used: null });
        expect(result.items[0]?.updated_at).toBeInstanceOf(Date);
    });

    test("encodes the item_id in the path", async () => {
        apiFetchMock.mockResolvedValue(modelHistory([]) as never);
        await forecastRmService.getModelHistory("a/b");
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/rm/a%2Fb/model-history");
    });

    test("rejects a response that violates the shared schema", async () => {
        apiFetchMock.mockResolvedValue(modelHistory([{ ...modelHistoryItem, reason: "AUTO" }]) as never);
        await expect(forecastRmService.getModelHistory(ITEM)).rejects.toThrow();
    });
});

describe("planning list and export filters", () => {
    test("list forwards group and visibility", async () => {
        apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
        await forecastRmService.list({ group: "FP_IMPORT", visibility: "HIDDEN" });
        expect(apiFetchMock).toHaveBeenLastCalledWith("/forecast/rm", { searchParams: expect.objectContaining({ group: "FP_IMPORT", visibility: "HIDDEN" }) });
    });
    test("list forwards every Status WO filter value, and none when it is reset", async () => {
        apiFetchMock.mockReset();
        apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
        const values = ["EMPTY", "PENDING", "CORRECTION", "APPROVED"] as const;
        for (const value of values) await forecastRmService.list({ group: "FFO", work_order_review: value });
        await forecastRmService.list({ group: "FFO" });
        const params = (review?: string) => ({
            search: undefined, status: undefined, sortBy: undefined, sortOrder: undefined, page: undefined, take: undefined,
            horizon: undefined, start_month: undefined, start_year: undefined, month: undefined, year: undefined,
            is_others: undefined, group: "FFO", visibility: undefined, work_order_review: review,
        });
        expect(apiFetchMock.mock.calls).toEqual([
            ...values.map((value) => ["/forecast/rm", { searchParams: params(value) }]),
            ["/forecast/rm", { searchParams: params(undefined) }],
        ]);
    });
    test("table export forwards ordered columns, selection and PO horizon", async () => {
        apiFetchBlobMock.mockResolvedValue(new Blob());
        const params = { export_mode: "table" as const, export_columns: "name,sku", selected_item_ids: `${ITEM},${ITEM_B}`, po_months: 6, group: "FFO" as const, visibility: "ALL" as const };
        await forecastRmService.exportCsv(params);
        expect(apiFetchBlobMock).toHaveBeenLastCalledWith("/forecast/rm/export", { searchParams: expect.objectContaining(params), headers: { Accept: "text/csv" } });
    });
    test("legacy export omits UI-only PO horizon", async () => {
        apiFetchBlobMock.mockResolvedValue(new Blob());
        await forecastRmService.exportCsv({ is_others: true, po_months: 6 });
        expect(apiFetchBlobMock.mock.calls.at(-1)?.[1]?.searchParams).not.toHaveProperty("po_months");
    });

    // rm-category-filter AC5: the list GET carries the filter as one comma-separated value.
    test("list() sends category_slugs as one comma-separated value", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: {} });
        await forecastRmService.list({ category_slugs: "botol,kemasan", page: 1, take: 25 }).catch(() => undefined);
        expect(apiFetchMock.mock.calls.at(-1)?.[1]?.searchParams).toMatchObject({ category_slugs: "botol,kemasan" });
    });
});

describe("Recommendation Sementara: temporary_view", () => {
    test("the list, the CSV export, and the table report request carry the flag", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        apiFetchBlobMock.mockResolvedValueOnce(new Blob(["csv"]));

        await forecastRmService.list({ temporary_view: true, group: "FFO" });
        await forecastRmService.exportCsv({ temporary_view: true, group: "FFO" });
        const report = buildRmPlanningTableReportRequest({ query: { temporary_view: true, group: "FFO" }, columnIds: ["sku"], selectedItemIds: [] });

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/rm", { searchParams: expect.objectContaining({ temporary_view: true }) });
        expect(apiFetchBlobMock).toHaveBeenCalledWith("/forecast/rm/export", expect.objectContaining({ searchParams: expect.objectContaining({ temporary_view: true }) }));
        expect(report.query).toMatchObject({ temporary_view: true });
    });

    test("Forecast RM without the flag sends no temporary_view key", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        await forecastRmService.list({ group: "FFO" });
        expect(apiFetchMock.mock.calls.at(-1)?.[1]).not.toHaveProperty("searchParams.temporary_view");
    });
});

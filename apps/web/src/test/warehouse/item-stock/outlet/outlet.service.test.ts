import { afterEach, expect, it, vi } from "vitest";
import { apiFetch, apiFetchBlob } from "@/lib/api";
import * as service from "@/features/warehouse/item-stock/outlet/outlet.service";
import {
    QueryItemStockOutletCardSchema,
    QueryItemStockOutletOptionSchema,
    QueryItemStockOutletSchema,
    RequestItemStockOutletAdjustSchema,
    RequestItemStockOutletConditionReverseSchema,
    RequestItemStockOutletConditionSchema,
    ResponseItemStockOutletAdjustSchema,
    ResponseItemStockOutletCardSchema,
    ResponseItemStockOutletConditionSchema,
    ResponseItemStockOutletListSchema,
    ResponseItemStockOutletOptionSchema,
    ResponseItemStockOutletReportSchema,
} from "@erp/shared/warehouse/item-stock/outlet/outlet.schema";
import { ITEM_ID, KEY, adjustBody, cardBody, conditionBody, listBody, outlet, tableReport } from "./outlet-fixtures";

vi.mock("@/lib/api", async (original) => ({ ...await original<typeof import("@/lib/api")>(), apiFetch: vi.fn(), apiFetchBlob: vi.fn() }));
afterEach(() => vi.resetAllMocks());

const BASE = "/warehouse/item-stock/outlet";

it("list GETs the Daftar with its query, parses the page, and defaults take to 25 (ADR 0026)", async () => {
    const query = QueryItemStockOutletSchema.parse({ outlet: "otl-tp" });
    expect(query.take).toBe(25);
    vi.mocked(apiFetch).mockResolvedValueOnce(listBody);
    expect(await service.list(query)).toEqual(ResponseItemStockOutletListSchema.parse(listBody));
    expect(vi.mocked(apiFetch).mock.calls).toEqual([[BASE, { searchParams: query }]]);
});

it("options GETs the live outlets with its query and parses the rows", async () => {
    const query = QueryItemStockOutletOptionSchema.parse({ search: "tp" });
    vi.mocked(apiFetch).mockResolvedValueOnce([outlet]);
    expect(await service.options(query)).toEqual([ResponseItemStockOutletOptionSchema.parse(outlet)]);
    expect(vi.mocked(apiFetch).mock.calls).toEqual([[`${BASE}/options`, { searchParams: query }]]);
});

it("card GETs the Kartu Stok of one item with the outlet in the query and encodes the item id", async () => {
    const query = QueryItemStockOutletCardSchema.parse({ outlet: "otl-tp", stock_condition: "RETURN" });
    vi.mocked(apiFetch).mockResolvedValueOnce(cardBody);
    expect(await service.card(ITEM_ID, query)).toEqual(ResponseItemStockOutletCardSchema.parse(cardBody));
    expect(vi.mocked(apiFetch).mock.calls).toEqual([[`${BASE}/${ITEM_ID}/card`, { searchParams: query }]]);
    vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
    await expect(service.card("a/b", query)).rejects.toThrow("network");
    expect(vi.mocked(apiFetch).mock.calls[1]).toEqual([`${BASE}/a%2Fb/card`, { searchParams: query }]);
});

it("report GETs csv as a blob and print as a table report, both with the list filters and the format (BR36)", async () => {
    const blob = new Blob(["x"]);
    vi.mocked(apiFetchBlob).mockResolvedValueOnce(blob);
    vi.mocked(apiFetch).mockResolvedValueOnce(tableReport);
    expect(await service.reportCsv({ outlet: "otl-tp" })).toBe(blob);
    expect(await service.report({ outlet: "otl-tp" })).toEqual(ResponseItemStockOutletReportSchema.parse(tableReport));
    expect(vi.mocked(apiFetchBlob).mock.calls).toEqual([[`${BASE}/report`, { searchParams: { outlet: "otl-tp", format: "csv" } }]]);
    expect(vi.mocked(apiFetch).mock.calls).toEqual([[`${BASE}/report`, { searchParams: { outlet: "otl-tp", format: "print" } }]]);
});

it("adjust POSTs its body as an S11 write and parses the movement", async () => {
    const body = RequestItemStockOutletAdjustSchema.parse({ item_id: ITEM_ID, outlet_slug: "otl-tp", qty: -2, reason: "Hitung ulang", idempotency_key: KEY });
    vi.mocked(apiFetch).mockResolvedValueOnce(adjustBody);
    expect(await service.adjust(body)).toEqual(ResponseItemStockOutletAdjustSchema.parse(adjustBody));
    expect(vi.mocked(apiFetch).mock.calls).toEqual([[`${BASE}/adjust`, { method: "POST", json: body, throwOnUnknownOutcome: true }]]);
});

it("createCondition POSTs the Good to Return move and passes the identity guard", async () => {
    const body = RequestItemStockOutletConditionSchema.parse({ item_id: ITEM_ID, outlet_slug: "otl-tp", occurred_on: "2026-12-01", qty: 1, reason: "Retur pelanggan", idempotency_key: KEY });
    const isCurrent = () => true;
    vi.mocked(apiFetch).mockResolvedValueOnce(conditionBody);
    expect(await service.createCondition(body, isCurrent)).toEqual(ResponseItemStockOutletConditionSchema.parse(conditionBody));
    expect(vi.mocked(apiFetch).mock.calls).toEqual([[`${BASE}/condition`, { method: "POST", json: body, throwOnUnknownOutcome: true, isCurrent }]]);
});

it("conditionDetail GETs one document and encodes its slug", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce(conditionBody);
    expect(await service.conditionDetail("irj/1")).toEqual(ResponseItemStockOutletConditionSchema.parse(conditionBody));
    expect(vi.mocked(apiFetch).mock.calls).toEqual([[`${BASE}/condition/irj%2F1`]]);
});

it("reverseCondition POSTs the reversal of one document as an S11 write", async () => {
    const body = RequestItemStockOutletConditionReverseSchema.parse({ expected_version: 1, reason: "Salah input", idempotency_key: KEY });
    vi.mocked(apiFetch).mockResolvedValueOnce(conditionBody);
    expect(await service.reverseCondition("irj/1", body)).toEqual(ResponseItemStockOutletConditionSchema.parse(conditionBody));
    expect(vi.mocked(apiFetch).mock.calls).toEqual([[`${BASE}/condition/irj%2F1/reverse`, { method: "POST", json: body, throwOnUnknownOutcome: true }]]);
});

it("a response that breaks the shared schema rejects instead of reaching the screen", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({ ...listBody, items: [{ ...listBody.items[0], good_qty: "3" }] });
    await expect(service.list(QueryItemStockOutletSchema.parse({}))).rejects.toThrow();
});

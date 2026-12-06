import { expect, it } from "vitest";
import { ApiClientError } from "@/lib/api";
import { OUTLET_SALES_QUERY_ROOT, OUTLET_SALES_RUN_QUERY_ROOT, outletSalesQueries } from "@/features/warehouse/item-stock/outlet-sales/outlet-sales.queries";
import { OUTLET_ITEM_STOCK_QUERY_ROOT } from "@/features/warehouse/item-stock/outlet/outlet.queries";
import { QueryItemStockOutletSchema } from "@erp/shared/warehouse/item-stock/outlet/outlet.schema";
import { QueryItemStockSalesImportLineSchema, QueryItemStockSalesImportSchema } from "@erp/shared/warehouse/item-stock/outlet-sales/outlet-sales.schema";
import { IMPORT_ID } from "./outlet-sales-fixtures";

const list = QueryItemStockSalesImportSchema.parse({});
const lines = QueryItemStockSalesImportLineSchema.parse({});

it("keys every read under one root with the account scope and the query", () => {
    expect(OUTLET_SALES_QUERY_ROOT).toBe("warehouse.item-stock.outlet-sales");
    expect(outletSalesQueries.list("u1", { ...list }).queryKey).toEqual([OUTLET_SALES_QUERY_ROOT, "u1", "list", list]);
    expect(outletSalesQueries.detail("u1", "ipo-1").queryKey).toEqual([OUTLET_SALES_QUERY_ROOT, "u1", "detail", "ipo-1"]);
    expect(outletSalesQueries.lines("u1", "ipo-1", lines).queryKey).toEqual([OUTLET_SALES_QUERY_ROOT, "u1", "lines", "ipo-1", lines]);
    // The wizard reads have their own root: refreshing the documents must not refetch the status that ended the wizard.
    expect(OUTLET_SALES_RUN_QUERY_ROOT).not.toBe(OUTLET_SALES_QUERY_ROOT);
    expect(outletSalesQueries.preview("u1", IMPORT_ID).queryKey).toEqual([OUTLET_SALES_RUN_QUERY_ROOT, "u1", "preview", IMPORT_ID]);
    expect(outletSalesQueries.status("u1", IMPORT_ID).queryKey).toEqual([OUTLET_SALES_RUN_QUERY_ROOT, "u1", "status", IMPORT_ID]);
});

it("keeps one account, one page, and one slug apart from another", () => {
    expect(outletSalesQueries.list("u2", { ...list }).queryKey).not.toEqual(outletSalesQueries.list("u1", { ...list }).queryKey);
    expect(outletSalesQueries.list("u1", { ...list, page: 2 }).queryKey).not.toEqual(outletSalesQueries.list("u1", { ...list }).queryKey);
    expect(outletSalesQueries.lines("u1", "ipo-2", lines).queryKey).not.toEqual(outletSalesQueries.lines("u1", "ipo-1", lines).queryKey);
    expect(outletSalesQueries.status("u2", IMPORT_ID).queryKey).not.toEqual(outletSalesQueries.status("u1", IMPORT_ID).queryKey);
});

it("does not collide with the root of the outlet item stock screens", () => {
    expect(OUTLET_SALES_QUERY_ROOT).not.toBe(OUTLET_ITEM_STOCK_QUERY_ROOT);
});

it("pages the list and the lines like the S7f outlet list: take 25 and no staleTime (ui.md paged list, A40, L396)", () => {
    expect(QueryItemStockOutletSchema.parse({}).take).toBe(25);
    expect(list.take).toBe(25);
    expect(lines.take).toBe(25);
    expect(list.page).toBe(1);
    // The S7f Daftar query sets no staleTime: the global default of src/lib/query.ts applies.
    expect(outletSalesQueries.list("u1", { ...list }).staleTime).toBeUndefined();
    expect(outletSalesQueries.lines("u1", "ipo-1", lines).staleTime).toBeUndefined();
    expect(outletSalesQueries.detail("u1", "ipo-1").staleTime).toBeUndefined();
});

it("never rereads the preview of one import id", () => {
    expect(outletSalesQueries.preview("u1", IMPORT_ID).staleTime).toBe(Infinity);
    expect(outletSalesQueries.preview("u1", IMPORT_ID).retry).toBe(false);
});

type Poll = (query: { state: { data?: { state: string }; error?: unknown } }) => number | false;
const interval = (data?: { state: string }, error?: unknown) => {
    const refetchInterval = outletSalesQueries.status("u1", IMPORT_ID).refetchInterval as unknown as Poll;
    return refetchInterval({ state: { data, error } });
};

it("polls the status every second until DONE or FAILED", () => {
    expect(interval()).toBe(1000);
    expect(interval({ state: "QUEUED" })).toBe(1000);
    expect(interval({ state: "RUNNING" })).toBe(1000);
    expect(interval({ state: "DONE" })).toBe(false);
    expect(interval({ state: "FAILED" })).toBe(false);
});

it("stops the poll on an answer that retrying cannot change", () => {
    for (const status of [401, 403, 404, 429]) expect(interval(undefined, new ApiClientError(status, "x"))).toBe(false);
    expect(interval(undefined, new ApiClientError(502, "x"))).toBe(1000);
    expect(outletSalesQueries.status("u1", IMPORT_ID).retry).toBe(false);
});

it("stays idle without an account scope or an import id", () => {
    const idle = (options: { queryFn?: unknown }) => typeof options.queryFn === "symbol";
    expect(idle(outletSalesQueries.status("", IMPORT_ID))).toBe(true);
    expect(idle(outletSalesQueries.status("u1", ""))).toBe(true);
    expect(idle(outletSalesQueries.preview("", IMPORT_ID))).toBe(true);
    expect(idle(outletSalesQueries.preview("u1", ""))).toBe(true);
    expect(idle(outletSalesQueries.status("u1", IMPORT_ID))).toBe(false);
});

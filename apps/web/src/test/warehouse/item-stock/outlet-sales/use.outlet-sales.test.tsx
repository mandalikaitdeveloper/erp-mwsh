/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { currentUserAtom } from "@/features/auth/auth.store";
import { OUTLET_ITEM_STOCK_QUERY_ROOT } from "@/features/warehouse/item-stock/outlet/outlet.queries";
import { OUTLET_SALES_QUERY_ROOT, outletSalesQueries } from "@/features/warehouse/item-stock/outlet-sales/outlet-sales.queries";
import * as service from "@/features/warehouse/item-stock/outlet-sales/outlet-sales.service";
import {
    useActionCancelOutletSalesImport,
    useActionOutletSalesImport,
    useOutletSalesImport,
    useOutletSalesImportLines,
    useOutletSalesImportList,
    useOutletSalesImportPreview,
    useOutletSalesImportStatus,
} from "@/features/warehouse/item-stock/outlet-sales/use.outlet-sales";
import {
    QueryItemStockSalesImportLineSchema,
    QueryItemStockSalesImportSchema,
    ResponseItemStockSalesImportLineListSchema,
    ResponseItemStockSalesImportListSchema,
    ResponseItemStockSalesImportPreviewSchema,
    ResponseItemStockSalesImportSchema,
    ResponseItemStockSalesImportStatusSchema,
} from "@erp/shared/warehouse/item-stock/outlet-sales/outlet-sales.schema";
import { downloadBlob } from "@/lib/utils";
import { errorAtom } from "@/shared/store";
import { describeOutcomePaths, requestKey, STOCK_REVERSE_CODES, unknownOutcome } from "@/test/warehouse/item-stock/shared/outcome-paths";
import { IMPORT_ID, OTHER_IMPORT_ID, cancelledBody, detailBody, enqueueBody, linesBody, listBody, previewBody, statusBody } from "./outlet-sales-fixtures";

vi.mock("@/features/warehouse/item-stock/outlet-sales/outlet-sales.service", () => ({
    template: vi.fn(), preview: vi.fn(), getPreview: vi.fn(), execute: vi.fn(), getStatus: vi.fn(), list: vi.fn(), detail: vi.fn(), lines: vi.fn(), cancel: vi.fn(),
}));
vi.mock("@/lib/utils", async (original) => ({ ...(await original<typeof import("@/lib/utils")>()), downloadBlob: vi.fn() }));

afterEach(() => { cleanup(); vi.resetAllMocks(); });

const READ = "outlet:item-stock:read";
const IMPORT = "outlet:item-stock:sales-import";
const SLUG = "ipo-202612-00001";
const user = (permissions: string[], id = "u1") => ({ id, email: "o@test.local", role: "staff", status: "ACTIVE" as const, permissions, is_system: false, profile: { first_name: "O", last_name: null, photo: null } });
function setup(permissions: string[] | null = [READ, IMPORT], id = "u1") {
    const store = createStore();
    if (permissions) store.set(currentUserAtom, user(permissions, id));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
    return { store, client, wrapper };
}

const listQuery = QueryItemStockSalesImportSchema.parse({});
const linesQuery = QueryItemStockSalesImportLineSchema.parse({});
const cancelAnswer = ResponseItemStockSalesImportSchema.parse(cancelledBody);
const RATE_LIMIT_MESSAGE = "Terlalu banyak permintaan impor. Tunggu sebentar, lalu coba lagi.";

describe("outlet sales READ gate (BR94)", () => {
    it("reads the list, the import, and its lines with the read key", async () => {
        const { wrapper } = setup([READ]);
        vi.mocked(service.list).mockResolvedValue(ResponseItemStockSalesImportListSchema.parse(listBody));
        vi.mocked(service.detail).mockResolvedValue(ResponseItemStockSalesImportSchema.parse(detailBody));
        vi.mocked(service.lines).mockResolvedValue(ResponseItemStockSalesImportLineListSchema.parse(linesBody));
        const list = renderHook(() => useOutletSalesImportList(listQuery), { wrapper });
        const detail = renderHook(() => useOutletSalesImport(SLUG), { wrapper });
        const lines = renderHook(() => useOutletSalesImportLines(SLUG, linesQuery), { wrapper });
        await waitFor(() => expect(list.result.current.isSuccess && detail.result.current.isSuccess && lines.result.current.isSuccess).toBe(true));
        expect(vi.mocked(service.list).mock.calls).toEqual([[listQuery]]);
        expect(vi.mocked(service.detail).mock.calls).toEqual([[SLUG]]);
        expect(vi.mocked(service.lines).mock.calls).toEqual([[SLUG, linesQuery]]);
    });

    it("sends no request without the read key, without a session, or for an empty slug", async () => {
        const noKey = setup(["warehouse:item-stock:fg:read"]);
        const anonymous = setup(null);
        const allowed = setup([READ]);
        const hooks = [
            renderHook(() => useOutletSalesImportList(listQuery), { wrapper: noKey.wrapper }),
            renderHook(() => useOutletSalesImport(SLUG), { wrapper: noKey.wrapper }),
            renderHook(() => useOutletSalesImportLines(SLUG, linesQuery), { wrapper: noKey.wrapper }),
            renderHook(() => useOutletSalesImportList(listQuery), { wrapper: anonymous.wrapper }),
            renderHook(() => useOutletSalesImport(""), { wrapper: allowed.wrapper }),
            renderHook(() => useOutletSalesImportLines("", linesQuery), { wrapper: allowed.wrapper }),
        ];
        await act(async () => { await Promise.resolve(); });
        expect(service.list).not.toHaveBeenCalled();
        expect(service.detail).not.toHaveBeenCalled();
        expect(service.lines).not.toHaveBeenCalled();
        hooks.forEach((hook) => expect(hook.result.current.isError).toBe(false));
    });

    it("keeps the cache of one account apart from another", async () => {
        const first = setup([READ]);
        vi.mocked(service.list).mockResolvedValue(ResponseItemStockSalesImportListSchema.parse(listBody));
        renderHook(() => useOutletSalesImportList(listQuery), { wrapper: first.wrapper });
        await waitFor(() => expect(first.client.getQueryCache().findAll({ queryKey: [OUTLET_SALES_QUERY_ROOT, "u1", "list"] })).toHaveLength(1));
        expect(first.client.getQueryCache().findAll({ queryKey: [OUTLET_SALES_QUERY_ROOT, "u2", "list"] })).toHaveLength(0);
    });
});

describe("outlet sales preview and status gate (BR94: read and the import key)", () => {
    it("reads the preview of the import id and the status with both keys", async () => {
        const { wrapper } = setup();
        vi.mocked(service.getPreview).mockResolvedValue(ResponseItemStockSalesImportPreviewSchema.parse(previewBody));
        vi.mocked(service.getStatus).mockResolvedValue(ResponseItemStockSalesImportStatusSchema.parse(statusBody("RUNNING")));
        const preview = renderHook(() => useOutletSalesImportPreview(IMPORT_ID), { wrapper });
        const status = renderHook(() => useOutletSalesImportStatus(IMPORT_ID), { wrapper });
        await waitFor(() => expect(preview.result.current.isSuccess && status.result.current.isSuccess).toBe(true));
        expect(vi.mocked(service.getPreview).mock.calls).toEqual([[IMPORT_ID]]);
        expect(vi.mocked(service.getStatus).mock.calls).toEqual([[IMPORT_ID]]);
    });

    it.each([["the read key only", [READ]], ["the import key only", [IMPORT]], ["no session", null]])("sends no request with %s", async (_label, permissions) => {
        const { wrapper } = setup(permissions);
        const hooks = [renderHook(() => useOutletSalesImportPreview(IMPORT_ID), { wrapper }), renderHook(() => useOutletSalesImportStatus(IMPORT_ID), { wrapper })];
        await act(async () => { await Promise.resolve(); });
        expect(service.getPreview).not.toHaveBeenCalled();
        expect(service.getStatus).not.toHaveBeenCalled();
        hooks.forEach((hook) => expect(hook.result.current.isError).toBe(false));
    });

    it("sends no request for an empty import id", async () => {
        const { wrapper } = setup();
        renderHook(() => useOutletSalesImportPreview(""), { wrapper });
        renderHook(() => useOutletSalesImportStatus(""), { wrapper });
        await act(async () => { await Promise.resolve(); });
        expect(service.getPreview).not.toHaveBeenCalled();
        expect(service.getStatus).not.toHaveBeenCalled();
    });
});

describe("status invalidation", () => {
    const BOTH_ROOTS = [[{ queryKey: [OUTLET_SALES_QUERY_ROOT], type: "all" }], [{ queryKey: [OUTLET_ITEM_STOCK_QUERY_ROOT], type: "all" }]];

    it.each(["DONE", "FAILED"] as const)("invalidates the sales import root and the outlet stock root once when %s", async (state) => {
        vi.mocked(service.getStatus).mockResolvedValue(ResponseItemStockSalesImportStatusSchema.parse(statusBody(state)));
        const { wrapper, client } = setup();
        const invalidate = vi.spyOn(client, "invalidateQueries");
        const { result, rerender } = renderHook(() => useOutletSalesImportStatus(IMPORT_ID), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        rerender();
        expect(invalidate.mock.calls).toEqual(BOTH_ROOTS);
        expect(result.current.done).toBe(state === "DONE");
        expect(result.current.failed).toBe(state === "FAILED");
        expect(vi.mocked(service.getStatus).mock.calls).toEqual([[IMPORT_ID]]);
    });

    it.each(["QUEUED", "RUNNING"] as const)("does not invalidate while the state is %s", async (state) => {
        vi.mocked(service.getStatus).mockResolvedValue(ResponseItemStockSalesImportStatusSchema.parse(statusBody(state)));
        const { wrapper, client } = setup();
        const invalidate = vi.spyOn(client, "invalidateQueries");
        const { result } = renderHook(() => useOutletSalesImportStatus(IMPORT_ID), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(result.current.done).toBe(false);
        expect(result.current.failed).toBe(false);
        expect(invalidate.mock.calls).toEqual([]);
    });

    it("invalidates once per import id", async () => {
        vi.mocked(service.getStatus).mockResolvedValue(ResponseItemStockSalesImportStatusSchema.parse(statusBody("DONE")));
        const { wrapper, client } = setup();
        const invalidate = vi.spyOn(client, "invalidateQueries");
        const { result, rerender } = renderHook(({ importId }: { importId: string }) => useOutletSalesImportStatus(importId), { wrapper, initialProps: { importId: IMPORT_ID } });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        rerender({ importId: OTHER_IMPORT_ID });
        await waitFor(() => expect(vi.mocked(service.getStatus).mock.calls).toEqual([[IMPORT_ID], [OTHER_IMPORT_ID]]));
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        rerender({ importId: OTHER_IMPORT_ID });
        expect(invalidate.mock.calls).toEqual([...BOTH_ROOTS, ...BOTH_ROOTS]);
    });
});

describe("template, preview, and execute actions", () => {
    async function downloadTemplate(error: ApiClientError) {
        vi.mocked(service.template).mockRejectedValue(error);
        const { wrapper, store } = setup();
        const { result } = renderHook(() => useActionOutletSalesImport(), { wrapper });
        await act(async () => { await result.current.template.mutateAsync().catch(() => undefined); });
        return { message: store.get(errorAtom).message, downloaded: vi.mocked(downloadBlob).mock.calls.length };
    }

    it("shows the S7d rate-limit message on 429 and downloads nothing", async () => {
        expect(await downloadTemplate(new ApiClientError(429, "rate limit"))).toEqual({ message: RATE_LIMIT_MESSAGE, downloaded: 0 });
    });

    it("shows a fixed message, never the server text, for any other failure", async () => {
        expect(await downloadTemplate(new ApiClientError(500, "server text", { code: "X" }))).toEqual({ message: "Template gagal diunduh. Coba lagi.", downloaded: 0 });
    });

    it("downloads the template file", async () => {
        const blob = new Blob(["OUTLET,SKU,QTY"]);
        vi.mocked(service.template).mockResolvedValue(blob);
        const { wrapper } = setup();
        const { result } = renderHook(() => useActionOutletSalesImport(), { wrapper });
        await act(async () => { await result.current.template.mutateAsync(); });
        expect(downloadBlob).toHaveBeenCalledWith(blob, "template-impor-penjualan-outlet.csv");
    });

    it("sends the file and the sales date, and seeds the preview cache of the account so no GET follows", async () => {
        const answer = ResponseItemStockSalesImportPreviewSchema.parse(previewBody);
        vi.mocked(service.preview).mockResolvedValue(answer);
        const file = new File(["OUTLET,SKU,QTY"], "penjualan.csv");
        const { wrapper, client } = setup();
        const { result, rerender } = renderHook(({ importId }: { importId: string }) => ({ action: useActionOutletSalesImport(), read: useOutletSalesImportPreview(importId) }), { wrapper, initialProps: { importId: "" } });
        await act(async () => { await result.current.action.preview.mutateAsync({ file, request: { sales_date: "2026-12-05" } }); });
        expect(vi.mocked(service.preview).mock.calls).toEqual([[file, { sales_date: "2026-12-05" }]]);
        expect(client.getQueryData(outletSalesQueries.preview("u1", IMPORT_ID).queryKey)).toEqual(answer);
        expect(client.getQueryData(outletSalesQueries.preview("u2", IMPORT_ID).queryKey)).toBeUndefined();
        rerender({ importId: IMPORT_ID });
        await waitFor(() => expect(result.current.read.data).toEqual(answer));
        expect(service.getPreview).not.toHaveBeenCalled();
    });

    it("executes the import id", async () => {
        vi.mocked(service.execute).mockResolvedValue(enqueueBody as never);
        const { wrapper } = setup();
        const { result } = renderHook(() => useActionOutletSalesImport(), { wrapper });
        await act(async () => { expect(await result.current.execute.mutateAsync(IMPORT_ID)).toEqual(enqueueBody); });
        expect(vi.mocked(service.execute).mock.calls).toEqual([[IMPORT_ID]]);
    });
});

describe("cancel (BR93)", () => {
    const payload = { reason: "Salah file", expected_version: 1 };

    it("sends one key per dialog open, reuses it for an uncertain retry, and refreshes the sales and outlet stock roots", async () => {
        const { client, wrapper } = setup();
        const invalidate = vi.spyOn(client, "invalidateQueries");
        vi.mocked(service.cancel).mockRejectedValueOnce(unknownOutcome()).mockResolvedValue(cancelAnswer);
        const first = renderHook(() => useActionCancelOutletSalesImport(SLUG), { wrapper });
        await act(async () => { await expect(first.result.current.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
        await act(async () => { await first.result.current.resend(); });
        const firstKey = requestKey(vi.mocked(service.cancel).mock.calls[0][1]);
        expect(requestKey(vi.mocked(service.cancel).mock.calls[1][1])).toBe(firstKey);
        expect(firstKey).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
        expect(vi.mocked(service.cancel).mock.calls[0][0]).toBe(SLUG);
        expect(vi.mocked(service.cancel).mock.calls[0][1]).toMatchObject(payload);
        expect(invalidate).toHaveBeenCalledWith({ queryKey: [OUTLET_SALES_QUERY_ROOT], type: "all" });
        expect(invalidate).toHaveBeenCalledWith({ queryKey: [OUTLET_ITEM_STOCK_QUERY_ROOT], type: "all" });
        first.unmount();
        const second = renderHook(() => useActionCancelOutletSalesImport(SLUG), { wrapper });
        await act(async () => { await second.result.current.submit(payload); });
        expect(requestKey(vi.mocked(service.cancel).mock.calls[2][1])).not.toBe(firstKey);
    });

    it("a confirmed refusal does not invalidate", async () => {
        const { client, wrapper } = setup();
        const invalidate = vi.spyOn(client, "invalidateQueries");
        vi.mocked(service.cancel).mockRejectedValueOnce(new ApiClientError(409, "Sudah dibatalkan", { code: "SALES_IMPORT_CANCELLED" }));
        const { result } = renderHook(() => useActionCancelOutletSalesImport(SLUG), { wrapper });
        await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiClientError); });
        expect(invalidate).not.toHaveBeenCalled();
    });
});

describeOutcomePaths({
    label: "outlet sales cancel", useHook: (slug) => useActionCancelOutletSalesImport(slug), payload: () => ({ reason: "Salah file", expected_version: 1 }), keyOf: (call) => requestKey(call[1]),
    codes: [...STOCK_REVERSE_CODES, "SALES_IMPORT_CANCELLED"], frozen: false, scoped: true,
    service: { lose: () => vi.mocked(service.cancel).mockRejectedValueOnce(unknownOutcome()), succeed: () => vi.mocked(service.cancel).mockResolvedValueOnce(cancelAnswer), fail: (error) => vi.mocked(service.cancel).mockRejectedValueOnce(error), calls: () => vi.mocked(service.cancel).mock.calls },
});

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (original) => ({
    ...(await original<typeof import("@/lib/api")>()),
    apiFetch: vi.fn(),
    apiFetchBlob: vi.fn(),
}));
import { ApiClientError, apiFetch, apiFetchBlob } from "@/lib/api";
import * as service from "@/features/warehouse/item-stock/outlet-sales/outlet-sales.service";
import {
    QueryItemStockSalesImportLineSchema,
    QueryItemStockSalesImportSchema,
    ResponseItemStockSalesImportLineListSchema,
    ResponseItemStockSalesImportListSchema,
    ResponseItemStockSalesImportPreviewSchema,
    ResponseItemStockSalesImportSchema,
} from "@erp/shared/warehouse/item-stock/outlet-sales/outlet-sales.schema";
import { IMPORT_ID, KEY, cancelledBody, detailBody, enqueueBody, linesBody, listBody, previewBody, statusBody } from "./outlet-sales-fixtures";

afterEach(() => {
    vi.mocked(apiFetch).mockReset();
    vi.mocked(apiFetchBlob).mockReset();
});

const BASE = "/warehouse/item-stock/outlet/sales-import";
const SLUG = "ipo-202612-00001";

describe("preview", () => {
    it("posts the file and the sales date as one multipart call", async () => {
        const file = new File(["OUTLET,SKU,QTY"], "penjualan.csv");
        vi.mocked(apiFetch).mockResolvedValueOnce(previewBody);

        expect(await service.preview(file, { sales_date: "2026-12-05" })).toEqual(ResponseItemStockSalesImportPreviewSchema.parse(previewBody));

        expect(vi.mocked(apiFetch).mock.calls).toHaveLength(1);
        const [path, options] = vi.mocked(apiFetch).mock.calls[0]!;
        expect(path).toBe(`${BASE}/preview`);
        expect(options?.method).toBe("POST");
        expect(Object.fromEntries(options!.formData!.entries())).toEqual({ file, sales_date: "2026-12-05" });
    });

    it("refuses a missing or invalid sales date before any request", async () => {
        const file = new File(["x"], "x.csv");
        await expect(service.preview(file, { sales_date: "" })).rejects.toThrow();
        await expect(service.preview(file, { sales_date: "2026-13-45" })).rejects.toThrow();
        expect(apiFetch).not.toHaveBeenCalled();
    });

    it("refuses a response that does not match the contract", async () => {
        vi.mocked(apiFetch).mockResolvedValueOnce({ invalid: true });
        await expect(service.preview(new File(["x"], "x.csv"), { sales_date: "2026-12-05" })).rejects.toThrow();
    });
});

describe("the import endpoints", () => {
    it("uses the exact path and options of each call and validates the answers", async () => {
        vi.mocked(apiFetch).mockResolvedValueOnce(previewBody).mockResolvedValueOnce(enqueueBody).mockResolvedValueOnce(statusBody("DONE"));
        const blob = new Blob(["OUTLET,SKU,QTY"]);
        vi.mocked(apiFetchBlob).mockResolvedValueOnce(blob);

        expect(await service.getPreview(IMPORT_ID)).toEqual(ResponseItemStockSalesImportPreviewSchema.parse(previewBody));
        expect(await service.execute(IMPORT_ID)).toEqual(enqueueBody);
        expect(await service.getStatus(IMPORT_ID)).toEqual(statusBody("DONE"));
        expect(await service.template()).toBe(blob);

        expect(vi.mocked(apiFetch).mock.calls).toEqual([
            [`${BASE}/preview/${IMPORT_ID}`],
            [`${BASE}/execute`, { method: "POST", json: { import_id: IMPORT_ID } }],
            [`${BASE}/status/${IMPORT_ID}`],
        ]);
        expect(vi.mocked(apiFetchBlob).mock.calls).toEqual([[`${BASE}/template`]]);
    });

    it("refuses an import id that is not a UUID before the request", async () => {
        await expect(service.execute("not-a-uuid")).rejects.toThrow();
        expect(apiFetch).not.toHaveBeenCalled();
    });

    it("refuses an answer that does not match the contract", async () => {
        vi.mocked(apiFetch).mockResolvedValue({ invalid: true });
        await expect(service.getPreview(IMPORT_ID)).rejects.toThrow();
        await expect(service.execute(IMPORT_ID)).rejects.toThrow();
        await expect(service.getStatus(IMPORT_ID)).rejects.toThrow();
    });
});

describe("the Riwayat Impor Penjualan reads", () => {
    it("sends the list filters as search params and parses the page", async () => {
        vi.mocked(apiFetch).mockResolvedValueOnce(listBody).mockResolvedValueOnce(detailBody).mockResolvedValueOnce(linesBody);
        const listQuery = QueryItemStockSalesImportSchema.parse({ sales_date_from: "2026-12-01", sales_date_to: "2026-12-31", status: "POSTED" });
        const linesQuery = QueryItemStockSalesImportLineSchema.parse({ outlet: "otl-tp" });

        expect(await service.list(listQuery)).toEqual(ResponseItemStockSalesImportListSchema.parse(listBody));
        expect(await service.detail(SLUG)).toEqual(ResponseItemStockSalesImportSchema.parse(detailBody));
        expect(await service.lines(SLUG, linesQuery)).toEqual(ResponseItemStockSalesImportLineListSchema.parse(linesBody));

        expect(vi.mocked(apiFetch).mock.calls).toEqual([
            [BASE, { searchParams: { page: 1, take: 25, sales_date_from: "2026-12-01", sales_date_to: "2026-12-31", status: "POSTED" } }],
            [`${BASE}/${SLUG}`],
            [`${BASE}/${SLUG}/lines`, { searchParams: linesQuery }],
        ]);
    });

    it("encodes the slug in the path", async () => {
        vi.mocked(apiFetch).mockResolvedValue(detailBody);
        await service.detail("a/b c");
        expect(vi.mocked(apiFetch).mock.calls[0]![0]).toBe(`${BASE}/a%2Fb%20c`);
    });

    it("refuses a list answer that does not match the contract", async () => {
        vi.mocked(apiFetch).mockResolvedValue({ invalid: true });
        await expect(service.list(QueryItemStockSalesImportSchema.parse({}))).rejects.toThrow();
        await expect(service.detail(SLUG)).rejects.toThrow();
        await expect(service.lines(SLUG, QueryItemStockSalesImportLineSchema.parse({}))).rejects.toThrow();
    });
});

describe("cancel", () => {
    const body = { reason: "Salah file", expected_version: 1, idempotency_key: KEY };

    it("posts the reason, the version, and the key with the lost-answer guard, and parses the import", async () => {
        const isCurrent = () => true;
        vi.mocked(apiFetch).mockResolvedValueOnce(cancelledBody);

        expect(await service.cancel(SLUG, body, isCurrent)).toEqual(ResponseItemStockSalesImportSchema.parse(cancelledBody));

        expect(vi.mocked(apiFetch).mock.calls).toEqual([[`${BASE}/${SLUG}/cancel`, { method: "POST", json: body, throwOnUnknownOutcome: true, isCurrent }]]);
    });

    it("omits isCurrent when the caller gives none", async () => {
        vi.mocked(apiFetch).mockResolvedValueOnce(cancelledBody);
        await service.cancel(SLUG, body);
        expect(vi.mocked(apiFetch).mock.calls[0]![1]).toEqual({ method: "POST", json: body, throwOnUnknownOutcome: true });
    });
});

describe("errors", () => {
    it("lets an ApiClientError pass unchanged", async () => {
        const error = new ApiClientError(404, "Impor tidak ditemukan", { code: "NOT_FOUND" });
        vi.mocked(apiFetch).mockRejectedValue(error);
        await expect(service.getPreview(IMPORT_ID)).rejects.toBe(error);
        await expect(service.getStatus(IMPORT_ID)).rejects.toBe(error);
        await expect(service.detail("x")).rejects.toBe(error);
        await expect(service.cancel("x", { reason: "a", expected_version: 1, idempotency_key: KEY })).rejects.toBe(error);
        vi.mocked(apiFetchBlob).mockRejectedValue(error);
        await expect(service.template()).rejects.toBe(error);
    });
});

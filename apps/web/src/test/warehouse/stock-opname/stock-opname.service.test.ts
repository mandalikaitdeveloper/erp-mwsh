import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return {
        ...actual,
        apiFetch: vi.fn(),
        apiFetchBlob: vi.fn(),
    };
});

import { ApiClientError, apiFetch, apiFetchBlob } from "@/lib/api";
import * as stockOpnameService from "@/features/warehouse/stock-opname/stock-opname.service";
import { STOCK_OPNAME_KEY, stockOpnameQueries } from "@/features/warehouse/stock-opname/stock-opname.queries";
import {
    StockOpnameToleranceFormSchema,
    buildStockPeriodChoices,
    parseCountInput,
    toStockOpnameToleranceRequest,
    toUpdateStockOpnameRequest,
} from "@/features/warehouse/stock-opname/stock-opname.schema";

const apiFetchMock = vi.mocked(apiFetch);
const apiFetchBlobMock = vi.mocked(apiFetchBlob);

afterEach(() => {
    vi.clearAllMocks();
});

describe("stock-opname service transport (FQ07)", () => {
    it("calls exact paths, methods, searchParams, and bodies for every endpoint", async () => {
        const blob = new Blob(["code,name,entity_type,counted_qty\n"], { type: "text/csv" });
        const csvFile = new File(["code,name,entity_type,counted_qty\nF1,Prod 1,FG,10\n"], "counts.csv", { type: "text/csv" });

        apiFetchMock
            .mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: {} })
            .mockResolvedValueOnce([{ id: "acc-1", name: "Budi", email: "budi@erp.local" }])
            .mockResolvedValueOnce({ slug: "so-202611-00001" })
            .mockResolvedValueOnce({ slug: "so-202611-00001" })
            .mockResolvedValueOnce({ slug: "so-202611-00001" })
            .mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 100, query: {} })
            .mockResolvedValueOnce({ slug: "so-202611-00001", status: "COUNTING" })
            .mockResolvedValueOnce({ slug: "so-202611-00001" })
            .mockResolvedValueOnce({ valid: [], valid_count: 0, rejected: [] })
            .mockResolvedValueOnce({ slug: "so-202611-00001", status: "COUNTED" })
            .mockResolvedValueOnce({ slug: "so-202611-00001", status: "POSTED", replayed: false })
            .mockResolvedValueOnce({ slug: "so-202611-00001", status: "POSTED", replayed: false })
            .mockResolvedValueOnce({ slug: "so-202611-00001", status: "COUNTING" })
            .mockResolvedValueOnce({ slug: "so-202611-00001", status: "CANCELLED" })
            .mockResolvedValueOnce({ slug: "gfg-sby", opname_tolerance_pct: 2.5 });
        apiFetchBlobMock.mockResolvedValueOnce(blob);

        const idempotencyKey = "11111111-1111-4111-8111-111111111111";
        const itemId = "22222222-2222-4222-8222-222222222222";

        await stockOpnameService.list({ page: 1, take: 25, status: "PLANNED", warehouse: "gfg-sby" });
        await stockOpnameService.pjOptions({ warehouse: "gfg-sby", search: "budi" });
        await stockOpnameService.create({
            warehouse_slug: "gfg-sby",
            scheduled_on: "2026-11-28",
            pj_account_id: "acc-1",
            idempotency_key: idempotencyKey,
        });
        await stockOpnameService.update("so-202611-00001", { scheduled_on: "2026-11-29" });
        await stockOpnameService.detail("so-202611-00001");
        await stockOpnameService.items("so-202611-00001", { page: 1, take: 100, uncounted_only: true });
        await stockOpnameService.start("so-202611-00001");
        await stockOpnameService.saveCounts("so-202611-00001", {
            items: [{ item_id: itemId, entity_type: "FG", counted_qty: 12 }],
        });
        await stockOpnameService.previewCounts("so-202611-00001", csvFile);
        await stockOpnameService.finish("so-202611-00001");
        await stockOpnameService.post("so-202611-00001", { idempotency_key: idempotencyKey });
        await stockOpnameService.approve("so-202611-00001", { idempotency_key: idempotencyKey });
        await stockOpnameService.returnOpname("so-202611-00001", { note: "Hitung ulang rak B" });
        await stockOpnameService.cancel("so-202611-00001", { reason: "Salah jadwal" });
        await stockOpnameService.updateTolerance("gfg-sby", { opname_tolerance_pct: 2.5 });
        const downloaded = await stockOpnameService.downloadTemplate("so-202611-00001");

        expect(downloaded).toBe(blob);
        expect(apiFetchBlobMock.mock.calls).toEqual([["/warehouse/stock-opname/so-202611-00001/count-template"]]);

        expect(apiFetchMock.mock.calls).toHaveLength(15);
        expect(apiFetchMock.mock.calls.slice(0, 8)).toEqual([
            ["/warehouse/stock-opname", { searchParams: { page: 1, take: 25, status: "PLANNED", warehouse: "gfg-sby" } }],
            ["/warehouse/stock-opname/pj-options", { searchParams: { warehouse: "gfg-sby", search: "budi" } }],
            [
                "/warehouse/stock-opname",
                {
                    method: "POST",
                    json: {
                        warehouse_slug: "gfg-sby",
                        scheduled_on: "2026-11-28",
                        pj_account_id: "acc-1",
                        idempotency_key: idempotencyKey,
                    },
                },
            ],
            ["/warehouse/stock-opname/so-202611-00001", { method: "PUT", json: { scheduled_on: "2026-11-29" } }],
            ["/warehouse/stock-opname/so-202611-00001"],
            ["/warehouse/stock-opname/so-202611-00001/items", { searchParams: { page: 1, take: 100, uncounted_only: true } }],
            ["/warehouse/stock-opname/so-202611-00001/start", { method: "POST", json: {} }],
            [
                "/warehouse/stock-opname/so-202611-00001/counts",
                { method: "PUT", json: { items: [{ item_id: itemId, entity_type: "FG", counted_qty: 12 }] } },
            ],
        ]);

        const previewCall = apiFetchMock.mock.calls[8];
        expect(previewCall?.[0]).toBe("/warehouse/stock-opname/so-202611-00001/counts/preview");
        expect(previewCall?.[1]?.method).toBe("POST");
        expect(previewCall?.[1]?.formData).toBeInstanceOf(FormData);
        expect(previewCall?.[1]?.formData?.get("file")).toBe(csvFile);

        expect(apiFetchMock.mock.calls.slice(9)).toEqual([
            ["/warehouse/stock-opname/so-202611-00001/finish", { method: "POST", json: {} }],
            ["/warehouse/stock-opname/so-202611-00001/post", { method: "POST", json: { idempotency_key: idempotencyKey } }],
            ["/warehouse/stock-opname/so-202611-00001/approve", { method: "POST", json: { idempotency_key: idempotencyKey } }],
            ["/warehouse/stock-opname/so-202611-00001/return", { method: "POST", json: { note: "Hitung ulang rak B" } }],
            ["/warehouse/stock-opname/so-202611-00001/cancel", { method: "POST", json: { reason: "Salah jadwal" } }],
            ["/warehouse/gfg-sby/opname-tolerance", { method: "PUT", json: { opname_tolerance_pct: 2.5 } }],
        ]);
    });

    it("propagates ApiClientError unchanged when previewCounts receives 413 (FD03)", async () => {
        const csvFile = new File(["code,name,entity_type,counted_qty,item_id\nF1,Prod 1,FG,10,id-1\n"], "large.csv", {
            type: "text/csv",
        });
        const error413 = new ApiClientError(413, "Payload too large", { code: "PAYLOAD_TOO_LARGE" });
        apiFetchMock.mockRejectedValueOnce(error413);

        let caught: unknown;
        try {
            await stockOpnameService.previewCounts("so-202611-00001", csvFile);
        } catch (err: unknown) {
            caught = err;
        }

        expect(caught).toBe(error413);
        expect(caught).toBeInstanceOf(ApiClientError);
        expect((caught as ApiClientError).status).toBe(413);
        expect(apiFetchMock.mock.calls).toHaveLength(1);
        expect(apiFetchMock.mock.calls[0]?.[0]).toBe("/warehouse/stock-opname/so-202611-00001/counts/preview");
    });
});

describe("stock-opname query factory", () => {
    it("nests every key under STOCK_OPNAME_KEY and configures infinite items with maxPages 10 and take 100", () => {
        const listOpts = stockOpnameQueries.list({ page: 1, take: 25 });
        const detailOpts = stockOpnameQueries.detail("so-1");
        const pjOpts = stockOpnameQueries.pjOptions({ warehouse: "gfg-sby" });
        const itemsOpts = stockOpnameQueries.items("so-1", { uncounted_only: true }, { staleTime: 0 });

        expect(listOpts.queryKey[0]).toBe(STOCK_OPNAME_KEY);
        expect(detailOpts.queryKey[0]).toBe(STOCK_OPNAME_KEY);
        expect(pjOpts.queryKey[0]).toBe(STOCK_OPNAME_KEY);
        expect(itemsOpts.queryKey[0]).toBe(STOCK_OPNAME_KEY);
        expect(listOpts.staleTime).toBe(30_000);
        expect(itemsOpts.staleTime).toBe(0);
        expect(itemsOpts.maxPages).toBe(10);
        expect(itemsOpts.initialPageParam).toBe(1);

        const next1 = itemsOpts.getNextPageParam?.(
            { items: [], total: 250, page: 1, take: 100, query: { page: 1, take: 100, uncounted_only: false, outside_only: false, sortBy: "code", sortOrder: "asc" } },
            [],
            1,
            [],
        );
        const nextEnd = itemsOpts.getNextPageParam?.(
            { items: [], total: 200, page: 2, take: 100, query: { page: 2, take: 100, uncounted_only: false, outside_only: false, sortBy: "code", sortOrder: "asc" } },
            [],
            2,
            [],
        );
        expect(next1).toBe(2);
        expect(nextEnd).toBeUndefined();
    });
});

describe("stock-opname FE form schema and helpers", () => {
    it("validates tolerance strings with comma or dot decimals and converts to number", () => {
        const parsed = StockOpnameToleranceFormSchema.safeParse({ opname_tolerance_pct: "2,25" });
        expect(parsed.success).toBe(true);
        if (parsed.success) {
            expect(toStockOpnameToleranceRequest(parsed.data)).toEqual({ opname_tolerance_pct: 2.25 });
        }

        expect(StockOpnameToleranceFormSchema.safeParse({ opname_tolerance_pct: "-1" }).success).toBe(false);
        expect(StockOpnameToleranceFormSchema.safeParse({ opname_tolerance_pct: "100.5" }).success).toBe(false);
        expect(StockOpnameToleranceFormSchema.safeParse({ opname_tolerance_pct: "1.234" }).success).toBe(false);
        expect(StockOpnameToleranceFormSchema.safeParse({ opname_tolerance_pct: "" }).success).toBe(false);
    });

    it("builds current and next month stock period choices including year rollover", () => {
        const decChoices = buildStockPeriodChoices("2026-12-15");
        expect(decChoices.map((c) => c.value)).toEqual(["2026-12", "2027-01"]);
        expect(decChoices[0]?.kind).toBe("Bulan hitung");
        expect(decChoices[1]?.kind).toBe("Bulan berikutnya");
    });

    it("validates FG whole numbers and RM up to two decimals in count cells", () => {
        expect(parseCountInput("15", "FG")).toEqual({ ok: true, value: 15 });
        expect(parseCountInput("0", "FG")).toEqual({ ok: true, value: 0 });
        expect(parseCountInput("12.5", "FG").ok).toBe(false);
        expect(parseCountInput("-1", "FG").ok).toBe(false);

        expect(parseCountInput("12,55", "RM")).toEqual({ ok: true, value: 12.55 });
        expect(parseCountInput("12.555", "RM").ok).toBe(false);
    });

    it("converts plan form values to update payload without warehouse_slug or idempotency_key", () => {
        expect(
            toUpdateStockOpnameRequest({
                scheduled_on: "2026-11-28",
                pj_account_id: "acc-1",
            }),
        ).toEqual({
            scheduled_on: "2026-11-28",
            pj_account_id: "acc-1",
        });
    });
});

it("sends item and correction requests with outcome protection", async () => {
    apiFetchMock.mockClear();
    const key = "11111111-1111-4111-8111-111111111111";
    const add = { item_id: "22222222-2222-4222-8222-222222222222", counted_qty: 2, idempotency_key: key };
    const correction = { items: [{ line_id: "33333333-3333-4333-8333-333333333333", counted_qty: 3 }], reason: "Koreksi hitungan", idempotency_key: key };
    await stockOpnameService.itemOptions("so-1", { search: "sku" });
    await stockOpnameService.corrections("so-1", { page: 1, take: 25 });
    await stockOpnameService.addItem("so-1", add);
    await stockOpnameService.correctCounts("so-1", correction);
    expect(apiFetchMock.mock.calls).toEqual([
        ["/warehouse/stock-opname/so-1/item-options", { searchParams: { search: "sku" } }],
        ["/warehouse/stock-opname/so-1/corrections", { searchParams: { page: 1, take: 25 } }],
        ["/warehouse/stock-opname/so-1/items", { method: "POST", json: add, isCurrent: undefined, throwOnUnknownOutcome: true }],
        ["/warehouse/stock-opname/so-1/corrections", { method: "POST", json: correction, isCurrent: undefined, throwOnUnknownOutcome: true }],
    ]);
});

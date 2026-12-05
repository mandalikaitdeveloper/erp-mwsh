/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { currentUserAtom } from "@/features/auth/auth.store";
import { OUTLET_ITEM_STOCK_QUERY_ROOT } from "@/features/warehouse/item-stock/outlet/outlet.queries";
import {
    useActionOutletCondition,
    useActionOutletReport,
    useActionReverseOutletCondition,
    useFormOutletAdjust,
    useOutletConditionDetail,
    useOutletItemStockCard,
    useOutletItemStockList,
    useOutletItemStockOptions,
} from "@/features/warehouse/item-stock/outlet/use.outlet";
import * as service from "@/features/warehouse/item-stock/outlet/outlet.service";
import { QueryItemStockOutletCardSchema, QueryItemStockOutletOptionSchema, QueryItemStockOutletSchema, ResponseItemStockOutletAdjustSchema, ResponseItemStockOutletConditionSchema, ResponseItemStockOutletListSchema } from "@erp/shared/warehouse/item-stock/outlet/outlet.schema";
import { ITEM_STOCK_QUERY_ROOT } from "@/features/warehouse/item-stock/stock/stock.queries";
import { describeOutcomePaths, requestKey, STOCK_REVERSE_CODES, unknownOutcome } from "../shared/outcome-paths";
import { ITEM_ID, adjustBody, cardBody, conditionBody, listBody, outlet, tableReport } from "./outlet-fixtures";

vi.mock("@/features/warehouse/item-stock/outlet/outlet.service", () => ({
    list: vi.fn(), options: vi.fn(), card: vi.fn(), reportCsv: vi.fn(), report: vi.fn(), adjust: vi.fn(), createCondition: vi.fn(), conditionDetail: vi.fn(), reverseCondition: vi.fn(),
}));
vi.mock("@/lib/utils/print-host", () => ({ printTableReportInHost: vi.fn() }));
vi.mock("@/lib/utils/table-report", async (original) => ({ ...await original<typeof import("@/lib/utils/table-report")>(), downloadTableReportCsv: vi.fn() }));
import { downloadTableReportCsv } from "@/lib/utils/table-report";
import { printTableReportInHost } from "@/lib/utils/print-host";

afterEach(() => { cleanup(); vi.resetAllMocks(); });

const READ = "outlet:item-stock:read";
const user = (permissions: string[]) => ({ id: "u1", email: "o@test.local", role: "staff", status: "ACTIVE" as const, permissions, is_system: false, profile: { first_name: "O", last_name: null, photo: null } });
function setup(permissions: string[] | null = [READ]) {
    const store = createStore();
    if (permissions) store.set(currentUserAtom, user(permissions));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
    return { store, client, wrapper };
}

const listQuery = QueryItemStockOutletSchema.parse({ outlet: "otl-tp" });
const cardQuery = QueryItemStockOutletCardSchema.parse({ outlet: "otl-tp" });
const optionQuery = QueryItemStockOutletOptionSchema.parse({});
const adjustAnswer = ResponseItemStockOutletAdjustSchema.parse(adjustBody);
const conditionAnswer = ResponseItemStockOutletConditionSchema.parse(conditionBody);

describe("outlet item stock READ gate (BR85)", () => {
    it("reads the Daftar, the options, the Kartu Stok, and a document with the read key", async () => {
        const { wrapper } = setup();
        vi.mocked(service.list).mockResolvedValue(ResponseItemStockOutletListSchema.parse(listBody));
        vi.mocked(service.options).mockResolvedValue([outlet]);
        vi.mocked(service.card).mockResolvedValue(cardBody as never);
        vi.mocked(service.conditionDetail).mockResolvedValue(conditionAnswer);
        const list = renderHook(() => useOutletItemStockList(listQuery), { wrapper });
        const options = renderHook(() => useOutletItemStockOptions(optionQuery), { wrapper });
        const card = renderHook(() => useOutletItemStockCard(ITEM_ID, cardQuery), { wrapper });
        const detail = renderHook(() => useOutletConditionDetail("irj-1"), { wrapper });
        await waitFor(() => expect(list.result.current.isSuccess && options.result.current.isSuccess && card.result.current.isSuccess && detail.result.current.isSuccess).toBe(true));
        expect(vi.mocked(service.list).mock.calls).toEqual([[listQuery]]);
        expect(vi.mocked(service.options).mock.calls).toEqual([[optionQuery]]);
        expect(vi.mocked(service.card).mock.calls).toEqual([[ITEM_ID, cardQuery]]);
        expect(vi.mocked(service.conditionDetail).mock.calls).toEqual([["irj-1"]]);
    });

    it("sends no request without the read key, without a session, or for a bad item id or empty slug", async () => {
        const { wrapper } = setup(["warehouse:item-stock:fg:read"]);
        const anonymous = setup(null);
        const hooks = [
            renderHook(() => useOutletItemStockList(listQuery), { wrapper }),
            renderHook(() => useOutletItemStockOptions(optionQuery), { wrapper }),
            renderHook(() => useOutletItemStockCard(ITEM_ID, cardQuery), { wrapper }),
            renderHook(() => useOutletConditionDetail("irj-1"), { wrapper }),
            renderHook(() => useOutletItemStockList(listQuery), { wrapper: anonymous.wrapper }),
        ];
        const allowed = setup();
        hooks.push(renderHook(() => useOutletItemStockCard("not-a-guid", cardQuery), { wrapper: allowed.wrapper }), renderHook(() => useOutletConditionDetail(""), { wrapper: allowed.wrapper }));
        await act(async () => { await Promise.resolve(); });
        expect(vi.mocked(service.list)).not.toHaveBeenCalled();
        expect(vi.mocked(service.options)).not.toHaveBeenCalled();
        expect(vi.mocked(service.card)).not.toHaveBeenCalled();
        expect(vi.mocked(service.conditionDetail)).not.toHaveBeenCalled();
        hooks.forEach((hook) => expect(hook.result.current.isError).toBe(false));
    });

    it("keeps the cache of one account apart from another", async () => {
        const first = setup();
        vi.mocked(service.list).mockResolvedValue(ResponseItemStockOutletListSchema.parse(listBody));
        renderHook(() => useOutletItemStockList(listQuery), { wrapper: first.wrapper });
        await waitFor(() => expect(first.client.getQueryCache().findAll({ queryKey: [OUTLET_ITEM_STOCK_QUERY_ROOT, "u1", "list"] })).toHaveLength(1));
    });
});

describe("outlet item stock writes", () => {
    const adjustPayload = { item_id: ITEM_ID, outlet_slug: "otl-tp", qty: 2, reason: "Hitung ulang" };
    const conditionPayload = { item_id: ITEM_ID, outlet_slug: "otl-tp", occurred_on: "2026-12-01", qty: 1, reason: "Retur pelanggan" };

    it("adjust sends one key per open, reuses it for an uncertain retry, and refreshes only the outlet root", async () => {
        const { client, wrapper } = setup();
        const invalidate = vi.spyOn(client, "invalidateQueries");
        vi.mocked(service.adjust).mockRejectedValueOnce(unknownOutcome()).mockResolvedValue(adjustAnswer);
        const first = renderHook(() => useFormOutletAdjust(), { wrapper });
        await act(async () => { await expect(first.result.current.submit(adjustPayload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
        await act(async () => { await first.result.current.resend(); });
        const firstKey = requestKey(vi.mocked(service.adjust).mock.calls[0][0]);
        expect(requestKey(vi.mocked(service.adjust).mock.calls[1][0])).toBe(firstKey);
        expect(firstKey).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
        expect(invalidate).toHaveBeenCalledWith({ queryKey: [OUTLET_ITEM_STOCK_QUERY_ROOT], type: "all" });
        expect(invalidate).not.toHaveBeenCalledWith({ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" });
        first.unmount();
        const second = renderHook(() => useFormOutletAdjust(), { wrapper });
        await act(async () => { await second.result.current.submit(adjustPayload); });
        expect(requestKey(vi.mocked(service.adjust).mock.calls[2][0])).not.toBe(firstKey);
    });

    it("the condition move and its reversal refresh the outlet root", async () => {
        const { client, wrapper } = setup();
        const invalidate = vi.spyOn(client, "invalidateQueries");
        vi.mocked(service.createCondition).mockResolvedValue(conditionAnswer);
        vi.mocked(service.reverseCondition).mockResolvedValue(conditionAnswer);
        const create = renderHook(() => useActionOutletCondition(), { wrapper });
        await act(async () => { await create.result.current.submit(conditionPayload); });
        expect(invalidate).toHaveBeenCalledWith({ queryKey: [OUTLET_ITEM_STOCK_QUERY_ROOT], type: "all" });
        invalidate.mockClear();
        const reverse = renderHook(() => useActionReverseOutletCondition("irj-1"), { wrapper });
        await act(async () => { await reverse.result.current.submit({ expected_version: 1, reason: "Salah input" }); });
        expect(invalidate).toHaveBeenCalledWith({ queryKey: [OUTLET_ITEM_STOCK_QUERY_ROOT], type: "all" });
        expect(vi.mocked(service.reverseCondition).mock.calls[0][0]).toBe("irj-1");
    });

    it("a confirmed refusal does not invalidate", async () => {
        const { client, wrapper } = setup();
        const invalidate = vi.spyOn(client, "invalidateQueries");
        vi.mocked(service.adjust).mockRejectedValueOnce(new ApiClientError(400, "Stok tidak cukup", { code: "STOCK_INSUFFICIENT", message: "Stok tidak cukup" }));
        const { result } = renderHook(() => useFormOutletAdjust(), { wrapper });
        await act(async () => { await expect(result.current.submit(adjustPayload)).rejects.toBeInstanceOf(ApiClientError); });
        expect(invalidate).not.toHaveBeenCalled();
    });
});

describe("outlet item stock report (BR36)", () => {
    it("exports csv and prints with the list filters, through the outlet service", async () => {
        const { wrapper } = setup();
        vi.mocked(service.reportCsv).mockResolvedValue(new Blob(["x"]));
        vi.mocked(service.report).mockResolvedValue(tableReport as never);
        vi.mocked(printTableReportInHost).mockImplementation(async (fetch) => { await fetch(); });
        const { result } = renderHook(() => useActionOutletReport(), { wrapper });
        await act(async () => { await result.current.exportCsv({ outlet: "otl-tp" }); });
        await act(async () => { await result.current.printPdf({ outlet: "otl-tp" }); });
        expect(vi.mocked(service.reportCsv).mock.calls).toEqual([[{ outlet: "otl-tp" }]]);
        expect(vi.mocked(downloadTableReportCsv).mock.calls[0][1]).toBe("stok-item-outlet.csv");
        expect(vi.mocked(service.report).mock.calls).toEqual([[{ outlet: "otl-tp" }]]);
    });
});

const adjustPayload = { item_id: ITEM_ID, outlet_slug: "otl-tp", qty: 2, reason: "Hitung ulang" };
const conditionPayload = { item_id: ITEM_ID, outlet_slug: "otl-tp", occurred_on: "2026-12-01", qty: 1, reason: "Retur pelanggan" };
const OUTLET_WRITE_CODES = ["STOCK_LOCATION_NOT_FOUND", "STOCK_LOCATION_INVALID", "STOCK_ITEM_NOT_FOUND", "STOCK_PERIOD_INVALID", "STOCK_QTY_INVALID", "STOCK_QTY_OUT_OF_RANGE", "STOCK_INSUFFICIENT", "STOCK_POSTING_CONFLICT"] as const;
describeOutcomePaths({
    label: "outlet adjust", useHook: () => useFormOutletAdjust(), payload: () => adjustPayload, keyOf: (call) => requestKey(call[0]),
    codes: OUTLET_WRITE_CODES, frozen: false, scoped: false,
    service: { lose: () => vi.mocked(service.adjust).mockRejectedValueOnce(unknownOutcome()), succeed: () => vi.mocked(service.adjust).mockResolvedValueOnce(adjustAnswer), fail: (error) => vi.mocked(service.adjust).mockRejectedValueOnce(error), calls: () => vi.mocked(service.adjust).mock.calls },
});
describeOutcomePaths({
    label: "outlet condition move", useHook: () => useActionOutletCondition(), payload: () => conditionPayload, keyOf: (call) => requestKey(call[0]),
    codes: [...OUTLET_WRITE_CODES, "STOCK_DATE_INVALID", "STOCK_CONDITION_INVALID"], frozen: false, scoped: false,
    service: { lose: () => vi.mocked(service.createCondition).mockRejectedValueOnce(unknownOutcome()), succeed: () => vi.mocked(service.createCondition).mockResolvedValueOnce(conditionAnswer), fail: (error) => vi.mocked(service.createCondition).mockRejectedValueOnce(error), calls: () => vi.mocked(service.createCondition).mock.calls },
});
describeOutcomePaths({
    label: "outlet condition reverse", useHook: (slug) => useActionReverseOutletCondition(slug), payload: () => ({ expected_version: 1, reason: "Salah input" }), keyOf: (call) => requestKey(call[1]),
    codes: [...STOCK_REVERSE_CODES], frozen: false, scoped: true,
    service: { lose: () => vi.mocked(service.reverseCondition).mockRejectedValueOnce(unknownOutcome()), succeed: () => vi.mocked(service.reverseCondition).mockResolvedValueOnce(conditionAnswer), fail: (error) => vi.mocked(service.reverseCondition).mockRejectedValueOnce(error), calls: () => vi.mocked(service.reverseCondition).mock.calls },
});

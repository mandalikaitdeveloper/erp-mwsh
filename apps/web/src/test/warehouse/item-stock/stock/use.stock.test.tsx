/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";

vi.mock("@/features/warehouse/item-stock/stock/stock.service", () => ({
    list: vi.fn(),
    summary: vi.fn(),
    locations: vi.fn(),
    adjust: vi.fn(),
    reportCsv: vi.fn(),
    report: vi.fn(),
    summaryReportCsv: vi.fn(),
    summaryReport: vi.fn(),
}));

vi.mock("@/lib/utils/print-host", () => ({ printTableReportInHost: vi.fn() }));
vi.mock("@/lib/utils/table-report", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    downloadTableReportCsv: vi.fn(),
}));

import * as service from "@/features/warehouse/item-stock/stock/stock.service";
import { ITEM_STOCK_QUERY_ROOT } from "@/features/warehouse/item-stock/stock/stock.queries";
import {
    useActionItemStockReport,
    useActionItemStockSummaryReport,
    useFormItemStockAdjust,
    useItemStockList,
    useItemStockTableState,
} from "@/features/warehouse/item-stock/stock/use.stock";
import { REPORT_RATE_LIMIT_MESSAGE } from "@/features/warehouse/item-stock/stock/stock-report";
import { toItemStockAdjustRequest, type ItemStockAdjustFormValues } from "@/features/warehouse/item-stock/stock/stock.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { ApiClientError } from "@/lib/api";
import { downloadTableReportCsv } from "@/lib/utils/table-report";
import { printTableReportInHost } from "@/lib/utils/print-host";
import { errorAtom } from "@/shared/store";

const clients: QueryClient[] = [];
const user = (id: string, permissions: string[]) => ({
    id,
    email: "reader@test.local",
    role: "staff",
    status: "ACTIVE" as const,
    permissions,
    is_system: false,
    profile: { first_name: "Reader", last_name: null, photo: null },
});
function setup() {
    const store = createStore();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    clients.push(client);
    const Wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}>
            <QueryClientProvider client={client}>{children}</QueryClientProvider>
        </Provider>
    );
    return { store, client, Wrapper };
}
afterEach(() => {
    cleanup();
    clients.splice(0).forEach((c) => c.clear());
    vi.resetAllMocks();
});

const query = { page: 1, take: 25, sortBy: "sku" as const, sortOrder: "asc" as const };
const FG_READ = "warehouse:item-stock:fg:read";
const RM_READ = "warehouse:item-stock:rm:read";
const ITEM_ID = "00000000-0000-4000-8000-000000000001";
const formValues: ItemStockAdjustFormValues = {
    item_id: ITEM_ID,
    location_slug: "gfg-sby",
    period_month: "2026-11",
    mode: "IN",
    qty: "3",
    reason: "Hitung ulang",
};
const adjustAnswer = (replayed: boolean) => ({
    movement: {
        id: 7,
        item_id: ITEM_ID,
        location_slug: "gfg-sby",
        period_month: "2026-11",
        movement_type: "IN" as const,
        qty: 3,
        qty_before: 10,
        qty_after: 13,
    },
    replayed,
});

describe("item stock list READ", () => {
    it("does not fetch the FG list without warehouse:item-stock:fg:read", async () => {
        const { store, Wrapper } = setup();
        store.set(currentUserAtom, user("u1", [RM_READ]));
        const hook = renderHook(() => useItemStockList("fg", query), { wrapper: Wrapper });
        await act(async () => {
            await hook.result.current.refetch();
        });
        expect(service.list).not.toHaveBeenCalled();
    });

    it("fetches the FG list with the FG read key and the query", async () => {
        const { store, Wrapper } = setup();
        vi.mocked(service.list).mockResolvedValue({ items: [], total: 0, page: 1, take: 25, locations: [], period_month: "2026-11" });
        store.set(currentUserAtom, user("u1", [FG_READ]));
        renderHook(() => useItemStockList("fg", query), { wrapper: Wrapper });
        await waitFor(() => expect(service.list).toHaveBeenCalledTimes(1));
        expect(service.list).toHaveBeenCalledWith("fg", query);
    });
});

// The key policy (one key per payload, FS10) is tested with the Adjust panel: stock-adjust-panel.test.tsx.
describe("item stock adjust WRITE", () => {
    it("sends the body it gets, treats a replay answer (200, replayed true) as a success, and invalidates the item stock keys", async () => {
        const { store, client, Wrapper } = setup();
        store.set(currentUserAtom, user("u1", [FG_READ]));
        const spy = vi.spyOn(client, "invalidateQueries");
        vi.mocked(service.adjust).mockResolvedValue(adjustAnswer(true));
        const hook = renderHook(() => useFormItemStockAdjust("fg"), { wrapper: Wrapper });
        const body = toItemStockAdjustRequest(formValues, "00000000-0000-4000-8000-0000000000aa");
        let answer: Awaited<ReturnType<typeof hook.result.current.mutateAsync>> | undefined;
        await act(async () => {
            answer = await hook.result.current.mutateAsync(body);
        });
        expect(vi.mocked(service.adjust).mock.calls).toEqual([["fg", body]]);
        expect(answer?.replayed).toBe(true);
        expect(spy).toHaveBeenCalledWith({ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" });
    });
});

describe("item stock report actions (B1)", () => {
    const daftarBody = { query: { period_month: "2026-11", sortBy: "sku" as const, sortOrder: "asc" as const }, columns: ["sku"] };
    const ringkasanBody = { query: { period_month: "2026-10", period_month_to: "2026-11", sortBy: "sku" as const, sortOrder: "asc" as const }, columns: ["sku"] };
    const tableReport = { title: "Stok FG Item", columns: [{ key: "sku", label: "SKU" }], rows: [], total: 0 };

    it("sends the Daftar CSV body to the service and downloads it as stok-item-<type>.csv", async () => {
        const { Wrapper } = setup();
        const blob = new Blob(["SKU\r\n"], { type: "text/csv" });
        vi.mocked(service.reportCsv).mockResolvedValueOnce(blob);
        const hook = renderHook(() => useActionItemStockReport("fg"), { wrapper: Wrapper });
        await act(async () => {
            await hook.result.current.exportCsv(daftarBody);
        });
        expect(vi.mocked(service.reportCsv).mock.calls).toEqual([["fg", daftarBody]]);
        expect(vi.mocked(downloadTableReportCsv).mock.calls).toEqual([[blob, "stok-item-fg.csv"]]);
    });

    it("names the Ringkasan CSV ringkasan-stok-item-<type>.csv and sends its body to the summary service", async () => {
        const { Wrapper } = setup();
        const blob = new Blob(["SKU\r\n"], { type: "text/csv" });
        vi.mocked(service.summaryReportCsv).mockResolvedValueOnce(blob);
        const hook = renderHook(() => useActionItemStockSummaryReport("rm"), { wrapper: Wrapper });
        await act(async () => {
            await hook.result.current.exportCsv(ringkasanBody);
        });
        expect(vi.mocked(service.summaryReportCsv).mock.calls).toEqual([["rm", ringkasanBody]]);
        expect(vi.mocked(downloadTableReportCsv).mock.calls).toEqual([[blob, "ringkasan-stok-item-rm.csv"]]);
    });

    it("maps a 429 of the Ringkasan CSV to the report rate-limit text, not the server text", async () => {
        const { store, Wrapper } = setup();
        vi.mocked(service.summaryReportCsv).mockRejectedValueOnce(new ApiClientError(429, "Too many requests"));
        const hook = renderHook(() => useActionItemStockSummaryReport("fg"), { wrapper: Wrapper });
        await act(async () => {
            await hook.result.current.exportCsv(ringkasanBody);
        });
        expect(store.get(errorAtom).message).toBe(REPORT_RATE_LIMIT_MESSAGE);
    });

    it("prints the Daftar report through the host print path, which asks the service for the body", async () => {
        const { Wrapper } = setup();
        vi.mocked(service.report).mockResolvedValueOnce(tableReport);
        const hook = renderHook(() => useActionItemStockReport("fg"), { wrapper: Wrapper });
        await act(async () => {
            await hook.result.current.printPdf(daftarBody);
        });
        expect(vi.mocked(printTableReportInHost)).toHaveBeenCalledTimes(1);
        const [request] = vi.mocked(printTableReportInHost).mock.calls[0] ?? [];
        await act(async () => {
            await request?.();
        });
        expect(vi.mocked(service.report).mock.calls).toEqual([["fg", daftarBody]]);
    });
});

describe("item stock table state", () => {
    it("a filter patch resets the page to 1 and keeps the other fields", () => {
        const { Wrapper } = setup();
        const navigate = vi.fn();
        const hook = renderHook(() => useItemStockTableState({ ...query, page: 3, search: "abc" }, navigate), { wrapper: Wrapper });
        act(() => hook.result.current.patch({ stock_condition: "REJECT" }));
        expect(navigate).toHaveBeenCalledWith({ ...query, page: 1, search: "abc", stock_condition: "REJECT" });
    });
});

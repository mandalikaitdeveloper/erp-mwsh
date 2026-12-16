/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";

vi.mock("@/features/warehouse/stock/stock/stock.service", () => ({
    list: vi.fn(),
    summary: vi.fn(),
    locations: vi.fn(),
    adjust: vi.fn(),
    reportCsv: vi.fn(),
    report: vi.fn(),
    summaryReportCsv: vi.fn(),
    summaryReport: vi.fn(),
}));

vi.mock("@/features/warehouse/stock/card/card.service", () => ({
    card: vi.fn(),
}));

vi.mock("@/lib/utils/print-host", () => ({ printTableReportInHost: vi.fn() }));
vi.mock("@/lib/utils/table-report", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    downloadTableReportCsv: vi.fn(),
}));

import * as service from "@/features/warehouse/stock/stock/stock.service";
import * as cardService from "@/features/warehouse/stock/card/card.service";
import { itemStockCardQueries } from "@/features/warehouse/stock/card/card.queries";
import { itemStockQueries } from "@/features/warehouse/stock/stock/stock.queries";
import { ResponseItemStockCardSchema, type RequestItemStockSummaryReportDTO } from "@erp/shared/warehouse/stock/stock/stock.schema";
import {
    useActionItemStockReport,
    useActionItemStockSummaryReport,
    useFormItemStockAdjust,
    useItemStockList,
    useItemStockLocations,
    useItemStockTableState,
    type ItemStockAdjustTarget,
} from "@/features/warehouse/stock/stock/use.stock";
import { REPORT_RATE_LIMIT_MESSAGE } from "@/features/warehouse/stock/stock/stock-report";
import {
    toItemStockAdjustCommand,
    type ItemStockAdjustCommand,
    type ItemStockAdjustFormValues,
} from "@/features/warehouse/stock/stock/stock.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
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
    mode: "IN",
    qty: "3",
    reason: "Hitung ulang",
};
const adjustAnswer = (replayed: boolean) => ({
    movement: {
        id: 7,
        item_id: ITEM_ID,
        location_slug: "gfg-sby",
        created_at: new Date("2026-12-01T03:15:00.000Z"),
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
        vi.mocked(service.list).mockResolvedValue({ items: [], total: 0, page: 1, take: 25, locations: [] });
        store.set(currentUserAtom, user("u1", [FG_READ]));
        renderHook(() => useItemStockList("fg", query), { wrapper: Wrapper });
        await waitFor(() => expect(service.list).toHaveBeenCalledTimes(1));
        expect(service.list).toHaveBeenCalledWith("fg", query);
    });
});

// S4-2c (plan N3): the disposal form asks for purpose=disposal; the default lookup sends no purpose.
describe("item stock locations READ", () => {
    it("calls the service with the type only by default, and with purpose=disposal for the disposal form", async () => {
        const { store, Wrapper } = setup();
        vi.mocked(service.locations).mockResolvedValue({ locations: [] });
        store.set(currentUserAtom, user("u1", [RM_READ]));
        renderHook(() => useItemStockLocations("rm"), { wrapper: Wrapper });
        renderHook(() => useItemStockLocations("rm", "disposal"), { wrapper: Wrapper });
        await waitFor(() => expect(service.locations).toHaveBeenCalledTimes(2));
        expect(vi.mocked(service.locations).mock.calls).toEqual([["rm"], ["rm", "disposal"]]);
    });

    it("stays idle without the read key of the type", async () => {
        const { store, Wrapper } = setup();
        store.set(currentUserAtom, user("u1", [FG_READ]));
        const hook = renderHook(() => useItemStockLocations("rm", "disposal"), { wrapper: Wrapper });
        await act(async () => {
            await hook.result.current.refetch();
        });
        expect(service.locations).not.toHaveBeenCalled();
    });
});

// The adjust write runs on the shared outcome layer (ADR 0015, FQ08). The list screen owns the attempt slot; these tests
// own one the same way. The service mock sees the body, the key, and the identity guard of each send.
const ROW_KEY = `fg:${ITEM_ID}`;
const command: ItemStockAdjustCommand = toItemStockAdjustCommand(formValues);
const emptyList = { items: [], total: 0, page: 1, take: 25, locations: [] };
const lostAnswer = () => new ApiOutcomeUnknownError("network", new TypeError("fetch failed"));

const LIST_KEY = itemStockQueries.list("u1", "fg", query).queryKey;

function setupAdjust(onRefreshResult?: (fresh: boolean) => void) {
    const { store, client, Wrapper } = setup();
    store.set(currentUserAtom, user("u1", [FG_READ]));
    vi.mocked(service.list).mockResolvedValue(emptyList);
    const hook = renderHook(() => {
        const slot = useCommandAttemptSlot<ItemStockAdjustCommand, string | null, ItemStockAdjustTarget>();
        const outcome = useFormItemStockAdjust("fg", { slot, rowKey: ROW_KEY, sku: "GOR-30", onRefreshResult });
        // The Daftar read of the type is mounted, as on the list screen: the refresh after a commit refetches it.
        useQuery(itemStockQueries.list("u1", "fg", query));
        return { slot, outcome };
    }, { wrapper: Wrapper });
    return { store, client, hook };
}
type AdjustHook = ReturnType<typeof setupAdjust>["hook"];

/** One send of the outcome layer. It returns the error that the send raised, or null: the slot keeps a refusal too. */
async function sendOf(hook: AdjustHook, action: "submit" | "resend"): Promise<unknown> {
    let error: unknown = null;
    await act(async () => {
        const { outcome } = hook.result.current;
        await (action === "submit" ? outcome.submit(command) : outcome.resend()).catch((caught: unknown) => { error = caught; });
    });
    return error;
}

describe("item stock adjust WRITE: the outcome layer (FS12, FQ08)", () => {
    it("a confirmed rejection is a failure, never an uncertain state", async () => {
        vi.mocked(service.adjust).mockRejectedValueOnce(new ApiClientError(400, "Saldo kurang", { code: "STOCK_INSUFFICIENT" }));
        const { hook } = setupAdjust();
        expect(await sendOf(hook, "submit")).toBeInstanceOf(ApiClientError);
        expect(hook.result.current.outcome.status).toBe("failure");
        expect(hook.result.current.outcome.canResend).toBe(false);
    });

    it("a lost answer stays uncertain; the resend sends the same key and body, gets the replay, and clears the slot", async () => {
        vi.mocked(service.adjust).mockRejectedValueOnce(lostAnswer()).mockResolvedValueOnce(adjustAnswer(true));
        const { hook } = setupAdjust();
        await sendOf(hook, "submit");
        expect(hook.result.current.outcome.status).toBe("uncertain");
        expect(hook.result.current.outcome.canResend).toBe(true);

        expect(await sendOf(hook, "resend")).toBeNull();
        const calls = vi.mocked(service.adjust).mock.calls;
        expect(calls).toHaveLength(2);
        expect(calls[1]).toEqual(["fg", calls[0][1], expect.any(Function)]);
        expect(calls[1][1]).toMatchObject({ item_id: ITEM_ID, qty: 3, idempotency_key: expect.stringMatching(/^[0-9a-f-]{36}$/) });
        expect(hook.result.current.outcome.status).toBe("success");
        expect(hook.result.current.slot.attempt).toBeNull();
    });

    it.each([
        ["429 RATE_LIMITED", new ApiClientError(429, "Terlalu banyak permintaan", { code: "RATE_LIMITED" })],
        ["generic 422 VALIDATION_ERROR", new ApiClientError(422, "Data tidak valid", { code: "VALIDATION_ERROR" })],
        ["409 IDEMPOTENCY_CONFLICT", new ApiClientError(409, "Kunci idempotensi sudah dipakai", { code: "IDEMPOTENCY_CONFLICT" })],
        ["401 without a session", new ApiClientError(401, "Sesi habis", { code: "UNAUTHORIZED" })],
    ])("a resend refused before the replay check (%s) keeps the uncertain state and the key", async (_name, refused) => {
        vi.mocked(service.adjust).mockRejectedValueOnce(lostAnswer()).mockRejectedValueOnce(refused);
        const { hook } = setupAdjust();
        await sendOf(hook, "submit");
        const key = vi.mocked(service.adjust).mock.calls[0][1].idempotency_key;

        await sendOf(hook, "resend");
        expect(hook.result.current.outcome.status).toBe("uncertain");
        expect(hook.result.current.outcome.canResend).toBe(refused.status === 401 ? false : true);
        expect(hook.result.current.slot.attempt?.key).toBe(key);
    });

    it("a resend refused by a code the service raises after the replay check is a confirmed failure", async () => {
        vi.mocked(service.adjust)
            .mockRejectedValueOnce(lostAnswer())
            .mockRejectedValueOnce(new ApiClientError(400, "Saldo kurang", { code: "STOCK_INSUFFICIENT" }));
        const { hook } = setupAdjust();
        await sendOf(hook, "submit");
        await sendOf(hook, "resend");
        expect(hook.result.current.outcome.postReplayRejection?.error).toBeInstanceOf(ApiClientError);
        expect(hook.result.current.outcome.canResend).toBe(false);
    });

    it("an identity change before the resend sends no request", async () => {
        vi.mocked(service.adjust).mockRejectedValueOnce(lostAnswer());
        const { store, hook } = setupAdjust();
        await sendOf(hook, "submit");
        act(() => { store.set(currentUserAtom, user("u2", [FG_READ])); });
        expect(hook.result.current.outcome.canResend).toBe(false);

        await sendOf(hook, "resend");
        expect(vi.mocked(service.adjust)).toHaveBeenCalledTimes(1);
        expect(hook.result.current.slot.attempt).toBeNull();
    });

    it("an offline resend that meets another identity when the network returns sends no request", async () => {
        vi.mocked(service.adjust).mockRejectedValueOnce(lostAnswer());
        const { store, hook } = setupAdjust();
        await sendOf(hook, "submit");
        onlineManager.setOnline(false);
        try {
            await act(async () => { void hook.result.current.outcome.resend().catch(() => undefined); });
            act(() => { store.set(currentUserAtom, user("u2", [FG_READ])); });
            act(() => { onlineManager.setOnline(true); });
            await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
        } finally {
            onlineManager.setOnline(true);
        }
        expect(vi.mocked(service.adjust)).toHaveBeenCalledTimes(1);
    });

    it("a saved adjust refreshes the cached item stock reads after the commit, and reports the refresh as fresh", async () => {
        const onRefreshResult = vi.fn();
        const { client, hook } = setupAdjust(onRefreshResult);
        await waitFor(() => expect(client.getQueryData(LIST_KEY)).toEqual(emptyList));
        vi.mocked(service.adjust).mockResolvedValue(adjustAnswer(false));

        expect(await sendOf(hook, "submit")).toBeNull();
        await waitFor(() => expect(onRefreshResult).toHaveBeenCalledWith(true));
        expect(vi.mocked(service.list)).toHaveBeenCalledTimes(2);
        expect(hook.result.current.outcome.status).toBe("success");
    });

    it("a saved adjust also refreshes the mounted Kartu Stok read of the item, so the new movement shows (BR16)", async () => {
        const cardQuery = { stock_condition: "GOOD" as const, period_month: "2026-12", period_month_to: "2026-12", page: 1, take: 25 };
        const cardAnswer = ResponseItemStockCardSchema.parse({
            item: { id: ITEM_ID, sku: "GOR-30", name: "Gor" },
            locations: [{ slug: "gfg-sby", name: "Gudang FG Surabaya" }],
            location: { slug: "gfg-sby", name: "Gudang FG Surabaya" },
            stock_condition: "GOOD",
            period_month: "2026-12",
            period_month_to: "2026-12",
            summary: { opening_qty: 10, in_qty: 0, out_qty: 0, closing_qty: 10 },
            items: [],
            total: 0,
            page: 1,
            take: 25,
        });
        vi.mocked(cardService.card).mockResolvedValue(cardAnswer);
        const { store, client, Wrapper } = setup();
        store.set(currentUserAtom, user("u1", [FG_READ]));
        vi.mocked(service.list).mockResolvedValue(emptyList);
        const hook = renderHook(() => {
            const slot = useCommandAttemptSlot<ItemStockAdjustCommand, string | null, ItemStockAdjustTarget>();
            const outcome = useFormItemStockAdjust("fg", { slot, rowKey: ROW_KEY, sku: "GOR-30" });
            useQuery(itemStockCardQueries.card("u1", "fg", ITEM_ID, cardQuery));
            return { slot, outcome };
        }, { wrapper: Wrapper });
        await waitFor(() => expect(client.getQueryData(itemStockCardQueries.card("u1", "fg", ITEM_ID, cardQuery).queryKey)).toEqual(cardAnswer));
        vi.mocked(service.adjust).mockResolvedValue(adjustAnswer(false));

        expect(await sendOf(hook, "submit")).toBeNull();
        await waitFor(() => expect(vi.mocked(cardService.card)).toHaveBeenCalledTimes(2));
        expect(vi.mocked(cardService.card).mock.calls).toEqual([["fg", ITEM_ID, cardQuery], ["fg", ITEM_ID, cardQuery]]);
    });

    it("a refresh that fails after a saved adjust keeps the success and reports a stale read, not an error", async () => {
        const onRefreshResult = vi.fn();
        const { client, hook } = setupAdjust(onRefreshResult);
        await waitFor(() => expect(client.getQueryData(LIST_KEY)).toEqual(emptyList));
        // The refetch after the commit fails: the mounted read is the one that refreshes.
        vi.mocked(service.list).mockRejectedValue(new ApiClientError(500, "Gagal", null));
        vi.mocked(service.adjust).mockResolvedValue(adjustAnswer(false));

        expect(await sendOf(hook, "submit")).toBeNull();
        await waitFor(() => expect(onRefreshResult).toHaveBeenCalledWith(false));
        expect(hook.result.current.outcome.status).toBe("refresh-failed");
        expect(hook.result.current.outcome.error).toBeNull();
        expect(hook.result.current.slot.attempt).toBeNull();
    });
});

describe("item stock report actions (B1)", () => {
    const daftarBody = { query: { sortBy: "sku" as const, sortOrder: "asc" as const }, columns: ["sku"] };
    const ringkasanBody: RequestItemStockSummaryReportDTO = {
        query: { period_month: "2026-10", period_month_to: "2026-11", sortBy: "sku", sortOrder: "asc" },
        columns: ["sku"],
    };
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

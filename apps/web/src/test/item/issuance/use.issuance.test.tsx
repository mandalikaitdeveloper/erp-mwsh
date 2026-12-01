/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ResponseIssuanceChannelSchema } from "@erp/shared/inventory/issuance/channel/channel.schema";
import { ApiClientError } from "@/lib/api";
import * as authService from "@/features/auth/auth.service";
import { applyMeAnswerAtom, clearSessionAtom, rmIssuanceEnabledAtom, setSessionAtom, startMeRequestAtom } from "@/features/auth/auth.store";
import { errorAtom, notificationAtom } from "@/shared/store";
import { makeIssuanceUser, seedRmIssuance } from "../../inventory/issuance/rm/rm-issuance-flag";
import {
    useActionItemIssuance,
    useActionItemIssuanceReport,
    useActionItemIssuanceRekapReport,
    useFormItemIssuance,
    useItemIssuanceActiveChannels,
    useItemIssuanceAllChannels,
    useItemIssuanceEligibleItems,
    useItemIssuanceEntry,
    useItemIssuanceList,
    useItemIssuanceRekap,
} from "@/features/item/issuance/use.issuance";
import * as issuanceService from "@/features/item/issuance/issuance.service";
import { downloadTableReportCsv } from "@/lib/utils/table-report";

vi.mock("@/features/item/issuance/issuance.service", () => ({
    list: vi.fn(),
    rekap: vi.fn(),
    entry: vi.fn(),
    eligibleItems: vi.fn(),
    channels: vi.fn(),
    save: vi.fn(),
    lock: vi.fn(),
    reportCsv: vi.fn(),
    report: vi.fn(),
    rekapReportCsv: vi.fn(),
    rekapReport: vi.fn(),
}));
vi.mock("@/lib/utils/table-report", () => ({
    downloadTableReportCsv: vi.fn(),
    printTableReport: vi.fn(),
}));

const ITEM_ID = "3f2c9a1e-8b7d-4c6a-9e5f-1a2b3c4d5e6f";
const LIST = { page: 1, take: 25, sortBy: "total_qty", sortOrder: "desc" } as const;

afterEach(() => {
    cleanup();
    vi.resetAllMocks();
});

function setup<T>(useHook: () => T) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const store = createStore();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    return { ...renderHook(useHook, { wrapper }), store, invalidate };
}

describe("item issuance read hooks", () => {
    it("list calls the service once with the type and the params", async () => {
        vi.mocked(issuanceService.list).mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 });

        const { result } = setup(() => useItemIssuanceList("fg", LIST));

        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(vi.mocked(issuanceService.list).mock.calls).toEqual([["fg", LIST]]);
    });

    it("rekap, entry, and eligible items call the service with their own params", async () => {
        vi.mocked(issuanceService.rekap).mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, year: 2026, month: 10 });
        vi.mocked(issuanceService.entry).mockResolvedValueOnce({ item_id: ITEM_ID, sku: "A", name: "A", year: 2026, month: 10, channels: [] });
        vi.mocked(issuanceService.eligibleItems).mockResolvedValueOnce([]);

        const rekap = setup(() => useItemIssuanceRekap("rm", { ...LIST, year: 2026, month: 10 }));
        const entry = setup(() => useItemIssuanceEntry("rm", { item_id: ITEM_ID, year: 2026, month: 10 }));
        const items = setup(() => useItemIssuanceEligibleItems("rm", { search: "alk", take: 25 }));

        await waitFor(() => expect(rekap.result.current.isSuccess).toBe(true));
        await waitFor(() => expect(entry.result.current.isSuccess).toBe(true));
        await waitFor(() => expect(items.result.current.isSuccess).toBe(true));
        expect(vi.mocked(issuanceService.rekap).mock.calls).toEqual([["rm", { ...LIST, year: 2026, month: 10 }]]);
        expect(vi.mocked(issuanceService.entry).mock.calls).toEqual([["rm", { item_id: ITEM_ID, year: 2026, month: 10 }]]);
        expect(vi.mocked(issuanceService.eligibleItems).mock.calls).toEqual([["rm", { search: "alk", take: 25 }]]);
    });

    it("sends no request while rekap and entry have no params (skipToken)", () => {
        setup(() => useItemIssuanceRekap("fg", undefined));
        setup(() => useItemIssuanceEntry("fg", undefined));

        expect(vi.mocked(issuanceService.rekap).mock.calls).toEqual([]);
        expect(vi.mocked(issuanceService.entry).mock.calls).toEqual([]);
    });
});

describe("useFormItemIssuance", () => {
    const body = { item_id: ITEM_ID, year: 2026, month: 10, channels: [{ channel_code: "SHP", qty: 5 }] };
    const saved = { item_id: ITEM_ID, sku: "GOR-30", name: "GORGEOUS TUBEROSE 30ML", year: 2026, month: 10, channels: [], updated: 1 };

    it("save sends the body with the type, invalidates the root with type all, and shows a toast", async () => {
        vi.mocked(issuanceService.save).mockResolvedValueOnce(saved);
        const { result, invalidate, store } = setup(() => useFormItemIssuance("fg"));

        await act(async () => { await result.current.save.mutateAsync(body); });

        expect(vi.mocked(issuanceService.save).mock.calls).toEqual([["fg", body]]);
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["item.issuance"], type: "all" });
        expect(store.get(notificationAtom).message).toBe("Issuance GOR-30 Oktober 2026 disimpan");
    });

    it("save names the SKU and the period of the answer in the toast, for RM too", async () => {
        vi.mocked(issuanceService.save).mockResolvedValueOnce(saved);
        const { result, store } = setup(() => useFormItemIssuance("rm"));

        await act(async () => { await result.current.save.mutateAsync(body); });

        expect(store.get(notificationAtom).message).toBe("Issuance GOR-30 Oktober 2026 disimpan");
    });

    it("save keeps the ApiClientError and does not invalidate on failure", async () => {
        vi.mocked(issuanceService.save).mockRejectedValueOnce(new ApiClientError(409, "Terkunci", { code: "ISSUANCE_LOCKED" }));
        const { result, invalidate } = setup(() => useFormItemIssuance("fg"));

        await act(async () => { await expect(result.current.save.mutateAsync(body)).rejects.toBeInstanceOf(ApiClientError); });

        expect(invalidate).not.toHaveBeenCalled();
    });
});

describe("useActionItemIssuance", () => {
    const body = { item_id: ITEM_ID, year: 2026, month: 10, action: "lock" as const };

    it("lock calls the service with the type, invalidates the root, and names the affected count (ui.md toast)", async () => {
        vi.mocked(issuanceService.lock).mockResolvedValueOnce({ affected: 3 });
        const { result, invalidate, store } = setup(() => useActionItemIssuance("rm"));

        await act(async () => { await result.current.lock.mutateAsync(body); });

        expect(vi.mocked(issuanceService.lock).mock.calls).toEqual([["rm", body]]);
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["item.issuance"], type: "all" });
        expect(store.get(notificationAtom).message).toBe("3 data dikunci");
    });

    it("unlock names the opened rows, and a lock of no row says so (ui.md, Lock side panel)", async () => {
        vi.mocked(issuanceService.lock).mockResolvedValueOnce({ affected: 4 }).mockResolvedValueOnce({ affected: 0 });
        const { result, store } = setup(() => useActionItemIssuance("fg"));

        await act(async () => { await result.current.lock.mutateAsync({ ...body, action: "unlock" }); });
        expect(store.get(notificationAtom).message).toBe("4 data dibuka");

        await act(async () => { await result.current.lock.mutateAsync(body); });
        expect(store.get(notificationAtom).message).toBe("Tidak ada data issuance untuk pilihan ini.");
    });
});

describe("409 RM_ISSUANCE_DISABLED on save, lock, and unlock (BR3, AC7, N6)", () => {
    const saveBody = { item_id: ITEM_ID, year: 2026, month: 10, channels: [{ channel_code: "SHP", qty: 5 }] };
    const lockBody = { item_id: ITEM_ID, year: 2026, month: 10, action: "lock" as const };
    const disabled = () => new ApiClientError(409, "RM Issuance nonaktif karena FG Forecast aktif", { success: false, code: "RM_ISSUANCE_DISABLED" });

    // A signed-in user whose /api/auth/me answer carries the flag (BR5); /me answers false after the rejection.
    function signedIn<T>(useHook: () => T) {
        const harness = setup(useHook);
        seedRmIssuance(harness.store, true);
        const me = vi.spyOn(authService, "me").mockResolvedValue({ account: makeIssuanceUser(false) } as never);
        return { ...harness, me };
    }

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("RM save: shows the toast, sets the flag false, and refetches /api/auth/me", async () => {
        vi.mocked(issuanceService.save).mockRejectedValueOnce(disabled());
        const { result, store, me, invalidate } = signedIn(() => useFormItemIssuance("rm"));
        expect(store.get(rmIssuanceEnabledAtom)).toBe(true);

        await act(async () => { await expect(result.current.save.mutateAsync(saveBody)).rejects.toBeInstanceOf(ApiClientError); });

        expect(store.get(rmIssuanceEnabledAtom)).toBe(false);
        expect(store.get(errorAtom).message).toBe("RM Issuance nonaktif karena FG Forecast aktif");
        await waitFor(() => expect(me).toHaveBeenCalledTimes(1));
        expect(me).toHaveBeenCalledWith("TOKEN-OF-issuance-user");
        expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ["item.issuance"], type: "all" });
    });

    it("RM lock and unlock: the same reaction for both actions", async () => {
        for (const action of ["lock", "unlock"] as const) {
            vi.mocked(issuanceService.lock).mockRejectedValueOnce(disabled());
            const { result, store, me } = signedIn(() => useActionItemIssuance("rm"));

            await act(async () => { await expect(result.current.lock.mutateAsync({ ...lockBody, action })).rejects.toBeInstanceOf(ApiClientError); });

            expect(store.get(rmIssuanceEnabledAtom)).toBe(false);
            expect(store.get(errorAtom).message).toBe("RM Issuance nonaktif karena FG Forecast aktif");
            await waitFor(() => expect(me).toHaveBeenCalledTimes(1));
            me.mockClear(); // the spy is shared by the next round
        }
    });

    it("a failed /api/auth/me refetch keeps the flag false", async () => {
        vi.mocked(issuanceService.save).mockRejectedValueOnce(disabled());
        const { result, store, me } = signedIn(() => useFormItemIssuance("rm"));
        me.mockRejectedValue(new ApiClientError(500, "boom"));

        await act(async () => { await expect(result.current.save.mutateAsync(saveBody)).rejects.toBeInstanceOf(ApiClientError); });

        await waitFor(() => expect(me).toHaveBeenCalledTimes(1));
        expect(store.get(rmIssuanceEnabledAtom)).toBe(false);
    });

    it("N6: a 409 of session A that arrives after session B is live leaves B's flag alone and sends no refetch", async () => {
        let rejectSave: (error: unknown) => void = () => undefined;
        vi.mocked(issuanceService.save).mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectSave = reject; }));
        const { result, store, me } = signedIn(() => useFormItemIssuance("rm"));

        let pending: Promise<unknown> = Promise.resolve();
        act(() => { pending = result.current.save.mutateAsync(saveBody).catch((error: unknown) => error); }); // session A starts the write
        await waitFor(() => expect(vi.mocked(issuanceService.save)).toHaveBeenCalledTimes(1));
        act(() => {
            store.set(clearSessionAtom);
            store.set(setSessionAtom, { user: makeIssuanceUser(true), tokens: { accessToken: "TOKEN-OF-b", refreshToken: "r", accessTokenExpiresIn: 60, refreshTokenExpiresIn: 600 } });
            store.set(applyMeAnswerAtom, { ticket: store.set(startMeRequestAtom), account: makeIssuanceUser(true), replaceUser: true });
        });
        expect(store.get(rmIssuanceEnabledAtom)).toBe(true);

        await act(async () => { rejectSave(disabled()); await pending; }); // the 409 of A arrives now

        expect(store.get(rmIssuanceEnabledAtom)).toBe(true);
        expect(store.get(errorAtom).message).toBe("");
        expect(me).not.toHaveBeenCalled();
    });

    it("FG save and lock with the same 409 code leave the flag alone: BR3 covers RM only", async () => {
        vi.mocked(issuanceService.save).mockRejectedValueOnce(disabled());
        vi.mocked(issuanceService.lock).mockRejectedValueOnce(disabled());
        const form = signedIn(() => useFormItemIssuance("fg"));
        const action = signedIn(() => useActionItemIssuance("fg"));

        await act(async () => { await expect(form.result.current.save.mutateAsync(saveBody)).rejects.toBeInstanceOf(ApiClientError); });
        await act(async () => { await expect(action.result.current.lock.mutateAsync(lockBody)).rejects.toBeInstanceOf(ApiClientError); });

        expect(form.store.get(rmIssuanceEnabledAtom)).toBe(true);
        expect(action.store.get(rmIssuanceEnabledAtom)).toBe(true);
        expect(form.store.get(errorAtom).message).toBe("");
        expect(form.me).not.toHaveBeenCalled();
    });

    it("another RM 409 (a locked row) and a 500 leave the flag alone and do not refetch", async () => {
        vi.mocked(issuanceService.save).mockRejectedValueOnce(new ApiClientError(409, "Terkunci", { code: "ISSUANCE_LOCKED" }));
        vi.mocked(issuanceService.lock).mockRejectedValueOnce(new ApiClientError(500, "Server gagal mengunci"));
        const form = signedIn(() => useFormItemIssuance("rm"));
        const action = signedIn(() => useActionItemIssuance("rm"));

        await act(async () => { await expect(form.result.current.save.mutateAsync(saveBody)).rejects.toBeInstanceOf(ApiClientError); });
        await act(async () => { await expect(action.result.current.lock.mutateAsync(lockBody)).rejects.toBeInstanceOf(ApiClientError); });

        expect(form.store.get(rmIssuanceEnabledAtom)).toBe(true);
        expect(action.store.get(rmIssuanceEnabledAtom)).toBe(true);
        expect(form.store.get(errorAtom).message).toBe("");
        expect(form.me).not.toHaveBeenCalled();
        expect(action.me).not.toHaveBeenCalled();
    });
});

describe("item issuance report hooks", () => {
    it("period CSV sends the body with the type and downloads the Indonesian file name", async () => {
        const blob = new Blob(["SKU"]);
        vi.mocked(issuanceService.reportCsv).mockResolvedValueOnce(blob);
        const { result } = setup(() => useActionItemIssuanceReport("fg"));
        const body = { scope: "ALL" as const, query: { start_year: 2026, start_month: 4, end_year: 2026, end_month: 10 } };

        await act(async () => { await result.current.exportCsv(body); });

        expect(vi.mocked(issuanceService.reportCsv).mock.calls).toEqual([["fg", body]]);
        expect(vi.mocked(downloadTableReportCsv).mock.calls).toEqual([[blob, "pengeluaran-item-fg.csv"]]);
    });

    it("rekap CSV uses the rekap service and its own file name", async () => {
        const blob = new Blob(["SKU"]);
        vi.mocked(issuanceService.rekapReportCsv).mockResolvedValueOnce(blob);
        const { result } = setup(() => useActionItemIssuanceRekapReport("rm"));
        const body = { scope: "ALL" as const, query: { year: 2026, month: 10 } };

        await act(async () => { await result.current.exportCsv(body); });

        expect(vi.mocked(issuanceService.rekapReportCsv).mock.calls).toEqual([["rm", body]]);
        expect(vi.mocked(downloadTableReportCsv).mock.calls).toEqual([[blob, "rekap-pengeluaran-item-rm.csv"]]);
    });
});

describe("item issuance channel lookup hooks", () => {
    // Built through the shared response schema, so the fake has the shape the server sends (L275).
    const channel = (id: number, code: string, name: string, is_active = true) =>
        ResponseIssuanceChannelSchema.parse({ id, code, name, is_active, created_at: "2026-11-01T00:00:00.000Z" });

    it("active channels load every page and map to select options", async () => {
        vi.mocked(issuanceService.channels)
            .mockResolvedValueOnce({ items: [channel(1, "SHOPEE", "Shopee")], total: 101, page: 1, take: 100, query: {} })
            .mockResolvedValueOnce({ items: [channel(2, "TOKOPEDIA", "Tokopedia")], total: 101, page: 2, take: 100, query: {} });

        const { result } = setup(() => useItemIssuanceActiveChannels());

        await waitFor(() => expect(result.current.options).toEqual([
            { value: "SHOPEE", label: "Shopee" }, { value: "TOKOPEDIA", label: "Tokopedia" },
        ]));
        expect(vi.mocked(issuanceService.channels).mock.calls).toEqual([
            [{ is_active: true, page: 1, take: 100 }],
            [{ is_active: true, page: 2, take: 100 }],
        ]);
    });

    it("all channels send no active filter and return the rows", async () => {
        vi.mocked(issuanceService.channels).mockResolvedValueOnce({
            items: [channel(1, "SHOPEE", "Shopee"), channel(3, "LAMA", "Lama", false)], total: 2, page: 1, take: 100, query: {},
        });

        const { result } = setup(() => useItemIssuanceAllChannels());

        await waitFor(() => expect(result.current.channels.map((entry) => entry.code)).toEqual(["SHOPEE", "LAMA"]));
        expect(vi.mocked(issuanceService.channels).mock.calls).toEqual([[{ page: 1, take: 100 }]]);
    });
});

/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import type { ResponseDiscontinueFgDTO } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { ApiClientError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";

vi.mock("@/features/forecast/discontinue/discontinue.service", () => ({
    listFg: vi.fn(),
    loss: vi.fn(),
    saveAnchor: vi.fn(),
    resetAnchor: vi.fn(),
    listMaterials: vi.fn(),
    saveWorkOrders: vi.fn(),
    exportMaterialReportCsv: vi.fn(),
}));

import * as discontinueService from "@/features/forecast/discontinue/discontinue.service";
import { DISCONTINUE_KEY } from "@/features/forecast/discontinue/discontinue.queries";
import {
    useActionDiscontinueAnchorReset,
    useDiscontinueFg,
    useDiscontinueLoss,
    useFormDiscontinueAnchor,
} from "@/features/forecast/discontinue/use.discontinue";

function makeWrapper() {
    const store = createStore();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    vi.spyOn(qc, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
    return { store, qc, wrapper };
}

const period = { month: 11, year: 2026 };
const FG_ITEM_ID = "0b5f6a7e-1c2d-4e3f-8a9b-0c1d2e3f4a5b";
const ANCHOR_ITEM_ID = "1c6a7b8f-2d3e-4f40-9b0c-1d2e3f4a5b6c";
const fgRow: ResponseDiscontinueFgDTO = {
    item_id: FG_ITEM_ID,
    sku: "FG-1",
    name: "Aurora",
    anchor: { item_id: ANCHOR_ITEM_ID, sku: "RM-1", name: "Alkohol", uom: "KG", quantity: 10, equivalent_fg: 5, valid: true },
    recipe_materials: [],
};

afterEach(() => vi.resetAllMocks());

describe("useDiscontinueFg", () => {
    it("calls the service with the params", async () => {
        const { wrapper } = makeWrapper();
        const params = { ...period, page: 1, take: 20, order: "asc" as const };
        vi.mocked(discontinueService.listFg).mockResolvedValueOnce({ items: [fgRow], total: 1, page: 1, take: 20, query: params });

        const { result } = renderHook(() => useDiscontinueFg(params), { wrapper });

        await waitFor(() => expect(result.current.data?.items).toHaveLength(1));
        expect(vi.mocked(discontinueService.listFg).mock.calls).toEqual([[params]]);
    });

    it("does not call the service without params (inactive tab)", async () => {
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useDiscontinueFg(null), { wrapper });

        expect(result.current.fetchStatus).toBe("idle");
        expect(discontinueService.listFg).not.toHaveBeenCalled();
    });
});

describe("useDiscontinueLoss", () => {
    it("reads the loss check of the chosen FG", async () => {
        const { wrapper } = makeWrapper();
        const response = { rows: [], remaining_value: 0, purchase_value: 0, missing_prices: 0, anchor_valid: true };
        vi.mocked(discontinueService.loss).mockResolvedValueOnce(response);

        const { result } = renderHook(() => useDiscontinueLoss(FG_ITEM_ID, period), { wrapper });

        await waitFor(() => expect(result.current.data).toEqual(response));
        expect(vi.mocked(discontinueService.loss).mock.calls).toEqual([[FG_ITEM_ID, period]]);
    });

    it("does not call the service while no FG is chosen", () => {
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useDiscontinueLoss(null, period), { wrapper });

        expect(result.current.fetchStatus).toBe("idle");
        expect(discontinueService.loss).not.toHaveBeenCalled();
    });
});

describe("useFormDiscontinueAnchor", () => {
    const body = { fg_item_id: FG_ITEM_ID, month: 11, year: 2026, anchor_item_id: ANCHOR_ITEM_ID, quantity: 10 };

    it("saves the anchor, shows the toast, and invalidates the whole feature root with type all", async () => {
        const { wrapper, qc, store } = makeWrapper();
        vi.mocked(discontinueService.saveAnchor).mockResolvedValueOnce(fgRow);

        const { result } = renderHook(() => useFormDiscontinueAnchor(), { wrapper });
        result.current.save.mutate(body);

        await waitFor(() => expect(result.current.save.isSuccess).toBe(true));
        expect(vi.mocked(discontinueService.saveAnchor).mock.calls).toEqual([[body]]);
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [DISCONTINUE_KEY], type: "all" });
        expect(store.get(notificationAtom).title).toBe("Anchor Discontinue");
    });

    it("keeps the error for the form to map and does not invalidate", async () => {
        const { wrapper, qc } = makeWrapper();
        const error = new ApiClientError(400, "RM bukan bagian resep", { details: [] });
        vi.mocked(discontinueService.saveAnchor).mockRejectedValueOnce(error);

        const { result } = renderHook(() => useFormDiscontinueAnchor(), { wrapper });
        await expect(result.current.save.mutateAsync(body)).rejects.toBe(error);

        expect(qc.invalidateQueries).not.toHaveBeenCalled();
    });
});

describe("useActionDiscontinueAnchorReset", () => {
    it("resets the anchor of one FG and period, then invalidates the feature root", async () => {
        const { wrapper, qc } = makeWrapper();
        vi.mocked(discontinueService.resetAnchor).mockResolvedValueOnce({ reset: true });

        const { result } = renderHook(() => useActionDiscontinueAnchorReset(), { wrapper });
        result.current.mutate({ fgItemId: FG_ITEM_ID, period });

        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(vi.mocked(discontinueService.resetAnchor).mock.calls).toEqual([[FG_ITEM_ID, period]]);
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [DISCONTINUE_KEY], type: "all" });
    });

    it("shows the server message in the error toast when the reset fails", async () => {
        const { wrapper, store } = makeWrapper();
        vi.mocked(discontinueService.resetAnchor).mockRejectedValueOnce(new ApiClientError(404, "Anchor tidak ditemukan"));

        const { result } = renderHook(() => useActionDiscontinueAnchorReset(), { wrapper });
        result.current.mutate({ fgItemId: FG_ITEM_ID, period });

        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(store.get(errorAtom).message).toBe("Anchor tidak ditemukan");
    });
});

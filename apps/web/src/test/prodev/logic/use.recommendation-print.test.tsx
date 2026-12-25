/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import type { ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { ResponseSignOffSchema } from "@erp/shared/forecast/sign-off/sign-off.schema";

// A real parse failure: its message lists the schema issues.
const zodFailure = (): unknown => { try { ResponseSignOffSchema.parse({ status: "OTHER" }); } catch (error) { return error; } return new Error("no failure"); };

const mocks = vi.hoisted(() => ({ recommendation: vi.fn(), getSignOff: vi.fn(), printInHost: vi.fn(), unit: vi.fn() }));
vi.mock("@/features/prodev/projection.service", () => ({ recommendation: mocks.recommendation }));
vi.mock("@/features/forecast/recommendation/recommendation.service", () => ({ unit: mocks.unit }));
vi.mock("@/features/prodev/sign-off/sign-off.service", () => ({ get: mocks.getSignOff, sign: vi.fn(), revoke: vi.fn() }));
vi.mock("@/lib/utils/print-host", () => ({
    printHtmlInHost: async (load: () => Promise<string>) => { mocks.printInHost(await load()); },
}));
import { useActionProdevRecommendationPrint } from "@/features/prodev/sign-off/use.sign-off";
import { WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";
import { approvedUnitRead, confirmedEmptyUnitRead, draftUnitRead, legacyUnitRead } from "@/test/forecast/recommendation/print-unit.fixtures";

const params = { page: 2, take: 20, search: "botol" };
const period = { month: 12, year: 2026 };
const view: ResponseSignOffDTO = {
    status: "VALID", fingerprint: "5".repeat(64), signer_name: "Nama P", signer_email: "p@x.id", signature_url: null,
    signed_at: new Date("2026-12-02T03:15:00.000Z"), approvers: [], ...WORKFLOW_FIELDS,
};
const page = { items: [{
    item_id: "33333333-3333-4333-8333-333333333333", sku: "RM-A", name: "Botol 100", item_type: "RM", uom: "pcs", monthly_need: [], need_quantity: 100, safety_quantity: 10,
    target_quantity: 110, correction: null, approved_quantity: 30, recommendation_quantity: 80, work_orders: [],
}], total: 1, page: 2, take: 20, query: params };

function setup() {
    const store = createStore();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}><JotaiProvider store={store}>{children}</JotaiProvider></QueryClientProvider>
    );
    return { store, ...renderHook(() => useActionProdevRecommendationPrint("12"), { wrapper }) };
}

const PRODEV_REF = { kind: "PRODEV", key: "12", month: 12, year: 2026 } as const;
beforeEach(() => { mocks.unit.mockResolvedValue(legacyUnitRead(PRODEV_REF)); });
afterEach(() => vi.resetAllMocks());

describe("useActionProdevRecommendationPrint", () => {
    it("loads the shown page and a fresh sign-off of the Projection, then prints both", async () => {
        mocks.recommendation.mockResolvedValue(page);
        mocks.getSignOff.mockResolvedValue(view);
        const { result } = setup();

        await act(async () => { await result.current.printPdf(params, period); });

        expect(mocks.recommendation.mock.calls).toEqual([["12", params]]);
        expect(mocks.getSignOff.mock.calls).toEqual([["12", period]]);
        const html = String(mocks.printInHost.mock.calls[0]?.[0]);
        expect(html).toContain("Botol 100");
        expect(html).toContain("Nama P");
    });

    it("reads the sign-off again on each print", async () => {
        mocks.recommendation.mockResolvedValue(page);
        mocks.getSignOff.mockResolvedValue(view);
        const { result } = setup();

        await act(async () => { await result.current.printPdf(params, period); });
        await act(async () => { await result.current.printPdf(params, period); });

        expect(mocks.getSignOff).toHaveBeenCalledTimes(2);
    });

    it("opens no print and sets the error when the sign-off fails, and frees the busy state", async () => {
        mocks.recommendation.mockResolvedValue(page);
        mocks.getSignOff.mockRejectedValue(new ApiClientError(500, "Tanda tangan gagal", { code: "INTERNAL" }));
        const { result, store } = setup();

        await act(async () => { await result.current.printPdf(params, period); });

        expect(mocks.printInHost).not.toHaveBeenCalled();
        expect(store.get(errorAtom).message).toBe("Tanda tangan gagal");
        expect(result.current.isPending).toBe(false);
    });

    it("F1: a Zod error shows only the fallback text", async () => {
        mocks.recommendation.mockResolvedValue(page);
        mocks.getSignOff.mockRejectedValue(zodFailure());
        const { result, store } = setup();

        await act(async () => { await result.current.printPdf(params, period); });

        expect(store.get(errorAtom).message).toBe("Gagal membuat laporan");
    });

    it("F1: an ApiClientError shows its backend message", async () => {
        mocks.recommendation.mockResolvedValue(page);
        mocks.getSignOff.mockRejectedValue(new ApiClientError(404, "Proyeksi tidak ditemukan", { code: "NOT_FOUND" }));
        const { result, store } = setup();

        await act(async () => { await result.current.printPdf(params, period); });

        expect(store.get(errorAtom).message).toBe("Proyeksi tidak ditemukan");
    });

    it("F2: a page of a longer list adds the partial note", async () => {
        mocks.recommendation.mockResolvedValue({ ...page, total: 45 });
        mocks.getSignOff.mockResolvedValue(view);
        const { result } = setup();

        await act(async () => { await result.current.printPdf(params, period); });

        expect(String(mocks.printInHost.mock.calls[0]?.[0])).toContain("Tanda tangan berlaku untuk seluruh Rekomendasi, bukan hanya baris yang dicetak.");
    });

    // T61 r1 (R1-R1-F12, BR23): 3 of 8 rows pass the Priority filter and fit on one page; the signature still covers the whole unit.
    it("a Priority filter adds the partial note although the filtered rows fit on one page", async () => {
        mocks.recommendation.mockResolvedValue({ ...page, total: 1 });
        mocks.getSignOff.mockResolvedValue(view);
        const { result } = setup();

        await act(async () => { await result.current.printPdf({ page: 1, take: 20, priority: "PRIORITY", ...period }, period); });

        expect(String(mocks.printInHost.mock.calls[0]?.[0])).toContain("Tanda tangan berlaku untuk seluruh Rekomendasi, bukan hanya baris yang dicetak.");
    });

    it("F2: the whole list on one page adds no note", async () => {
        mocks.recommendation.mockResolvedValue({ ...page, total: 1 });
        mocks.getSignOff.mockResolvedValue(view);
        const { result } = setup();

        await act(async () => { await result.current.printPdf({ page: 1, take: 20 }, period); });

        expect(String(mocks.printInHost.mock.calls[0]?.[0])).not.toContain("Tanda tangan berlaku");
    });
});

// T58, AC30: the print reads the new unit first. A unit of the new flow builds its boxes from that read; a legacy unit keeps the sign-off read.
describe("useActionProdevRecommendationPrint reads the unit of the new flow (BR23, AC30)", () => {
    it("reads the unit of the Projection, builds the boxes from it, and reads no legacy sign-off", async () => {
        mocks.recommendation.mockResolvedValue(page);
        mocks.unit.mockResolvedValue(approvedUnitRead(PRODEV_REF));
        const { result } = setup();

        await act(async () => { await result.current.printPdf(params, period); });

        expect(mocks.unit.mock.calls).toEqual([[{ kind: "PRODEV", key: "12", month: 12, year: 2026 }]]);
        expect(mocks.getSignOff).not.toHaveBeenCalled();
        const html = String(mocks.printInHost.mock.calls[0]?.[0]);
        expect(html).toContain("Botol 100");
        expect(html).toContain("Rina PPIC");
        expect(html).toContain("Budi Manager");
        expect(html).toContain("( Direktur / CSCO )");
    });

    it("reads the unit again on each print", async () => {
        mocks.recommendation.mockResolvedValue(page);
        mocks.unit.mockResolvedValue(draftUnitRead(PRODEV_REF));
        const { result } = setup();

        await act(async () => { await result.current.printPdf(params, period); });
        await act(async () => { await result.current.printPdf(params, period); });

        expect(mocks.unit).toHaveBeenCalledTimes(2);
    });

    it("a CONFIRMED_EMPTY unit prints its note and boxes with no rows", async () => {
        mocks.recommendation.mockResolvedValue({ ...page, items: [], total: 0 });
        mocks.unit.mockResolvedValue(confirmedEmptyUnitRead(PRODEV_REF));
        const { result } = setup();

        await act(async () => { await result.current.printPdf(params, period); });

        const html = String(mocks.printInHost.mock.calls[0]?.[0]);
        expect(html).toContain("Rekomendasi kosong dikonfirmasi");
        expect(html).toContain("Budi Manager");
        expect(mocks.getSignOff).not.toHaveBeenCalled();
    });

    it("a legacy unit keeps the old sign-off read and its boxes", async () => {
        mocks.recommendation.mockResolvedValue(page);
        mocks.getSignOff.mockResolvedValue(view);
        const { result } = setup();

        await act(async () => { await result.current.printPdf(params, period); });

        expect(mocks.getSignOff.mock.calls).toEqual([["12", period]]);
        expect(String(mocks.printInHost.mock.calls[0]?.[0])).toContain("Nama P");
    });

    it("opens no print and shows the error when the unit read fails, and frees the busy state", async () => {
        mocks.recommendation.mockResolvedValue(page);
        mocks.unit.mockRejectedValue(new ApiClientError(404, "Unit tidak ditemukan", { code: "NOT_FOUND" }));
        const { result, store } = setup();

        await act(async () => { await result.current.printPdf(params, period); });

        expect(mocks.printInHost).not.toHaveBeenCalled();
        expect(store.get(errorAtom).message).toBe("Unit tidak ditemukan");
        expect(result.current.isPending).toBe(false);
    });
});

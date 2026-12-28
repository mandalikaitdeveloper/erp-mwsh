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
import { materialRow } from "./components/discontinue.fixtures";

const mocks = vi.hoisted(() => ({ listMaterials: vi.fn(), getDiscontinue: vi.fn(), printInHost: vi.fn(), unit: vi.fn() }));
vi.mock("@/features/forecast/recommendation/recommendation.service", () => ({ unit: mocks.unit }));
vi.mock("@/features/forecast/discontinue/discontinue.service", () => ({
    listFg: vi.fn(), loss: vi.fn(), saveAnchor: vi.fn(), resetAnchor: vi.fn(), saveWorkOrders: vi.fn(), exportMaterialReportCsv: vi.fn(),
    listMaterials: mocks.listMaterials,
}));
vi.mock("@/features/forecast/discontinue/sign-off/sign-off.service", () => ({ getDiscontinue: mocks.getDiscontinue }));
vi.mock("@/lib/utils/print-host", () => ({
    printHtmlInHost: async (load: () => Promise<string>) => { mocks.printInHost(await load()); },
}));
import { useActionDiscontinueMaterialPrint } from "@/features/forecast/discontinue/use.discontinue-material";
import { WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";
import { approvedUnitRead, confirmedEmptyUnitRead, draftUnitRead, legacyUnitRead } from "@/test/forecast/recommendation/print-unit.fixtures";

const query = { month: 11, year: 2026, page: 1, take: 20, order: "asc" as const };
const view: ResponseSignOffDTO = {
    status: "VALID",
    fingerprint: "2".repeat(64),
    signer_name: "Nama A",
    signer_email: "a@x.id",
    signature_url: null,
    signed_at: new Date("2026-11-23T03:15:00.000Z"),
    approvers: [],
    ...WORKFLOW_FIELDS,
};

function setup() {
    const store = createStore();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}><JotaiProvider store={store}>{children}</JotaiProvider></QueryClientProvider>
    );
    return { store, ...renderHook(useActionDiscontinueMaterialPrint, { wrapper }) };
}

beforeEach(() => { mocks.unit.mockResolvedValue(legacyUnitRead({ kind: "DISCONTINUE", key: "DISCONTINUE", month: 11, year: 2026 })); });
afterEach(() => vi.resetAllMocks());

describe("useActionDiscontinueMaterialPrint", () => {
    it("loads the shown page and a fresh sign-off, then prints both in the host", async () => {
        mocks.listMaterials.mockResolvedValue({ items: [materialRow()], total: 1, page: 1, take: 20, query });
        mocks.getDiscontinue.mockResolvedValue(view);
        const { result } = setup();

        await act(async () => { await result.current.printPdf(query); });

        expect(mocks.listMaterials.mock.calls).toEqual([[query]]);
        expect(mocks.getDiscontinue.mock.calls).toEqual([[{ month: 11, year: 2026 }]]);
        const html = String(mocks.printInHost.mock.calls[0]?.[0]);
        expect(html).toContain("Alkohol");
        expect(html).toContain("Nama A");
    });

    it("fetches the sign-off again on each print", async () => {
        mocks.listMaterials.mockResolvedValue({ items: [], total: 0, page: 1, take: 20, query });
        mocks.getDiscontinue.mockResolvedValue(view);
        const { result } = setup();

        await act(async () => { await result.current.printPdf(query); });
        await act(async () => { await result.current.printPdf(query); });

        expect(mocks.getDiscontinue).toHaveBeenCalledTimes(2);
    });

    it("sets the error and opens no print when the sign-off fails, and frees the busy state", async () => {
        mocks.listMaterials.mockResolvedValue({ items: [], total: 0, page: 1, take: 20, query });
        mocks.getDiscontinue.mockRejectedValue(new ApiClientError(500, "Tanda tangan gagal", { code: "INTERNAL" }));
        const { result, store } = setup();

        await act(async () => { await result.current.printPdf(query); });

        expect(mocks.printInHost).not.toHaveBeenCalled();
        expect(store.get(errorAtom).message).toBe("Tanda tangan gagal");
        expect(result.current.isPending).toBe(false);
    });

    it("F1: a Zod error shows only the fallback text", async () => {
        mocks.listMaterials.mockResolvedValue({ items: [], total: 0, page: 1, take: 20, query });
        mocks.getDiscontinue.mockRejectedValue(zodFailure());
        const { result, store } = setup();

        await act(async () => { await result.current.printPdf(query); });

        expect(store.get(errorAtom).message).toBe("Gagal membuat laporan");
    });

    it("F1: an ApiClientError shows its backend message", async () => {
        mocks.listMaterials.mockResolvedValue({ items: [], total: 0, page: 1, take: 20, query });
        mocks.getDiscontinue.mockRejectedValue(new ApiClientError(403, "Akses ditolak", { code: "FORBIDDEN" }));
        const { result, store } = setup();

        await act(async () => { await result.current.printPdf(query); });

        expect(store.get(errorAtom).message).toBe("Akses ditolak");
    });

    it("F2: the page of a longer list adds the partial note", async () => {
        mocks.listMaterials.mockResolvedValue({ items: [materialRow()], total: 45, page: 1, take: 20, query });
        mocks.getDiscontinue.mockResolvedValue(view);
        const { result } = setup();

        await act(async () => { await result.current.printPdf(query); });

        expect(String(mocks.printInHost.mock.calls[0]?.[0])).toContain("Tanda tangan berlaku untuk seluruh Rekomendasi, bukan hanya baris yang dicetak.");
    });

    it("F2: a search adds the partial note", async () => {
        mocks.listMaterials.mockResolvedValue({ items: [materialRow()], total: 1, page: 1, take: 20, query });
        mocks.getDiscontinue.mockResolvedValue(view);
        const { result } = setup();

        await act(async () => { await result.current.printPdf({ ...query, search: "alk" }); });

        expect(String(mocks.printInHost.mock.calls[0]?.[0])).toContain("Tanda tangan berlaku untuk seluruh Rekomendasi, bukan hanya baris yang dicetak.");
    });

    // T61 r1 (R1-R1-F12, BR23): 3 of 8 rows pass the Priority filter and fit on one page; the signature still covers the whole unit.
    it("a Priority filter adds the partial note although the filtered rows fit on one page", async () => {
        mocks.listMaterials.mockResolvedValue({ items: [materialRow()], total: 1, page: 1, take: 20, query });
        mocks.getDiscontinue.mockResolvedValue(view);
        const { result } = setup();

        await act(async () => { await result.current.printPdf({ ...query, priority: "PRIORITY" }); });

        expect(String(mocks.printInHost.mock.calls[0]?.[0])).toContain("Tanda tangan berlaku untuk seluruh Rekomendasi, bukan hanya baris yang dicetak.");
    });

    it("F2: the whole list on one page adds no note", async () => {
        mocks.listMaterials.mockResolvedValue({ items: [materialRow()], total: 1, page: 1, take: 20, query });
        mocks.getDiscontinue.mockResolvedValue(view);
        const { result } = setup();

        await act(async () => { await result.current.printPdf(query); });

        expect(String(mocks.printInHost.mock.calls[0]?.[0])).not.toContain("Tanda tangan berlaku");
    });
});

// T58, AC30: the print reads the new unit first. A unit of the new flow builds its boxes from that read; a legacy unit keeps the sign-off read.
describe("useActionDiscontinueMaterialPrint reads the unit of the new flow (BR23, AC30)", () => {
    const DISCONTINUE_REF = { kind: "DISCONTINUE", key: "DISCONTINUE", month: 11, year: 2026 } as const;

    it("reads the Discontinue unit of the month, builds the boxes from it, and reads no legacy sign-off", async () => {
        mocks.listMaterials.mockResolvedValue({ items: [materialRow()], total: 1, page: 1, take: 20, query });
        mocks.unit.mockResolvedValue(approvedUnitRead(DISCONTINUE_REF));
        const { result } = setup();

        await act(async () => { await result.current.printPdf(query); });

        expect(mocks.unit.mock.calls).toEqual([[DISCONTINUE_REF]]);
        expect(mocks.getDiscontinue).not.toHaveBeenCalled();
        const html = String(mocks.printInHost.mock.calls[0]?.[0]);
        expect(html).toContain("Alkohol");
        expect(html).toContain("Rina PPIC");
        expect(html).toContain("Budi Manager");
        expect(html).toContain("( Direktur / CSCO )");
    });

    it("reads the unit again on each print", async () => {
        mocks.listMaterials.mockResolvedValue({ items: [], total: 0, page: 1, take: 20, query });
        mocks.unit.mockResolvedValue(draftUnitRead(DISCONTINUE_REF));
        const { result } = setup();

        await act(async () => { await result.current.printPdf(query); });
        await act(async () => { await result.current.printPdf(query); });

        expect(mocks.unit).toHaveBeenCalledTimes(2);
    });

    it("a CONFIRMED_EMPTY unit prints its note and boxes with no rows", async () => {
        mocks.listMaterials.mockResolvedValue({ items: [], total: 0, page: 1, take: 20, query });
        mocks.unit.mockResolvedValue(confirmedEmptyUnitRead(DISCONTINUE_REF));
        const { result } = setup();

        await act(async () => { await result.current.printPdf(query); });

        const html = String(mocks.printInHost.mock.calls[0]?.[0]);
        expect(html).toContain("Rekomendasi kosong dikonfirmasi");
        expect(html).toContain("Budi Manager");
        expect(mocks.getDiscontinue).not.toHaveBeenCalled();
    });

    it("a legacy unit keeps the old sign-off read and its boxes", async () => {
        mocks.listMaterials.mockResolvedValue({ items: [materialRow()], total: 1, page: 1, take: 20, query });
        mocks.getDiscontinue.mockResolvedValue(view);
        const { result } = setup();

        await act(async () => { await result.current.printPdf(query); });

        expect(mocks.getDiscontinue.mock.calls).toEqual([[{ month: 11, year: 2026 }]]);
        expect(String(mocks.printInHost.mock.calls[0]?.[0])).toContain("Nama A");
    });

    it("opens no print and sets the error when the unit read fails, and frees the busy state", async () => {
        mocks.listMaterials.mockResolvedValue({ items: [], total: 0, page: 1, take: 20, query });
        mocks.unit.mockRejectedValue(new ApiClientError(404, "Unit tidak ditemukan", { code: "NOT_FOUND" }));
        const { result, store } = setup();

        await act(async () => { await result.current.printPdf(query); });

        expect(mocks.printInHost).not.toHaveBeenCalled();
        expect(store.get(errorAtom).message).toBe("Unit tidak ditemukan");
        expect(result.current.isPending).toBe(false);
    });
});

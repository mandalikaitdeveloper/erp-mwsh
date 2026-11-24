/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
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

const mocks = vi.hoisted(() => ({ listMaterials: vi.fn(), getDiscontinue: vi.fn(), printInHost: vi.fn() }));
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

    it("F2: the whole list on one page adds no note", async () => {
        mocks.listMaterials.mockResolvedValue({ items: [materialRow()], total: 1, page: 1, take: 20, query });
        mocks.getDiscontinue.mockResolvedValue(view);
        const { result } = setup();

        await act(async () => { await result.current.printPdf(query); });

        expect(String(mocks.printInHost.mock.calls[0]?.[0])).not.toContain("Tanda tangan berlaku");
    });
});

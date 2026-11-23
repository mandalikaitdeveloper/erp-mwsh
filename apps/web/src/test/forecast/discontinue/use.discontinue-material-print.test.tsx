/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import type { ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { errorAtom } from "@/shared/store";
import { materialRow } from "./components/discontinue.fixtures";

const mocks = vi.hoisted(() => ({ listMaterials: vi.fn(), getDiscontinue: vi.fn(), printInHost: vi.fn() }));
vi.mock("@/features/forecast/discontinue/discontinue.service", () => ({
    listFg: vi.fn(), loss: vi.fn(), saveAnchor: vi.fn(), resetAnchor: vi.fn(), saveWorkOrders: vi.fn(), exportMaterialReportCsv: vi.fn(),
    listMaterials: mocks.listMaterials,
}));
vi.mock("@/features/forecast/sign-off/sign-off.service", () => ({ getDiscontinue: mocks.getDiscontinue }));
vi.mock("@/lib/utils/print-host", () => ({
    printHtmlInHost: async (load: () => Promise<string>) => { mocks.printInHost(await load()); },
}));
import { useActionDiscontinueMaterialPrint } from "@/features/forecast/discontinue/use.discontinue-material";

const query = { month: 11, year: 2026, page: 1, take: 20, order: "asc" as const };
const view: ResponseSignOffDTO = {
    status: "VALID",
    fingerprint: "2".repeat(64),
    signer_name: "Nama A",
    signer_email: "a@x.id",
    signature_url: null,
    signed_at: new Date("2026-11-23T03:15:00.000Z"),
    approvers: [],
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
        mocks.getDiscontinue.mockRejectedValue(new Error("Tanda tangan gagal"));
        const { result, store } = setup();

        await act(async () => { await result.current.printPdf(query); });

        expect(mocks.printInHost).not.toHaveBeenCalled();
        expect(store.get(errorAtom).message).toBe("Tanda tangan gagal");
        expect(result.current.isPending).toBe(false);
    });
});

/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import type { RequestReportFgItemDTO } from "@erp/shared/item/item.schema";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { useActionFgItemReport } from "@/features/item/fg/use.fg";
import * as fgService from "@/features/item/fg/fg.service";
import { BTL_ID, GOR_ID } from "../fixtures";

vi.mock("@/features/item/fg/fg.service", () => ({
    reportCsv: vi.fn(),
    report: vi.fn(),
}));

const REPORT = {
    title: "Daftar Item FG",
    columns: [{ key: "sku", label: "SKU" }, { key: "name", label: "Nama" }],
    rows: [{ sku: "GOR-30", name: "<b>x</b>" }, { sku: "BTL-10", name: "BOTOL 10ML" }],
    total: 2,
};

const SELECTED_BODY: RequestReportFgItemDTO = {
    scope: "SELECTED",
    selected_ids: [GOR_ID, BTL_ID],
    columns: ["sku", "name"],
    query: { view: "main", sortBy: "updated_at", sortOrder: "desc" },
};

function setup() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const store = createStore();
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    return { ...renderHook(() => useActionFgItemReport(), { wrapper }), store };
}

/** A popup window with the members the table report printer uses. */
function popupStub() {
    return {
        closed: false,
        opener: null as unknown,
        document: { write: vi.fn(), close: vi.fn() },
        focus: vi.fn(),
        close: vi.fn(),
    };
}

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    // reset, not clear: an unused mockResolvedValueOnce would leak into the next test.
    vi.mocked(fgService.report).mockReset();
    vi.mocked(fgService.reportCsv).mockReset();
});

describe("useActionFgItemReport print (AC27, BR25)", () => {
    it("opens the print host as a noopener tab in the click task, with the selected body sent to the report", async () => {
        const openSpy = vi.spyOn(window, "open").mockReturnValue(null);
        const { result } = setup();

        void act(() => { void result.current.printPdf(SELECTED_BODY); });

        expect(openSpy).toHaveBeenCalledWith(expect.stringMatching(/^\/print-host\.html#/), "_blank", "noopener");
    });

    it("prints the chosen columns and escapes cell text when the host is not available", async () => {
        vi.stubGlobal("BroadcastChannel", undefined);
        const popup = popupStub();
        vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window); // reason: jsdom popup stub, only write, close, focus and closed are read
        vi.mocked(fgService.report).mockResolvedValueOnce(REPORT);
        const { result } = setup();

        await act(async () => { await result.current.printPdf(SELECTED_BODY); });

        expect(vi.mocked(fgService.report).mock.calls).toEqual([[SELECTED_BODY]]);
        const html = String(popup.document.write.mock.calls[0]?.[0]);
        expect(html).toContain("<th>SKU</th><th>Nama</th>");
        expect(html).not.toContain("Kategori");
        expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
        expect(html).not.toContain("<b>x</b>");
        expect(html.match(/<tr><td class="num">\d+<\/td>/g)).toHaveLength(2);
    });

    it("shows the 409 stale-selection message of the server on print", async () => {
        vi.stubGlobal("BroadcastChannel", undefined);
        const popup = popupStub();
        vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window); // reason: jsdom popup stub, only write, close, focus and closed are read
        vi.mocked(fgService.report).mockRejectedValueOnce(new ApiClientError(409, "Pilihan data berubah. Refresh dan pilih ulang."));
        const { result, store } = setup();

        await act(async () => { await result.current.printPdf(SELECTED_BODY); });

        expect(store.get(errorAtom)).toMatchObject({ message: "Pilihan data berubah. Refresh dan pilih ulang." });
        expect(popup.close).toHaveBeenCalledTimes(1);
    });
});

describe("useActionFgItemReport CSV errors (BR11)", () => {
    it("shows the 400 over-the-cap message of the server on CSV export", async () => {
        const message = "Data terlalu besar. Persempit filter; maksimal 50.000 baris.";
        vi.mocked(fgService.reportCsv).mockRejectedValueOnce(new ApiClientError(400, message));
        const { result, store } = setup();

        await act(async () => { await result.current.exportCsv({ scope: "ALL", columns: ["sku"], query: {} }); });

        expect(store.get(errorAtom)).toMatchObject({ message });
    });
});

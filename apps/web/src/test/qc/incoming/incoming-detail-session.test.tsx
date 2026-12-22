/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { Provider } from "jotai";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ResponseQCIncomingSchema, type ResponseQCIncomingDTO, type ResponseQCInternalBatchSuggestionDTO } from "@erp/shared/qc/incoming/incoming.schema";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);
vi.mock("@/components/ui/form/date-picker", () => import("@/test/purchase/tracking/date-picker.stub"));
vi.mock("@/components/ui/form/select", () => import("@/test/purchase/tracking/select.stub"));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
    useNavigate: () => vi.fn(),
    useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }),
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
let incoming: ResponseQCIncomingDTO;
vi.mock("@/features/qc/incoming/use.incoming", async (importOriginal) => {
    const real = await importOriginal<typeof import("@/features/qc/incoming/use.incoming")>();
    return { ...real, useIncomingDetail: () => ({ data: incoming, isLoading: false, isError: false, error: null, refetch: vi.fn() }) };
});

import { IncomingDetailPage } from "@/features/qc/incoming/components/incoming-detail";
import * as service from "@/features/qc/incoming/incoming.service";
import { currentUserAtom } from "@/features/auth/auth.store";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { qcCategoryRead } from "@/features/qc/qc-category-permissions";
import { signInWith } from "@/test/purchase/tracking/render-with-store";
import { wireInternalBatchSuggestion, wireReceiveBatchIncoming } from "@/test/qc/qc.fixtures";
import { deferred } from "./internal-batch.render";

// Review fe r6 F3 (T15, FQ01): a new session scope is a new revision of the QC session. The page mounts its detail again under
// that revision (incoming-detail.tsx → IncomingDetailPage), so the dialog and the suggestion of the old session go, and the
// first read of the new session comes only from the next mark.
const dialog = () => within(screen.getByRole("dialog", { name: "Terima Fisik ke Gudang QC" }));
const openReceive = () => fireEvent.click(screen.getByRole("button", { name: "Terima Fisik" }));
const markBoxWithoutBatch = () => {
    fireEvent.change(dialog().getByRole("spinbutton", { name: "Jumlah Box BOX PARFUM" }), { target: { value: "20" } });
    fireEvent.change(dialog().getByRole("spinbutton", { name: "Isi per Box BOX PARFUM" }), { target: { value: "25" } });
    fireEvent.click(dialog().getByRole("checkbox", { name: "Tidak ada batch BOX PARFUM" }));
};
const numberField = () => dialog().getByRole("textbox", { name: /^Nomor tanpa batch/ }) as HTMLInputElement;

describe("IncomingDetailPage: a session revision and the suggestion of 'Nomor tanpa batch'", () => {
    beforeEach(() => {
        vi.setSystemTime(new Date("2026-12-21T03:00:00.000Z"));
        incoming = ResponseQCIncomingSchema.parse(wireReceiveBatchIncoming());
    });
    afterEach(() => {
        cleanup();
        vi.restoreAllMocks();
    });

    it("a new session mounts the page again: the dialog closes, the old read counts for nothing, and only the next mark reads", async () => {
        const old = deferred<ResponseQCInternalBatchSuggestionDTO>();
        const suggest = vi.spyOn(service, "internalBatchSuggestion")
            .mockReturnValueOnce(old.promise)
            .mockResolvedValueOnce(wireInternalBatchSuggestion("SJ-2612-IMP-003"));
        const store = signInWith(["qc:incoming:receive", qcCategoryRead(incoming.po.category), poPermission(incoming.po.category, "receive")]);
        const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
        render(<IncomingDetailPage slug={incoming.slug} />, {
            wrapper: ({ children }) => <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>,
        });
        openReceive();
        markBoxWithoutBatch();
        await waitFor(() => expect(suggest).toHaveBeenCalledTimes(1));
        const oldGuard = suggest.mock.calls[0]?.[2];

        act(() => store.set(currentUserAtom, { ...store.get(currentUserAtom)!, id: "other" }));
        await act(async () => { old.resolve(wireInternalBatchSuggestion("SJ-2612-IMP-001")); });

        expect(screen.queryByRole("dialog", { name: "Terima Fisik ke Gudang QC" })).toBeNull();
        expect(oldGuard?.()).toBe(false);
        expect(suggest).toHaveBeenCalledTimes(1);
        openReceive();
        await act(async () => { await Promise.resolve(); });
        expect(dialog().queryByRole("textbox", { name: /^Nomor tanpa batch/ })).toBeNull();
        expect(suggest).toHaveBeenCalledTimes(1);

        markBoxWithoutBatch();

        await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-003"));
        expect(suggest).toHaveBeenCalledTimes(2);
        expect(suggest.mock.calls[1]?.[2]?.()).toBe(true);
    });
});

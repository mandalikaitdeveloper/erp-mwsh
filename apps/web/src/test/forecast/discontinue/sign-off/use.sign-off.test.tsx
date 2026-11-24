/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import type { ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { ApiClientError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";

vi.mock("@/features/forecast/discontinue/sign-off/sign-off.service", () => ({ getDiscontinue: vi.fn(), signDiscontinue: vi.fn(), revokeDiscontinue: vi.fn() }));

import * as signOffService from "@/features/forecast/discontinue/sign-off/sign-off.service";
import { DISCONTINUE_SIGN_OFF_KEY } from "@/features/forecast/discontinue/sign-off/sign-off.queries";
import { useActionDiscontinueRevokeSignOff, useActionDiscontinueSignOff, useDiscontinueSignOff } from "@/features/forecast/discontinue/sign-off/use.sign-off";
import { WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";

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

const FINGERPRINT = "b".repeat(64);
const view: ResponseSignOffDTO = {
    status: "UNSIGNED",
    fingerprint: FINGERPRINT,
    signer_name: null,
    signer_email: null,
    signature_url: null,
    signed_at: null,
    approvers: [],
    ...WORKFLOW_FIELDS,
};
const period = { month: 11, year: 2026 };

afterEach(() => vi.resetAllMocks());

describe("Discontinue sign-off read hook", () => {
    it("reads the Discontinue view with the period", async () => {
        const { wrapper } = makeWrapper();
        vi.mocked(signOffService.getDiscontinue).mockResolvedValueOnce(view);

        const { result } = renderHook(() => useDiscontinueSignOff(period), { wrapper });

        await waitFor(() => expect(result.current.data).toEqual(view));
        expect(vi.mocked(signOffService.getDiscontinue).mock.calls).toEqual([[period]]);
    });

    it("does not read without a period", () => {
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useDiscontinueSignOff(null), { wrapper });

        expect(result.current.fetchStatus).toBe("idle");
        expect(vi.mocked(signOffService.getDiscontinue)).not.toHaveBeenCalled();
    });
});

describe("Discontinue sign-off action hooks", () => {
    it("sign sends the body, toasts, and invalidates only the Discontinue root", async () => {
        const { wrapper, qc, store } = makeWrapper();
        vi.mocked(signOffService.signDiscontinue).mockResolvedValueOnce(view);

        const { result } = renderHook(() => useActionDiscontinueSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync({ ...period, fingerprint: FINGERPRINT }); });

        expect(vi.mocked(signOffService.signDiscontinue).mock.calls[0]?.[0]).toEqual({ ...period, fingerprint: FINGERPRINT });
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [DISCONTINUE_SIGN_OFF_KEY], type: "all" });
        expect(store.get(notificationAtom).message).toBe("Rekomendasi ditandatangani");
    });

    it("revoke sends the period, toasts, and invalidates the Discontinue root", async () => {
        const { wrapper, qc, store } = makeWrapper();
        vi.mocked(signOffService.revokeDiscontinue).mockResolvedValueOnce(view);

        const { result } = renderHook(() => useActionDiscontinueRevokeSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync(period); });

        expect(vi.mocked(signOffService.revokeDiscontinue).mock.calls[0]?.[0]).toEqual(period);
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [DISCONTINUE_SIGN_OFF_KEY], type: "all" });
        expect(store.get(notificationAtom).message).toBe("Tanda tangan dibatalkan");
    });

    it("a stale conflict sets no global error and does not refetch", async () => {
        const { wrapper, store, qc } = makeWrapper();
        vi.mocked(signOffService.signDiscontinue).mockRejectedValueOnce(new ApiClientError(409, "stale", { code: "SIGN_OFF_STALE" }));

        const { result } = renderHook(() => useActionDiscontinueSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync({ ...period, fingerprint: FINGERPRINT }).catch(() => undefined); });

        expect(store.get(errorAtom).message).toBe("");
        expect(qc.invalidateQueries).not.toHaveBeenCalled();
    });
});

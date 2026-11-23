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

vi.mock("@/features/forecast/sign-off/sign-off.service", () => ({
    getRm: vi.fn(),
    getDiscontinue: vi.fn(),
    signRm: vi.fn(),
    revokeRm: vi.fn(),
    signDiscontinue: vi.fn(),
    revokeDiscontinue: vi.fn(),
}));

import * as signOffService from "@/features/forecast/sign-off/sign-off.service";
import { SIGN_OFF_KEY } from "@/features/forecast/sign-off/sign-off.queries";
import {
    useActionDiscontinueRevokeSignOff,
    useActionDiscontinueSignOff,
    useActionRmRevokeSignOff,
    useActionRmSignOff,
    useDiscontinueSignOff,
    useRmSignOff,
} from "@/features/forecast/sign-off/use.sign-off";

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
};
const rmQuery = { group: "FFO" as const, month: 11, year: 2026 };
const period = { month: 11, year: 2026 };

afterEach(() => vi.resetAllMocks());

describe("sign-off read hooks", () => {
    it("reads the RM view with the params", async () => {
        const { wrapper } = makeWrapper();
        vi.mocked(signOffService.getRm).mockResolvedValueOnce(view);

        const { result } = renderHook(() => useRmSignOff(rmQuery), { wrapper });

        await waitFor(() => expect(result.current.data?.status).toBe("UNSIGNED"));
        expect(vi.mocked(signOffService.getRm).mock.calls).toEqual([[rmQuery]]);
    });

    it("does not read without params (master RM has no panel)", async () => {
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useRmSignOff(null), { wrapper });

        expect(result.current.fetchStatus).toBe("idle");
        expect(vi.mocked(signOffService.getRm)).not.toHaveBeenCalled();
    });

    it("reads the Discontinue view with the period", async () => {
        const { wrapper } = makeWrapper();
        vi.mocked(signOffService.getDiscontinue).mockResolvedValueOnce(view);

        const { result } = renderHook(() => useDiscontinueSignOff(period), { wrapper });

        await waitFor(() => expect(result.current.data).toEqual(view));
        expect(vi.mocked(signOffService.getDiscontinue).mock.calls).toEqual([[period]]);
    });
});

describe("sign-off action hooks", () => {
    it("RM sign sends the body, toasts, and invalidates the view key", async () => {
        const { wrapper, qc, store } = makeWrapper();
        vi.mocked(signOffService.signRm).mockResolvedValueOnce({ ...view, status: "VALID" });
        const body = { ...rmQuery, fingerprint: FINGERPRINT };

        const { result } = renderHook(() => useActionRmSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync(body); });

        expect(vi.mocked(signOffService.signRm).mock.calls[0]?.[0]).toEqual(body);
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [SIGN_OFF_KEY], type: "all" });
        expect(store.get(notificationAtom).message).toBe("Rekomendasi ditandatangani");
    });

    it("RM revoke invalidates the view key and toasts", async () => {
        const { wrapper, qc, store } = makeWrapper();
        vi.mocked(signOffService.revokeRm).mockResolvedValueOnce(view);

        const { result } = renderHook(() => useActionRmRevokeSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync(rmQuery); });

        expect(vi.mocked(signOffService.revokeRm).mock.calls[0]?.[0]).toEqual(rmQuery);
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [SIGN_OFF_KEY], type: "all" });
        expect(store.get(notificationAtom).message).toBe("Tanda tangan dibatalkan");
    });

    it("Discontinue sign and revoke call their services and invalidate", async () => {
        const { wrapper, qc } = makeWrapper();
        vi.mocked(signOffService.signDiscontinue).mockResolvedValueOnce(view);
        vi.mocked(signOffService.revokeDiscontinue).mockResolvedValueOnce(view);

        const sign = renderHook(() => useActionDiscontinueSignOff(), { wrapper });
        const revoke = renderHook(() => useActionDiscontinueRevokeSignOff(), { wrapper });
        await act(async () => { await sign.result.current.mutateAsync({ ...period, fingerprint: FINGERPRINT }); });
        await act(async () => { await revoke.result.current.mutateAsync(period); });

        expect(vi.mocked(signOffService.signDiscontinue).mock.calls[0]?.[0]).toEqual({ ...period, fingerprint: FINGERPRINT });
        expect(vi.mocked(signOffService.revokeDiscontinue).mock.calls[0]?.[0]).toEqual(period);
        expect(vi.mocked(qc.invalidateQueries).mock.calls.filter(([f]) => f?.queryKey?.[0] === SIGN_OFF_KEY)).toHaveLength(2);
    });

    it("a stale conflict sets no global error (the dialog shows its Alert)", async () => {
        const { wrapper, store, qc } = makeWrapper();
        const stale = new ApiClientError(409, "stale", { code: "SIGN_OFF_STALE" });
        vi.mocked(signOffService.signRm).mockRejectedValueOnce(stale);

        const { result } = renderHook(() => useActionRmSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync({ ...rmQuery, fingerprint: FINGERPRINT }).catch(() => undefined); });

        expect(store.get(errorAtom).message).toBe("");
        expect(qc.invalidateQueries).not.toHaveBeenCalled();
    });

    it("another failure sets the global error with the mapped message and refetches the view", async () => {
        const { wrapper, store, qc } = makeWrapper();
        vi.mocked(signOffService.signRm).mockRejectedValueOnce(new ApiClientError(422, "x", { code: "SIGN_OFF_NO_WORK_ORDER" }));

        const { result } = renderHook(() => useActionRmSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync({ ...rmQuery, fingerprint: FINGERPRINT }).catch(() => undefined); });

        expect(store.get(errorAtom).message).toBe("Belum ada Work Order untuk ditandatangani");
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [SIGN_OFF_KEY], type: "all" });
    });
});

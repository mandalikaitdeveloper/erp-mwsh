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

vi.mock("@/features/forecast/discontinue/sign-off/sign-off.service", () => ({
    getDiscontinue: vi.fn(), signDiscontinue: vi.fn(), revokeDiscontinue: vi.fn(), signDiscontinueApprover: vi.fn(), revokeDiscontinueApprover: vi.fn(),
}));

import { QueryObserver } from "@tanstack/react-query";
import * as signOffService from "@/features/forecast/discontinue/sign-off/sign-off.service";
import { DISCONTINUE_SIGN_OFF_KEY } from "@/features/forecast/discontinue/sign-off/sign-off.queries";
import {
    useActionDiscontinueApproverRevokeSignOff,
    useActionDiscontinueApproverSignOff,
    useActionDiscontinueRevokeSignOff,
    useActionDiscontinueSignOff,
    useDiscontinueSignOff,
} from "@/features/forecast/discontinue/sign-off/use.sign-off";
import { WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";
import { expectRecommendationReadsFetchedAgain, observeRecommendationReads } from "@/test/forecast/recommendation/recommendation-reads";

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

// T91 (BR27, FD05, R37, PM3, P4-R10-F2): the Discontinue callers use the same hook. A finished legacy unit answers 409 RECOMMENDATION_LEGACY_CLOSED.
describe("Discontinue sign and revoke answer 409 RECOMMENDATION_LEGACY_CLOSED (T91)", () => {
    const legacyClosed = () => new ApiClientError(409, "server text", { code: "RECOMMENDATION_LEGACY_CLOSED" });
    const signBody = { ...period, fingerprint: FINGERPRINT };
    type FailingService = { mockRejectedValueOnce: (error: unknown) => unknown; mock: { calls: unknown[][] } };
    const CASES: Array<{ name: string; service: () => FailingService; prepare: (wrapper: (props: { children: ReactNode }) => ReactNode) => () => Promise<unknown> }> = [
        { name: "maker sign", service: () => vi.mocked(signOffService.signDiscontinue), prepare: (wrapper) => { const { result } = renderHook(() => useActionDiscontinueSignOff(), { wrapper }); return () => result.current.mutateAsync(signBody); } },
        { name: "maker revoke", service: () => vi.mocked(signOffService.revokeDiscontinue), prepare: (wrapper) => { const { result } = renderHook(() => useActionDiscontinueRevokeSignOff(), { wrapper }); return () => result.current.mutateAsync(period); } },
        { name: "approver sign", service: () => vi.mocked(signOffService.signDiscontinueApprover), prepare: (wrapper) => { const { result } = renderHook(() => useActionDiscontinueApproverSignOff(), { wrapper }); return () => result.current.mutateAsync(signBody); } },
        { name: "approver revoke", service: () => vi.mocked(signOffService.revokeDiscontinueApprover), prepare: (wrapper) => { const { result } = renderHook(() => useActionDiscontinueApproverRevokeSignOff(), { wrapper }); return () => result.current.mutateAsync(period); } },
    ];

    it.each(CASES)("$name: shows the text, reads the Discontinue sign-off, the WO, unit, and Kandidat WO again, and sends one request", async ({ service, prepare }) => {
        const { wrapper, qc, store } = makeWrapper();
        service().mockRejectedValueOnce(legacyClosed());
        const recommendation = observeRecommendationReads(qc);
        const roots = { signOff: [DISCONTINUE_SIGN_OFF_KEY, "view"], rmWorkOrders: ["forecast-rm", "workorders", {}], prodev: ["prodev", "projection"], discontinue: ["forecast.discontinue", "material"] };
        const read = vi.fn<() => Promise<unknown>>(() => Promise.resolve({}));
        const stops = Object.values(roots).map((queryKey) => new QueryObserver(qc, { queryKey, queryFn: read, staleTime: 60_000 }).subscribe(() => undefined));
        await recommendation.ready();
        await waitFor(() => expect(read).toHaveBeenCalledTimes(4));
        const run = prepare(wrapper);

        await act(async () => { await run().catch(() => undefined); });

        expect(store.get(errorAtom).message).toBe("Unit lama sudah selesai. Tidak ada aksi lagi.");
        await expectRecommendationReadsFetchedAgain(recommendation);
        await waitFor(() => expect(read).toHaveBeenCalledTimes(8));
        expect(service().mock.calls).toHaveLength(1);
        recommendation.stop();
        for (const stop of stops) stop();
    });
});

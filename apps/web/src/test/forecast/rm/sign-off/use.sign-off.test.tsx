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

vi.mock("@/features/forecast/rm/sign-off/sign-off.service", () => ({
    getRm: vi.fn(), signRm: vi.fn(), revokeRm: vi.fn(), signRmApprover: vi.fn(), revokeRmApprover: vi.fn(),
}));

import * as signOffService from "@/features/forecast/rm/sign-off/sign-off.service";
import { RM_SIGN_OFF_KEY } from "@/features/forecast/rm/sign-off/sign-off.queries";
import {
    useActionRmApproverRevokeSignOff,
    useActionRmApproverSignOff,
    useActionRmRevokeSignOff,
    useActionRmSignOff,
    useRmSignOff,
} from "@/features/forecast/rm/sign-off/use.sign-off";
import { QueryObserver } from "@tanstack/react-query";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { projectionQueries } from "@/features/prodev/projection.queries";
import { discontinueQueries } from "@/features/forecast/discontinue/discontinue.queries";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";
import {
    expectRecommendationReadsFetchedAgain,
    expectRecommendationReadsNotFetchedAgain,
    observeRecommendationReads,
    RECOMMENDATION_READS_INVALIDATIONS,
} from "@/test/forecast/recommendation/recommendation-reads";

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
const rmQuery = { group: "FFO" as const, month: 11, year: 2026 };

afterEach(() => vi.resetAllMocks());

describe("RM sign-off read hook", () => {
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
});

describe("RM sign-off action hooks", () => {
    it("RM sign sends the body, toasts, and invalidates the view key", async () => {
        const { wrapper, qc, store } = makeWrapper();
        vi.mocked(signOffService.signRm).mockResolvedValueOnce({ ...view, status: "VALID" });
        const body = { ...rmQuery, fingerprint: FINGERPRINT };

        const { result } = renderHook(() => useActionRmSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync(body); });

        expect(vi.mocked(signOffService.signRm).mock.calls[0]?.[0]).toEqual(body);
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [RM_SIGN_OFF_KEY], type: "all" });
        expect(store.get(notificationAtom).message).toBe("Rekomendasi ditandatangani");
    });

    it("RM revoke invalidates the view key and toasts", async () => {
        const { wrapper, qc, store } = makeWrapper();
        vi.mocked(signOffService.revokeRm).mockResolvedValueOnce(view);

        const { result } = renderHook(() => useActionRmRevokeSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync(rmQuery); });

        expect(vi.mocked(signOffService.revokeRm).mock.calls[0]?.[0]).toEqual(rmQuery);
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [RM_SIGN_OFF_KEY], type: "all" });
        expect(store.get(notificationAtom).message).toBe("Tanda tangan dibatalkan");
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
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [RM_SIGN_OFF_KEY], type: "all" });
    });
});

// A legacy sign or revoke moves the stage and the blockers of the Recommendation unit (BR24, PD1).
describe("RM legacy sign-off refreshes the Recommendation reads (T19)", () => {
    it("an RM sign fetches the unit stage and blockers, history, Sheet list, and totals again", async () => {
        vi.mocked(signOffService.signRm).mockResolvedValueOnce({ ...view, status: "VALID" });
        const { wrapper, qc } = makeWrapper();
        const reads = observeRecommendationReads(qc);
        await reads.ready();

        const { result } = renderHook(() => useActionRmSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync({ ...rmQuery, fingerprint: FINGERPRINT }); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    it("an RM revoke fetches the Recommendation reads again", async () => {
        vi.mocked(signOffService.revokeRm).mockResolvedValueOnce(view);
        const { wrapper, qc } = makeWrapper();
        const reads = observeRecommendationReads(qc);
        await reads.ready();

        const { result } = renderHook(() => useActionRmRevokeSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync(rmQuery); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    it("a stale RM sign fetches no Recommendation read again", async () => {
        vi.mocked(signOffService.signRm).mockRejectedValueOnce(new ApiClientError(409, "stale", { code: "SIGN_OFF_STALE" }));
        const { wrapper, qc } = makeWrapper();
        const reads = observeRecommendationReads(qc);
        await reads.ready();

        const { result } = renderHook(() => useActionRmSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync({ ...rmQuery, fingerprint: FINGERPRINT }).catch(() => undefined); });

        expectRecommendationReadsNotFetchedAgain(reads);
        reads.stop();
    });

    // S2-R1-F3: the exact lists. A success keeps the old calls and adds the Recommendation reads; a refusal keeps the old calls only.
    it("an RM sign keeps the sign-off and Kandidat WO calls and adds the Recommendation reads", async () => {
        vi.mocked(signOffService.signRm).mockResolvedValueOnce({ ...view, status: "VALID" });
        const { wrapper, qc } = makeWrapper();

        const { result } = renderHook(() => useActionRmSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync({ ...rmQuery, fingerprint: FINGERPRINT }); });

        expect(vi.mocked(qc.invalidateQueries).mock.calls).toEqual([
            [{ queryKey: [RM_SIGN_OFF_KEY], type: "all" }],
            [{ queryKey: ["purchase-po-candidates"], type: "all" }],
            ...RECOMMENDATION_READS_INVALIDATIONS,
        ]);
    });

    it("a non-stale refusal keeps the sign-off and Kandidat WO calls and fetches no Recommendation read again", async () => {
        vi.mocked(signOffService.signRm).mockRejectedValueOnce(new ApiClientError(422, "x", { code: "SIGN_OFF_NO_WORK_ORDER" }));
        const { wrapper, qc } = makeWrapper();
        const reads = observeRecommendationReads(qc);
        await reads.ready();
        vi.mocked(qc.invalidateQueries).mockClear();

        const { result } = renderHook(() => useActionRmSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync({ ...rmQuery, fingerprint: FINGERPRINT }).catch(() => undefined); });

        expect(vi.mocked(qc.invalidateQueries).mock.calls).toEqual([
            [{ queryKey: [RM_SIGN_OFF_KEY], type: "all" }],
            [{ queryKey: ["purchase-po-candidates"], type: "all" }],
        ]);
        await waitFor(() => expect(reads.reads.candidates).toHaveBeenCalledTimes(2));
        for (const read of [reads.reads.unit, reads.reads.draftPos, reads.reads.history, reads.reads.units]) expect(read).toHaveBeenCalledTimes(1);
        reads.stop();
    });
});

// T91 (BR27, FD05, R37): a legacy unit that finished after the screen loaded answers 409 RECOMMENDATION_LEGACY_CLOSED to
// every old action. The screen shows the text, reads again what it may open, and sends no second request.
const LEGACY_CLOSED_TEXT = "Unit lama sudah selesai. Tidak ada aksi lagi.";
const legacyClosed = () => new ApiClientError(409, "server text", { code: "RECOMMENDATION_LEGACY_CLOSED" });
const holder = (permissions: string[]): AuthUser => ({
    id: "u1", email: "u1@test.local", status: "ACTIVE", role: "STAFF", permissions, profile: { first_name: "Rina", last_name: null, photo: null },
});

type FailingService = { mockRejectedValueOnce: (error: unknown) => unknown; mock: { calls: unknown[][] } };
type LegacyCase = { name: string; service: () => FailingService; prepare: (wrapper: (props: { children: ReactNode }) => ReactNode) => () => Promise<unknown> };
const signBody = { ...rmQuery, fingerprint: FINGERPRINT };
const LEGACY_CASES: LegacyCase[] = [
    { name: "maker sign", service: () => vi.mocked(signOffService.signRm), prepare: (wrapper) => { const { result } = renderHook(() => useActionRmSignOff(), { wrapper }); return () => result.current.mutateAsync(signBody); } },
    { name: "maker revoke", service: () => vi.mocked(signOffService.revokeRm), prepare: (wrapper) => { const { result } = renderHook(() => useActionRmRevokeSignOff(), { wrapper }); return () => result.current.mutateAsync(rmQuery); } },
    { name: "approver sign", service: () => vi.mocked(signOffService.signRmApprover), prepare: (wrapper) => { const { result } = renderHook(() => useActionRmApproverSignOff(), { wrapper }); return () => result.current.mutateAsync(signBody); } },
    { name: "approver revoke", service: () => vi.mocked(signOffService.revokeRmApprover), prepare: (wrapper) => { const { result } = renderHook(() => useActionRmApproverRevokeSignOff(), { wrapper }); return () => result.current.mutateAsync(rmQuery); } },
];

const PO = purchasePoKeys.all;
const poQuery = (category: "LOCAL" | "IMPORT") => ({ category, page: 1, take: 25 });
const LEGACY_READ_KEYS = {
    signOff: [RM_SIGN_OFF_KEY, "view"],
    // T61 r1 (R3-R1-F15, FQ07): the keys of the production query factories.
    rmWorkOrders: forecastRmKeys.workOrders({} as Parameters<typeof forecastRmKeys.workOrders>[0]),
    prodev: projectionQueries.recommendation("0f6d6d8e-2f0a-4d0e-9d4e-3f8f2f0a1c11", { page: 1, take: 25 }).queryKey,
    discontinue: discontinueQueries.materialList({ month: 8, year: 2026, page: 1, take: 20, order: "asc" }).queryKey,
    listLocal: [...PO, "list", poQuery("LOCAL")],
    listImport: [...PO, "list", poQuery("IMPORT")],
    feedLocal: [...PO, "feed", { category: "LOCAL" }],
    feedImport: [...PO, "feed", { category: "IMPORT" }],
    linesFeedLocal: [...PO, "lines-feed", { category: "LOCAL" }],
    linesFeedImport: [...PO, "lines-feed", { category: "IMPORT" }],
    detailLocal: purchasePoKeys.detail("po-local"),
    detailImport: purchasePoKeys.detail("po-import"),
    detailUnknown: purchasePoKeys.detail("po-unknown"),
} as const;
const PO_KEYS = ["listLocal", "listImport", "feedLocal", "feedImport", "linesFeedLocal", "linesFeedImport", "detailLocal", "detailImport", "detailUnknown"] as const;

/** Active reads of the three screens and of the PO pages; the detail of `po-unknown` never holds data (its category is unknown). */
function observeLegacyReads(client: QueryClient) {
    const reads = Object.fromEntries(Object.keys(LEGACY_READ_KEYS).map((name) => [name, vi.fn<() => Promise<unknown>>(() => Promise.resolve({ items: [] }))])) as Record<keyof typeof LEGACY_READ_KEYS, ReturnType<typeof vi.fn<() => Promise<unknown>>>>;
    reads.detailLocal.mockImplementation(() => Promise.resolve({ category: "LOCAL" }));
    reads.detailImport.mockImplementation(() => Promise.resolve({ category: "IMPORT" }));
    reads.detailUnknown.mockImplementation(() => Promise.reject(new Error("no data")));
    const stops = (Object.keys(LEGACY_READ_KEYS) as Array<keyof typeof LEGACY_READ_KEYS>).map((name) =>
        new QueryObserver(client, { queryKey: LEGACY_READ_KEYS[name], queryFn: reads[name], retry: false, staleTime: 60_000 }).subscribe(() => undefined));
    return {
        reads,
        ready: () => waitFor(() => { for (const read of Object.values(reads)) expect(read).toHaveBeenCalledTimes(1); }),
        stop: () => { for (const stop of stops) stop(); },
    };
}

describe("RM sign and revoke answer 409 RECOMMENDATION_LEGACY_CLOSED (T91)", () => {
    it.each(LEGACY_CASES)("$name: shows the text, reads the screens, the unit, and the Kandidat WO again, and sends one request", async ({ service, prepare }) => {
        const { wrapper, qc, store } = makeWrapper();
        service().mockRejectedValueOnce(legacyClosed());
        const recommendation = observeRecommendationReads(qc);
        const screens = observeLegacyReads(qc);
        await recommendation.ready();
        await screens.ready();
        const run = prepare(wrapper);

        await act(async () => { await run().catch(() => undefined); });

        expect(store.get(errorAtom).message).toBe(LEGACY_CLOSED_TEXT);
        await expectRecommendationReadsFetchedAgain(recommendation);
        await waitFor(() => { for (const name of ["signOff", "rmWorkOrders", "prodev", "discontinue"] as const) expect(screens.reads[name]).toHaveBeenCalledTimes(2); });
        expect(service().mock.calls).toHaveLength(1);
        recommendation.stop();
        screens.stop();
    });

    it("keeps its two old calls with their keys and options and adds no second call for one key (L661)", async () => {
        const { wrapper, qc } = makeWrapper();
        vi.mocked(signOffService.signRm).mockRejectedValueOnce(legacyClosed());
        const run = LEGACY_CASES[0]!.prepare(wrapper);

        await act(async () => { await run().catch(() => undefined); });

        const calls = vi.mocked(qc.invalidateQueries).mock.calls.map(([filters]) => filters?.queryKey);
        expect(calls.filter((key) => key?.[0] === candidatesKeys.all[0])).toHaveLength(1);
        expect(vi.mocked(qc.invalidateQueries).mock.calls.slice(0, 2)).toEqual([
            [{ queryKey: [RM_SIGN_OFF_KEY], type: "all" }],
            [{ queryKey: ["purchase-po-candidates"], type: "all" }],
        ]);
    });

    it("a 409 with another code keeps the text of today and fetches no screen read again", async () => {
        const { wrapper, qc, store } = makeWrapper();
        vi.mocked(signOffService.signRm).mockRejectedValueOnce(new ApiClientError(409, "x", { code: "RECOMMENDATION_LOCKED" }));
        const screens = observeLegacyReads(qc);
        await screens.ready();
        vi.mocked(qc.invalidateQueries).mockClear();
        const run = LEGACY_CASES[0]!.prepare(wrapper);

        await act(async () => { await run().catch(() => undefined); });

        expect(store.get(errorAtom).message).toBe("Rekomendasi sudah diajukan. Batalkan tanda tangan dulu.");
        expect(vi.mocked(qc.invalidateQueries).mock.calls).toEqual([
            [{ queryKey: [RM_SIGN_OFF_KEY], type: "all" }],
            [{ queryKey: ["purchase-po-candidates"], type: "all" }],
        ]);
        for (const name of ["rmWorkOrders", "prodev", "discontinue", ...PO_KEYS] as const) expect(screens.reads[name]).toHaveBeenCalledTimes(1);
        screens.stop();
    });

    // PN4, P4-R11-F1, PO4, P4-R12-F1: purchasePoKeys.all holds every category, so a refresh of the root fails for a token that reads one category.
    it("with only purchase:po:local:read, fetches again the LOCAL list, feed, lines feed, and detail, and no IMPORT or unknown read", async () => {
        const { wrapper, qc, store } = makeWrapper();
        store.set(currentUserAtom, holder(["purchase:po:local:read"]));
        vi.mocked(signOffService.signRm).mockRejectedValueOnce(legacyClosed());
        const screens = observeLegacyReads(qc);
        await screens.ready();
        const run = LEGACY_CASES[0]!.prepare(wrapper);

        await act(async () => { await run().catch(() => undefined); });

        await waitFor(() => { for (const name of ["listLocal", "feedLocal", "linesFeedLocal", "detailLocal"] as const) expect(screens.reads[name]).toHaveBeenCalledTimes(2); });
        for (const name of ["listImport", "feedImport", "linesFeedImport", "detailImport", "detailUnknown"] as const) expect(screens.reads[name]).toHaveBeenCalledTimes(1);
        screens.stop();
    });

    it("with no PO read key, sends no PO request", async () => {
        const { wrapper, qc, store } = makeWrapper();
        store.set(currentUserAtom, holder([]));
        vi.mocked(signOffService.signRm).mockRejectedValueOnce(legacyClosed());
        const screens = observeLegacyReads(qc);
        await screens.ready();
        const run = LEGACY_CASES[0]!.prepare(wrapper);

        await act(async () => { await run().catch(() => undefined); });

        await waitFor(() => expect(screens.reads.rmWorkOrders).toHaveBeenCalledTimes(2));
        for (const name of PO_KEYS) expect(screens.reads[name]).toHaveBeenCalledTimes(1);
        screens.stop();
    });
});

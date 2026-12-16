/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";

vi.mock("@/features/qc/incoming/incoming.service", () => ({ detail: vi.fn(async () => ({ slug: "inc-1" })) }));
vi.mock("@/features/qc/incoming/incoming-decision.service", () => ({
    decide: vi.fn(async () => ({ slug: "inc-1" })),
    samplingPlans: vi.fn(async () => ({ standard: { slug: "kritis" }, lots: [] })),
}));

import { ApiClientError } from "@/lib/api";
import { onlineManager } from "@tanstack/react-query";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { authScopeFromStore } from "@/features/auth/auth-scope";
import { currentUserAtom } from "@/features/auth/auth.store";
import * as incomingDecisionService from "@/features/qc/incoming/incoming-decision.service";
import { useIncomingDetail } from "@/features/qc/incoming/use.incoming";
import { useIncomingDecide, useIncomingSamplingPlans } from "@/features/qc/incoming/use.incoming-decide";
import { testUser } from "../../purchase/tracking/render-with-store";
import { wireIncoming } from "../qc.fixtures";
import { invalidatedKeys, keySet, RM_STOCK_KEYS } from "../qc.render";
import { DETAIL, LISTS, UUID, signedIn } from "./render-incoming-hook";

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("incoming sampling plan hook", () => {
    it("T16 useIncomingSamplingPlans without a chosen version stays idle, also on a manual refetch", async () => {
        const { wrapper } = signedIn();

        const { result } = renderHook(() => useIncomingSamplingPlans("inc-1", [""], true), { wrapper });
        await act(async () => {
            await result.current.reads[0]!.refetch();
        });

        expect(result.current.reads[0]!.fetchStatus).toBe("idle");
        expect(incomingDecisionService.samplingPlans).not.toHaveBeenCalled();
    });

    it("T16 useIncomingSamplingPlans reads the plans of the chosen version in the session scope (AC14)", async () => {
        const { wrapper, store } = signedIn();

        const { result } = renderHook(() => useIncomingSamplingPlans("inc-1", ["kritis"], true), { wrapper });
        await waitFor(() => expect(result.current.reads[0]!.isSuccess).toBe(true));

        expect(vi.mocked(incomingDecisionService.samplingPlans).mock.calls).toEqual([["inc-1", "kritis", expect.any(Function)]]);
        expect(vi.mocked(incomingDecisionService.samplingPlans).mock.calls[0]?.[2]()).toBe(true);
        act(() => store.set(currentUserAtom, testUser([], { id: "other" })));
        expect(vi.mocked(incomingDecisionService.samplingPlans).mock.calls[0]?.[2]()).toBe(false);
    });

    const plansOf = (slug: string) => ({ standard: { slug, version_number: 2, name: slug, is_default: false }, lots: [] });
    it("T18 useIncomingSamplingPlans keeps one read per chosen version (ui.md → comparison)", async () => {
        const { wrapper } = signedIn();
        vi.mocked(incomingDecisionService.samplingPlans).mockImplementation(async (_slug, standard) => plansOf(standard));

        const { result } = renderHook(() => useIncomingSamplingPlans("inc-1", ["kritis", "ketat"], true), { wrapper });
        await waitFor(() => expect(result.current.reads.every(read => read.isSuccess)).toBe(true));

        expect(vi.mocked(incomingDecisionService.samplingPlans).mock.calls).toEqual([
            ["inc-1", "kritis", expect.any(Function)], ["inc-1", "ketat", expect.any(Function)],
        ]);
        expect(result.current.reads.map(read => read.data?.standard.slug)).toEqual(["kritis", "ketat"]);
    });

    it("T18 read() takes a fresh read for a choice change, and the read it mounts sends no second request", async () => {
        const { wrapper } = signedIn();
        const first = plansOf("kritis");
        const fresh = { ...plansOf("kritis"), standard: { ...plansOf("kritis").standard, version_number: 3 } };
        vi.mocked(incomingDecisionService.samplingPlans).mockResolvedValueOnce(first).mockResolvedValueOnce(fresh);

        const { result, rerender } = renderHook(({ standards }) => useIncomingSamplingPlans("inc-1", standards, true),
            { wrapper, initialProps: { standards: [] as string[] } });
        await act(async () => { expect(await result.current.read("kritis")).toEqual(first); });
        rerender({ standards: ["kritis"] });
        await act(async () => { expect(await result.current.read("kritis")).toEqual(fresh); });

        expect(vi.mocked(incomingDecisionService.samplingPlans).mock.calls).toEqual(Array(2).fill(["inc-1", "kritis", expect.any(Function)]));
        await waitFor(() => expect(result.current.reads[0]!.data).toEqual(fresh));
    });

    it("FE-fix-r1 F6 a closed dialog keeps the chosen versions idle, also when the detail is invalidated", async () => {
        const { wrapper, client } = signedIn();
        vi.mocked(incomingDecisionService.samplingPlans).mockImplementation(async (_slug, standard) => plansOf(standard));

        const { result, rerender } = renderHook(({ enabled }) => useIncomingSamplingPlans("inc-1", ["kritis"], enabled),
            { wrapper, initialProps: { enabled: true } });
        await waitFor(() => expect(result.current.reads[0]!.isSuccess).toBe(true));
        rerender({ enabled: false });
        await act(() => client.invalidateQueries({ queryKey: ["qc.incoming", "detail", "inc-1"] }));

        expect(result.current.reads[0]!.fetchStatus).toBe("idle");
        expect(vi.mocked(incomingDecisionService.samplingPlans).mock.calls).toEqual([["inc-1", "kritis", expect.any(Function)]]);
    });
});

const decision = {
    expected_version: 3,
    decision_items: [{ lot_slug: "lot-1", expected_lot_version: 2, good_qty: 100, reject_qty: 0, sampling_plan_key: "a".repeat(64) }],
};
function mountDecide() {
    const { store, wrapper, client } = signedIn();
    const onRefreshResult = vi.fn();
    const hook = renderHook(() => useIncomingDecide("inc-1", onRefreshResult), { wrapper });
    return { ...hook, store, client, onRefreshResult };
}

it.each([[422, "VALIDATION_ERROR"], [404, "NOT_FOUND"], [429, "RATE_LIMITED"]] as const)(
    "T24.2 retains key and payload after resend returns %i %s", async (status, code) => {
        const { result } = mountDecide();
        const send = vi.mocked(incomingDecisionService.decide);
        send.mockRejectedValueOnce(new TypeError("Lost")).mockRejectedValueOnce(new ApiClientError(status, code, { code }));
        await act(() => expect(result.current.submit(decision)).rejects.toThrow("Lost"));
        const first = send.mock.calls[0]!;
        await act(() => expect(result.current.resend()).rejects.toThrow(code));
        expect(result.current.attempt).toMatchObject({ phase: "uncertain", key: first[1].idempotency_key, payload: decision });
        expect(send.mock.calls).toEqual(Array(2).fill(["inc-1", { ...decision, idempotency_key: first[1].idempotency_key }, expect.any(Function)]));
    },
);
it.each(["first send", "resend"])("T24.2 acknowledges SAMPLING_PLAN_CHANGED on %s and unlocks", async (phase) => {
    const { result } = mountDecide();
    if (phase === "resend") {
        vi.mocked(incomingDecisionService.decide).mockRejectedValueOnce(new TypeError("Lost"));
        await act(() => expect(result.current.submit(decision)).rejects.toThrow("Lost"));
    }
    const refusal = new ApiClientError(409, "Changed", { code: "SAMPLING_PLAN_CHANGED" });
    vi.mocked(incomingDecisionService.decide).mockRejectedValueOnce(refusal);
    await act(() => expect(phase === "resend" ? result.current.resend() : result.current.submit(decision)).rejects.toThrow("Changed"));
    const rejected = result.current.firstSendFailure ?? result.current.postReplayRejection;
    expect(rejected?.error).toBe(refusal);
    act(() => expect(result.current.acknowledge(rejected!.key)).toBe(true));
    expect(result.current.attempt).toBeNull();
});
it("T24.2 successful replay refreshes the detail, lists and stock and reports a failed detail refresh", async () => {
    const { result, client, onRefreshResult } = mountDecide();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    vi.mocked(incomingDecisionService.decide).mockRejectedValueOnce(new TypeError("Lost"));
    await act(() => expect(result.current.submit(decision)).rejects.toThrow("Lost"));
    const key = result.current.attempt!.key;
    await act(async () => { expect(await result.current.resend()).toMatchObject({ sent: true }); });
    expect(key).toMatch(UUID);
    expect(incomingDecisionService.decide).toHaveBeenNthCalledWith(2, "inc-1", { ...decision, idempotency_key: key }, expect.any(Function));
    expect(result.current.attempt).toBeNull();
    expect(onRefreshResult).toHaveBeenCalledWith(false);
    expect(invalidatedKeys(invalidate)).toEqual(keySet([LISTS, DETAIL, ...RM_STOCK_KEYS]));
});
it.each(["online", "queued offline"])("T24.3 identity changes before %s resend sends no request", async mode => {
    const { result, store, client } = mountDecide();
    vi.mocked(incomingDecisionService.decide).mockRejectedValueOnce(new TypeError("Lost"));
    await act(() => expect(result.current.submit(decision)).rejects.toThrow("Lost"));
    const resend = result.current.resend;
    let queued: Promise<unknown> | undefined;
    try {
        if (mode === "queued offline") {
            onlineManager.setOnline(false);
            act(() => { queued = resend().catch(() => undefined); });
            await waitFor(() => expect(client.getMutationCache().getAll().some(entry => entry.state.isPaused)).toBe(true));
        }
        act(() => store.set(currentUserAtom, testUser([], { id: "other" })));
        onlineManager.setOnline(true);
        await act(async () => { await (queued ?? resend()); });
        expect(incomingDecisionService.decide).toHaveBeenCalledTimes(1);
        expect(result.current.attempt).toBeNull();
    } finally { onlineManager.setOnline(true); }
});
it("T24.2 paused refresh preserves the confirmed response without another decision", async () => {
    const { wrapper, store, client } = signedIn();
    const row = ResponseQCIncomingSchema.parse(wireIncoming);
    const refresh = vi.fn();
    const result = renderHook(() => ({ command: useIncomingDecide(row.slug, refresh), detail: useIncomingDetail(row.slug) }), { wrapper }).result;
    await waitFor(() => expect(result.current.detail.isSuccess).toBe(true));
    vi.mocked(incomingDecisionService.decide).mockImplementationOnce(async () => {
        onlineManager.setOnline(false);
        return row;
    });
    try {
        await act(async () => { expect(await result.current.command.submit(decision)).toEqual({ sent: true, response: row }); });
        await waitFor(() => expect(result.current.command.status).toBe("refresh-failed"));
        expect(refresh.mock.calls).toEqual([[false]]);
        expect(result.current.command.attempt).toBeNull();
        expect(incomingDecisionService.decide).toHaveBeenCalledTimes(1);
        expect(client.getQueryState([...DETAIL, authScopeFromStore(store)])?.fetchStatus).toBe("paused");
    } finally { onlineManager.setOnline(true); }
});
it("T24.3 closing and reopening the dialog exposes the same page-owned attempt", async () => {
    const { wrapper } = signedIn();
    const { result, rerender } = renderHook(({ open }) => {
        const command = useIncomingDecide("inc-1");
        return open ? command : null;
    }, { initialProps: { open: true }, wrapper });
    vi.mocked(incomingDecisionService.decide).mockRejectedValueOnce(new TypeError("Lost"));
    await act(() => expect(result.current!.submit(decision)).rejects.toThrow("Lost"));
    const first = result.current!.attempt!;
    expect(first.key).toMatch(UUID);
    rerender({ open: false });
    rerender({ open: true });
    expect(result.current!.attempt).toEqual(first);
    expect(result.current!.attempt?.payload).toEqual(decision);
    expect(incomingDecisionService.decide).toHaveBeenCalledTimes(1);
});

const chosen = {
    expected_version: 3,
    decision_items: [{
        lot_slug: "lot-1", expected_lot_version: 2, good_qty: 80, reject_qty: 0, sampling_plan_key: "b".repeat(64),
        sampling_standard_slug: "kritis", sampling_reason: "Bahan kritis",
    }],
};
it("T16 a decision with a chosen version sends its slug and reason, and resends them with the same key (BR12, BR13)", async () => {
    const { result } = mountDecide();
    const send = vi.mocked(incomingDecisionService.decide);
    send.mockRejectedValueOnce(new TypeError("Lost"));
    await act(() => expect(result.current.submit(chosen)).rejects.toThrow("Lost"));
    const key = result.current.attempt!.key;
    await act(async () => { expect(await result.current.resend()).toMatchObject({ sent: true }); });
    expect(send.mock.calls).toEqual(Array(2).fill(["inc-1", { ...chosen, idempotency_key: key }, expect.any(Function)]));
});
it("T16 FS10 another version choice after a confirmed refusal sends a new key; an uncertain choice keeps its key", async () => {
    const { result } = mountDecide();
    const send = vi.mocked(incomingDecisionService.decide);
    const changed = new ApiClientError(409, "Changed", { code: "SAMPLING_PLAN_CHANGED" });
    send.mockRejectedValueOnce(changed).mockRejectedValueOnce(new TypeError("Lost"));
    await act(() => expect(result.current.submit(chosen)).rejects.toThrow("Changed"));
    act(() => expect(result.current.acknowledge(result.current.firstSendFailure!.key)).toBe(true));
    const other = { ...chosen, decision_items: [{ ...chosen.decision_items[0]!, sampling_standard_slug: "umum", sampling_plan_key: "c".repeat(64) }] };
    await act(() => expect(result.current.submit(other)).rejects.toThrow("Lost"));
    const [first, second] = send.mock.calls.map(([, body]) => body.idempotency_key);
    expect(second).toMatch(UUID);
    expect(second).not.toBe(first);
    await act(async () => { expect(await result.current.submit(chosen)).toEqual({ sent: false, reason: "blocked" }); });
    expect(result.current.attempt).toMatchObject({ key: second, payload: other, phase: "uncertain" });
});

/** @vitest-environment jsdom */
import { act, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/qc/incoming/incoming.service", () => ({
    internalBatchSuggestion: vi.fn(),
}));

import type { ResponseQCInternalBatchSuggestionDTO } from "@erp/shared/qc/incoming/incoming.schema";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import { qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";
import { authScopeFromStore } from "@/features/auth/auth-scope";
import { answer, deferred, mountSuggestion, refusal } from "./internal-batch.render";

// Review fe r4 (F1, F2; BR57–BR59, AC80, AC81, FQ07): the transitions of useInternalBatchSuggestion through the hook, with the
// exact number of reads. The pure transitions have their own test (internal-batch-suggestion.test.ts).
const suggest = vi.mocked(incomingService.internalBatchSuggestion);
const DATE = { receivedOn: "2026-12-21", enabled: true };
const UNCHECKED = { receivedOn: "2026-12-21", enabled: false };
const reads = () => suggest.mock.calls.map(([slug, date]) => [slug, date]);

beforeEach(() => {
    suggest.mockReset();
});

describe("useInternalBatchSuggestion: one read per activation (F2)", () => {
    it("a success, a failed refresh, then a reactivation with a delayed answer: exactly three reads, and the delayed answer fills", async () => {
        const third = deferred<ResponseQCInternalBatchSuggestionDTO>();
        suggest.mockResolvedValueOnce(answer("SJ-2612-IMP-001")).mockRejectedValueOnce(refusal(429, "RATE_LIMITED")).mockReturnValueOnce(third.promise);
        const { result, change } = mountSuggestion(DATE);
        await waitFor(() => expect(result.current.value).toBe("SJ-2612-IMP-001"));
        change(UNCHECKED);
        change(DATE);
        await waitFor(() => expect(result.current.suggestion.isError).toBe(true));

        change(UNCHECKED);
        change(DATE);
        await waitFor(() => expect(suggest).toHaveBeenCalledTimes(3));
        expect(result.current.suggestion).toMatchObject({ isLoading: true, isError: false, number: null });
        await act(async () => { third.resolve(answer("SJ-2612-IMP-002")); });

        await waitFor(() => expect(result.current.value).toBe("SJ-2612-IMP-002"));
        expect(reads()).toEqual([["inc-1", "2026-12-21"], ["inc-1", "2026-12-21"], ["inc-1", "2026-12-21"]]);
    });

    // Review fe r5 F1: the replacement is a new activation, so a read sent before the refusal never gives it.
    it("a replacement while the read of the activation runs retires that read and starts one more; only its answer goes over the refused value", async () => {
        const first = deferred<ResponseQCInternalBatchSuggestionDTO>();
        suggest.mockReturnValueOnce(first.promise).mockResolvedValueOnce(answer("SJ-2612-IMP-002"));
        const { result } = mountSuggestion(DATE);
        await waitFor(() => expect(suggest).toHaveBeenCalledTimes(1));
        const firstGuard = suggest.mock.calls[0]?.[2];
        act(() => result.current.type("SJ-2612-IMP-GDG1"));

        let replaced: Promise<void> = Promise.resolve();
        act(() => { replaced = result.current.suggestion.replace(); });
        await act(async () => {
            first.resolve(answer("SJ-2612-IMP-001"));
            await replaced;
        });

        expect(firstGuard?.()).toBe(false);
        expect(result.current.value).toBe("SJ-2612-IMP-002");
        expect(suggest).toHaveBeenCalledTimes(2);
    });

    it("the release of an attempt whose read had answered reads nothing and keeps the field", async () => {
        suggest.mockResolvedValueOnce(answer("SJ-2612-IMP-001"));
        const { result, rerender } = mountSuggestion(DATE);
        await waitFor(() => expect(result.current.value).toBe("SJ-2612-IMP-001"));

        rerender({ ...DATE, held: true });
        expect(result.current.suggestion).toMatchObject({ number: null, isSuccess: false });
        rerender({ ...DATE, held: false });

        expect(result.current.suggestion).toMatchObject({ number: "SJ-2612-IMP-001", isSuccess: true });
        expect(result.current.value).toBe("SJ-2612-IMP-001");
        expect(suggest).toHaveBeenCalledTimes(1);
    });

    // Review fe r5 F1 (FT05): a hold and a release are changes of the props, not events: they start no read.
    it("a hold and a release read nothing: a read from before the send that ends while held fills the untouched field at the release", async () => {
        const beforeSend = deferred<ResponseQCInternalBatchSuggestionDTO>();
        suggest.mockReturnValueOnce(beforeSend.promise);
        const { result, rerender, fills } = mountSuggestion(DATE);
        await waitFor(() => expect(suggest).toHaveBeenCalledTimes(1));

        rerender({ ...DATE, held: true });
        await act(async () => { beforeSend.resolve(answer("SJ-2612-IMP-001")); });
        expect(fills).toEqual([]);
        expect(result.current.suggestion).toMatchObject({ number: null, isSuccess: false });
        rerender({ ...DATE, held: false });

        await waitFor(() => expect(result.current.value).toBe("SJ-2612-IMP-001"));
        expect(suggest).toHaveBeenCalledTimes(1);
    });

    // Review fe r6 F1 (FT05): the confirmed-refusal handler releases the attempt and calls `replace` in the same event. Its
    // render still holds; the read starts there, and the render of the release starts none.
    it("a 'replace' from the refusal handler, in the render that still holds, starts exactly one read; the release render reads nothing", async () => {
        suggest.mockResolvedValueOnce(answer("SJ-2612-IMP-001")).mockResolvedValueOnce(answer("SJ-2612-IMP-002"));
        const { result, rerender, fills } = mountSuggestion(DATE);
        await waitFor(() => expect(result.current.value).toBe("SJ-2612-IMP-001"));
        rerender({ ...DATE, held: true });

        let replaced: Promise<void> = Promise.resolve();
        act(() => { replaced = result.current.suggestion.replace(); });
        expect(suggest).toHaveBeenCalledTimes(2);
        await act(async () => { await replaced; });
        expect(fills).toEqual(["SJ-2612-IMP-001"]);
        rerender({ ...DATE, held: false });

        await waitFor(() => expect(result.current.value).toBe("SJ-2612-IMP-002"));
        expect(suggest).toHaveBeenCalledTimes(2);
        expect(fills).toEqual(["SJ-2612-IMP-001", "SJ-2612-IMP-002"]);
    });

    it("an unmount retires the read in flight", async () => {
        suggest.mockReturnValueOnce(new Promise<ResponseQCInternalBatchSuggestionDTO>(() => undefined));
        const { unmount } = mountSuggestion(DATE);
        await waitFor(() => expect(suggest).toHaveBeenCalledTimes(1));
        const guard = suggest.mock.calls[0]?.[2];

        unmount();

        expect(guard?.()).toBe(false);
    });
});

// Review fe r5 F2 (BR59, AC80, T15): a cached answer that looks fresh (a device clock set back) never stands in for the replacement.
describe("useInternalBatchSuggestion: the replacement reads past a cache with a future dataUpdatedAt", () => {
    it("a cached -001 dated five minutes ahead: 'replace' sends a second read and puts its -002 over the refused value", async () => {
        suggest.mockResolvedValueOnce(answer("SJ-2612-IMP-001")).mockResolvedValueOnce(answer("SJ-2612-IMP-002"));
        const { result, store, client } = mountSuggestion(DATE);
        await waitFor(() => expect(result.current.value).toBe("SJ-2612-IMP-001"));
        const key = qcIncomingKeys.internalBatchSuggestion("inc-1", authScopeFromStore(store), "2026-12-21");
        client.setQueryData(key, answer("SJ-2612-IMP-001"), { updatedAt: Date.now() + 5 * 60_000 });
        expect(client.getQueryState(key)?.dataUpdatedAt).toBeGreaterThan(Date.now());

        await act(async () => { await result.current.suggestion.replace(); });

        expect(suggest).toHaveBeenCalledTimes(2);
        expect(result.current.value).toBe("SJ-2612-IMP-002");
        expect(result.current.suggestion.number).toBe("SJ-2612-IMP-002");
        expect(client.getQueryData(key)).toEqual(answer("SJ-2612-IMP-002"));
    });
});

describe("useInternalBatchSuggestion: a pending refusal across an uncheck and a recheck (F1)", () => {
    /** "SJ-2612-IMP-GDG1" is refused with QC_INTERNAL_BATCH_TAKEN, the replacement read fails, and the warehouse unchecks the line. */
    const refuseThenUncheck = async (typed: string | null) => {
        suggest.mockResolvedValueOnce(answer("SJ-2612-IMP-001")).mockRejectedValueOnce(refusal(429, "RATE_LIMITED")).mockResolvedValueOnce(answer("SJ-2612-IMP-003"));
        const view = mountSuggestion(DATE);
        await waitFor(() => expect(view.result.current.value).toBe("SJ-2612-IMP-001"));
        if (typed) act(() => view.result.current.type(typed));
        // The send holds the number; the refusal releases it, and the dialog asks for the replacement.
        view.rerender({ ...DATE, held: true });
        view.rerender({ ...DATE, held: false });
        await act(async () => { await view.result.current.suggestion.replace(); });
        await waitFor(() => expect(view.result.current.suggestion.isError).toBe(true));
        view.change(UNCHECKED);
        return view;
    };

    it("a typed number: the recheck read on the same date replaces the refused value", async () => {
        const { result, change } = await refuseThenUncheck("SJ-2612-IMP-GDG1");
        expect(result.current.value).toBe("SJ-2612-IMP-GDG1");

        change(DATE);

        await waitFor(() => expect(result.current.value).toBe("SJ-2612-IMP-003"));
        expect(suggest).toHaveBeenCalledTimes(3);
    });

    it("an untouched suggested number: the field is empty after the refusal, and the recheck read fills it", async () => {
        const { result, change, fills } = await refuseThenUncheck(null);
        expect(result.current.value).toBe("");

        change(DATE);

        await waitFor(() => expect(result.current.value).toBe("SJ-2612-IMP-003"));
        expect(fills).toEqual(["SJ-2612-IMP-001", "", "SJ-2612-IMP-003"]);
        expect(suggest).toHaveBeenCalledTimes(3);
    });

    it("an edit after the refusal ends it: the recheck read keeps the edit", async () => {
        const { result, change } = await refuseThenUncheck("SJ-2612-IMP-GDG1");
        act(() => result.current.type("SJ-2612-IMP-GDG2"));

        change(DATE);

        await waitFor(() => expect(result.current.suggestion.number).toBe("SJ-2612-IMP-003"));
        expect(result.current.value).toBe("SJ-2612-IMP-GDG2");
        expect(suggest).toHaveBeenCalledTimes(3);
    });

    it("a reset of the form ends it: the recheck read keeps the number that the reset put", async () => {
        const { result, change } = await refuseThenUncheck("SJ-2612-IMP-GDG1");
        act(() => result.current.suggestion.restart("SJ-2612-IMP-GDG1"));

        change(DATE);

        await waitFor(() => expect(result.current.suggestion.number).toBe("SJ-2612-IMP-003"));
        expect(result.current.value).toBe("SJ-2612-IMP-GDG1");
    });

    it("a new date while unchecked ends it: the recheck read keeps the typed value (AC79)", async () => {
        const { result, change } = await refuseThenUncheck("SJ-2612-IMP-GDG1");
        change({ receivedOn: "2027-01-02", enabled: false });

        change({ receivedOn: "2027-01-02", enabled: true });

        await waitFor(() => expect(result.current.suggestion.number).toBe("SJ-2612-IMP-003"));
        expect(result.current.value).toBe("SJ-2612-IMP-GDG1");
        expect(reads()).toEqual([["inc-1", "2026-12-21"], ["inc-1", "2026-12-21"], ["inc-1", "2027-01-02"]]);
    });
});

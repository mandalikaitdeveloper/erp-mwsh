/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { onlineManager } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/qc/incoming/incoming.service", () => ({ detail: vi.fn(), updateSupplierBatches: vi.fn() }));

import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { authScopeFromStore } from "@/features/auth/auth-scope";
import { currentUserAtom } from "@/features/auth/auth.store";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import { useIncomingDetail } from "@/features/qc/incoming/use.incoming";
import {
    SUPPLIER_BATCH_POST_REPLAY_CODES,
    useIncomingSupplierBatch,
    type SupplierBatchCommand,
} from "@/features/qc/incoming/use.incoming-supplier-batch";
import { testUser } from "../../purchase/tracking/render-with-store";
import { wireIncoming } from "../qc.fixtures";
import { invalidatedKeys, keySet } from "../qc.render";
import { DETAIL, LISTS, UUID, signedIn } from "./render-incoming-hook";

const incoming = ResponseQCIncomingSchema.parse(wireIncoming);
const send = vi.mocked(incomingService.updateSupplierBatches);
const detail = vi.mocked(incomingService.detail);
const lot = { lot_slug: "lot-1", expected_supplier_batch: "B-2411", supplier_batch: "B-2412" };
const command: SupplierBatchCommand = { lots: [lot] };
// "Ubah Terima Fisik" with the real SJ number (final-decision BR68, change 2026-12-22).
const sj = { expected_delivery_note_number: "SJ-2612-IMP-005", delivery_note_number: "SJ/XII/778", delivery_note_date: "2026-12-21" };
const sjCommand: SupplierBatchCommand = { sj };
const lost = () => new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch"));
/** What the service gets for one attempt: the path slug, the body, the key, and the per-send guard. */
const sentWith = (key: unknown) => ["inc-1", command, key, expect.any(Function)];

beforeEach(() => {
    send.mockReset();
    detail.mockReset();
    send.mockResolvedValue(incoming);
    detail.mockResolvedValue(incoming);
});

/** The page owns the attempt next to its detail read, as incoming-detail.tsx does (L472). */
const mount = async () => {
    const { wrapper, store, client } = signedIn();
    const view = renderHook(() => ({ detail: useIncomingDetail("inc-1"), batch: useIncomingSupplierBatch("inc-1") }), { wrapper });
    await waitFor(() => expect(view.result.current.detail.isSuccess).toBe(true));
    detail.mockClear();
    return { ...view, store, client };
};

describe("useIncomingSupplierBatch (FS10, FS12, N12)", () => {
    it("a save sends one UUID key, toasts once, invalidates the lists, refreshes the scoped detail, and resets", async () => {
        const { result, store, client } = await mount();
        const invalidate = vi.spyOn(client, "invalidateQueries");
        // The refresh cancels and refetches exactly the scoped detail of the page (lib/query-refresh.ts).
        const cancel = vi.spyOn(client, "cancelQueries");

        await act(async () => { expect(await result.current.batch.command.submit(command)).toEqual({ sent: true, response: incoming }); });

        expect(send.mock.calls).toEqual([sentWith(expect.stringMatching(UUID))]);
        expect(store.get(notificationAtom)).toEqual({ title: "Batch supplier tersimpan", message: "" });
        expect(invalidatedKeys(invalidate)).toEqual(keySet([LISTS, DETAIL]));
        expect(cancel.mock.calls.map(([filters]) => filters)).toEqual([{ queryKey: [...DETAIL, authScopeFromStore(store)], exact: true, type: "all" }]);
        await waitFor(() => expect(result.current.batch.saved).toBeNull());
        expect(detail).toHaveBeenCalledTimes(1);
        expect(result.current.batch.command.attempt).toBeNull();
        expect(result.current.batch.pending).toBe(false);
    });

    it("a new save after a confirmed change sends a new key, also with the same body", async () => {
        const { result } = await mount();

        await act(async () => { await result.current.batch.command.submit(command); });
        await act(async () => { await result.current.batch.command.submit(command); });

        const [first, second] = send.mock.calls.map(([, , key]) => key);
        expect(first).toMatch(UUID);
        expect(second).toMatch(UUID);
        expect(second).not.toBe(first);
    });

    it("a lost answer keeps the attempt; 'Kirim Ulang' sends the same key and body and its replay ends the attempt", async () => {
        const { result, store } = await mount();
        // The server committed the first send: the resend gets its replay (S11).
        const replay = ResponseQCIncomingSchema.parse({ ...wireIncoming, replayed: true });
        send.mockRejectedValueOnce(lost()).mockResolvedValueOnce(replay);
        const toasts: unknown[] = [];
        store.sub(notificationAtom, () => toasts.push(store.get(notificationAtom)));

        await act(() => expect(result.current.batch.command.submit(command)).rejects.toBeInstanceOf(ApiOutcomeUnknownError));
        const key = result.current.batch.command.attempt?.key;
        expect(key).toMatch(UUID);
        expect(result.current.batch.command.attempt).toMatchObject({ phase: "uncertain", payload: command });
        expect(result.current.batch.uncertain).toBe(true);
        expect(result.current.batch.pending).toBe(true);
        await act(async () => { expect(await result.current.batch.command.submit({ lots: [{ ...lot, supplier_batch: "B-9" }] })).toEqual({ sent: false, reason: "blocked" }); });

        await act(async () => { expect(await result.current.batch.command.resend()).toEqual({ sent: true, response: replay }); });

        expect(send.mock.calls).toEqual([sentWith(key), sentWith(key)]);
        expect(result.current.batch.command.attempt).toBeNull();
        expect(result.current.batch.uncertain).toBe(false);
        expect(toasts).toEqual([{ title: "Batch supplier tersimpan", message: "" }]);
    });

    it.each([[429, "RATE_LIMITED"], [422, "VALIDATION_ERROR"]] as const)("a resend answered %i %s stays uncertain with the same key and body", async (status, code) => {
        const { result } = await mount();
        send.mockRejectedValueOnce(lost()).mockRejectedValueOnce(new ApiClientError(status, code, { code }));

        await act(() => expect(result.current.batch.command.submit(command)).rejects.toBeInstanceOf(ApiOutcomeUnknownError));
        const key = result.current.batch.command.attempt?.key;
        await act(() => expect(result.current.batch.command.resend()).rejects.toThrow(code));

        expect(result.current.batch.command.attempt).toMatchObject({ phase: "uncertain", key, payload: command });
        expect(result.current.batch.command.postReplayRejection).toBeNull();
        expect(result.current.batch.uncertain).toBe(true);
        expect(send.mock.calls).toEqual([sentWith(key), sentWith(key)]);
    });

    it("FE1-04 a 409 marked stale keeps the page data through a failed read until the dialog ends it (L472)", async () => {
        const { result } = await mount();
        expect(result.current.batch.stale).toBe(false);

        act(() => result.current.batch.setStale(true));
        expect(result.current.batch.stale).toBe(true);
        expect(result.current.batch.pending).toBe(true);

        act(() => result.current.batch.setStale(false));
        expect(result.current.batch.pending).toBe(false);
    });

    it("lists exactly the eight refusals that the server gives after its replay check", () => {
        expect([...SUPPLIER_BATCH_POST_REPLAY_CODES].sort()).toEqual([
            "QC_INTERNAL_BATCH_FIXED", "QC_INTERNAL_BATCH_TAKEN", "QC_SJ_NUMBER_INTERNAL", "QC_STATE_INVALID", "QC_SUPPLIER_BATCH_DUPLICATE", "QC_SUPPLIER_BATCH_UNCHANGED",
            "STALE_VERSION", "STOCK_DATE_INVALID",
        ]);
    });

    it.each([
        [409, "STALE_VERSION"], [400, "QC_STATE_INVALID"], [400, "QC_SUPPLIER_BATCH_DUPLICATE"], [400, "QC_SUPPLIER_BATCH_UNCHANGED"],
        // BR59, BR61: the number checks come after the locked replay check, so they are sure refusals too.
        [400, "QC_INTERNAL_BATCH_TAKEN"], [400, "QC_INTERNAL_BATCH_FIXED"],
    ] as const)("a resend answered %i %s is a sure refusal that unlocks the page", async (status, code) => {
        const { result } = await mount();
        const refusal = new ApiClientError(status, "Ditolak", { code });
        send.mockRejectedValueOnce(lost()).mockRejectedValueOnce(refusal);

        await act(() => expect(result.current.batch.command.submit(command)).rejects.toBeInstanceOf(ApiOutcomeUnknownError));
        await act(() => expect(result.current.batch.command.resend()).rejects.toBe(refusal));

        const rejected = result.current.batch.command.postReplayRejection;
        expect(rejected?.error).toBe(refusal);
        act(() => expect(result.current.batch.command.acknowledge(rejected!.key)).toBe(true));
        expect(result.current.batch.command.attempt).toBeNull();
        await waitFor(() => expect(result.current.batch.pending).toBe(false));
    });

    it("a first send refused at its line is a confirmed failure, and the corrected body gets a new key", async () => {
        const { result } = await mount();
        const refusal = new ApiClientError(400, "Item PO dan batch supplier tidak boleh duplikat", { code: "QC_SUPPLIER_BATCH_DUPLICATE" });
        send.mockRejectedValueOnce(refusal);

        await act(() => expect(result.current.batch.command.submit(command)).rejects.toBe(refusal));
        expect(result.current.batch.uncertain).toBe(false);
        act(() => expect(result.current.batch.command.acknowledge(result.current.batch.command.firstSendFailure!.key)).toBe(true));
        const corrected: SupplierBatchCommand = { lots: [{ ...lot, supplier_batch: "B-2415" }] };
        await act(async () => { expect(await result.current.batch.command.submit(corrected)).toMatchObject({ sent: true }); });

        const [first, second] = send.mock.calls.map(([, , key]) => key);
        expect(second).not.toBe(first);
        expect(send.mock.calls[1]?.[1]).toEqual(corrected);
    });

    it.each(["online", "queued offline"])("an identity change before the %s resend sends no request", async (mode) => {
        const { result, store, client } = await mount();
        send.mockRejectedValueOnce(lost());
        await act(() => expect(result.current.batch.command.submit(command)).rejects.toBeInstanceOf(ApiOutcomeUnknownError));
        const resend = result.current.batch.command.resend;
        let queued: Promise<unknown> | undefined;
        try {
            if (mode === "queued offline") {
                onlineManager.setOnline(false);
                act(() => { queued = resend().catch(() => undefined); });
                await waitFor(() => expect(client.getMutationCache().getAll().some((entry) => entry.state.isPaused)).toBe(true));
            }
            act(() => store.set(currentUserAtom, testUser([], { id: "other" })));
            onlineManager.setOnline(true);
            await act(async () => { await (queued ?? resend()); });

            expect(send).toHaveBeenCalledTimes(1);
            expect(result.current.batch.command.attempt).toBeNull();
        } finally { onlineManager.setOnline(true); }
    });

    it("a save whose detail refresh fails stays saved: one toast, no attempt, and the stale notice", async () => {
        const { result, store } = await mount();
        // A 403 is not retried, so the one refresh of the save fails.
        detail.mockRejectedValueOnce(new ApiClientError(403, "Refused"));

        await act(async () => { expect(await result.current.batch.command.submit(command)).toEqual({ sent: true, response: incoming }); });

        await waitFor(() => expect(result.current.batch.saved).toBe("failed"));
        expect(result.current.batch.command.attempt).toBeNull();
        expect(result.current.batch.pending).toBe(true);
        expect(send).toHaveBeenCalledTimes(1);
        expect(store.get(notificationAtom)).toEqual({ title: "Batch supplier tersimpan", message: "" });
    });
});

describe("useIncomingSupplierBatch with Tidak ada batch (BR61, FS10)", () => {
    it("AC84 sends the marked line and the first number with one key, as the dialog built them", async () => {
        const { result } = await mount();
        const marked: SupplierBatchCommand = {
            internal_batch_number: "SJ-2612-IMP-002", lots: [{ lot_slug: "lot-1", expected_supplier_batch: null, supplier_batch_absent: true }],
        };

        await act(async () => { await result.current.batch.command.submit(marked); });

        expect(send.mock.calls).toEqual([["inc-1", marked, expect.stringMatching(UUID), expect.any(Function)]]);
    });

    it("a lost answer, then QC_INTERNAL_BATCH_TAKEN on the resend: the same key and body went twice, and the page unlocks", async () => {
        const { result } = await mount();
        const marked: SupplierBatchCommand = {
            internal_batch_number: "SJ-2612-IMP-001", lots: [{ lot_slug: "lot-1", expected_supplier_batch: null, supplier_batch_absent: true }],
        };
        const taken = new ApiClientError(400, "Nomor SJ-2612-IMP-001 sudah dipakai", { code: "QC_INTERNAL_BATCH_TAKEN" });
        send.mockRejectedValueOnce(lost()).mockRejectedValueOnce(taken);

        await act(() => expect(result.current.batch.command.submit(marked)).rejects.toBeInstanceOf(ApiOutcomeUnknownError));
        const key = result.current.batch.command.attempt?.key;
        await act(() => expect(result.current.batch.command.resend()).rejects.toBe(taken));

        expect(send.mock.calls).toEqual([["inc-1", marked, key, expect.any(Function)], ["inc-1", marked, key, expect.any(Function)]]);
        act(() => expect(result.current.batch.command.acknowledge(result.current.batch.command.postReplayRejection!.key)).toBe(true));
        await waitFor(() => expect(result.current.batch.pending).toBe(false));
        expect(result.current.batch.uncertain).toBe(false);
    });
});

describe("useIncomingSupplierBatch with Nomor SJ asli (BR68, BR69, BR71)", () => {
    it("AC96 an SJ-only save sends sj with one key, toasts Nomor SJ tersimpan, and refreshes Goods Issue and PO Tracking", async () => {
        const { result, store, client } = await mount();
        const invalidate = vi.spyOn(client, "invalidateQueries");

        await act(async () => { expect(await result.current.batch.command.submit(sjCommand)).toEqual({ sent: true, response: incoming }); });

        expect(send.mock.calls).toEqual([["inc-1", sjCommand, expect.stringMatching(UUID), expect.any(Function)]]);
        expect(store.get(notificationAtom)).toEqual({ title: "Nomor SJ tersimpan", message: "" });
        expect(invalidatedKeys(invalidate)).toEqual(keySet([LISTS, DETAIL, ["qc.issue"], ["purchase-tracking"]]));
    });

    it("AC101 a combined save toasts Nomor SJ dan batch supplier tersimpan; a lot-only save refreshes no Goods Issue or PO Tracking", async () => {
        const { result, store, client } = await mount();
        const invalidate = vi.spyOn(client, "invalidateQueries");

        await act(async () => { await result.current.batch.command.submit({ sj, lots: [lot] }); });
        expect(store.get(notificationAtom)).toEqual({ title: "Nomor SJ dan batch supplier tersimpan", message: "" });
        invalidate.mockClear();

        await act(async () => { await result.current.batch.command.submit(command); });
        expect(store.get(notificationAtom)).toEqual({ title: "Batch supplier tersimpan", message: "" });
        expect(invalidatedKeys(invalidate)).toEqual(keySet([LISTS, DETAIL]));
    });

    it("an unknown SJ-only result keeps its key and body; the same-key resend that commits refreshes Goods Issue and PO Tracking once", async () => {
        const { result, store, client } = await mount();
        send.mockRejectedValueOnce(lost()).mockResolvedValueOnce(incoming);
        const invalidate = vi.spyOn(client, "invalidateQueries");

        await act(() => expect(result.current.batch.command.submit(sjCommand)).rejects.toBeInstanceOf(ApiOutcomeUnknownError));
        const key = result.current.batch.command.attempt?.key;
        expect(result.current.batch.command.attempt).toMatchObject({ phase: "uncertain", payload: sjCommand });
        expect(invalidatedKeys(invalidate)).toEqual([]);

        await act(async () => { expect(await result.current.batch.command.resend()).toMatchObject({ sent: true }); });

        expect(send.mock.calls).toEqual([["inc-1", sjCommand, key, expect.any(Function)], ["inc-1", sjCommand, key, expect.any(Function)]]);
        expect(store.get(notificationAtom)).toEqual({ title: "Nomor SJ tersimpan", message: "" });
        expect(invalidatedKeys(invalidate)).toEqual(keySet([LISTS, DETAIL, ["qc.issue"], ["purchase-tracking"]]));
    });

    it.each([[400, "QC_SJ_NUMBER_INTERNAL"], [400, "STOCK_DATE_INVALID"]] as const)("a resend answered %i %s is a sure refusal that unlocks the page", async (status, code) => {
        const { result } = await mount();
        const refusal = new ApiClientError(status, "Ditolak", { code });
        send.mockRejectedValueOnce(lost()).mockRejectedValueOnce(refusal);

        await act(() => expect(result.current.batch.command.submit(sjCommand)).rejects.toBeInstanceOf(ApiOutcomeUnknownError));
        await act(() => expect(result.current.batch.command.resend()).rejects.toBe(refusal));

        expect(result.current.batch.command.postReplayRejection?.error).toBe(refusal);
        act(() => expect(result.current.batch.command.acknowledge(result.current.batch.command.postReplayRejection!.key)).toBe(true));
        await waitFor(() => expect(result.current.batch.pending).toBe(false));
    });

    it("a resend of the SJ number answered by a generic 422 stays unknown with the same key and body", async () => {
        const { result } = await mount();
        send.mockRejectedValueOnce(lost()).mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", { code: "VALIDATION_ERROR" }));

        await act(() => expect(result.current.batch.command.submit(sjCommand)).rejects.toBeInstanceOf(ApiOutcomeUnknownError));
        const key = result.current.batch.command.attempt?.key;
        await act(() => expect(result.current.batch.command.resend()).rejects.toBeInstanceOf(ApiClientError));

        expect(result.current.batch.command.attempt).toMatchObject({ phase: "uncertain", key, payload: sjCommand });
        expect(result.current.batch.command.postReplayRejection).toBeNull();
        expect(send.mock.calls).toEqual([["inc-1", sjCommand, key, expect.any(Function)], ["inc-1", sjCommand, key, expect.any(Function)]]);
    });
});

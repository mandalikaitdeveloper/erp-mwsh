/** @vitest-environment jsdom */
import { useState } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/qc/incoming/incoming.service", () => ({
    detail: vi.fn(),
    receive: vi.fn(),
    updateSupplierBatches: vi.fn(),
    internalBatchSuggestion: vi.fn(),
}));

import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { authScopeFromStore } from "@/features/auth/auth-scope";
import { currentUserAtom } from "@/features/auth/auth.store";
import { ResponseQCIncomingSchema, type ResponseQCInternalBatchSuggestionDTO } from "@erp/shared/qc/incoming/incoming.schema";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import { incomingQueries, qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";
import {
    RECEIVE_POST_REPLAY_CODES,
    useIncomingReceive,
    useIncomingReceiveSlot,
    useInternalBatchSuggestion,
} from "@/features/qc/incoming/use.incoming";
import { SUPPLIER_BATCH_POST_REPLAY_CODES, useIncomingSupplierBatch, type SupplierBatchCommand } from "@/features/qc/incoming/use.incoming-supplier-batch";
import type { ReceiveAttemptDisplay } from "@/features/qc/incoming/incoming-forms";
import { wireIncoming } from "../qc.fixtures";
import { DETAIL, signedIn } from "./render-incoming-hook";

// final-decision BR57–BR59 (change 2026-12-21): the suggestion of "Nomor tanpa batch" and the sure refusals of its number.
const suggest = vi.mocked(incomingService.internalBatchSuggestion);
const receive = vi.mocked(incomingService.receive);
const updateBatches = vi.mocked(incomingService.updateSupplierBatches);
const incoming = ResponseQCIncomingSchema.parse(wireIncoming);
const answer = (number: string | null, stored = false): ResponseQCInternalBatchSuggestionDTO => ({ number, stored });
const lost = () => new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch"));
const refusal = (status: number, code: string) => new ApiClientError(status, code, { code });

function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((done) => { resolve = done; });
    return { promise, resolve };
}

beforeEach(() => {
    suggest.mockReset();
    receive.mockReset();
    updateBatches.mockReset();
    vi.mocked(incomingService.detail).mockReset();
    vi.mocked(incomingService.detail).mockResolvedValue(incoming);
});

describe("qcIncomingKeys.internalBatchSuggestion (FD05, AB30)", () => {
    it("nests under the scoped detail and splits by slug, session scope, and date; after the receipt the date part is null", () => {
        expect(qcIncomingKeys.internalBatchSuggestion("inc-1", "scope-a", "2026-12-21"))
            .toEqual([...qcIncomingKeys.scopedDetail("inc-1", "scope-a"), "internal-batch-suggestion", "2026-12-21"]);
        expect(qcIncomingKeys.internalBatchSuggestion("inc-1", "scope-a", undefined))
            .toEqual([...qcIncomingKeys.scopedDetail("inc-1", "scope-a"), "internal-batch-suggestion", null]);
        const keys = [
            qcIncomingKeys.internalBatchSuggestion("inc-1", "scope-a", "2026-12-21"),
            qcIncomingKeys.internalBatchSuggestion("inc-2", "scope-a", "2026-12-21"),
            qcIncomingKeys.internalBatchSuggestion("inc-1", "scope-b", "2026-12-21"),
            qcIncomingKeys.internalBatchSuggestion("inc-1", "scope-a", "2027-01-02"),
        ].map((key) => JSON.stringify(key));
        expect(new Set(keys).size).toBe(4);
        expect(incomingQueries.internalBatchSuggestion("inc-1", "2026-12-21", "scope-a", () => "scope-a").queryKey)
            .toEqual(qcIncomingKeys.internalBatchSuggestion("inc-1", "scope-a", "2026-12-21"));
    });
});

type Props = { receivedOn: string | undefined; enabled: boolean };

/** The field of the dialog holds the value; the hook fills it from the suggestion. */
const mountSuggestion = (initialProps: Props) => {
    const { wrapper, store, client } = signedIn(["qc:incoming:receive"]);
    const fills: string[] = [];
    const view = renderHook((props: Props) => {
        const [value, setValue] = useState("");
        const fill = (number: string) => {
            fills.push(number);
            setValue(number);
        };
        const suggestion = useInternalBatchSuggestion("inc-1", { ...props, value, fill });
        return { value, setValue, suggestion };
    }, { wrapper, initialProps });
    return { ...view, store, client, fills };
};

describe("useInternalBatchSuggestion (BR57, BR58)", () => {
    it("before the receipt reads with the date of the form under the scoped detail, and fills the field", async () => {
        suggest.mockResolvedValue(answer("SJ-2612-IMP-001"));
        const { result, store, client } = mountSuggestion({ receivedOn: "2026-12-21", enabled: true });

        await waitFor(() => expect(result.current.value).toBe("SJ-2612-IMP-001"));

        expect(suggest.mock.calls).toEqual([["inc-1", "2026-12-21", expect.any(Function)]]);
        expect(result.current.suggestion).toMatchObject({ number: "SJ-2612-IMP-001", stored: false, isError: false });
        const scope = authScopeFromStore(store);
        expect(client.getQueryCache().findAll({ queryKey: [...DETAIL, scope] }).map((query) => query.queryKey))
            .toEqual([[...DETAIL, scope, "internal-batch-suggestion", "2026-12-21"]]);
    });

    it("after the receipt reads without a date and gives stored", async () => {
        suggest.mockResolvedValue(answer("SJ-2612-IMP-001", true));
        const { result } = mountSuggestion({ receivedOn: undefined, enabled: true });

        await waitFor(() => expect(result.current.suggestion.stored).toBe(true));

        expect(suggest.mock.calls).toEqual([["inc-1", undefined, expect.any(Function)]]);
        expect(result.current.value).toBe("SJ-2612-IMP-001");
    });

    it.each([
        ["without a date before the receipt", { receivedOn: "", enabled: true }],
        ["while no line has 'Tidak ada batch'", { receivedOn: "2026-12-21", enabled: false }],
    ] as const)("sends no read %s", async (_name, props) => {
        suggest.mockResolvedValue(answer("SJ-2612-IMP-001"));
        const { result } = mountSuggestion(props);

        await act(async () => { await Promise.resolve(); });

        expect(suggest).not.toHaveBeenCalled();
        expect(result.current.value).toBe("");
        expect(result.current.suggestion.number).toBeNull();
    });

    it("a null suggestion leaves the field empty", async () => {
        suggest.mockResolvedValue(answer(null));
        const { result, fills } = mountSuggestion({ receivedOn: "2026-12-21", enabled: true });

        await waitFor(() => expect(result.current.suggestion.isSuccess).toBe(true));

        expect(fills).toEqual([]);
        expect(result.current.value).toBe("");
    });

    it("AC79: a new date reads again and replaces a value that the warehouse did not change", async () => {
        suggest.mockResolvedValueOnce(answer("SJ-2612-LCL-005")).mockResolvedValueOnce(answer("SJ-2701-LCL-001"));
        const { result, rerender } = mountSuggestion({ receivedOn: "2026-12-21", enabled: true });
        await waitFor(() => expect(result.current.value).toBe("SJ-2612-LCL-005"));

        rerender({ receivedOn: "2027-01-02", enabled: true });

        await waitFor(() => expect(result.current.value).toBe("SJ-2701-LCL-001"));
        expect(suggest.mock.calls.map(([slug, date]) => [slug, date])).toEqual([["inc-1", "2026-12-21"], ["inc-1", "2027-01-02"]]);
    });

    it("a manual edit stays when a new date gives another suggestion", async () => {
        suggest.mockResolvedValueOnce(answer("SJ-2612-IMP-001")).mockResolvedValueOnce(answer("SJ-2701-IMP-001"));
        const { result, rerender, fills } = mountSuggestion({ receivedOn: "2026-12-21", enabled: true });
        await waitFor(() => expect(result.current.value).toBe("SJ-2612-IMP-001"));
        act(() => result.current.setValue("SJ-2612-IMP-GDG1"));

        rerender({ receivedOn: "2027-01-02", enabled: true });

        await waitFor(() => expect(result.current.suggestion.number).toBe("SJ-2701-IMP-001"));
        expect(result.current.value).toBe("SJ-2612-IMP-GDG1");
        expect(fills).toEqual(["SJ-2612-IMP-001"]);
    });

    it("a late answer for an old date is ignored", async () => {
        const december = deferred<ResponseQCInternalBatchSuggestionDTO>();
        const january = deferred<ResponseQCInternalBatchSuggestionDTO>();
        suggest.mockReturnValueOnce(december.promise).mockReturnValueOnce(january.promise);
        const { result, rerender, fills } = mountSuggestion({ receivedOn: "2026-12-21", enabled: true });
        await waitFor(() => expect(suggest).toHaveBeenCalledTimes(1));

        rerender({ receivedOn: "2027-01-02", enabled: true });
        await waitFor(() => expect(suggest).toHaveBeenCalledTimes(2));
        await act(async () => { january.resolve(answer("SJ-2701-IMP-001")); });
        await waitFor(() => expect(result.current.value).toBe("SJ-2701-IMP-001"));
        await act(async () => { december.resolve(answer("SJ-2612-IMP-001")); });

        expect(result.current.value).toBe("SJ-2701-IMP-001");
        expect(result.current.suggestion.number).toBe("SJ-2701-IMP-001");
        expect(fills).toEqual(["SJ-2701-IMP-001"]);
    });

    it("AB30: a scope change with the same slug and date reads again, and the late answer of the old scope is dropped", async () => {
        const first = deferred<ResponseQCInternalBatchSuggestionDTO>();
        const second = deferred<ResponseQCInternalBatchSuggestionDTO>();
        suggest.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
        const { result, store, fills } = mountSuggestion({ receivedOn: "2026-12-21", enabled: true });
        await waitFor(() => expect(suggest).toHaveBeenCalledTimes(1));
        const firstGuard = suggest.mock.calls[0]?.[2];

        act(() => store.set(currentUserAtom, { ...store.get(currentUserAtom)!, id: "other" }));
        await waitFor(() => expect(suggest).toHaveBeenCalledTimes(2));
        await act(async () => { first.resolve(answer("SJ-2612-IMP-001")); });

        expect(firstGuard?.()).toBe(false);
        expect(result.current.value).toBe("");
        await act(async () => { second.resolve(answer("SJ-2612-IMP-003")); });
        await waitFor(() => expect(result.current.value).toBe("SJ-2612-IMP-003"));
        expect(fills).toEqual(["SJ-2612-IMP-003"]);
        expect(suggest.mock.calls.map(([slug, date]) => [slug, date])).toEqual([["inc-1", "2026-12-21"], ["inc-1", "2026-12-21"]]);
    });

    it("AC80: after QC_INTERNAL_BATCH_TAKEN 'renew' forces a fresh read and puts the next suggestion over the typed value", async () => {
        suggest.mockResolvedValueOnce(answer("SJ-2612-IMP-001")).mockResolvedValueOnce(answer("SJ-2612-IMP-002"));
        const { result, fills } = mountSuggestion({ receivedOn: "2026-12-21", enabled: true });
        await waitFor(() => expect(result.current.value).toBe("SJ-2612-IMP-001"));
        act(() => result.current.setValue("SJ-2612-IMP-001 "));

        await act(async () => { await result.current.suggestion.renew(); });

        expect(result.current.value).toBe("SJ-2612-IMP-002");
        expect(fills).toEqual(["SJ-2612-IMP-001", "SJ-2612-IMP-002"]);
        expect(suggest.mock.calls.map(([slug, date]) => [slug, date])).toEqual([["inc-1", "2026-12-21"], ["inc-1", "2026-12-21"]]);
    });

    it("a renew that answers null empties the field, so the warehouse types a number", async () => {
        suggest.mockResolvedValueOnce(answer("SJ-2612-IMP-001")).mockResolvedValueOnce(answer(null));
        const { result } = mountSuggestion({ receivedOn: "2026-12-21", enabled: true });
        await waitFor(() => expect(result.current.value).toBe("SJ-2612-IMP-001"));

        await act(async () => { await result.current.suggestion.renew(); });

        expect(result.current.value).toBe("");
    });
});

describe("sure refusals of the internal batch number (FS12, api.md)", () => {
    it("the receive lists QC_INTERNAL_BATCH_TAKEN and not QC_INTERNAL_BATCH_FIXED; the batch change lists both", () => {
        expect(RECEIVE_POST_REPLAY_CODES).toContain("QC_INTERNAL_BATCH_TAKEN");
        expect(RECEIVE_POST_REPLAY_CODES).not.toContain("QC_INTERNAL_BATCH_FIXED");
        expect(SUPPLIER_BATCH_POST_REPLAY_CODES).toContain("QC_INTERNAL_BATCH_TAKEN");
        expect(SUPPLIER_BATCH_POST_REPLAY_CODES).toContain("QC_INTERNAL_BATCH_FIXED");
    });

    const display: ReceiveAttemptDisplay = {
        items: [{ po_item_slug: "poi-1", over_receipt_reason: "", lines: [{ box_count: 4, box_content_qty: 25, supplier_batch: "", supplier_batch_absent: true }] }],
        absent: {},
        internal_batch_number: "SJ-2612-IMP-001",
        rows: [{ item: 0, lines: [0] }],
    };
    const wire = {
        expected_version: 3,
        expected_po_version: 5,
        received_on: "2026-12-21",
        internal_batch_number: "SJ-2612-IMP-001",
        items: [{ po_item_slug: "poi-1", received_qty: 100, supplier_batch_absent: true as const, packing_lines: [{ box_count: 4, box_content_qty: 25 }] }],
    };
    const mountReceive = () => {
        const { wrapper } = signedIn(["qc:incoming:receive"]);
        return renderHook(() => {
            const slot = useIncomingReceiveSlot();
            return useIncomingReceive("inc-1", slot);
        }, { wrapper });
    };

    it("a lost receive sends the grouped body without the display state, and 'Kirim Ulang' sends the identical body and key", async () => {
        receive.mockRejectedValueOnce(lost()).mockResolvedValueOnce(incoming);
        const { result } = mountReceive();

        await act(async () => { await result.current.submit({ ...wire, display }).catch(() => undefined); });
        expect(result.current.status).toBe("uncertain");
        await act(async () => { await result.current.resend(); });

        const bodies = receive.mock.calls.map(([, body]) => body);
        expect(bodies).toHaveLength(2);
        expect(bodies[0]).toEqual({ ...wire, idempotency_key: expect.any(String) });
        expect(bodies[1]).toEqual(bodies[0]);
    });

    it("a lost receive followed by QC_INTERNAL_BATCH_TAKEN is a sure refusal that unlocks the form", async () => {
        receive.mockRejectedValueOnce(lost()).mockRejectedValueOnce(refusal(400, "QC_INTERNAL_BATCH_TAKEN"));
        const { result } = mountReceive();

        await act(async () => { await result.current.submit(wire).catch(() => undefined); });
        await act(async () => { await result.current.resend().catch(() => undefined); });

        expect(result.current.postReplayRejection).not.toBeNull();
        act(() => { expect(result.current.acknowledge(result.current.postReplayRejection?.key ?? "")).toBe(true); });
        expect(result.current.status).toBe("failure");
        expect(result.current.isSaving).toBe(false);
    });

    it.each([[400, "QC_INTERNAL_BATCH_FIXED"], [422, "VALIDATION_ERROR"]] as const)("a lost receive followed by %i %s stays uncertain", async (status, code) => {
        receive.mockRejectedValueOnce(lost()).mockRejectedValueOnce(refusal(status, code));
        const { result } = mountReceive();

        await act(async () => { await result.current.submit(wire).catch(() => undefined); });
        await act(async () => { await result.current.resend().catch(() => undefined); });

        expect(result.current.status).toBe("uncertain");
        expect(result.current.canResend).toBe(true);
        expect(result.current.postReplayRejection).toBeNull();
        const keys = receive.mock.calls.map(([, body]) => body.idempotency_key);
        expect(keys[1]).toBe(keys[0]);
    });

    const command: SupplierBatchCommand = {
        internal_batch_number: "SJ-2612-IMP-002",
        lots: [{ lot_slug: "lot-1", expected_supplier_batch: null, supplier_batch_absent: true }],
    };
    const mountBatch = async () => {
        const { wrapper } = signedIn();
        return renderHook(() => useIncomingSupplierBatch("inc-1"), { wrapper });
    };

    it.each(["QC_INTERNAL_BATCH_FIXED", "QC_INTERNAL_BATCH_TAKEN"])("a lost batch change followed by %s unlocks the page", async (code) => {
        updateBatches.mockRejectedValueOnce(lost()).mockRejectedValueOnce(refusal(400, code));
        const { result } = await mountBatch();

        await act(() => expect(result.current.command.submit(command)).rejects.toBeInstanceOf(ApiOutcomeUnknownError));
        await act(() => expect(result.current.command.resend()).rejects.toThrow(code));

        const rejected = result.current.command.postReplayRejection;
        expect(rejected?.error).toMatchObject({ body: { code } });
        act(() => expect(result.current.command.acknowledge(rejected!.key)).toBe(true));
        expect(result.current.command.attempt).toBeNull();
        await waitFor(() => expect(result.current.pending).toBe(false));
        expect(updateBatches.mock.calls.map(([slug, body]) => [slug, body])).toEqual([["inc-1", command], ["inc-1", command]]);
    });

    it("a lost batch change followed by a generic 422 stays uncertain", async () => {
        updateBatches.mockRejectedValueOnce(lost()).mockRejectedValueOnce(refusal(422, "VALIDATION_ERROR"));
        const { result } = await mountBatch();

        await act(() => expect(result.current.command.submit(command)).rejects.toBeInstanceOf(ApiOutcomeUnknownError));
        await act(() => expect(result.current.command.resend()).rejects.toThrow("VALIDATION_ERROR"));

        expect(result.current.command.postReplayRejection).toBeNull();
        expect(result.current.uncertain).toBe(true);
    });
});

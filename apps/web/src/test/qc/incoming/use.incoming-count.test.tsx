/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/qc/incoming/incoming-count.service", () => ({ count: vi.fn(), correctCount: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming.service", () => ({ detail: vi.fn() }));

import { onlineManager } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api";
import { currentUserAtom } from "@/features/auth/auth.store";
import { useIncomingDetail } from "@/features/qc/incoming/use.incoming";
import { testUser } from "../../purchase/tracking/render-with-store";
import { notificationAtom } from "@/shared/store";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import * as incomingCountService from "@/features/qc/incoming/incoming-count.service";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import { purchaseTrackingKeys } from "@/features/purchase/tracking/tracking.queries";
import { blankCountValues } from "@/features/qc/incoming/incoming-count-form.schema";
import { useIncomingCountCommand, type CountCommand } from "@/features/qc/incoming/use.incoming-count";
import { wireIncoming } from "../qc.fixtures";
import { PURCHASE_KEYS, RECOMMENDATION_FILTERS, RM_STOCK_FILTERS, filterSet, invalidatedFilters } from "../qc.render";
import {
    expectRecommendationReadsFetchedAgain,
    expectRecommendationReadsNotFetchedAgain,
    observeRecommendationReads,
} from "@/test/forecast/recommendation/recommendation-reads";
import { DETAIL, LISTS, UUID, signedIn } from "./render-incoming-hook";

const incoming = ResponseQCIncomingSchema.parse(wireIncoming);
const count = vi.mocked(incomingCountService.count);
const correctCount = vi.mocked(incomingCountService.correctCount);
const item = {
    lot_slug: "lot-1", expected_lot_version: 2, opened_box_count: 4, findings: [],
    box_lines: [{ box_content_qty: 10, box_count: 10, has_remainder_box: false }],
};
const command: CountCommand = {
    after: "close",
    lot: { slug: "lot-1", lot_code: "LOT-0001" }, values: blankCountValues(),
    body: { expected_version: 3, expected_po_version: 5, count_items: [item] },
};
const correction: CountCommand = { ...command, body: { ...command.body, correction_kind: "COUNT", source_event_slug: "count-1", reason: "Salah hitung" } };

beforeEach(() => {
    vi.resetAllMocks();
    count.mockResolvedValue(incoming);
    correctCount.mockResolvedValue(incoming);
    vi.mocked(incomingService.detail).mockResolvedValue(incoming);
});

const mount = () => {
    const { wrapper, store, client } = signedIn();
    return { ...renderHook(() => useIncomingCountCommand("inc-1"), { wrapper }), store, client };
};

describe("useIncomingCountCommand (FS10, FS12)", () => {
    it.each([
        { name: "a count", sent: command, service: count, other: correctCount },
        { name: "a correction", sent: correction, service: correctCount, other: count },
    ])("$name sends its body with one UUID key, names the lot, and refreshes the Incoming, the PO, and the RM stock", async ({ sent, service, other }) => {
        const { result, store, client } = mount();
        const invalidate = vi.spyOn(client, "invalidateQueries");

        await act(async () => { await result.current.command.submit(sent); });

        expect(service.mock.calls).toEqual([["inc-1", { ...sent.body, idempotency_key: expect.stringMatching(UUID) }, expect.any(Function)]]);
        expect(other).not.toHaveBeenCalled();
        expect(store.get(notificationAtom).title).toBe("Hitungan LOT-0001 tersimpan");
        // S2-R1-F4, S2-R1-F6: the old keys with their options, plus the Recommendation reads only.
        expect(invalidatedFilters(invalidate)).toEqual(filterSet([
            LISTS, { queryKey: DETAIL, refetchType: "none" }, ...PURCHASE_KEYS, ...RECOMMENDATION_FILTERS, ...RM_STOCK_FILTERS,
        ]));
    });

    it.each([{ name: "a count", sent: command }, { name: "a correction", sent: correction }])("$name fetches the Recommendation stage, blockers, totals, and history again (T20)", async ({ sent }) => {
        const { result, client } = mount();
        const reads = observeRecommendationReads(client);
        await reads.ready();

        await act(async () => { await result.current.command.submit(sent); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    it.each([
        { name: "a count", sent: command, service: count },
        { name: "a correction", sent: correction, service: correctCount },
    ])("a refused $name fetches no Recommendation read again (T20)", async ({ sent, service }) => {
        const { result, client } = mount();
        const reads = observeRecommendationReads(client);
        await reads.ready();
        service.mockRejectedValueOnce(new ApiClientError(422, "Data tidak valid", { code: "VALIDATION_ERROR" }));

        await act(async () => { await result.current.command.submit(sent).catch(() => undefined); });

        expectRecommendationReadsNotFetchedAgain(reads);
        reads.stop();
    });

    it.each([{ name: "a count", sent: command }, { name: "a correction", sent: correction }])("$name makes the shipments of PO Delivery stale, so they show the new result (BR32)", async ({ sent }) => {
        const { result, client } = mount();
        const shipments = purchaseTrackingKeys.shipments("scope", "po-1", { page: 1, take: 10 });
        client.setQueryData(shipments, { items: [] });

        await act(async () => { await result.current.command.submit(sent); });

        expect(client.getQueryState(shipments)?.isInvalidated).toBe(true);
    });

    it("the confirmation of BR25 is another body, so it gets another key (N6)", async () => {
        const { result } = mount();
        count.mockRejectedValueOnce(new ApiClientError(422, "Konfirmasi", { code: "QC_COUNT_CONFIRMATION_REQUIRED", details: { received_qty: 100, counted_qty: 1000 } }));
        await act(() => expect(result.current.command.submit(command)).rejects.toThrow("Konfirmasi"));
        act(() => { result.current.command.acknowledge(result.current.command.firstSendFailure!.key); });

        const confirmed: CountCommand = { ...command, body: { ...command.body, count_items: [{ ...item, confirm_over_tolerance: true }] } };
        await act(async () => { expect(await result.current.command.submit(confirmed)).toMatchObject({ sent: true }); });

        const keys = count.mock.calls.map(([, body]) => body.idempotency_key);
        expect(keys[1]).not.toBe(keys[0]);
    });

    it("a lost answer keeps key and body for 'Kirim Ulang'; a stale version after it ends the attempt", async () => {
        const { result } = mount();
        count.mockRejectedValueOnce(new TypeError("Lost"))
            .mockRejectedValueOnce(new ApiClientError(422, "Periksa isian", { code: "VALIDATION_ERROR" }))
            .mockRejectedValueOnce(new ApiClientError(409, "Berubah", { code: "STALE_VERSION" }));
        await act(() => expect(result.current.command.submit(command)).rejects.toThrow("Lost"));

        await act(() => expect(result.current.command.resend()).rejects.toThrow("Periksa isian"));
        expect(result.current.command.attempt?.phase).toBe("uncertain");
        await act(() => expect(result.current.command.resend()).rejects.toThrow("Berubah"));
        expect(new Set(count.mock.calls.map(([, body]) => JSON.stringify(body))).size).toBe(1);

        act(() => { result.current.command.acknowledge(result.current.command.postReplayRejection!.key); });
        await waitFor(() => expect(result.current.pending).toBe(false));
    });
});

// docs/modules/qc/full-inspection, N12: the full count and its correction use the outcome layer of the count.
const fullItem = { ...item, opened_box_count: 10, full_count: true as const };
const withItem = (sent: CountCommand, count_items: CountCommand["body"]["count_items"]): CountCommand => ({ ...sent, body: { ...sent.body, count_items } as CountCommand["body"] });
describe.each([
    { name: "a full count", sent: withItem(command, [fullItem]), service: count },
    { name: "the correction of a full count", sent: withItem(correction, [fullItem]), service: correctCount },
])("full-inspection: $name (FS10, FS12, N12)", ({ sent, service }) => {
    /** The page reads the detail next to the attempt, so a save refreshes that read. */
    const mountPage = async () => {
        const { wrapper, store, client } = signedIn();
        const view = renderHook(({ open }) => {
            const recovery = useIncomingCountCommand("inc-1");
            return { detail: useIncomingDetail("inc-1"), saved: recovery.saved, command: open ? recovery.command : null };
        }, { wrapper, initialProps: { open: true } });
        await waitFor(() => expect(view.result.current.detail.isSuccess).toBe(true));
        return { ...view, store, client };
    };
    const sentWith = (key: unknown) => ["inc-1", { ...sent.body, idempotency_key: key }, expect.any(Function)];
    const keysOf = () => service.mock.calls.map(([, body]) => body.idempotency_key);

    it("a refused first send unlocks the form: the same input keeps its key, a changed input gets another", async () => {
        const { result } = await mountPage();
        const refusal = new ApiClientError(422, "Tidak tersedia", { code: "QC_FULL_INSPECTION_NOT_OFFERED" });
        service.mockRejectedValueOnce(refusal).mockRejectedValueOnce(refusal);
        for (let attempt = 0; attempt < 2; attempt += 1) {
            await act(() => expect(result.current.command!.submit(sent)).rejects.toBe(refusal));
            act(() => expect(result.current.command!.acknowledge(result.current.command!.firstSendFailure!.key)).toBe(true));
            expect(result.current.command!.attempt).toBeNull();
        }
        await act(async () => { await result.current.command!.submit(withItem(sent, [item])); });
        const [first, same, other] = keysOf();
        expect(same).toBe(first);
        expect(other).not.toBe(first);
    });

    it("a lost answer, then the replay: the same key and body, and one success", async () => {
        const { result, store } = await mountPage();
        service.mockRejectedValueOnce(new TypeError("Lost"));
        const toasts: unknown[] = [];
        store.sub(notificationAtom, () => toasts.push(store.get(notificationAtom).title));
        await act(() => expect(result.current.command!.submit(sent)).rejects.toThrow("Lost"));
        const key = result.current.command!.attempt?.key;
        await act(async () => { expect(await result.current.command!.resend()).toMatchObject({ sent: true }); });
        expect(service.mock.calls).toEqual([sentWith(key), sentWith(key)]);
        expect(result.current.command!.attempt).toBeNull();
        expect(toasts).toEqual(["Hitungan LOT-0001 tersimpan"]);
    });

    it.each([[422, "QC_FULL_INSPECTION_NOT_OFFERED"], [400, "QC_STATE_INVALID"], [400, "QC_DOWNSTREAM_EXISTS"]] as const)(
        "a resend refused with %i %s shows the refusal, unlocks the form, and ends the key", async (status, code) => {
            const { result } = await mountPage();
            const refusal = new ApiClientError(status, "Ditolak", { code });
            service.mockRejectedValueOnce(new TypeError("Lost")).mockRejectedValueOnce(refusal);
            await act(() => expect(result.current.command!.submit(sent)).rejects.toThrow("Lost"));
            await act(() => expect(result.current.command!.resend()).rejects.toBe(refusal));
            expect(result.current.command!.postReplayRejection?.error).toBe(refusal);
            act(() => expect(result.current.command!.acknowledge(result.current.command!.postReplayRejection!.key)).toBe(true));
            expect(result.current.command!.attempt).toBeNull();
            await act(async () => { await result.current.command!.submit(sent); });
            const [first, second, third] = keysOf();
            expect(second).toBe(first);
            expect(third).not.toBe(first);
        });

    it.each([[422, "VALIDATION_ERROR"], [429, "RATE_LIMITED"]] as const)("a resend answered %i %s stays uncertain with its key", async (status, code) => {
        const { result } = await mountPage();
        service.mockRejectedValueOnce(new TypeError("Lost")).mockRejectedValueOnce(new ApiClientError(status, code, { code }));
        await act(() => expect(result.current.command!.submit(sent)).rejects.toThrow("Lost"));
        const key = result.current.command!.attempt?.key;
        await act(() => expect(result.current.command!.resend()).rejects.toThrow(code));
        expect(result.current.command!.postReplayRejection).toBeNull();
        expect(result.current.command!.attempt).toMatchObject({ phase: "uncertain", key, payload: sent });
        expect(service.mock.calls).toEqual([sentWith(key), sentWith(key)]);
    });

    it.each(["reconnect", "account change"] as const)("a send offline waits, then %s decides whether it goes out", async (next) => {
        const { result, store, client } = await mountPage();
        let queued: Promise<unknown> | undefined;
        try {
            onlineManager.setOnline(false);
            act(() => { queued = result.current.command!.submit(sent).catch(() => undefined); });
            await waitFor(() => expect(client.getMutationCache().getAll().some((entry) => entry.state.isPaused)).toBe(true));
            expect(service).not.toHaveBeenCalled();
            if (next === "account change") act(() => store.set(currentUserAtom, testUser([], { id: "other" })));
            onlineManager.setOnline(true);
            await act(async () => { await queued; });
            expect(service.mock.calls).toEqual(next === "reconnect" ? [sentWith(expect.stringMatching(UUID))] : []);
        } finally { onlineManager.setOnline(true); }
    });

    it.each(["online", "queued offline"] as const)("FE-r1 F9 a lost answer, then an account change before the %s resend: nothing goes out again", async (mode) => {
        const { result, store, client } = await mountPage();
        service.mockRejectedValueOnce(new TypeError("Lost"));
        await act(() => expect(result.current.command!.submit(sent)).rejects.toThrow("Lost"));
        const { resend } = result.current.command!;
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
            expect(service).toHaveBeenCalledTimes(1);
            expect(result.current.command!.attempt).toBeNull();
        } finally { onlineManager.setOnline(true); }
    });

    it("FE-r1 F9 a first send refused with IDEMPOTENCY_CONFLICT ends the key: the same input gets another", async () => {
        const { result } = await mountPage();
        const refusal = new ApiClientError(409, "Kunci dipakai", { code: "IDEMPOTENCY_CONFLICT" });
        service.mockRejectedValueOnce(refusal);
        await act(() => expect(result.current.command!.submit(sent)).rejects.toBe(refusal));
        act(() => expect(result.current.command!.acknowledge(result.current.command!.firstSendFailure!.key)).toBe(true));
        await act(async () => { expect(await result.current.command!.submit(sent)).toMatchObject({ sent: true }); });
        const [first, second] = keysOf();
        expect(service.mock.calls).toEqual([sentWith(first), sentWith(second)]);
        expect(second).toMatch(UUID);
        expect(second).not.toBe(first);
    });

    it.each(["fails", "pauses"] as const)("a save whose reload %s stays saved and sends nothing again", async (reload) => {
        const { result } = await mountPage();
        if (reload === "fails") vi.mocked(incomingService.detail).mockRejectedValueOnce(new ApiClientError(403, "Refused"));
        else service.mockImplementationOnce(async () => { onlineManager.setOnline(false); return incoming; });
        try {
            await act(async () => { expect(await result.current.command!.submit(sent)).toEqual({ sent: true, response: incoming }); });
            await waitFor(() => expect(result.current.saved).toBe("failed"));
            expect(result.current.command!.attempt).toBeNull();
            expect(service).toHaveBeenCalledTimes(1);
        } finally { onlineManager.setOnline(true); }
    });

    it("a closed and opened dialog keeps the attempt", async () => {
        const { result, rerender } = await mountPage();
        service.mockRejectedValueOnce(new TypeError("Lost"));
        await act(() => expect(result.current.command!.submit(sent)).rejects.toThrow("Lost"));
        const first = result.current.command!.attempt;
        rerender({ open: false });
        rerender({ open: true });
        expect(result.current.command!.attempt).toEqual(first);
        expect(result.current.command!.attempt?.payload).toEqual(sent);
        expect(service).toHaveBeenCalledTimes(1);
    });
});

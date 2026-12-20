/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/qc/incoming/incoming-count.service", () => ({ count: vi.fn(), correctCount: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming.service", () => ({ detail: vi.fn() }));

import { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import * as incomingCountService from "@/features/qc/incoming/incoming-count.service";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import { purchaseTrackingKeys } from "@/features/purchase/tracking/tracking.queries";
import { blankCountValues } from "@/features/qc/incoming/incoming-count-form.schema";
import { useIncomingCountCommand, type CountCommand } from "@/features/qc/incoming/use.incoming-count";
import { wireIncoming } from "../qc.fixtures";
import { PURCHASE_KEYS, RM_STOCK_KEYS, invalidatedKeys, keySet } from "../qc.render";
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
        expect(invalidatedKeys(invalidate)).toEqual(keySet([LISTS, DETAIL, ...PURCHASE_KEYS, ...RM_STOCK_KEYS]));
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

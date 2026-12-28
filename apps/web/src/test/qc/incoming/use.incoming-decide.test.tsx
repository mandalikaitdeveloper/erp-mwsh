/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";

vi.mock("@/features/qc/incoming/incoming.service", () => ({ detail: vi.fn(async () => ({ slug: "inc-1" })) }));
vi.mock("@/features/qc/incoming/incoming-decision.service", () => ({
    decide: vi.fn(async () => ({ slug: "inc-1" })),
    decideFinal: vi.fn(async () => ({ slug: "inc-1" })),
    samplingPlans: vi.fn(async () => ({ standard: { slug: "kritis" }, lots: [] })),
}));

import { ApiClientError } from "@/lib/api";
import { onlineManager } from "@tanstack/react-query";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import {
    qcDecisionPhotoRuleIssues, RequestQCIncomingDecisionSchema, type QCDecisionDefectInputDTO,
} from "@erp/shared/qc/incoming/incoming-decision.schema";
import { authScopeFromStore } from "@/features/auth/auth-scope";
import { currentUserAtom } from "@/features/auth/auth.store";
import * as incomingDecisionService from "@/features/qc/incoming/incoming-decision.service";
import { useIncomingDetail } from "@/features/qc/incoming/use.incoming";
import type { CheckCommand, FinalCommand } from "@/features/qc/incoming/incoming-decision-forms";
import { notificationAtom } from "@/shared/store";
import { useIncomingDecide, useIncomingSamplingPlans } from "@/features/qc/incoming/use.incoming-decide";
import { testUser } from "../../purchase/tracking/render-with-store";
import { wireIncoming } from "../qc.fixtures";
import { FG_STOCK_KEYS, filterSet, invalidatedFilters, PURCHASE_KEYS, RECOMMENDATION_FILTERS, RM_STOCK_FILTERS } from "../qc.render";
import {
    expectRecommendationReadsFetchedAgain,
    expectRecommendationReadsNotFetchedAgain,
    observeRecommendationReads,
} from "@/test/forecast/recommendation/recommendation-reads";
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

    it("special-test BR5 the SPECIAL purpose reads the special plans of a version, apart from its visual plans", async () => {
        const { wrapper } = signedIn();
        vi.mocked(incomingDecisionService.samplingPlans).mockImplementation(async (_slug, standard) => plansOf(standard));

        const { result } = renderHook(() => ({
            visual: useIncomingSamplingPlans("inc-1", ["kritis"], true),
            special: useIncomingSamplingPlans("inc-1", ["kritis"], true, "SPECIAL"),
        }), { wrapper });
        await waitFor(() => expect([result.current.visual, result.current.special].every(({ reads }) => reads[0]!.isSuccess)).toBe(true));
        await act(async () => { await result.current.special.read("kritis"); });

        expect(vi.mocked(incomingDecisionService.samplingPlans).mock.calls).toEqual([
            ["inc-1", "kritis", expect.any(Function)],
            ["inc-1", "kritis", expect.any(Function), "SPECIAL"],
            ["inc-1", "kritis", expect.any(Function), "SPECIAL"],
        ]);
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

const file = new File(["x"], "tutup.jpg", { type: "image/jpeg" });
const decision: CheckCommand = {
    kind: "CHECK",
    lot_code: "LOT-0012",
    expected_version: 3,
    decision_items: [{ lot_slug: "lot-1", expected_lot_version: 2, result: "RELEASED", total_reject_qty: 0, sampling_plan_key: "a".repeat(64) }],
    photos: [{ id: "photo-1", file }],
};
/** What the service gets for one command: the lot code stays out of the strict contract. */
const sentFor = ({ kind: _kind, lot_code: _lotCode, photos, ...payload }: CheckCommand, idempotency_key: unknown) =>
    ["inc-1", { ...payload, idempotency_key }, photos.map((photo) => photo.file), expect.any(Function)];
function mountDecide() {
    const { store, wrapper, client } = signedIn();
    const hook = renderHook(() => {
        const { command, saved } = useIncomingDecide("inc-1");
        return { ...command, saved };
    }, { wrapper });
    return { ...hook, store, client };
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
        expect(send.mock.calls).toEqual(Array(2).fill(sentFor(decision, first[1].idempotency_key)));
    },
);
it.each([
    ["first send", 409, "SAMPLING_PLAN_CHANGED"], ["resend", 409, "SAMPLING_PLAN_CHANGED"], ["resend", 409, "STALE_VERSION"],
    ["resend", 409, "QC_RECHECK_LIMIT"],
] as const)("T24.2 on %s acknowledges %i %s and unlocks", async (phase, status, code) => {
    const { result } = mountDecide();
    if (phase === "resend") {
        vi.mocked(incomingDecisionService.decide).mockRejectedValueOnce(new TypeError("Lost"));
        await act(() => expect(result.current.submit(decision)).rejects.toThrow("Lost"));
    }
    const refusal = new ApiClientError(status, "Changed", { code });
    vi.mocked(incomingDecisionService.decide).mockRejectedValueOnce(refusal);
    await act(() => expect(phase === "resend" ? result.current.resend() : result.current.submit(decision)).rejects.toThrow("Changed"));
    const rejected = result.current.firstSendFailure ?? result.current.postReplayRejection;
    expect(rejected?.error).toBe(refusal);
    act(() => expect(result.current.acknowledge(rejected!.key)).toBe(true));
    expect(result.current.attempt).toBeNull();
});
/** The smallest content that the server accepts as a JPEG (magic bytes FF D8 FF); the name makes each content differ. */
const jpeg = (name: string) => ({ id: name, file: new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), name], name, { type: "image/jpeg" }) });
const positions = (...files: number[]) => files.map((file_position) => ({ file_position }));
const holdItems = (defects: QCDecisionDefectInputDTO[]): CheckCommand["decision_items"] => [{
    lot_slug: "lot-1", expected_lot_version: 2, result: "HOLD", sampling_plan_key: "a".repeat(64),
    total_reject_qty: defects.reduce((sum, defect) => sum + Number(defect.defect_qty), 0), defects,
}];
/** An older Hold whose second line has no photo: the request that the server refuses with QC_HOLD_PHOTO_REQUIRED (AB26). */
const holdWithoutPhoto: CheckCommand = {
    ...decision, photos: [jpeg("tutup.jpg")],
    decision_items: holdItems([{ defect_qty: 2, reason: "Tutup bocor", photos: positions(1) }, { defect_qty: 1, reason: "Cetakan miring", photos: [] }]),
};
/** An older Hold with 6 new photos in two lines, each file named once: the request of QC_DEFECT_PHOTO_LIMIT (AB26). */
const sixPhotos: CheckCommand = {
    ...decision, photos: [1, 2, 3, 4, 5, 6].map((number) => jpeg(`foto-${number}.jpg`)),
    decision_items: holdItems([{ defect_qty: 2, reason: "Tutup bocor", photos: positions(1, 2, 3) }, { defect_qty: 1, reason: "Cetakan miring", photos: positions(4, 5, 6) }]),
};
it.each([
    ["QC_HOLD_PHOTO_REQUIRED", "Foto wajib untuk Hold", holdWithoutPhoto], ["QC_DEFECT_PHOTO_LIMIT", "Paling banyak 5 foto per uji", sixPhotos],
] as const)("AB26 a resend refused with 422 %s is a sure refusal that unlocks the form; the resend kept the key and the body", async (code, message, command) => {
    // The request parses and names each file once, so the server reaches the photo rule, and that rule gives this code.
    const { kind: _kind, lot_code: _lotCode, photos, ...payload } = command;
    const parsed = RequestQCIncomingDecisionSchema.parse({ ...payload, idempotency_key: crypto.randomUUID() });
    const item = parsed.decision_items[0]!;
    expect(item.defects!.flatMap((defect) => defect.photos).map((photo) => ("file_position" in photo ? photo.file_position : 0)).sort((a, b) => a - b))
        .toEqual(photos.map((_photo, index) => index + 1));
    expect(qcDecisionPhotoRuleIssues(item).map((issue) => issue.code)).toEqual([code]);
    // The server reads every file before the replay lookup and refuses content that is not a JPEG (DOCUMENT_FILE_INVALID).
    const contents = await Promise.all(photos.map(async ({ file }) => [...new Uint8Array(await file.arrayBuffer())]));
    expect(contents.map((bytes) => bytes.slice(0, 3))).toEqual(photos.map(() => [0xff, 0xd8, 0xff]));
    expect(new Set(contents.map((bytes) => bytes.join())).size).toBe(photos.length);
    const { result } = mountDecide();
    const send = vi.mocked(incomingDecisionService.decide);
    const refusal = new ApiClientError(422, message, { code });
    send.mockRejectedValueOnce(new TypeError("Lost")).mockRejectedValueOnce(refusal);

    await act(() => expect(result.current.submit(command)).rejects.toThrow("Lost"));
    await act(() => expect(result.current.resend()).rejects.toBe(refusal));

    expect(send.mock.calls).toEqual(Array(2).fill(sentFor(command, send.mock.calls[0]![1].idempotency_key)));
    const rejected = result.current.postReplayRejection;
    expect(rejected?.error).toBe(refusal);
    act(() => expect(result.current.acknowledge(rejected!.key)).toBe(true));
    expect(result.current.attempt).toBeNull();
});
it("AB26 a resend refused with the structural 422 QC_DEFECT_PHOTO_INVALID stays uncertain with its key and body", async () => {
    const { result } = mountDecide();
    const send = vi.mocked(incomingDecisionService.decide);
    send.mockRejectedValueOnce(new TypeError("Lost")).mockRejectedValueOnce(new ApiClientError(422, "File bukan gambar", { code: "QC_DEFECT_PHOTO_INVALID" }));

    await act(() => expect(result.current.submit(decision)).rejects.toThrow("Lost"));
    const key = send.mock.calls[0]![1].idempotency_key;
    await act(() => expect(result.current.resend()).rejects.toThrow("File bukan gambar"));

    expect(result.current.postReplayRejection).toBeNull();
    expect(result.current.attempt).toMatchObject({ phase: "uncertain", key, payload: decision });
});
it("T24.2 successful replay refreshes the detail, lists and stock and reports a failed detail refresh", async () => {
    const { result, client, store } = mountDecide();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    vi.mocked(incomingDecisionService.decide).mockRejectedValueOnce(new TypeError("Lost"));
    await act(() => expect(result.current.submit(decision)).rejects.toThrow("Lost"));
    const key = result.current.attempt!.key;
    await act(async () => { expect(await result.current.resend()).toMatchObject({ sent: true }); });
    expect(key).toMatch(UUID);
    expect(vi.mocked(incomingDecisionService.decide).mock.calls[1]).toEqual(sentFor(decision, key));
    expect(result.current.attempt).toBeNull();
    await waitFor(() => expect(result.current.saved).toBe("failed"));
    expect(store.get(notificationAtom)).toEqual({ title: "Cek kualitas LOT-0012 tersimpan", message: "" });
    expect(invalidatedFilters(invalidate)).toEqual(filterSet([
        LISTS, { queryKey: DETAIL, refetchType: "none" }, ["qc.issue"], ["qc.penyerahan"], ...RM_STOCK_FILTERS, ...FG_STOCK_KEYS, ...PURCHASE_KEYS, ...RECOMMENDATION_FILTERS,
    ]));
});

const final: FinalCommand = {
    kind: "FINAL", lot_code: "LOT-0012",
    body: { expected_version: 4, lot_slug: "lot-1", expected_lot_version: 3, samples: [{ purpose: "SAMPLING", recipient_name: "QC", qty: 10, purpose_detail: "Uji segel" }] },
};
it("a final decision shares the attempt of the page: a lost answer resends the same body and blocks a quality check (FS10)", async () => {
    const { result, client, store } = mountDecide();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const send = vi.mocked(incomingDecisionService.decideFinal);
    send.mockRejectedValueOnce(new TypeError("Lost"));
    await act(() => expect(result.current.submit(final)).rejects.toThrow("Lost"));
    await act(async () => { expect(await result.current.submit(decision)).toEqual({ sent: false, reason: "blocked" }); });
    await act(async () => { expect(await result.current.resend()).toMatchObject({ sent: true }); });
    expect(send.mock.calls).toEqual(Array(2).fill(["inc-1", { ...final.body, idempotency_key: expect.stringMatching(UUID) }, expect.any(Function)]));
    expect(send.mock.calls[1]![1].idempotency_key).toBe(send.mock.calls[0]![1].idempotency_key);
    expect(incomingDecisionService.decide).not.toHaveBeenCalled();
    expect(store.get(notificationAtom)).toEqual({ title: "Keputusan akhir LOT-0012 tersimpan", message: "" });
    // The goods left for an RM or FG warehouse with a new Penyerahan, and the PO has a new "Tindak Lanjut REJECT".
    expect(invalidatedFilters(invalidate)).toEqual(filterSet([
        LISTS, { queryKey: DETAIL, refetchType: "none" }, ["qc.issue"], ["qc.penyerahan"], ...RM_STOCK_FILTERS, ...FG_STOCK_KEYS, ...PURCHASE_KEYS, ...RECOMMENDATION_FILTERS,
    ]));
});
// A quality check and a final decision change the received and rejected quantity of the PO (BR16, BR22).
it.each<[string, CheckCommand | FinalCommand, typeof incomingDecisionService.decide | typeof incomingDecisionService.decideFinal]>([
    ["a quality check", decision, incomingDecisionService.decide],
    ["a final decision", final, incomingDecisionService.decideFinal],
])("%s fetches the Recommendation stage, blockers, totals, and history again (T20)", async (_name, command) => {
    const { result, client } = mountDecide();
    const reads = observeRecommendationReads(client);
    await reads.ready();

    await act(async () => { await result.current.submit(command); });

    await expectRecommendationReadsFetchedAgain(reads);
    reads.stop();
});
it.each<[string, CheckCommand | FinalCommand, typeof incomingDecisionService.decide | typeof incomingDecisionService.decideFinal]>([
    ["a quality check", decision, incomingDecisionService.decide],
    ["a final decision", final, incomingDecisionService.decideFinal],
])("a refused %s fetches no Recommendation read again (T20)", async (_name, command, send) => {
    const { result, client } = mountDecide();
    const reads = observeRecommendationReads(client);
    await reads.ready();
    vi.mocked(send).mockRejectedValueOnce(new ApiClientError(422, "Data tidak valid", { code: "VALIDATION_ERROR" }));

    await act(async () => { await result.current.submit(command).catch(() => undefined); });

    expectRecommendationReadsNotFetchedAgain(reads);
    reads.stop();
});
const rejectWhole: CheckCommand = { ...decision, decision_items: [{ lot_slug: "lot-1", expected_lot_version: 2, result: "REJECT_LOT" }], photos: [] };
it.each<[string, CheckCommand | FinalCommand]>([
    ["Tolak seluruh lot", rejectWhole],
    ["a final decision", final],
])("F7 %s marks a fresh cached Goods Issue detail stale, so its Balik reads reversal_blocked again (full-inspection AC23)", async (_, command) => {
    const { result, client } = mountDecide();
    const issueDetail = ["qc.issue", "detail", "iss-1"];
    client.setQueryData(issueDetail, { slug: "iss-1", reversal_blocked: null });
    expect(client.getQueryState(issueDetail)?.isInvalidated).toBe(false);

    await act(async () => { expect(await result.current.submit(command)).toMatchObject({ sent: true }); });
    expect(client.getQueryState(issueDetail)?.isInvalidated).toBe(true);
});
it.each(["WAREHOUSE_ARCHIVED", "QC_STATE_INVALID"])("a final decision that %s refuses after the replay check unlocks the page", async (code) => {
    const { result } = mountDecide();
    vi.mocked(incomingDecisionService.decideFinal).mockRejectedValueOnce(new TypeError("Lost")).mockRejectedValueOnce(new ApiClientError(409, "Changed", { code }));
    await act(() => expect(result.current.submit(final)).rejects.toThrow("Lost"));
    await act(() => expect(result.current.resend()).rejects.toThrow("Changed"));
    act(() => { result.current.acknowledge(result.current.postReplayRejection!.key); });
    expect(result.current.attempt).toBeNull();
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
    const result = renderHook(() => ({ ...useIncomingDecide(row.slug), detail: useIncomingDetail(row.slug) }), { wrapper }).result;
    await waitFor(() => expect(result.current.detail.isSuccess).toBe(true));
    vi.mocked(incomingDecisionService.decide).mockImplementationOnce(async () => {
        onlineManager.setOnline(false);
        return row;
    });
    try {
        await act(async () => { expect(await result.current.command.submit(decision)).toEqual({ sent: true, response: row }); });
        await waitFor(() => expect(result.current.command.status).toBe("refresh-failed"));
        expect(result.current.saved).toBe("failed");
        expect(result.current.command.attempt).toBeNull();
        expect(incomingDecisionService.decide).toHaveBeenCalledTimes(1);
        expect(client.getQueryState([...DETAIL, authScopeFromStore(store)])?.fetchStatus).toBe("paused");
    } finally { onlineManager.setOnline(true); }
});
it("T24.3 closing and reopening the dialog exposes the same page-owned attempt", async () => {
    const { wrapper } = signedIn();
    const { result, rerender } = renderHook(({ open }) => {
        const { command } = useIncomingDecide("inc-1");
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

const chosen: CheckCommand = {
    ...decision,
    decision_items: [{
        lot_slug: "lot-1", expected_lot_version: 2, result: "RELEASED", total_reject_qty: 0, sampling_plan_key: "b".repeat(64),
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
    expect(send.mock.calls).toEqual(Array(2).fill(sentFor(chosen, key)));
});
it("T16 FS10 another version choice after a confirmed refusal sends a new key; an uncertain choice keeps its key", async () => {
    const { result } = mountDecide();
    const send = vi.mocked(incomingDecisionService.decide);
    const changed = new ApiClientError(409, "Changed", { code: "SAMPLING_PLAN_CHANGED" });
    send.mockRejectedValueOnce(changed).mockRejectedValueOnce(new TypeError("Lost"));
    await act(() => expect(result.current.submit(chosen)).rejects.toThrow("Changed"));
    act(() => expect(result.current.acknowledge(result.current.firstSendFailure!.key)).toBe(true));
    const other: CheckCommand = { ...chosen, decision_items: [{ ...chosen.decision_items[0], sampling_standard_slug: "umum", sampling_plan_key: "c".repeat(64) }] };
    await act(() => expect(result.current.submit(other)).rejects.toThrow("Lost"));
    const [first, second] = send.mock.calls.map(([, body]) => body.idempotency_key);
    expect(second).toMatch(UUID);
    expect(second).not.toBe(first);
    await act(async () => { expect(await result.current.submit(chosen)).toEqual({ sent: false, reason: "blocked" }); });
    expect(result.current.attempt).toMatchObject({ key: second, payload: other, phase: "uncertain" });
});

it.each(["SAMPLING_PLAN_CHANGED", "IDEMPOTENCY_CONFLICT"])("FE-r1 F9 a first send refused with %s ends the key: the same input gets another", async (code) => {
    const { result } = mountDecide();
    const send = vi.mocked(incomingDecisionService.decide);
    const refusal = new ApiClientError(409, "Changed", { code });
    send.mockRejectedValueOnce(refusal);
    await act(() => expect(result.current.submit(chosen)).rejects.toBe(refusal));
    act(() => expect(result.current.acknowledge(result.current.firstSendFailure!.key)).toBe(true));
    await act(async () => { expect(await result.current.submit(chosen)).toMatchObject({ sent: true }); });
    const [first, second] = send.mock.calls.map(([, body]) => body.idempotency_key);
    expect(send.mock.calls).toEqual([sentFor(chosen, first), sentFor(chosen, second)]);
    expect(second).toMatch(UUID);
    expect(second).not.toBe(first);
});

it("FS10 another photo starts a new key; the same photo keeps it", async () => {
    const { result } = mountDecide();
    const send = vi.mocked(incomingDecisionService.decide);
    const storage = new ApiClientError(502, "Storage operation failed", { code: "STORAGE_ERROR" });
    send.mockRejectedValue(storage);
    const submit = async (command: CheckCommand) => {
        await act(() => expect(result.current.submit(command)).rejects.toBe(storage));
        act(() => { result.current.acknowledge(result.current.firstSendFailure!.key); });
    };
    await submit(decision);
    await submit({ ...decision, photos: [...decision.photos] });
    await submit({ ...decision, photos: [{ id: "photo-2", file }] });
    const [first, retry, other] = send.mock.calls.map(([, body]) => body.idempotency_key);
    expect(retry).toBe(first);
    expect(other).not.toBe(first);
});

// "Tolak seluruh lot": the HOLD follow-up sends no plan key, no total, and no defect lines (incoming-decision-forms.ts).
const rejectItem = { lot_slug: "lot-1", expected_lot_version: 2, result: "REJECT_LOT" } as const;
const rejectLot: CheckCommand = { kind: "CHECK", lot_code: "LOT-0012", expected_version: 3, photos: [], decision_items: [rejectItem] };
const batchRequired = () => new ApiClientError(422, "Batch supplier belum diisi: isi batch supplier LOT-0012 lewat Ubah Terima Fisik sebelum keputusan akhir.", { code: "QC_SUPPLIER_BATCH_REQUIRED" });
it.each([
    { name: "a final decision", sent: final, service: () => vi.mocked(incomingDecisionService.decideFinal) },
    { name: "a REJECT_LOT", sent: rejectLot, service: () => vi.mocked(incomingDecisionService.decide) },
])("N11 $name refused with 422 QC_SUPPLIER_BATCH_REQUIRED after a lost answer is a sure refusal that unlocks the page (BR43)", async ({ sent, service }) => {
    const { result } = mountDecide();
    const refusal = batchRequired();
    service().mockRejectedValueOnce(new TypeError("Lost")).mockRejectedValueOnce(refusal);

    await act(() => expect(result.current.submit(sent)).rejects.toThrow("Lost"));
    await act(() => expect(result.current.resend()).rejects.toBe(refusal));

    const rejected = result.current.postReplayRejection;
    expect(rejected?.error).toBe(refusal);
    act(() => expect(result.current.acknowledge(rejected!.key)).toBe(true));
    expect(result.current.attempt).toBeNull();
    expect(service()).toHaveBeenCalledTimes(2);
    // The resend sends the same body as the first send.
    expect(service().mock.calls[1]?.[1]).toEqual(service().mock.calls[0]?.[1]);
});
// special-test ui.md → Lost answer of "Simpan": the server raises these three after the replay lookup, under the lot lock (api.md, N4).
it.each([
    [422, "QC_SPECIAL_SAMPLE_ABOVE_LOT"], [422, "QC_SPECIAL_DEFAULT_MISSING"], [422, "QC_SPECIAL_TEST_NOT_ALLOWED"],
] as const)("special-test a resend refused with %i %s is a sure refusal that unlocks the page", async (status, code) => {
    const { result } = mountDecide();
    const refusal = new ApiClientError(status, code, { code });
    vi.mocked(incomingDecisionService.decide).mockRejectedValueOnce(new TypeError("Lost")).mockRejectedValueOnce(refusal);

    await act(() => expect(result.current.submit(decision)).rejects.toThrow("Lost"));
    const key = vi.mocked(incomingDecisionService.decide).mock.calls[0]![1].idempotency_key;
    await act(() => expect(result.current.resend()).rejects.toBe(refusal));

    expect(result.current.postReplayRejection).toMatchObject({ key, error: refusal });
    act(() => expect(result.current.acknowledge(key)).toBe(true));
    expect(result.current.attempt).toBeNull();
    expect(vi.mocked(incomingDecisionService.decide).mock.calls).toEqual(Array(2).fill(sentFor(decision, key)));
});
// ─── Full inspection: the outcome of the new requests (docs/modules/qc/full-inspection, N12) ─────────────────────────
const sortOrder: CheckCommand = {
    ...decision, decision_items: [{ ...holdItems([{ defect_qty: 9, reason: "Tutup bocor", photos: positions(1) }])[0]!, full_inspection: true }],
};
const plainHold: CheckCommand = { ...sortOrder, decision_items: holdItems([{ defect_qty: 9, reason: "Tutup bocor", photos: positions(1) }]) };
const sortResult: CheckCommand = {
    ...decision, photos: [], decision_items: [{ lot_slug: "lot-1", expected_lot_version: 2, result: "RELEASED", checked_qty: 991, total_reject_qty: 0 }],
};
const keysOf = () => vi.mocked(incomingDecisionService.decide).mock.calls.map(([, body]) => body.idempotency_key);
describe("full-inspection: the choice and the result of the sort (FS10, FS12, N12)", () => {
    // An earlier case leaves a rejected default on the shared mock (L538).
    beforeEach(() => { vi.mocked(incomingDecisionService.decide).mockReset().mockResolvedValue(ResponseQCIncomingSchema.parse(wireIncoming)); });

    it.each([
        ["the choice", 422, "QC_FULL_INSPECTION_NOT_OFFERED", sortOrder], ["the result", 400, "QC_STATE_INVALID", sortResult],
        ["the result", 400, "QC_DOWNSTREAM_EXISTS", sortResult],
    ] as const)("a resend of %s refused with %i %s shows the refusal, unlocks the form, and ends the key", async (_name, status, code, command) => {
        const { result } = mountDecide();
        const refusal = new ApiClientError(status, "Ditolak", { code });
        vi.mocked(incomingDecisionService.decide).mockRejectedValueOnce(new TypeError("Lost")).mockRejectedValueOnce(refusal);
        await act(() => expect(result.current.submit(command)).rejects.toThrow("Lost"));
        await act(() => expect(result.current.resend()).rejects.toBe(refusal));

        expect(result.current.postReplayRejection?.error).toBe(refusal);
        act(() => expect(result.current.acknowledge(result.current.postReplayRejection!.key)).toBe(true));
        expect(result.current.attempt).toBeNull();
        await act(async () => { await result.current.submit(command); });
        const [first, second, third] = keysOf();
        expect(vi.mocked(incomingDecisionService.decide).mock.calls.slice(0, 2)).toEqual(Array(2).fill(sentFor(command, first)));
        expect(second).toBe(first);
        expect(third).not.toBe(first);
    });

    it("AB9 a refused first send unlocks the form: the same choice keeps its key, and a plain Hold gets another", async () => {
        const { result } = mountDecide();
        const refusal = new ApiClientError(422, "Lot ini tidak bisa disortir 100%", { code: "QC_FULL_INSPECTION_NOT_OFFERED" });
        vi.mocked(incomingDecisionService.decide).mockRejectedValueOnce(refusal).mockRejectedValueOnce(refusal);
        for (const command of [sortOrder, sortOrder]) {
            await act(() => expect(result.current.submit(command)).rejects.toBe(refusal));
            act(() => expect(result.current.acknowledge(result.current.firstSendFailure!.key)).toBe(true));
            expect(result.current.attempt).toBeNull();
        }
        await act(async () => { await result.current.submit(plainHold); });
        const [first, same, other] = keysOf();
        expect(same).toBe(first);
        expect(other).not.toBe(first);
    });

    it.each(["reconnect", "account change"] as const)("a sort result sent offline waits, then %s decides whether it goes out", async (next) => {
        const { result, store, client } = mountDecide();
        let queued: Promise<unknown> | undefined;
        try {
            onlineManager.setOnline(false);
            act(() => { queued = result.current.submit(sortResult).catch(() => undefined); });
            await waitFor(() => expect(client.getMutationCache().getAll().some((entry) => entry.state.isPaused)).toBe(true));
            expect(incomingDecisionService.decide).not.toHaveBeenCalled();
            if (next === "account change") act(() => store.set(currentUserAtom, testUser([], { id: "other" })));
            onlineManager.setOnline(true);
            await act(async () => { await queued; });
            expect(vi.mocked(incomingDecisionService.decide).mock.calls).toEqual(next === "reconnect" ? [sentFor(sortResult, expect.stringMatching(UUID))] : []);
        } finally { onlineManager.setOnline(true); }
    });
});

it("N11 a REJECT_LOT follow-up sends the same item twice: no plan key, no total, no defect lines", async () => {
    const { result } = mountDecide();
    vi.mocked(incomingDecisionService.decide).mockRejectedValueOnce(new TypeError("Lost")).mockRejectedValueOnce(batchRequired());

    await act(() => expect(result.current.submit(rejectLot)).rejects.toThrow("Lost"));
    await act(() => expect(result.current.resend()).rejects.toThrow("Batch supplier belum diisi"));

    const items = vi.mocked(incomingDecisionService.decide).mock.calls.map(([, body]) => body.decision_items);
    expect(items).toEqual([[rejectItem], [rejectItem]]);
});
it("N11 a first send refused with 422 QC_SUPPLIER_BATCH_REQUIRED is a confirmed failure, not an unknown result", async () => {
    const { result } = mountDecide();
    const refusal = batchRequired();
    vi.mocked(incomingDecisionService.decideFinal).mockRejectedValueOnce(refusal);

    await act(() => expect(result.current.submit(final)).rejects.toBe(refusal));

    expect(result.current.firstSendFailure?.error).toBe(refusal);
    expect(result.current.attempt?.replay ?? false).toBe(false);
});

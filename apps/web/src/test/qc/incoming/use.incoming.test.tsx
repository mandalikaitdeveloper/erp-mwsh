/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";

vi.mock("@/features/qc/incoming/incoming.service", () => ({
    list: vi.fn(async () => ({ items: [], total: 0, page: 1, take: 25, query: {} })),
    detail: vi.fn(async () => ({ slug: "inc-1" })),
    create: vi.fn(async () => ({ slug: "inc-1" })),
    edit: vi.fn(async () => ({ slug: "inc-1" })),
    receive: vi.fn(async () => ({ slug: "inc-1" })),
    correct: vi.fn(async () => ({ slug: "inc-1" })),
    cancel: vi.fn(async () => ({ slug: "inc-1" })),
    orderFullInspection: vi.fn(),
}));

import { onlineManager, QueryObserver } from "@tanstack/react-query";
import { recommendationQueries } from "@/features/forecast/recommendation/recommendation.queries";
import { UNIT, unitResponse } from "@/test/forecast/recommendation/fixtures";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { authScopeFromStore } from "@/features/auth/auth-scope";
import { actAsTokenAtom, currentUserAtom } from "@/features/auth/auth.store";
import { watchIncomingScope } from "@/features/qc/incoming/incoming-scope";
import { Route } from "@/app/(application)/qc/incoming/$slug/index";
import { testUser } from "../../purchase/tracking/render-with-store";
import { wireIncoming } from "../qc.fixtures";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import {
    FULL_INSPECTION_POST_REPLAY_CODES,
    useIncomingCancel,
    useIncomingCorrect,
    useIncomingDetail,
    useIncomingEdit,
    useIncomingFullInspection,
    type FullInspectionCommand,
    useIncomingList,
    useIncomingReceive,
    useIncomingReceiveSlot,
} from "@/features/qc/incoming/use.incoming";
import {
    FG_STOCK_KEYS, filterSet, invalidatedFilters, invalidatedKeys, keySet, PURCHASE_KEYS, RECOMMENDATION_FILTERS, RM_STOCK_FILTERS, setupQueryClient,
} from "../qc.render";
import {
    expectRecommendationReadsFetchedAgain,
    expectOnlyCandidatesFetchedAgain,
    expectRecommendationReadsNotFetchedAgain,
    observeRecommendationReads,
} from "@/test/forecast/recommendation/recommendation-reads";
import { DETAIL, LISTS, UUID, expectKeyAndInvalidation, expectKeyPerSession, signedIn } from "./render-incoming-hook";
import { selectQCFile } from "@/features/qc/qc-file-selection";

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

it.each(["account", "act-as", "grants", "returning grants"])(
    "T40.2 shows only loading data after changing %s", async (change) => {
        const { store, client, wrapper } = signedIn();
        const stop = watchIncomingScope(client, store);
        const first = ResponseQCIncomingSchema.parse(wireIncoming);
        const reader = store.get(currentUserAtom)!;
        vi.mocked(incomingService.detail).mockResolvedValueOnce(first).mockImplementation(() => new Promise(() => {}));
        const frames: { data: typeof first | undefined; loading: boolean }[] = [];
        try {
            const { result, rerender } = renderHook(() => {
                const query = useIncomingDetail(first.slug);
                frames.push({ data: query.data, loading: query.isLoading });
                return query;
            }, { wrapper });
            await waitFor(() => expect(result.current.data).toEqual(first));
            frames.length = 0;
            act(() => {
                if (change === "act-as") store.set(actAsTokenAtom, "test-act-as");
                else if (change === "account") store.set(currentUserAtom, { ...reader, id: "other" });
                else store.set(currentUserAtom, testUser([...reader.permissions, "purchase:po:local:read"]));
            });
            if (change === "returning grants") act(() => store.set(currentUserAtom, reader));
            rerender();
            const count = change === "returning grants" ? 3 : 2;
            expect(vi.mocked(incomingService.detail).mock.calls).toEqual(
                Array.from({ length: count }, () => [first.slug, expect.any(Function)]),
            );
            expect(frames.length).toBeGreaterThan(1);
            expect(frames.every(({ data, loading }) => data === undefined && loading)).toBe(true);
        } finally {
            stop();
            cleanup();
            client.clear();
            vi.mocked(incomingService.detail).mockReset();
        }
    },
);

it("T40.3 shares the active detail between the real loader and the mounted page hook", async () => {
    const { store, client, wrapper } = signedIn();
    const row = ResponseQCIncomingSchema.parse(wireIncoming);
    const prefix = ["qc.incoming", "detail", row.slug];
    client.setQueryData([...prefix, "other-scope"], { ...row, version: row.version + 1 });
    vi.mocked(incomingService.detail).mockResolvedValueOnce(row);
    const loader = Route.options.loader;
    if (typeof loader !== "function") throw new Error("Missing Incoming loader");
    // The file route loader uses only the store, query client, and slug.
    await loader({ context: { store, queryClient: client }, params: { slug: row.slug } } as never);
    expect(client.getQueryData([...prefix, authScopeFromStore(store)])).toEqual(row);
    const { result } = renderHook(() => useIncomingDetail(row.slug), { wrapper });
    expect(result.current.data).toEqual(row);
    expect(vi.mocked(incomingService.detail).mock.calls).toEqual([[row.slug, expect.any(Function)]]);
});

describe("incoming READ hooks", () => {
    it("useIncomingList fetches the list with the query", async () => {
        const { wrapper } = setupQueryClient();
        const query = { status: "QUANTITY_CHECK" as const };

        const { result } = renderHook(() => useIncomingList(query), { wrapper });

        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(incomingService.list).toHaveBeenCalledWith(query);
    });

    it("useIncomingDetail fetches the detail for a slug", async () => {
        const { wrapper } = signedIn();
        vi.mocked(incomingService.detail).mockResolvedValueOnce(ResponseQCIncomingSchema.parse(wireIncoming));

        const { result } = renderHook(() => useIncomingDetail("inc-1"), { wrapper });

        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(incomingService.detail).toHaveBeenCalledWith("inc-1", expect.any(Function));
    });

    it("useIncomingDetail without a slug stays idle, also on a manual refetch", async () => {
        const { wrapper } = signedIn();

        const { result } = renderHook(() => useIncomingDetail(undefined), { wrapper });
        await act(async () => {
            await result.current.refetch();
        });

        expect(result.current.fetchStatus).toBe("idle");
        expect(incomingService.detail).not.toHaveBeenCalled();
    });
});

const receiveVars = {
    expected_version: 3,
    expected_po_version: 5,
    received_on: "2026-10-17",
    items: [{ po_item_slug: "poi-1", received_qty: 100 }],
};
const cancelVars = { expected_version: 3, reason: "SJ batal" };

describe("incoming mutation hooks", () => {
    const cases = [
        {
            name: "useIncomingEdit",
            hook: () => useIncomingEdit("inc-1"),
            vars: { expected_version: 3, delivery_note_number: "SJ-001A" },
            service: incomingService.edit,
            keys: [LISTS, DETAIL, ...PURCHASE_KEYS],
        },
        {
            name: "useIncomingCorrect",
            hook: () => useIncomingCorrect("inc-1"),
            vars: { expected_version: 3, expected_po_version: 5, correction_kind: "RECEIVE" as const, source_event_slug: "rcv-1", reason: "Salah terima" },
            service: incomingService.correct,
            keys: [LISTS, DETAIL, ...PURCHASE_KEYS, ["qc.issue"], ...RM_STOCK_FILTERS, ...FG_STOCK_KEYS, ...RECOMMENDATION_FILTERS],
        },
        {
            name: "useIncomingCancel",
            hook: () => useIncomingCancel("inc-1"),
            vars: cancelVars,
            service: incomingService.cancel,
            keys: [LISTS, DETAIL, ...PURCHASE_KEYS],
        },
    ];

    it.each(cases)("$name calls the service with a UUID idempotency key and invalidates the exact affected keys", expectKeyAndInvalidation);
});

// A receipt and its correction change the open PO quantity that the revise blocker reads (coverage.ts, BR16, BR22).
describe("Recommendation reads after a QC receipt writer (T20)", () => {
    const correctVars = { expected_version: 3, expected_po_version: 5, correction_kind: "RECEIVE" as const, source_event_slug: "rcv-1", reason: "Salah terima" };
    const mountReceive = () => {
        const { client, wrapper } = setupQueryClient();
        const { result } = renderHook(() => useIncomingReceive("inc-1", useIncomingReceiveSlot()), { wrapper });
        return { client, send: () => result.current.submit(receiveVars) };
    };
    const mountCorrect = () => {
        const { client, wrapper } = setupQueryClient();
        const { result } = renderHook(() => useIncomingCorrect("inc-1"), { wrapper });
        return { client, send: () => result.current.mutateAsync(correctVars) };
    };
    const writers = [
        { name: "the receipt", mount: mountReceive, service: incomingService.receive },
        { name: "the receipt correction", mount: mountCorrect, service: incomingService.correct },
    ];

    // S2-R1-F6: the full argument list, the options included. The receipt keeps its old calls and adds the Recommendation reads.
    it("the receipt invalidates exactly its old keys with their options plus the Recommendation reads", async () => {
        const { client, send } = mountReceive();
        const invalidate = vi.spyOn(client, "invalidateQueries");

        await act(async () => { await send(); });

        expect(invalidatedFilters(invalidate)).toEqual(filterSet([
            LISTS, { queryKey: DETAIL, refetchType: "none" }, ...PURCHASE_KEYS, ...RECOMMENDATION_FILTERS, ...RM_STOCK_FILTERS, ...FG_STOCK_KEYS,
        ]));
    });

    // S2-R1-F5: the correction resolves when it is saved; the Recommendation refresh runs after it.
    it("a saved correction resolves while the Recommendation refresh is still pending", async () => {
        const { client, send } = mountCorrect();
        const unitRead = vi.fn().mockResolvedValueOnce(unitResponse).mockImplementation(() => new Promise(() => undefined));
        const observer = new QueryObserver(client, { queryKey: recommendationQueries.unit(UNIT).queryKey, queryFn: unitRead });
        const stop = observer.subscribe(() => undefined);
        await waitFor(() => expect(unitRead).toHaveBeenCalledTimes(1));

        let outcome: string | undefined;
        await act(async () => {
            outcome = await Promise.race([
                send().then(() => "saved"),
                new Promise<string>((resolve) => { setTimeout(() => resolve("waiting"), 300); }),
            ]);
        });

        expect(outcome).toBe("saved");
        expect(unitRead).toHaveBeenCalledTimes(2);
        stop();
        await client.cancelQueries();
    });

    it.each(writers)("$name fetches the stage, blockers, totals, and history again", async ({ mount }) => {
        const { client, send } = mount();
        const reads = observeRecommendationReads(client);
        await reads.ready();

        await act(async () => { await send(); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    // coverage.ts:26-71 reads receipt items and quantity corrections only; an edit or a cancel of an awaiting Incoming writes neither.
    const mountEdit = () => {
        const { client, wrapper } = setupQueryClient();
        const { result } = renderHook(() => useIncomingEdit("inc-1"), { wrapper });
        return { client, send: () => result.current.mutateAsync({ expected_version: 3, delivery_note_number: "SJ-001A" }) };
    };
    const mountCancel = () => {
        const { client, wrapper } = setupQueryClient();
        const { result } = renderHook(() => useIncomingCancel("inc-1"), { wrapper });
        return { client, send: () => result.current.mutateAsync(cancelVars) };
    };
    it.each([
        { name: "an edit", mount: mountEdit, service: incomingService.edit },
        { name: "a cancel", mount: mountCancel, service: incomingService.cancel },
    ])("$name of an awaiting Incoming fetches no Recommendation read again, only its old Kandidat WO refresh", async ({ mount, service }) => {
        const { client, send } = mount();
        const reads = observeRecommendationReads(client);
        await reads.ready();

        await act(async () => { await send(); });

        expect(service).toHaveBeenCalledTimes(1);
        await expectOnlyCandidatesFetchedAgain(reads);
        reads.stop();
    });

    it.each(writers)("a refused $name fetches no Recommendation read again", async ({ mount, service }) => {
        const { client, send } = mount();
        const reads = observeRecommendationReads(client);
        await reads.ready();
        vi.mocked(service).mockRejectedValueOnce(new ApiClientError(400, "Status berubah", { code: "QC_STATE_INVALID" }));

        await act(async () => { await send().catch(() => undefined); });

        expectRecommendationReadsNotFetchedAgain(reads);
        reads.stop();
    });
});

describe("incoming idempotency and conflicts", () => {
    it("a correction keeps its key for a retry and starts a new one for a changed body or after a success", () =>
        expectKeyPerSession({
            service: incomingService.correct,
            hook: () => useIncomingCorrect("inc-1"),
            vars: { expected_version: 3, expected_po_version: 5, correction_kind: "RECEIVE", source_event_slug: "rcv-1", reason: "Salah terima" },
            changed: { expected_version: 3, expected_po_version: 5, correction_kind: "RECEIVE", source_event_slug: "rcv-1", reason: "Salah jumlah" },
        }));

    it("FS12-1: a resend of a lost receive sends the same key and the same payload", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => {
            const slot = useIncomingReceiveSlot();
            return useIncomingReceive("inc-1", slot);
        }, { wrapper });
        vi.mocked(incomingService.receive).mockRejectedValueOnce(new TypeError("Failed to fetch"));

        await act(async () => {
            await result.current.submit(receiveVars).catch(() => undefined);
        });
        await act(async () => {
            await result.current.resend();
        });

        const calls = vi.mocked(incomingService.receive).mock.calls;
        expect(calls).toHaveLength(2);
        expect(calls[1]?.[1]).toEqual(calls[0]?.[1]);
    });

    // receive-quantity-difference AC19: the confirmation question comes after the replay check, so its 422 on a resend did not commit.
    it.each(["QC_DESTINATION_NOT_ALLOWED", "WAREHOUSE_STOCK_ROLE_INVALID", "QC_RECEIVE_CONFIRMATION_REQUIRED"])("BRB-F1, AC19: a resend rejected with %s is a confirmed failure that unlocks the receive", async (code) => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => {
            const slot = useIncomingReceiveSlot();
            return useIncomingReceive("inc-1", slot);
        }, { wrapper });
        vi.mocked(incomingService.receive)
            .mockRejectedValueOnce(new TypeError("Failed to fetch"))
            .mockRejectedValueOnce(new ApiClientError(422, "Gudang tujuan tidak valid", { code }));

        await act(async () => {
            await result.current.submit(receiveVars).catch(() => undefined);
        });
        await act(async () => {
            await result.current.resend().catch(() => undefined);
        });

        expect(result.current.canResend).toBe(false);
        expect(result.current.postReplayRejection).not.toBeNull();
        act(() => {
            expect(result.current.acknowledge(result.current.postReplayRejection?.key ?? "")).toBe(true);
        });
        expect(result.current.status).toBe("failure");
        expect(result.current.isSaving).toBe(false);
    });

    it("FS10: a receive whose files changed after a confirmed rejection sends a new key", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => {
            const slot = useIncomingReceiveSlot();
            return useIncomingReceive("inc-1", slot);
        }, { wrapper });
        vi.mocked(incomingService.receive).mockRejectedValueOnce(new ApiClientError(400, "Status berubah", { code: "QC_STATE_INVALID" }));
        const first = { ...receiveVars, delivery_note_number: "SJ-1", delivery_note_date: "2026-10-16", sj_files: [selectQCFile(new File(["a"], "a.pdf"))] };

        await act(async () => {
            await result.current.submit(first).catch(() => undefined);
        });
        const failed = result.current.firstSendFailure;
        expect(failed).not.toBeNull();
        act(() => {
            result.current.acknowledge(failed!.key);
        });
        await act(async () => {
            await result.current.submit({ ...first, sj_files: [selectQCFile(new File(["b"], "b.pdf"))] });
        });

        const keys = vi.mocked(incomingService.receive).mock.calls.map(([, body]) => body.idempotency_key);
        expect(keys).toHaveLength(2);
        expect(keys[1]).not.toBe(keys[0]);
    });

    it("reloads the detail and lists on 409 so the next attempt sends the current version", async () => {
        const { invalidate, wrapper } = setupQueryClient();
        const { result } = renderHook(() => useIncomingCancel("inc-1"), { wrapper });
        vi.mocked(incomingService.cancel).mockRejectedValueOnce(new ApiClientError(409, "Versi sudah berubah", { code: "STALE_VERSION" }));

        await act(async () => {
            await result.current.mutateAsync(cancelVars).catch(() => undefined);
        });

        await waitFor(() => expect(result.current.error).toBeInstanceOf(ApiClientError));
        expect(invalidatedKeys(invalidate)).toEqual(keySet([LISTS, DETAIL]));
    });

    it("does not reload on a validation error", async () => {
        const { invalidate, wrapper } = setupQueryClient();
        const { result } = renderHook(() => useIncomingCancel("inc-1"), { wrapper });
        vi.mocked(incomingService.cancel).mockRejectedValueOnce(new ApiClientError(400, "Alasan wajib diisi"));

        await act(async () => {
            await result.current.mutateAsync(cancelVars).catch(() => undefined);
        });

        expect(invalidate).not.toHaveBeenCalled();
    });
});

describe("useIncomingFullInspection: the move of a HOLD (full-inspection BR13, FS10, FS12, N12)", () => {
    const incoming = ResponseQCIncomingSchema.parse(wireIncoming);
    const send = vi.mocked(incomingService.orderFullInspection);
    const move: FullInspectionCommand = {
        lot_code: "LOT-0012", body: { expected_version: 3, lot_slug: "lot-1", expected_lot_version: 2, check: "QUALITY" },
    };
    const lost = () => new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch"));
    /** The lot code names the toast; it stays out of the strict request. */
    const sentWith = (key: unknown) => ["inc-1", move.body, key, expect.any(Function)];
    const keysOf = () => send.mock.calls.map(([, , key]) => key);

    beforeEach(() => {
        send.mockReset().mockResolvedValue(incoming);
        vi.mocked(incomingService.detail).mockReset().mockResolvedValue(incoming);
    });
    const mount = async () => {
        const { wrapper, store, client } = signedIn();
        const view = renderHook(({ open }) => {
            const recovery = useIncomingFullInspection("inc-1");
            return { detail: useIncomingDetail("inc-1"), move: recovery, dialog: open ? recovery.command : null };
        }, { wrapper, initialProps: { open: true } });
        await waitFor(() => expect(view.result.current.detail.isSuccess).toBe(true));
        return { ...view, store, client };
    };

    it.each([["QUALITY", "Sortir 100%"], ["COUNT", "Hitung 100%"]] as const)("a move of the %s check sends one UUID key, names %s, and refreshes only the Incoming", async (check, name) => {
        const { result, store, client } = await mount();
        const invalidate = vi.spyOn(client, "invalidateQueries");
        const sent: FullInspectionCommand = { ...move, body: { ...move.body, check } };

        await act(async () => { expect(await result.current.move.command.submit(sent)).toEqual({ sent: true, response: incoming }); });

        expect(send.mock.calls).toEqual([["inc-1", sent.body, expect.stringMatching(UUID), expect.any(Function)]]);
        expect(store.get(notificationAtom)).toEqual({ title: `LOT-0012 dipindahkan ke ${name}`, message: "" });
        // A move changes no stock and no PO.
        expect(invalidatedKeys(invalidate)).toEqual(keySet([LISTS, DETAIL]));
        await waitFor(() => expect(result.current.move.pending).toBe(false));
    });

    it("lists exactly the three refusals that the server gives after its replay check", () => {
        expect([...FULL_INSPECTION_POST_REPLAY_CODES].sort()).toEqual(["QC_FULL_INSPECTION_NOT_OFFERED", "QC_STATE_INVALID", "STALE_VERSION"]);
    });

    it("a refused first send unlocks the form: the same input keeps its key, another check gets another", async () => {
        const { result } = await mount();
        const refusal = new ApiClientError(422, "Sortir 100% tidak tersedia", { code: "QC_FULL_INSPECTION_NOT_OFFERED", details: [{ path: "check", message: "Sortir 100% tidak tersedia" }] });
        send.mockRejectedValueOnce(refusal).mockRejectedValueOnce(refusal);
        for (let attempt = 0; attempt < 2; attempt += 1) {
            await act(() => expect(result.current.move.command.submit(move)).rejects.toBe(refusal));
            expect(result.current.move.uncertain).toBe(false);
            act(() => expect(result.current.move.command.acknowledge(result.current.move.command.firstSendFailure!.key)).toBe(true));
            expect(result.current.move.command.attempt).toBeNull();
        }
        await act(async () => { await result.current.move.command.submit({ ...move, body: { ...move.body, check: "COUNT" } }); });
        const [first, same, other] = keysOf();
        expect(same).toBe(first);
        expect(other).not.toBe(first);
    });

    it("a lost answer locks the page; the resend sends the same key and body, and its replay is one success", async () => {
        const { result, store } = await mount();
        send.mockRejectedValueOnce(lost());
        const toasts: unknown[] = [];
        store.sub(notificationAtom, () => toasts.push(store.get(notificationAtom)));
        await act(() => expect(result.current.move.command.submit(move)).rejects.toBeInstanceOf(ApiOutcomeUnknownError));
        const key = result.current.move.command.attempt?.key;
        expect(result.current.move).toMatchObject({ uncertain: true, pending: true });
        await act(async () => { expect(await result.current.move.command.submit(move)).toEqual({ sent: false, reason: "blocked" }); });
        await act(async () => { expect(await result.current.move.command.resend()).toEqual({ sent: true, response: incoming }); });
        expect(send.mock.calls).toEqual([sentWith(key), sentWith(key)]);
        expect(result.current.move.command.attempt).toBeNull();
        expect(toasts).toEqual([{ title: "LOT-0012 dipindahkan ke Sortir 100%", message: "" }]);
    });

    it.each([[409, "STALE_VERSION"], [400, "QC_STATE_INVALID"], [422, "QC_FULL_INSPECTION_NOT_OFFERED"]] as const)(
        "a resend refused with %i %s shows the refusal, unlocks the page, and ends the key", async (status, code) => {
            const { result } = await mount();
            const refusal = new ApiClientError(status, "Ditolak", { code });
            send.mockRejectedValueOnce(lost()).mockRejectedValueOnce(refusal);
            await act(() => expect(result.current.move.command.submit(move)).rejects.toBeInstanceOf(ApiOutcomeUnknownError));
            await act(() => expect(result.current.move.command.resend()).rejects.toBe(refusal));
            expect(result.current.move.command.postReplayRejection?.error).toBe(refusal);
            act(() => expect(result.current.move.command.acknowledge(result.current.move.command.postReplayRejection!.key)).toBe(true));
            await waitFor(() => expect(result.current.move.pending).toBe(false));
            await act(async () => { await result.current.move.command.submit(move); });
            const [first, second, third] = keysOf();
            expect(second).toBe(first);
            expect(third).not.toBe(first);
        });

    it.each([[422, "VALIDATION_ERROR"], [429, "RATE_LIMITED"], [400, "QC_DOWNSTREAM_EXISTS"]] as const)("a resend answered %i %s stays uncertain with its key", async (status, code) => {
        const { result } = await mount();
        send.mockRejectedValueOnce(lost()).mockRejectedValueOnce(new ApiClientError(status, code, { code }));
        await act(() => expect(result.current.move.command.submit(move)).rejects.toBeInstanceOf(ApiOutcomeUnknownError));
        const key = result.current.move.command.attempt?.key;
        await act(() => expect(result.current.move.command.resend()).rejects.toThrow(code));
        expect(result.current.move.command.postReplayRejection).toBeNull();
        expect(result.current.move.command.attempt).toMatchObject({ phase: "uncertain", key, payload: move });
        expect(send.mock.calls).toEqual([sentWith(key), sentWith(key)]);
    });

    it.each(["reconnect", "account change"] as const)("a move sent offline waits, then %s decides whether it goes out", async (next) => {
        const { result, store, client } = await mount();
        let queued: Promise<unknown> | undefined;
        try {
            onlineManager.setOnline(false);
            act(() => { queued = result.current.move.command.submit(move).catch(() => undefined); });
            await waitFor(() => expect(client.getMutationCache().getAll().some((entry) => entry.state.isPaused)).toBe(true));
            expect(send).not.toHaveBeenCalled();
            if (next === "account change") act(() => store.set(currentUserAtom, testUser([], { id: "other" })));
            onlineManager.setOnline(true);
            await act(async () => { await queued; });
            expect(send.mock.calls).toEqual(next === "reconnect" ? [sentWith(expect.stringMatching(UUID))] : []);
        } finally { onlineManager.setOnline(true); }
    });

    it.each(["online", "queued offline"] as const)("FE-r1 F9 a lost answer, then an account change before the %s resend: no move goes out again", async (mode) => {
        const { result, store, client } = await mount();
        send.mockRejectedValueOnce(lost());
        await act(() => expect(result.current.move.command.submit(move)).rejects.toBeInstanceOf(ApiOutcomeUnknownError));
        const { resend } = result.current.move.command;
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
            expect(result.current.move.command.attempt).toBeNull();
        } finally { onlineManager.setOnline(true); }
    });

    it("FE-r1 F9 a first move refused with IDEMPOTENCY_CONFLICT ends the key: the same input gets another", async () => {
        const { result } = await mount();
        const refusal = new ApiClientError(409, "Kunci dipakai", { code: "IDEMPOTENCY_CONFLICT" });
        send.mockRejectedValueOnce(refusal);
        await act(() => expect(result.current.move.command.submit(move)).rejects.toBe(refusal));
        act(() => expect(result.current.move.command.acknowledge(result.current.move.command.firstSendFailure!.key)).toBe(true));
        await act(async () => { expect(await result.current.move.command.submit(move)).toMatchObject({ sent: true }); });
        const [first, second] = keysOf();
        expect(send.mock.calls).toEqual([sentWith(first), sentWith(second)]);
        expect(second).toMatch(UUID);
        expect(second).not.toBe(first);
    });

    it.each(["fails", "pauses"] as const)("a move whose reload %s stays saved and sends nothing again", async (reload) => {
        const { result } = await mount();
        if (reload === "fails") vi.mocked(incomingService.detail).mockRejectedValueOnce(new ApiClientError(403, "Refused"));
        else send.mockImplementationOnce(async () => { onlineManager.setOnline(false); return incoming; });
        try {
            await act(async () => { expect(await result.current.move.command.submit(move)).toEqual({ sent: true, response: incoming }); });
            await waitFor(() => expect(result.current.move.saved).toBe("failed"));
            expect(result.current.move.command.attempt).toBeNull();
            expect(send).toHaveBeenCalledTimes(1);
        } finally { onlineManager.setOnline(true); }
    });

    it("a closed and opened dialog keeps the attempt", async () => {
        const { result, rerender } = await mount();
        send.mockRejectedValueOnce(lost());
        await act(() => expect(result.current.dialog!.submit(move)).rejects.toBeInstanceOf(ApiOutcomeUnknownError));
        const first = result.current.dialog!.attempt;
        rerender({ open: false });
        rerender({ open: true });
        expect(result.current.dialog!.attempt).toEqual(first);
        expect(result.current.dialog!.attempt?.payload).toEqual(move);
        expect(send).toHaveBeenCalledTimes(1);
    });
});

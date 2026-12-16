/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";

vi.mock("@/features/qc/incoming/incoming.service", () => ({
    list: vi.fn(async () => ({ items: [], total: 0, page: 1, take: 25, query: {} })),
    detail: vi.fn(async () => ({ slug: "inc-1" })),
    create: vi.fn(async () => ({ slug: "inc-1" })),
    edit: vi.fn(async () => ({ slug: "inc-1" })),
    receive: vi.fn(async () => ({ slug: "inc-1" })),
    count: vi.fn(async () => ({ slug: "inc-1" })),
    decide: vi.fn(async () => ({ slug: "inc-1" })),
    correct: vi.fn(async () => ({ slug: "inc-1" })),
    cancel: vi.fn(async () => ({ slug: "inc-1" })),
    samplingPlans: vi.fn(async () => ({ standard: { slug: "kritis" }, lots: [] })),
}));

import { ApiClientError } from "@/lib/api";
import { Provider } from "jotai";
import type { ReactNode } from "react";
import { MakeQueryClient } from "@/lib/query";
import { onlineManager, QueryClientProvider } from "@tanstack/react-query";
import { ResponseQCIncomingDetailSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { authScopeFromStore } from "@/features/auth/auth-scope";
import { actAsTokenAtom, currentUserAtom } from "@/features/auth/auth.store";
import { watchIncomingScope } from "@/features/qc/incoming/incoming-scope";
import { Route } from "@/app/(application)/qc/incoming/$slug/index";
import { signInWith, testUser } from "../../purchase/tracking/render-with-store";
import { wireIncoming } from "../qc.fixtures";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import {
    useIncomingCancel,
    useIncomingCorrect,
    useIncomingCount,
    useIncomingDecide,
    useIncomingDetail,
    useIncomingEdit,
    useIncomingList,
    useIncomingMutationSession,
    useIncomingReceive,
    useIncomingReceiveSlot,
    useIncomingSamplingPlans,
} from "@/features/qc/incoming/use.incoming";
import { invalidatedKeys, keySet, PURCHASE_KEYS, RM_STOCK_KEYS, setupQueryClient } from "../qc.render";
import { selectQCFile } from "@/features/qc/qc-file-selection";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const LISTS = ["qc.incoming", "list"];
const DETAIL = ["qc.incoming", "detail", "inc-1"];

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

function signedIn() {
    const store = signInWith(["qc:incoming:read"]);
    const client = MakeQueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    return { store, client, wrapper };
}

it.each(["account", "act-as", "grants", "returning grants"])(
    "T40.2 shows only loading data after changing %s", async (change) => {
        const { store, client, wrapper } = signedIn();
        const stop = watchIncomingScope(client, store);
        const first = ResponseQCIncomingDetailSchema.parse(wireIncoming);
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
    const row = ResponseQCIncomingDetailSchema.parse(wireIncoming);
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
        vi.mocked(incomingService.detail).mockResolvedValueOnce(ResponseQCIncomingDetailSchema.parse(wireIncoming));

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

    it("T16 useIncomingSamplingPlans without a chosen version stays idle, also on a manual refetch", async () => {
        const { wrapper } = signedIn();

        const { result } = renderHook(() => useIncomingSamplingPlans("inc-1", [""], true), { wrapper });
        await act(async () => {
            await result.current.reads[0]!.refetch();
        });

        expect(result.current.reads[0]!.fetchStatus).toBe("idle");
        expect(incomingService.samplingPlans).not.toHaveBeenCalled();
    });

    it("T16 useIncomingSamplingPlans reads the plans of the chosen version in the session scope (AC14)", async () => {
        const { wrapper, store } = signedIn();

        const { result } = renderHook(() => useIncomingSamplingPlans("inc-1", ["kritis"], true), { wrapper });
        await waitFor(() => expect(result.current.reads[0]!.isSuccess).toBe(true));

        expect(vi.mocked(incomingService.samplingPlans).mock.calls).toEqual([["inc-1", "kritis", expect.any(Function)]]);
        expect(vi.mocked(incomingService.samplingPlans).mock.calls[0]?.[2]()).toBe(true);
        act(() => store.set(currentUserAtom, testUser([], { id: "other" })));
        expect(vi.mocked(incomingService.samplingPlans).mock.calls[0]?.[2]()).toBe(false);
    });

    const plansOf = (slug: string) => ({ standard: { slug, version_number: 2, name: slug, is_default: false }, lots: [] });
    it("T18 useIncomingSamplingPlans keeps one read per chosen version (ui.md → comparison)", async () => {
        const { wrapper } = signedIn();
        vi.mocked(incomingService.samplingPlans).mockImplementation(async (_slug, standard) => plansOf(standard));

        const { result } = renderHook(() => useIncomingSamplingPlans("inc-1", ["kritis", "ketat"], true), { wrapper });
        await waitFor(() => expect(result.current.reads.every(read => read.isSuccess)).toBe(true));

        expect(vi.mocked(incomingService.samplingPlans).mock.calls).toEqual([
            ["inc-1", "kritis", expect.any(Function)], ["inc-1", "ketat", expect.any(Function)],
        ]);
        expect(result.current.reads.map(read => read.data?.standard.slug)).toEqual(["kritis", "ketat"]);
    });

    it("T18 read() takes a fresh read for a choice change, and the read it mounts sends no second request", async () => {
        const { wrapper } = signedIn();
        const first = plansOf("kritis");
        const fresh = { ...plansOf("kritis"), standard: { ...plansOf("kritis").standard, version_number: 3 } };
        vi.mocked(incomingService.samplingPlans).mockResolvedValueOnce(first).mockResolvedValueOnce(fresh);

        const { result, rerender } = renderHook(({ standards }) => useIncomingSamplingPlans("inc-1", standards, true),
            { wrapper, initialProps: { standards: [] as string[] } });
        await act(async () => { expect(await result.current.read("kritis")).toEqual(first); });
        rerender({ standards: ["kritis"] });
        await act(async () => { expect(await result.current.read("kritis")).toEqual(fresh); });

        expect(vi.mocked(incomingService.samplingPlans).mock.calls).toEqual(Array(2).fill(["inc-1", "kritis", expect.any(Function)]));
        await waitFor(() => expect(result.current.reads[0]!.data).toEqual(fresh));
    });

    it("FE-fix-r1 F6 a closed dialog keeps the chosen versions idle, also when the detail is invalidated", async () => {
        const { wrapper, client } = signedIn();
        vi.mocked(incomingService.samplingPlans).mockImplementation(async (_slug, standard) => plansOf(standard));

        const { result, rerender } = renderHook(({ enabled }) => useIncomingSamplingPlans("inc-1", ["kritis"], enabled),
            { wrapper, initialProps: { enabled: true } });
        await waitFor(() => expect(result.current.reads[0]!.isSuccess).toBe(true));
        rerender({ enabled: false });
        await act(() => client.invalidateQueries({ queryKey: ["qc.incoming", "detail", "inc-1"] }));

        expect(result.current.reads[0]!.fetchStatus).toBe("idle");
        expect(vi.mocked(incomingService.samplingPlans).mock.calls).toEqual([["inc-1", "kritis", expect.any(Function)]]);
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
            vars: { expected_version: 3, sj_number: "SJ-001A" },
            service: incomingService.edit,
            args: (vars: object, key: string) => ["inc-1", { ...vars, idempotency_key: key }],
            keys: [LISTS, DETAIL, ...PURCHASE_KEYS],
        },
        {
            name: "useIncomingCount",
            hook: () => useIncomingCount("inc-1", "dialog-open-1"),
            vars: {
                expected_version: 3,
                expected_po_version: 5,
                count_items: [{ lot_slug: "lot-1", expected_lot_version: 2, matches_sj: true }],
            },
            service: incomingService.count,
            args: (vars: object, key: string) => ["inc-1", { ...vars, idempotency_key: key }],
            keys: [LISTS, DETAIL, ...PURCHASE_KEYS, ...RM_STOCK_KEYS],
        },
        {
            name: "useIncomingCorrect",
            hook: () => useIncomingCorrect("inc-1"),
            vars: { expected_version: 3, expected_po_version: 5, correction_kind: "RECEIVE" as const, source_event_slug: "rcv-1", reason: "Salah terima" },
            service: incomingService.correct,
            args: (vars: object, key: string) => ["inc-1", { ...vars, idempotency_key: key }],
            keys: [LISTS, DETAIL, ...PURCHASE_KEYS, ...RM_STOCK_KEYS],
        },
        {
            name: "useIncomingCorrect (count correction with a session)",
            hook: () => useIncomingCorrect("inc-1", "dialog-open-1"),
            vars: {
                expected_version: 3,
                expected_po_version: 5,
                correction_kind: "COUNT" as const,
                source_event_slug: "cnt-1",
                reason: "Salah hitung",
                count_items: [{ lot_slug: "lot-1", expected_lot_version: 2, matches_sj: true }],
            },
            service: incomingService.correct,
            args: (vars: object, key: string) => ["inc-1", { ...vars, idempotency_key: key }],
            keys: [LISTS, DETAIL, ...PURCHASE_KEYS, ...RM_STOCK_KEYS],
        },
        {
            name: "useIncomingCancel",
            hook: () => useIncomingCancel("inc-1"),
            vars: cancelVars,
            service: incomingService.cancel,
            args: (vars: object, key: string) => ["inc-1", { ...vars, idempotency_key: key }],
            keys: [LISTS, DETAIL, ...PURCHASE_KEYS],
        },
    ];

    it.each(cases)("$name calls the service with a UUID idempotency key and invalidates the exact affected keys", async ({ hook, vars, service, args, keys }) => {
        const { invalidate, wrapper } = setupQueryClient();
        // The table mixes hooks with different variables; each case pairs a hook with its own variables.
        const { result } = renderHook(() => hook() as unknown as { mutateAsync: (v: object) => Promise<unknown> }, { wrapper });

        await act(async () => {
            await result.current.mutateAsync(vars);
        });

        const key = vi.mocked(service).mock.calls[0]?.at(-1) as { idempotency_key: string };
        expect(key.idempotency_key).toMatch(UUID);
        expect(service).toHaveBeenCalledWith(...args(vars, key.idempotency_key));
        expect(invalidatedKeys(invalidate)).toEqual(keySet(keys));
    });
});

describe("incoming idempotency and conflicts", () => {
    it("creates a new UUID whenever a count or decision dialog opens", async () => {
        const { wrapper } = setupQueryClient();
        const { result, rerender } = renderHook(({ open }) => useIncomingMutationSession(open), {
            initialProps: { open: false },
            wrapper,
        });

        expect(result.current).toBe("");
        rerender({ open: true });
        await waitFor(() => expect(result.current).toMatch(UUID));
        const firstSession = result.current;
        rerender({ open: false });
        await waitFor(() => expect(result.current).toBe(""));
        rerender({ open: true });
        await waitFor(() => expect(result.current).toMatch(UUID));

        expect(result.current).not.toBe(firstSession);
    });

    it("starts a new key for each count dialog session without sending the session id", async () => {
        const { wrapper } = setupQueryClient();
        let session = "dialog-open-1";
        const { result, rerender } = renderHook(() => useIncomingCount("inc-1", session), { wrapper });
        vi.mocked(incomingService.count).mockRejectedValueOnce(new TypeError("Failed to fetch"));
        const countBody = {
            expected_version: 3,
            expected_po_version: 5,
            count_items: [{ lot_slug: "lot-1", expected_lot_version: 2, matches_sj: true }],
        };

        await act(async () => {
            await result.current.mutateAsync(countBody).catch(() => undefined);
        });
        session = "dialog-open-2";
        rerender();
        await act(async () => {
            await result.current.mutateAsync(countBody);
        });

        const bodies = vi.mocked(incomingService.count).mock.calls.map(([, body]) => body);
        expect(bodies[1]?.idempotency_key).not.toBe(bodies[0]?.idempotency_key);
        expect(bodies.every((body) => !("sessionId" in body))).toBe(true);
    });

    it.each([
        {
            name: "count",
            service: incomingService.count,
            hook: (session: string) => useIncomingCount("inc-1", session),
            vars: {
                expected_version: 3,
                expected_po_version: 5,
                count_items: [{ lot_slug: "lot-1", expected_lot_version: 2, matches_sj: true }],
            },
            changed: {
                expected_version: 3,
                expected_po_version: 5,
                count_items: [{ lot_slug: "lot-1", expected_lot_version: 2, matches_sj: false, actual_qty: 98 }],
            },
        },
        {
            name: "count correction",
            service: incomingService.correct,
            hook: (session: string) => useIncomingCorrect("inc-1", session),
            vars: {
                expected_version: 3,
                expected_po_version: 5,
                correction_kind: "COUNT" as const,
                source_event_slug: "cnt-1",
                reason: "Salah hitung",
                count_items: [{ lot_slug: "lot-1", expected_lot_version: 2, matches_sj: true }],
            },
            changed: {
                expected_version: 3,
                expected_po_version: 5,
                correction_kind: "COUNT" as const,
                source_event_slug: "cnt-1",
                reason: "Salah hitung",
                count_items: [{ lot_slug: "lot-1", expected_lot_version: 2, matches_sj: false, actual_qty: 98 }],
            },
        },
    ])("$name keeps a retry key and scopes changed payloads, sessions, and successful actions", async ({ service, hook, vars, changed }) => {
        const { wrapper } = setupQueryClient();
        let session = "session-1";
        const { result, rerender } = renderHook(
            // reason: test.each mixes count and decision hooks, each with its own variables.
            () => hook(session) as unknown as { mutateAsync: (variables: object) => Promise<unknown> },
            { wrapper },
        );
        vi.mocked(service).mockRejectedValueOnce(new TypeError("Failed to fetch"));
        vi.mocked(service).mockRejectedValueOnce(new TypeError("Failed to fetch"));
        vi.mocked(service).mockRejectedValueOnce(new TypeError("Failed to fetch"));

        await act(async () => { await result.current.mutateAsync(vars).catch(() => undefined); });
        await act(async () => { await result.current.mutateAsync(vars).catch(() => undefined); });
        await act(async () => { await result.current.mutateAsync(changed).catch(() => undefined); });
        session = "session-2";
        rerender();
        await act(async () => { await result.current.mutateAsync(vars); });
        await act(async () => { await result.current.mutateAsync(vars); });

        const bodies = vi.mocked(service).mock.calls.map(([, body]) => body);
        const keys = bodies.map((body) => body.idempotency_key);
        expect(keys[1]).toBe(keys[0]);
        expect(keys[2]).not.toBe(keys[0]);
        expect(keys[3]).not.toBe(keys[0]);
        expect(keys[4]).not.toBe(keys[3]);
        expect(bodies.every((body) => !("sessionId" in body))).toBe(true);
        expect(bodies.map(({ idempotency_key: _key, ...body }) => body)).toEqual([vars, vars, changed, vars, vars]);
    });

    it("count correction uses a new key when the dialog session changes with the same payload", async () => {
        const { wrapper } = setupQueryClient();
        let session = "dialog-open-1";
        const { result, rerender } = renderHook(() => useIncomingCorrect("inc-1", session), { wrapper });
        vi.mocked(incomingService.correct).mockRejectedValueOnce(new TypeError("Failed to fetch"));
        const body = {
            expected_version: 3,
            expected_po_version: 5,
            correction_kind: "COUNT" as const,
            source_event_slug: "cnt-1",
            reason: "Salah hitung",
            count_items: [{ lot_slug: "lot-1", expected_lot_version: 2, matches_sj: true }],
        };

        await act(async () => { await result.current.mutateAsync(body).catch(() => undefined); });
        session = "dialog-open-2";
        rerender();
        await act(async () => { await result.current.mutateAsync(body); });

        const bodies = vi.mocked(incomingService.correct).mock.calls.map(([, sent]) => sent);
        expect(bodies[1]?.idempotency_key).not.toBe(bodies[0]?.idempotency_key);
        expect(bodies.every((sent) => !("sessionId" in sent))).toBe(true);
    });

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

    it.each(["QC_DESTINATION_NOT_ALLOWED", "WAREHOUSE_STOCK_ROLE_INVALID"])("BRB-F1: a resend rejected with %s is a confirmed failure that unlocks the receive", async (code) => {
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
        const first = { ...receiveVars, sj_number: "SJ-1", sj_date: "2026-10-16", sj_files: [selectQCFile(new File(["a"], "a.pdf"))] };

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
        const send = vi.mocked(incomingService.decide);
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
        vi.mocked(incomingService.decide).mockRejectedValueOnce(new TypeError("Lost"));
        await act(() => expect(result.current.submit(decision)).rejects.toThrow("Lost"));
    }
    const refusal = new ApiClientError(409, "Changed", { code: "SAMPLING_PLAN_CHANGED" });
    vi.mocked(incomingService.decide).mockRejectedValueOnce(refusal);
    await act(() => expect(phase === "resend" ? result.current.resend() : result.current.submit(decision)).rejects.toThrow("Changed"));
    const rejected = result.current.firstSendFailure ?? result.current.postReplayRejection;
    expect(rejected?.error).toBe(refusal);
    act(() => expect(result.current.acknowledge(rejected!.key)).toBe(true));
    expect(result.current.attempt).toBeNull();
});
it("T24.2 successful replay refreshes the detail, lists and stock and reports a failed detail refresh", async () => {
    const { result, client, onRefreshResult } = mountDecide();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    vi.mocked(incomingService.decide).mockRejectedValueOnce(new TypeError("Lost"));
    await act(() => expect(result.current.submit(decision)).rejects.toThrow("Lost"));
    const key = result.current.attempt!.key;
    await act(async () => { expect(await result.current.resend()).toMatchObject({ sent: true }); });
    expect(key).toMatch(UUID);
    expect(incomingService.decide).toHaveBeenNthCalledWith(2, "inc-1", { ...decision, idempotency_key: key }, expect.any(Function));
    expect(result.current.attempt).toBeNull();
    expect(onRefreshResult).toHaveBeenCalledWith(false);
    expect(invalidatedKeys(invalidate)).toEqual(keySet([LISTS, DETAIL, ...RM_STOCK_KEYS]));
});
it.each(["online", "queued offline"])("T24.3 identity changes before %s resend sends no request", async mode => {
    const { result, store, client } = mountDecide();
    vi.mocked(incomingService.decide).mockRejectedValueOnce(new TypeError("Lost"));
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
        expect(incomingService.decide).toHaveBeenCalledTimes(1);
        expect(result.current.attempt).toBeNull();
    } finally { onlineManager.setOnline(true); }
});
it("T24.2 paused refresh preserves the confirmed response without another decision", async () => {
    const { wrapper, store, client } = signedIn();
    const row = ResponseQCIncomingDetailSchema.parse(wireIncoming);
    const refresh = vi.fn();
    const result = renderHook(() => ({ command: useIncomingDecide(row.slug, refresh), detail: useIncomingDetail(row.slug) }), { wrapper }).result;
    await waitFor(() => expect(result.current.detail.isSuccess).toBe(true));
    vi.mocked(incomingService.decide).mockImplementationOnce(async () => {
        onlineManager.setOnline(false);
        return row;
    });
    try {
        await act(async () => { expect(await result.current.command.submit(decision)).toEqual({ sent: true, response: row }); });
        await waitFor(() => expect(result.current.command.status).toBe("refresh-failed"));
        expect(refresh.mock.calls).toEqual([[false]]);
        expect(result.current.command.attempt).toBeNull();
        expect(incomingService.decide).toHaveBeenCalledTimes(1);
        expect(client.getQueryState([...DETAIL, authScopeFromStore(store)])?.fetchStatus).toBe("paused");
    } finally { onlineManager.setOnline(true); }
});
it("T24.3 closing and reopening the dialog exposes the same page-owned attempt", async () => {
    const { wrapper } = signedIn();
    const { result, rerender } = renderHook(({ open }) => {
        const command = useIncomingDecide("inc-1");
        return open ? command : null;
    }, { initialProps: { open: true }, wrapper });
    vi.mocked(incomingService.decide).mockRejectedValueOnce(new TypeError("Lost"));
    await act(() => expect(result.current!.submit(decision)).rejects.toThrow("Lost"));
    const first = result.current!.attempt!;
    expect(first.key).toMatch(UUID);
    rerender({ open: false });
    rerender({ open: true });
    expect(result.current!.attempt).toEqual(first);
    expect(result.current!.attempt?.payload).toEqual(decision);
    expect(incomingService.decide).toHaveBeenCalledTimes(1);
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
    const send = vi.mocked(incomingService.decide);
    send.mockRejectedValueOnce(new TypeError("Lost"));
    await act(() => expect(result.current.submit(chosen)).rejects.toThrow("Lost"));
    const key = result.current.attempt!.key;
    await act(async () => { expect(await result.current.resend()).toMatchObject({ sent: true }); });
    expect(send.mock.calls).toEqual(Array(2).fill(["inc-1", { ...chosen, idempotency_key: key }, expect.any(Function)]));
});
it("T16 FS10 another version choice after a confirmed refusal sends a new key; an uncertain choice keeps its key", async () => {
    const { result } = mountDecide();
    const send = vi.mocked(incomingService.decide);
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

/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";

vi.mock("@/features/qc/incoming/incoming.service", () => ({
    list: vi.fn(async () => ({ items: [], total: 0, page: 1, take: 25, query: {} })),
    detail: vi.fn(async () => ({ slug: "inc-1" })),
    create: vi.fn(async () => ({ slug: "inc-1" })),
    edit: vi.fn(async () => ({ slug: "inc-1" })),
    receive: vi.fn(async () => ({ slug: "inc-1" })),
    correct: vi.fn(async () => ({ slug: "inc-1" })),
    cancel: vi.fn(async () => ({ slug: "inc-1" })),
}));

import { ApiClientError } from "@/lib/api";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { authScopeFromStore } from "@/features/auth/auth-scope";
import { actAsTokenAtom, currentUserAtom } from "@/features/auth/auth.store";
import { watchIncomingScope } from "@/features/qc/incoming/incoming-scope";
import { Route } from "@/app/(application)/qc/incoming/$slug/index";
import { testUser } from "../../purchase/tracking/render-with-store";
import { wireIncoming } from "../qc.fixtures";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import {
    useIncomingCancel,
    useIncomingCorrect,
    useIncomingDetail,
    useIncomingEdit,
    useIncomingList,
    useIncomingReceive,
    useIncomingReceiveSlot,
} from "@/features/qc/incoming/use.incoming";
import { invalidatedKeys, keySet, PURCHASE_KEYS, RM_STOCK_KEYS, setupQueryClient } from "../qc.render";
import { DETAIL, LISTS, expectKeyAndInvalidation, expectKeyPerSession, signedIn } from "./render-incoming-hook";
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
            vars: { expected_version: 3, sj_number: "SJ-001A" },
            service: incomingService.edit,
            keys: [LISTS, DETAIL, ...PURCHASE_KEYS],
        },
        {
            name: "useIncomingCorrect",
            hook: () => useIncomingCorrect("inc-1"),
            vars: { expected_version: 3, expected_po_version: 5, correction_kind: "RECEIVE" as const, source_event_slug: "rcv-1", reason: "Salah terima" },
            service: incomingService.correct,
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
            keys: [LISTS, DETAIL, ...PURCHASE_KEYS, ...RM_STOCK_KEYS],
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

describe("incoming idempotency and conflicts", () => {
    it.each([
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
    ])("$name keeps a retry key and scopes changed payloads, sessions, and successful actions", expectKeyPerSession);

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

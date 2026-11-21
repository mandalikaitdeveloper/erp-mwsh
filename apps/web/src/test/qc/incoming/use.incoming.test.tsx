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
}));

import { ApiClientError } from "@/lib/api";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import {
    useIncomingCancel,
    useIncomingCorrect,
    useIncomingCount,
    useIncomingCreate,
    useIncomingDecide,
    useIncomingDetail,
    useIncomingEdit,
    useIncomingList,
    useIncomingReceive,
} from "@/features/qc/incoming/use.incoming";
import { invalidatedKeys, keySet, PURCHASE_KEYS, RM_STOCK_KEYS, setupQueryClient } from "../qc.render";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const LISTS = ["qc.incoming", "list"];
const DETAIL = ["qc.incoming", "detail", "inc-1"];

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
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
        const { wrapper } = setupQueryClient();

        const { result } = renderHook(() => useIncomingDetail("inc-1"), { wrapper });

        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(incomingService.detail).toHaveBeenCalledWith("inc-1");
    });

    it("useIncomingDetail without a slug stays idle, also on a manual refetch", async () => {
        const { wrapper } = setupQueryClient();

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
const sjFile = new File(["%PDF-1.7"], "sj.pdf", { type: "application/pdf", lastModified: 1 });
const createVars = {
    payload: {
        po_slug: "po-1",
        expected_po_version: 5,
        sj_number: "SJ-001",
        sj_date: "2026-10-16",
        qc_warehouse_slug: "wh-qc",
        items: [{ po_item_slug: "poi-1", sj_qty: 100 }],
    },
    sj_files: [{ id: "sel-1", file: sjFile }],
    packing_list_files: [],
};

describe("incoming mutation hooks", () => {
    const cases = [
        {
            name: "useIncomingCreate",
            hook: () => useIncomingCreate(),
            vars: createVars,
            service: incomingService.create,
            args: (vars: object, key: string) => [{ ...vars, payload: { ...createVars.payload, idempotency_key: key } }],
            keys: [LISTS, ...PURCHASE_KEYS],
        },
        {
            name: "useIncomingEdit",
            hook: () => useIncomingEdit("inc-1"),
            vars: { expected_version: 3, sj_number: "SJ-001A" },
            service: incomingService.edit,
            args: (vars: object, key: string) => ["inc-1", { ...vars, idempotency_key: key }],
            keys: [LISTS, DETAIL, ...PURCHASE_KEYS],
        },
        {
            name: "useIncomingReceive",
            hook: () => useIncomingReceive("inc-1"),
            vars: receiveVars,
            service: incomingService.receive,
            args: (vars: object, key: string) => ["inc-1", { ...vars, idempotency_key: key }],
            keys: [LISTS, DETAIL, ...PURCHASE_KEYS, ...RM_STOCK_KEYS],
        },
        {
            name: "useIncomingCount",
            hook: () => useIncomingCount("inc-1"),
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
            name: "useIncomingDecide",
            hook: () => useIncomingDecide("inc-1"),
            vars: {
                expected_version: 3,
                decision_items: [{ lot_slug: "lot-1", expected_lot_version: 2, good_qty: 100, reject_qty: 0 }],
            },
            service: incomingService.decide,
            args: (vars: object, key: string) => ["inc-1", { ...vars, idempotency_key: key }],
            keys: [LISTS, DETAIL, ...RM_STOCK_KEYS],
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

        // Create carries its key inside the multipart payload; every other mutation carries it at the top level.
        const sent = vi.mocked(service).mock.calls[0]?.at(-1) as { idempotency_key?: string; payload?: { idempotency_key: string } };
        const key = sent.idempotency_key ?? sent.payload?.idempotency_key ?? "";
        expect(key).toMatch(UUID);
        expect(service).toHaveBeenCalledWith(...args(vars, key));
        expect(invalidatedKeys(invalidate)).toEqual(keySet(keys));
    });
});

describe("incoming idempotency and conflicts", () => {
    it("retries the same payload with the same key and uses a new key for the next action", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useIncomingReceive("inc-1"), { wrapper });
        vi.mocked(incomingService.receive).mockRejectedValueOnce(new TypeError("Failed to fetch"));

        await act(async () => {
            await result.current.mutateAsync(receiveVars).catch(() => undefined);
        });
        await act(async () => {
            await result.current.mutateAsync(receiveVars);
        });
        await act(async () => {
            await result.current.mutateAsync(receiveVars);
        });

        const keys = vi.mocked(incomingService.receive).mock.calls.map(([, body]) => body.idempotency_key);
        expect(keys[1]).toBe(keys[0]);
        expect(keys[2]).not.toBe(keys[0]);
    });

    describe("useIncomingCreate files (N5)", () => {
        const keysSent = () => vi.mocked(incomingService.create).mock.calls.map(([input]) => input.payload.idempotency_key);

        it("reuses the key when the same payload and the same selection are retried after a network failure", async () => {
            const { wrapper } = setupQueryClient();
            const { result } = renderHook(() => useIncomingCreate(), { wrapper });
            vi.mocked(incomingService.create).mockRejectedValueOnce(new TypeError("Failed to fetch"));

            await act(async () => {
                await result.current.mutateAsync(createVars).catch(() => undefined);
            });
            await act(async () => {
                await result.current.mutateAsync(createVars);
            });

            const [first, second] = keysSent();
            expect(first).toMatch(UUID);
            expect(second).toBe(first);
        });

        it("makes a new key when a file is chosen again with the same name, size, type, and date but a new selection id", async () => {
            const { wrapper } = setupQueryClient();
            const { result } = renderHook(() => useIncomingCreate(), { wrapper });
            vi.mocked(incomingService.create).mockRejectedValueOnce(new TypeError("Failed to fetch"));
            const sameFileAgain = new File(["%PDF-1.7"], "sj.pdf", { type: "application/pdf", lastModified: 1 });

            await act(async () => {
                await result.current.mutateAsync(createVars).catch(() => undefined);
            });
            await act(async () => {
                await result.current.mutateAsync({ ...createVars, sj_files: [{ id: "sel-2", file: sameFileAgain }] });
            });

            const [first, second] = keysSent();
            expect(second).not.toBe(first);
        });

        it("makes a new key when a file is added to the second area", async () => {
            const { wrapper } = setupQueryClient();
            const { result } = renderHook(() => useIncomingCreate(), { wrapper });
            vi.mocked(incomingService.create).mockRejectedValueOnce(new TypeError("Failed to fetch"));

            await act(async () => {
                await result.current.mutateAsync(createVars).catch(() => undefined);
            });
            await act(async () => {
                await result.current.mutateAsync({
                    ...createVars,
                    packing_list_files: [{ id: "sel-9", file: new File(["x"], "pl.pdf", { type: "application/pdf" }) }],
                });
            });

            const [first, second] = keysSent();
            expect(second).not.toBe(first);
        });

        it("reloads the PO detail on 409 and starts a new key after a success", async () => {
            const { invalidate, wrapper } = setupQueryClient();
            const { result } = renderHook(() => useIncomingCreate(), { wrapper });
            vi.mocked(incomingService.create).mockRejectedValueOnce(new ApiClientError(409, "Versi sudah berubah", { code: "STALE_VERSION" }));

            await act(async () => {
                await result.current.mutateAsync(createVars).catch(() => undefined);
            });
            expect(invalidatedKeys(invalidate)).toEqual(keySet([["purchase-po", "detail", "po-1"]]));

            await act(async () => {
                await result.current.mutateAsync(createVars);
            });
            await act(async () => {
                await result.current.mutateAsync(createVars);
            });
            const [first, second, third] = keysSent();
            expect(second).toBe(first);
            expect(third).not.toBe(first);
        });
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

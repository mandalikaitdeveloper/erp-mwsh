/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";

vi.mock("@/features/qc/issue/issue.service", () => ({
    list: vi.fn(async () => ({ items: [], total: 0, page: 1, take: 25, query: {} })),
    detail: vi.fn(async () => ({ slug: "iss-1" })),
    create: vi.fn(async () => ({ slug: "iss-1" })),
    recordReturn: vi.fn(async () => ({ slug: "iss-1" })),
    settle: vi.fn(async () => ({ slug: "iss-1" })),
    reverse: vi.fn(async () => ({ slug: "iss-1" })),
    reverseReturn: vi.fn(async () => ({ slug: "iss-1" })),
    reverseSettlement: vi.fn(async () => ({ slug: "iss-1" })),
    releaseIssue: vi.fn(async () => ({ slug: "iss-1" })),
    reverseIssueRelease: vi.fn(async () => ({ slug: "iss-1" })),
}));

import { ApiClientError } from "@/lib/api";
import * as issueService from "@/features/qc/issue/issue.service";
import {
    useIssueCreate,
    useIssueDetail,
    useIssueList,
    useIssueReturn,
    useIssueReverse,
    useIssueReverseReturn,
    useIssueReverseSettlement,
    useIssueSettle,
    useActionReleaseIssue,
    useActionReverseIssueRelease,
} from "@/features/qc/issue/use.issue";
import { invalidatedKeys, keySet, RM_STOCK_KEYS, setupQueryClient } from "../qc.render";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const LISTS = ["qc.issue", "list"];
const DETAIL = ["qc.issue", "detail", "iss-1"];
// Issue movements change the lot balances that the Incoming detail shows.
const INCOMING = ["qc.incoming"];
// Lot movements change the PO "Dalam QC" quantity (in_qc_qty).
const PO = ["purchase-po"];
// A release changes the lot remaining GOOD, which feeds the Penyerahan DRAFT sync (BR40, BR48).
const PENYERAHAN = ["qc.penyerahan"];

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("issue READ hooks", () => {
    it("useIssueList fetches the list with the query", async () => {
        const { wrapper } = setupQueryClient();
        const query = { type: "LOAN" as const, incoming_slug: "inc-1" };

        const { result } = renderHook(() => useIssueList(query), { wrapper });

        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(issueService.list).toHaveBeenCalledWith(query);
    });

    it("useIssueDetail without a slug stays idle; with a slug it fetches", async () => {
        const { wrapper } = setupQueryClient();

        const idle = renderHook(() => useIssueDetail(undefined), { wrapper });
        await act(async () => {
            await idle.result.current.refetch();
        });
        expect(issueService.detail).not.toHaveBeenCalled();

        const active = renderHook(() => useIssueDetail("iss-1"), { wrapper });
        await waitFor(() => expect(active.result.current.isSuccess).toBe(true));
        expect(issueService.detail).toHaveBeenCalledWith("iss-1");
    });
});

const eventItems = [{ issue_item_slug: "iss-item-1", qty: 2, expected_lot_version: 2 }];
const reverseVars = { expected_version: 1, reason: "Salah input" };

describe("issue mutation hooks", () => {
    const cases = [
        {
            name: "useIssueCreate",
            hook: () => useIssueCreate(),
            vars: {
                type: "CONSUMPTION" as const,
                purpose: "CUSTOMS" as const,
                occurred_on: "2026-10-17",
                recipient_name: "Bea Cukai",
                reason: "Sampel bea cukai",
                items: [{ lot_slug: "lot-1", expected_lot_version: 2, source_condition: "GOOD" as const, qty: 1 }],
            },
            service: issueService.create,
            args: (vars: object, key: string) => [{ ...vars, idempotency_key: key }],
            keys: [LISTS, INCOMING, PO, ...RM_STOCK_KEYS],
        },
        {
            name: "useIssueReturn",
            hook: () => useIssueReturn("iss-1"),
            vars: { expected_version: 1, event_items: eventItems },
            service: issueService.recordReturn,
            args: (vars: object, key: string) => ["iss-1", { ...vars, idempotency_key: key }],
            keys: [LISTS, DETAIL, INCOMING, PO, ...RM_STOCK_KEYS],
        },
        {
            // A settlement turns the loan into consumption without a stock movement.
            name: "useIssueSettle",
            hook: () => useIssueSettle("iss-1"),
            vars: { expected_version: 1, reason: "Habis dipakai", event_items: eventItems },
            service: issueService.settle,
            args: (vars: object, key: string) => ["iss-1", { ...vars, idempotency_key: key }],
            keys: [LISTS, DETAIL, INCOMING],
        },
        {
            name: "useIssueReverse",
            hook: () => useIssueReverse("iss-1"),
            vars: reverseVars,
            service: issueService.reverse,
            args: (vars: object, key: string) => ["iss-1", { ...vars, idempotency_key: key }],
            keys: [LISTS, DETAIL, INCOMING, PO, ...RM_STOCK_KEYS],
        },
        {
            name: "useIssueReverseReturn",
            hook: () => useIssueReverseReturn("iss-1"),
            vars: { event_slug: "ret-1", ...reverseVars },
            service: issueService.reverseReturn,
            args: (_vars: object, key: string) => ["iss-1", "ret-1", { ...reverseVars, idempotency_key: key }],
            keys: [LISTS, DETAIL, INCOMING, PO, ...RM_STOCK_KEYS],
        },
        {
            name: "useIssueReverseSettlement",
            hook: () => useIssueReverseSettlement("iss-1"),
            vars: { event_slug: "stl-1", ...reverseVars },
            service: issueService.reverseSettlement,
            args: (_vars: object, key: string) => ["iss-1", "stl-1", { ...reverseVars, idempotency_key: key }],
            keys: [LISTS, DETAIL, INCOMING],
        },
    ];

    it.each(cases)("$name calls the service with a UUID idempotency key and invalidates the exact affected keys", async ({ hook, vars, service, args, keys }) => {
        const { invalidate, wrapper } = setupQueryClient();
        // The table mixes hooks with different variables; each case pairs a hook with its own variables.
        const { result } = renderHook(() => hook() as unknown as { mutateAsync: (v: object) => Promise<unknown> }, { wrapper });

        await act(async () => {
            await result.current.mutateAsync(vars);
        });

        const body = vi.mocked(service).mock.calls[0]?.at(-1) as { idempotency_key: string };
        expect(body.idempotency_key).toMatch(UUID);
        expect(service).toHaveBeenCalledWith(...args(vars, body.idempotency_key));
        expect(invalidatedKeys(invalidate)).toEqual(keySet(keys));
    });
});

describe("issue release hooks (S4-2c, BR48)", () => {
    const releaseVars = { expected_version: 1, issue_item_slug: "iss-item-1", qty: 0.6, reason: "Layak pakai" };
    const reverseReleaseVars = { event_slug: "rel-1", expected_version: 2, reason: "Salah lepas" };
    const AFFECTED = [LISTS, DETAIL, INCOMING, PENYERAHAN];

    it("useActionReleaseIssue sends a UUID key and invalidates the issue detail, the incoming detail, and Penyerahan", async () => {
        const { invalidate, wrapper } = setupQueryClient();
        const { result } = renderHook(() => useActionReleaseIssue("iss-1"), { wrapper });

        await act(async () => {
            await result.current.mutateAsync(releaseVars);
        });

        const [slug, body] = vi.mocked(issueService.releaseIssue).mock.calls[0] ?? [];
        expect(slug).toBe("iss-1");
        expect(body).toEqual({ ...releaseVars, idempotency_key: expect.stringMatching(UUID) });
        expect(invalidatedKeys(invalidate)).toEqual(keySet(AFFECTED));
    });

    it("useActionReverseIssueRelease sends the event slug and a UUID key and invalidates the same keys", async () => {
        const { invalidate, wrapper } = setupQueryClient();
        const { result } = renderHook(() => useActionReverseIssueRelease("iss-1"), { wrapper });

        await act(async () => {
            await result.current.mutateAsync(reverseReleaseVars);
        });

        const [slug, eventSlug, body] = vi.mocked(issueService.reverseIssueRelease).mock.calls[0] ?? [];
        expect([slug, eventSlug]).toEqual(["iss-1", "rel-1"]);
        expect(body).toEqual({ expected_version: 2, reason: "Salah lepas", idempotency_key: expect.stringMatching(UUID) });
        expect(invalidatedKeys(invalidate)).toEqual(keySet(AFFECTED));
    });

    it("keeps one key for a retry of the same release payload and starts a new key after a success or a changed quantity", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useActionReleaseIssue("iss-1"), { wrapper });
        vi.mocked(issueService.releaseIssue)
            .mockRejectedValueOnce(new ApiClientError(503, "Service unavailable"))
            .mockRejectedValueOnce(new ApiClientError(503, "Service unavailable"));

        const send = (qty: number) =>
            act(async () => {
                await result.current.mutateAsync({ ...releaseVars, qty }).catch(() => undefined);
            });
        await send(0.6); // fails
        await send(0.6); // retry, fails
        await send(0.5); // changed payload, succeeds
        await send(0.5); // after a success

        const keys = vi.mocked(issueService.releaseIssue).mock.calls.map(([, body]) => body.idempotency_key);
        expect(keys[1]).toBe(keys[0]);
        expect(keys[2]).not.toBe(keys[0]);
        expect(keys[3]).not.toBe(keys[2]);
    });

    it("reloads the issue detail and lists on 409 QC_RELEASE_ALREADY_REVERSED", async () => {
        const { invalidate, wrapper } = setupQueryClient();
        const { result } = renderHook(() => useActionReverseIssueRelease("iss-1"), { wrapper });
        vi.mocked(issueService.reverseIssueRelease).mockRejectedValueOnce(new ApiClientError(409, "Sudah dibalik", { code: "QC_RELEASE_ALREADY_REVERSED" }));

        await act(async () => {
            await result.current.mutateAsync(reverseReleaseVars).catch(() => undefined);
        });

        expect(invalidatedKeys(invalidate)).toEqual(keySet([LISTS, DETAIL]));
    });
});

describe("issue idempotency and conflicts", () => {
    it("retries the same return with the same key and starts a new key when the quantity changes", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useIssueReturn("iss-1"), { wrapper });
        vi.mocked(issueService.recordReturn)
            .mockRejectedValueOnce(new ApiClientError(503, "Service unavailable"))
            .mockRejectedValueOnce(new ApiClientError(503, "Service unavailable"));

        const send = (qty: number) =>
            act(async () => {
                await result.current
                    .mutateAsync({ expected_version: 1, event_items: [{ issue_item_slug: "iss-item-1", qty, expected_lot_version: 2 }] })
                    .catch(() => undefined);
            });
        await send(2);
        await send(2);
        await send(3);

        const keys = vi.mocked(issueService.recordReturn).mock.calls.map(([, body]) => body.idempotency_key);
        expect(keys[1]).toBe(keys[0]);
        expect(keys[2]).not.toBe(keys[0]);
    });

    it("reloads the issue detail and lists on 409", async () => {
        const { invalidate, wrapper } = setupQueryClient();
        const { result } = renderHook(() => useIssueSettle("iss-1"), { wrapper });
        vi.mocked(issueService.settle).mockRejectedValueOnce(new ApiClientError(409, "Versi sudah berubah"));

        await act(async () => {
            await result.current.mutateAsync({ expected_version: 1, reason: "Habis", event_items: eventItems }).catch(() => undefined);
        });

        expect(invalidatedKeys(invalidate)).toEqual(keySet([LISTS, DETAIL]));
    });
});

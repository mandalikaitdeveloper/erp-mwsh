/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, useQuery } from "@tanstack/react-query";

vi.mock("@/features/qc/issue/issue.service", () => ({
    list: vi.fn(async () => ({ items: [], total: 0, page: 1, take: 25, query: {} })),
    detail: vi.fn(async () => ({ slug: "iss-1" })),
    create: vi.fn(async () => ({ slug: "iss-1" })),
    recordReturn: vi.fn(async () => ({ slug: "iss-1" })),
    settle: vi.fn(async () => ({ slug: "iss-1" })),
    reverse: vi.fn(async () => ({ slug: "iss-1" })),
    reverseReturn: vi.fn(async () => ({ slug: "iss-1" })),
    reverseSettlement: vi.fn(async () => ({ slug: "iss-1" })),
}));

import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { currentUserAtom } from "@/features/auth/auth.store";
import * as issueService from "@/features/qc/issue/issue.service";
import {
    useIssueDetail,
    useIssueList,
    useIssueReverse,
    useIssueReverseCommand,
    useIssueReverseReturn,
    useIssueReverseSettlement,
    useIssueSettle,
} from "@/features/qc/issue/use.issue";
import { notificationAtom } from "@/shared/store";
import { testUser } from "../../purchase/tracking/render-with-store";
import { signedIn } from "../incoming/render-incoming-hook";
import { invalidatedKeys, keySet, RM_STOCK_KEYS, setupQueryClient } from "../qc.render";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const LISTS = ["qc.issue", "list"];
const DETAIL = ["qc.issue", "detail", "iss-1"];
// Issue movements change the lot balances that the Incoming detail shows.
const INCOMING = ["qc.incoming"];
// Lot movements change the PO "Dalam QC" quantity (in_qc_qty).
const PO = ["purchase-po"];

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

// "Catat Pengeluaran" and "Catat Pengembalian" keep their attempt on the page: use.qc-commands.test.tsx.
describe("issue mutation hooks", () => {
    const cases = [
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

describe("issue idempotency and conflicts", () => {
    it("retries the same settlement with the same key and starts a new key when the quantity changes", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useIssueSettle("iss-1"), { wrapper });
        vi.mocked(issueService.settle)
            .mockRejectedValueOnce(new ApiClientError(503, "Service unavailable"))
            .mockRejectedValueOnce(new ApiClientError(503, "Service unavailable"));

        const send = (qty: number) =>
            act(async () => {
                await result.current
                    .mutateAsync({ expected_version: 1, reason: "Habis", event_items: [{ issue_item_slug: "iss-item-1", qty, expected_lot_version: 2 }] })
                    .catch(() => undefined);
            });
        await send(2);
        await send(2);
        await send(3);

        const keys = vi.mocked(issueService.settle).mock.calls.map(([, body]) => body.idempotency_key);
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

// special-test N9: "Balik" moves to a page-owned command (FS12, FQ08). The old hook stays until T24 moves its caller.
describe("useIssueReverseCommand (FS10, FS12, FQ08)", () => {
    const reverse = vi.mocked(issueService.reverse);
    const readDetail = vi.fn(async (): Promise<object> => ({ slug: "iss-1" }));
    const reversed = { slug: "iss-1", issue_number: "QCG-1" } as Awaited<ReturnType<typeof issueService.reverse>>;
    const lost = () => new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch"));
    const refusal = (status: number, code: string) => new ApiClientError(status, code, { code });
    // The refusals that issue.service.ts raises after its second replay lookup, under the lot lock (N9).
    const POST_REPLAY = [[409, "QC_STATE_INVALID"], [409, "STALE_VERSION"], [409, "QC_DOWNSTREAM_EXISTS"], [409, "QC_SPECIAL_SAMPLE_LOT_DECIDED"]] as const;

    async function mount() {
        readDetail.mockReset().mockResolvedValue({ slug: "iss-1" });
        reverse.mockReset().mockResolvedValue(reversed);
        const { wrapper, store, client } = signedIn();
        const view = renderHook(() => ({
            own: useIssueReverseCommand("iss-1"),
            page: useQuery({ queryKey: DETAIL, queryFn: readDetail, retry: false }),
        }), { wrapper });
        await waitFor(() => expect(view.result.current.page.isSuccess).toBe(true));
        const own = () => view.result.current.own;
        const run = (send: () => Promise<unknown>) => act(async () => { await send().catch(() => undefined); });
        return { store, client, own, run };
    }
    const keyOf = (call: number): string => reverse.mock.calls[call]![1].idempotency_key;
    const sent = (key: string) => ["iss-1", { ...reverseVars, idempotency_key: key }, expect.any(Function)];

    it("a save sends one UUID key with the guard, tells the reversal, and refreshes what it changed", async () => {
        const page = await mount();
        const invalidate = vi.spyOn(page.client, "invalidateQueries");
        await page.run(() => page.own().command.submit(reverseVars));
        expect(reverse.mock.calls).toEqual([sent(keyOf(0))]);
        expect(keyOf(0)).toMatch(UUID);
        expect(reverse.mock.calls[0]![2]!()).toBe(true);
        expect(page.store.get(notificationAtom)).toEqual({ title: "Goods Issue QCG-1 dibalik", message: "" });
        expect(invalidatedKeys(invalidate)).toEqual(expect.arrayContaining(keySet([LISTS, INCOMING, PO, ...RM_STOCK_KEYS])));
        await waitFor(() => expect(page.own()).toMatchObject({ saved: null, pending: false }));
        expect(readDetail).toHaveBeenCalledTimes(2);
    });

    it("a refusal on the first send unlocks the form and the next send takes a new key", async () => {
        const page = await mount();
        const error = refusal(409, "QC_SPECIAL_SAMPLE_LOT_DECIDED");
        reverse.mockRejectedValueOnce(error);
        await page.run(() => page.own().command.submit(reverseVars));
        expect(page.own()).toMatchObject({ uncertain: false, command: { firstSendFailure: { error } } });
        act(() => { expect(page.own().command.acknowledge(keyOf(0))).toBe(true); });
        expect(page.own()).toMatchObject({ pending: false, command: { attempt: null } });
        await page.run(() => page.own().command.submit({ ...reverseVars, expected_version: 2 }));
        expect(keyOf(1)).not.toBe(keyOf(0));
    });

    it("a lost answer keeps the key and the body: an identical resend replays and refreshes the detail", async () => {
        const page = await mount();
        reverse.mockRejectedValueOnce(lost());
        await page.run(() => page.own().command.submit(reverseVars));
        expect(page.own().uncertain).toBe(true);
        await page.run(() => page.own().command.submit({ ...reverseVars, reason: "Lain" }));
        expect(reverse).toHaveBeenCalledTimes(1);
        await page.run(() => page.own().command.resend());
        expect(reverse.mock.calls).toEqual([sent(keyOf(0)), sent(keyOf(0))]);
        expect(page.own().uncertain).toBe(false);
        expect(page.store.get(notificationAtom).title).toBe("Goods Issue QCG-1 dibalik");
        await waitFor(() => expect(readDetail).toHaveBeenCalledTimes(2));
    });

    it("the attempt holds exactly the post-replay codes of N9", async () => {
        const page = await mount();
        reverse.mockRejectedValueOnce(lost());
        await page.run(() => page.own().command.submit(reverseVars));
        expect([...(page.own().command.attempt?.postReplayCodes ?? [])].sort()).toEqual(POST_REPLAY.map(([, code]) => code).sort());
    });

    it.each(POST_REPLAY)("a resend refused with %i %s resolves the outcome and unlocks the form", async (status, code) => {
        const page = await mount();
        const error = refusal(status, code);
        reverse.mockRejectedValueOnce(lost()).mockRejectedValueOnce(error);
        await page.run(() => page.own().command.submit(reverseVars));
        await page.run(() => page.own().command.resend());
        expect(page.own().command.postReplayRejection).toMatchObject({ key: keyOf(0), error });
        act(() => { expect(page.own().command.acknowledge(keyOf(0))).toBe(true); });
        expect(page.own()).toMatchObject({ uncertain: false, pending: false });
    });

    it.each([[429, "RATE_LIMITED"], [422, "VALIDATION_ERROR"], [409, "IDEMPOTENCY_CONFLICT"]] as const)(
        "a resend refused with %i %s stays uncertain with its key and body", async (status, code) => {
            const page = await mount();
            reverse.mockRejectedValueOnce(lost()).mockRejectedValueOnce(refusal(status, code));
            await page.run(() => page.own().command.submit(reverseVars));
            const first = page.own().command.attempt!;
            await page.run(() => page.own().command.resend());
            expect(page.own()).toMatchObject({ uncertain: true, command: { postReplayRejection: null, canResend: true } });
            expect(page.own().command.attempt).toMatchObject({ key: first.key, payload: first.payload });
            expect(page.own().command.acknowledge(first.key)).toBe(false);
            expect(reverse.mock.calls).toEqual([sent(keyOf(0)), sent(keyOf(0))]);
        },
    );

    it("an identity change sends nothing more: online before the resend, and for a resend that waited offline", async () => {
        const page = await mount();
        reverse.mockRejectedValueOnce(lost());
        await page.run(() => page.own().command.submit(reverseVars));
        const guard = reverse.mock.calls[0]![2]!;
        const { resend } = page.own().command;
        act(() => page.store.set(currentUserAtom, testUser(["qc:incoming:read"], { id: "other" })));
        expect(guard()).toBe(false);
        await page.run(resend);
        expect(reverse).toHaveBeenCalledTimes(1);

        const offline = await mount();
        reverse.mockRejectedValueOnce(lost());
        await offline.run(() => offline.own().command.submit(reverseVars));
        try {
            onlineManager.setOnline(false);
            let queued: Promise<unknown> | undefined;
            act(() => { queued = offline.own().command.resend().catch(() => undefined); });
            await waitFor(() => expect(offline.client.getMutationCache().getAll().some((entry) => entry.state.isPaused)).toBe(true));
            act(() => offline.store.set(currentUserAtom, testUser(["qc:incoming:read"], { id: "other" })));
            await act(async () => { onlineManager.setOnline(true); await queued; });
            expect(reverse).toHaveBeenCalledTimes(1);
        } finally { onlineManager.setOnline(true); }
    });

    it("a success whose reload fails keeps the success and offers the reload", async () => {
        const page = await mount();
        readDetail.mockRejectedValueOnce(new ApiClientError(503, "x"));
        await page.run(() => page.own().command.submit(reverseVars));
        await waitFor(() => expect(page.own().saved).toBe("failed"));
        expect(page.own()).toMatchObject({ uncertain: false, pending: true });
        expect(page.store.get(notificationAtom).title).toBe("Goods Issue QCG-1 dibalik");
        await page.run(() => page.own().check());
        expect(page.own()).toMatchObject({ saved: null, pending: false });
        expect(reverse).toHaveBeenCalledTimes(1);
    });
});

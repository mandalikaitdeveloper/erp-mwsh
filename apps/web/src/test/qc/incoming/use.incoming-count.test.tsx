/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";

vi.mock("@/features/qc/incoming/incoming-count.service", () => ({ count: vi.fn(async () => ({ slug: "inc-1" })) }));

import * as incomingCountService from "@/features/qc/incoming/incoming-count.service";
import { useIncomingCount, useIncomingMutationSession } from "@/features/qc/incoming/use.incoming-count";
import { PURCHASE_KEYS, RM_STOCK_KEYS, setupQueryClient } from "../qc.render";
import { DETAIL, LISTS, UUID, expectKeyAndInvalidation, expectKeyPerSession } from "./render-incoming-hook";

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("incoming count hook", () => {
    it.each([
        {
            name: "useIncomingCount",
            hook: () => useIncomingCount("inc-1", "dialog-open-1"),
            vars: {
                expected_version: 3,
                expected_po_version: 5,
                count_items: [{ lot_slug: "lot-1", expected_lot_version: 2, matches_sj: true }],
            },
            service: incomingCountService.count,
            keys: [LISTS, DETAIL, ...PURCHASE_KEYS, ...RM_STOCK_KEYS],
        },
    ])("$name calls the service with a UUID idempotency key and invalidates the exact affected keys", expectKeyAndInvalidation);

    it("creates a new UUID whenever a count dialog opens", async () => {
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
        vi.mocked(incomingCountService.count).mockRejectedValueOnce(new TypeError("Failed to fetch"));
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

        const bodies = vi.mocked(incomingCountService.count).mock.calls.map(([, body]) => body);
        expect(bodies[1]?.idempotency_key).not.toBe(bodies[0]?.idempotency_key);
        expect(bodies.every((body) => !("sessionId" in body))).toBe(true);
    });

    it.each([
        {
            name: "count",
            service: incomingCountService.count,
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
    ])("$name keeps a retry key and scopes changed payloads, sessions, and successful actions", expectKeyPerSession);
});

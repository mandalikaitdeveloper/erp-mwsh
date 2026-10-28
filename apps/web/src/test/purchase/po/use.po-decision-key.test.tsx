/** @vitest-environment jsdom */
import { describe, expect, test } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useDecisionIdempotencyKey } from "@/features/purchase/po/use.po";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe("useDecisionIdempotencyKey (FS10, AC18)", () => {
    test("returns a UUID and reuses it for the same payload (retry after a network error)", () => {
        const { result } = renderHook(() => useDecisionIdempotencyKey(true));
        const first = result.current.keyFor("po-a:2");
        expect(first).toMatch(UUID);
        expect(result.current.keyFor("po-a:2")).toBe(first);
    });

    test("a changed payload gets a new key", () => {
        const { result } = renderHook(() => useDecisionIdempotencyKey(true));
        const first = result.current.keyFor("po-a:2");
        expect(result.current.keyFor("po-a:3")).not.toBe(first);
    });

    test("reset after success renews the key for the same payload", () => {
        const { result } = renderHook(() => useDecisionIdempotencyKey(true));
        const first = result.current.keyFor("po-a:2");
        act(() => result.current.reset());
        expect(result.current.keyFor("po-a:2")).not.toBe(first);
    });

    test("opening the dialog again renews the key", () => {
        const { result, rerender } = renderHook(({ open }) => useDecisionIdempotencyKey(open), { initialProps: { open: true } });
        const first = result.current.keyFor("po-a:2");
        rerender({ open: false });
        rerender({ open: true });
        expect(result.current.keyFor("po-a:2")).not.toBe(first);
    });
});

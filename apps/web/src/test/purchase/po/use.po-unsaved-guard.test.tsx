/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { renderHook } from "@testing-library/react";

type Location = { pathname: string; search: object };
type BlockerOptions = {
    shouldBlockFn: (transition?: { action: string; current: Location; next: Location }) => boolean;
    enableBeforeUnload: () => boolean;
    withResolver: boolean;
};
const blocker = { status: "idle" as "idle" | "blocked", proceed: vi.fn(), reset: vi.fn() };
let options: BlockerOptions;
vi.mock("@tanstack/react-router", () => ({
    useBlocker: (given: BlockerOptions) => { options = given; return blocker; },
}));

import { useUnsavedChangesGuard } from "@/features/purchase/po/use.po-unsaved-guard";

beforeEach(() => { blocker.status = "idle"; blocker.proceed.mockReset(); blocker.reset.mockReset(); });

describe("useUnsavedChangesGuard", () => {
    test("blocks navigation and page unload only while the form is dirty", () => {
        const { rerender } = renderHook(({ dirty }) => useUnsavedChangesGuard(dirty), { initialProps: { dirty: false } });
        expect(options.shouldBlockFn()).toBe(false);
        expect(options.enableBeforeUnload()).toBe(false);
        rerender({ dirty: true });
        expect(options.shouldBlockFn()).toBe(true);
        expect(options.enableBeforeUnload()).toBe(true);
        expect(options.withResolver).toBe(true);
    });

    test("Back can close the history sheet on the same form but cannot leave a dirty editor", () => {
        renderHook(() => useUnsavedChangesGuard(true));
        const current = { pathname: "/purchase/po/po-a", search: { edit: true } };
        expect(options.shouldBlockFn({ action: "BACK", current, next: { ...current } })).toBe(false);
        expect(options.shouldBlockFn({ action: "BACK", current, next: { ...current, search: {} } })).toBe(true);
        expect(options.shouldBlockFn({ action: "BACK", current, next: { ...current, pathname: "/purchase/po/po-b" } })).toBe(true);
        expect(options.enableBeforeUnload()).toBe(true);
    });

    test("allowLeave lets our own navigation after a save through", () => {
        const { result } = renderHook(() => useUnsavedChangesGuard(true));
        expect(options.shouldBlockFn()).toBe(true);
        result.current.allowLeave();
        expect(options.shouldBlockFn()).toBe(false);
        expect(options.enableBeforeUnload()).toBe(false);
    });

    test("exposes the blocked state with proceed and stay", () => {
        blocker.status = "blocked";
        const { result } = renderHook(() => useUnsavedChangesGuard(true));
        expect(result.current.blocked).toBe(true);
        result.current.proceed();
        expect(blocker.proceed).toHaveBeenCalledTimes(1);
        result.current.stay();
        expect(blocker.reset).toHaveBeenCalledTimes(1);
    });
});

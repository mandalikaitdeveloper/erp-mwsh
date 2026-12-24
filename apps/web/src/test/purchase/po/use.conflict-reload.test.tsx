/** @vitest-environment jsdom */
import { describe, expect, test, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { useConflictReload } from "@/features/purchase/po/components/actions/use-conflict-reload";

const po = (version: number) => ({ slug: "po-a", version }) as ResponsePurchaseOrderDTO;
const deferred = () => {
    let resolve!: (value: ResponsePurchaseOrderDTO) => void;
    const promise = new Promise<ResponsePurchaseOrderDTO>((done) => { resolve = done; });
    return { promise, resolve };
};

// F1-R1-F8 (FQ02): the caller of `reload` receives null for an answer that is no longer current.
describe("useConflictReload", () => {
    test("a current reload gives the answer and clears the stale flag", async () => {
        const refresh = vi.fn().mockResolvedValue(po(4));
        const { result } = renderHook(() => useConflictReload({ open: true, slug: "po-a", version: 3, refreshAfterConflict: refresh }));
        act(() => result.current.markStale());
        let answer: ResponsePurchaseOrderDTO | null = null;
        await act(async () => { answer = await result.current.reload(); });
        expect(answer).toEqual(po(4));
        expect(result.current.isStale).toBe(false);
        expect(refresh).toHaveBeenCalledWith("po-a");
    });

    test("a reload that ends after the unmount gives null", async () => {
        const latest = deferred();
        const { result, unmount } = renderHook(() => useConflictReload({ open: true, slug: "po-a", version: 3, refreshAfterConflict: () => latest.promise }));
        let pending!: Promise<ResponsePurchaseOrderDTO | null>;
        act(() => { pending = result.current.reload(); });
        unmount();
        latest.resolve(po(5));
        expect(await pending).toBeNull();
    });

    test("an older reload gives null when a newer one started", async () => {
        const older = deferred();
        const newer = deferred();
        const refresh = vi.fn().mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
        const { result } = renderHook(() => useConflictReload({ open: true, slug: "po-a", version: 3, refreshAfterConflict: refresh }));
        let first!: Promise<ResponsePurchaseOrderDTO | null>;
        let second!: Promise<ResponsePurchaseOrderDTO | null>;
        act(() => { first = result.current.reload(); });
        act(() => { second = result.current.reload(); });
        older.resolve(po(4));
        newer.resolve(po(6));
        expect(await first).toBeNull();
        expect(await second).toEqual(po(6));
    });
});

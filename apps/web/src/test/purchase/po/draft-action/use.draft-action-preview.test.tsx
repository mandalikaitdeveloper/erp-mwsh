/** @vitest-environment jsdom */
// PU2 T18 (ui.md U6): the preview of a draft action page. 300 ms debounce, the last answer wins.
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DRAFT_ACTION_PREVIEW_DEBOUNCE_MS, useDraftActionPreview } from "@/features/purchase/po/draft-action/use.draft-action-preview";

interface Body { supplier: string }
interface Answer { label: string }

const deferred = <T,>() => {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((done) => { resolve = done; });
    return { promise, resolve };
};

function setup() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    return { queryClient, wrapper };
}

describe("useDraftActionPreview", () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    it("debounces for 300 ms", () => {
        expect(DRAFT_ACTION_PREVIEW_DEBOUNCE_MS).toBe(300);
    });

    it("sends one preview for two inputs inside 300 ms, with the last input", async () => {
        const { queryClient, wrapper } = setup();
        const fetchPreview = vi.fn(async (body: Body): Promise<Answer> => ({ label: body.supplier }));
        const { result, rerender } = renderHook(
            ({ input }: { input: Body | null }) => useDraftActionPreview<Body, Answer>({ input, queryKey: (body) => ["t18", body], fetchPreview }),
            { wrapper, initialProps: { input: null as Body | null } },
        );
        rerender({ input: { supplier: "a" } });
        await act(async () => { await vi.advanceTimersByTimeAsync(100); });
        rerender({ input: { supplier: "b" } });
        await act(async () => { await vi.advanceTimersByTimeAsync(299); });
        expect(fetchPreview).not.toHaveBeenCalled();
        expect(result.current.isLoading).toBe(true);
        await act(async () => { await vi.advanceTimersByTimeAsync(1); });
        expect(fetchPreview.mock.calls).toEqual([[{ supplier: "b" }]]);
        await act(async () => { await vi.advanceTimersByTimeAsync(0); });
        expect(result.current.data).toEqual({ label: "b" });
        expect(result.current.isLoading).toBe(false);
        queryClient.clear();
    });

    it("an older answer that arrives late does not replace a newer one", async () => {
        const { queryClient, wrapper } = setup();
        const first = deferred<Answer>();
        const second = deferred<Answer>();
        const fetchPreview = vi.fn((body: Body) => (body.supplier === "a" ? first.promise : second.promise));
        const { result, rerender } = renderHook(
            ({ input }: { input: Body | null }) => useDraftActionPreview<Body, Answer>({ input, queryKey: (body) => ["t18", body], fetchPreview }),
            { wrapper, initialProps: { input: null as Body | null } },
        );
        rerender({ input: { supplier: "a" } });
        await act(async () => { await vi.advanceTimersByTimeAsync(300); });
        rerender({ input: { supplier: "b" } });
        await act(async () => { await vi.advanceTimersByTimeAsync(300); });
        expect(fetchPreview).toHaveBeenCalledTimes(2);
        await act(async () => { second.resolve({ label: "newer" }); await vi.advanceTimersByTimeAsync(0); });
        expect(result.current.data).toEqual({ label: "newer" });
        await act(async () => { first.resolve({ label: "older" }); await vi.advanceTimersByTimeAsync(0); });
        expect(result.current.data).toEqual({ label: "newer" });
        queryClient.clear();
    });

    it("shows no old answer while a new input reloads", async () => {
        const { queryClient, wrapper } = setup();
        const second = deferred<Answer>();
        const fetchPreview = vi.fn((body: Body) => (body.supplier === "a" ? Promise.resolve({ label: "a" }) : second.promise));
        const { result, rerender } = renderHook(
            ({ input }: { input: Body | null }) => useDraftActionPreview<Body, Answer>({ input, queryKey: (body) => ["t18", body], fetchPreview }),
            { wrapper, initialProps: { input: { supplier: "a" } as Body | null } },
        );
        await act(async () => { await vi.advanceTimersByTimeAsync(0); });
        expect(result.current.data).toEqual({ label: "a" });
        rerender({ input: { supplier: "b" } });
        expect(result.current.isLoading).toBe(true);
        expect(result.current.data).toBeUndefined();
        await act(async () => { await vi.advanceTimersByTimeAsync(300); });
        await act(async () => { second.resolve({ label: "b" }); await vi.advanceTimersByTimeAsync(0); });
        expect(result.current.data).toEqual({ label: "b" });
        queryClient.clear();
    });

    it("sends nothing while the input is null", async () => {
        const { queryClient, wrapper } = setup();
        const fetchPreview = vi.fn(async (): Promise<Answer> => ({ label: "x" }));
        const { result } = renderHook(
            () => useDraftActionPreview<Body, Answer>({ input: null, queryKey: (body) => ["t18", body], fetchPreview }),
            { wrapper },
        );
        await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
        expect(fetchPreview).not.toHaveBeenCalled();
        expect(result.current.isLoading).toBe(false);
        queryClient.clear();
    });

    it("returns no data and no error in the same render when a settled input changes to null", async () => {
        const { queryClient, wrapper } = setup();
        const fetchPreview = vi.fn(async (body: Body): Promise<Answer> => ({ label: body.supplier }));
        // Every render is recorded, because the effect that clears the settled input runs after the first render.
        const renders: Array<{ input: Body | null; data: Answer | undefined; error: Error | null }> = [];
        const { result, rerender } = renderHook(
            ({ input }: { input: Body | null }) => {
                const preview = useDraftActionPreview<Body, Answer>({ input, queryKey: (body) => ["t18", body], fetchPreview });
                renders.push({ input, data: preview.data, error: preview.error });
                return preview;
            },
            { wrapper, initialProps: { input: { supplier: "a" } as Body | null } },
        );
        await act(async () => { await vi.advanceTimersByTimeAsync(0); });
        expect(result.current.data).toEqual({ label: "a" });
        rerender({ input: null });
        const nullRenders = renders.filter((entry) => entry.input === null);
        expect(nullRenders.length).toBeGreaterThan(0);
        expect(nullRenders.map(({ data, error }) => ({ data, error }))).toEqual(nullRenders.map(() => ({ data: undefined, error: null })));
        queryClient.clear();
    });
});

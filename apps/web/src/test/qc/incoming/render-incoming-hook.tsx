import { expect, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClientProvider, type QueryKey } from "@tanstack/react-query";
import { Provider } from "jotai";
import type { ReactNode } from "react";
import { MakeQueryClient } from "@/lib/query";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { filterSet, invalidatedFilters, setupQueryClient, type InvalidateFilter } from "../qc.render";

// Shared by the hook tests of the Incoming parts: use.incoming, use.incoming-count, and use.incoming-decide (.test.tsx).
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const LISTS = ["qc.incoming", "list"];
export const DETAIL = ["qc.incoming", "detail", "inc-1"];

export function signedIn(grants = ["qc:incoming:read"]) {
    const store = signInWith(grants);
    const client = MakeQueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    return { store, client, wrapper };
}

// The bodies differ per hook, and each case pairs a hook with its own variables.
type SavingHook = { mutateAsync: (variables: object) => Promise<unknown> };
type ServiceMock = (slug: string, body: never) => Promise<unknown>;
const bodiesOf = (service: ServiceMock) => vi.mocked(service).mock.calls.map(([, body]) => body as { idempotency_key: string });

/** A save sends one UUID key with the body, and invalidates exactly the affected keys with their options (S2-R1-F6). */
export async function expectKeyAndInvalidation({ hook, vars, service, keys }: { hook: () => unknown; vars: object; service: ServiceMock; keys: Array<QueryKey | InvalidateFilter> }) {
    const { invalidate, wrapper } = setupQueryClient();
    const { result } = renderHook(() => hook() as SavingHook, { wrapper });

    await act(async () => {
        await result.current.mutateAsync(vars);
    });

    const key = bodiesOf(service)[0]?.idempotency_key;
    expect(key).toMatch(UUID);
    expect(service).toHaveBeenCalledWith("inc-1", { ...vars, idempotency_key: key });
    expect(invalidatedFilters(invalidate)).toEqual(filterSet(keys));
}

/** A retry keeps its key; a changed body, a new dialog session, and a success each start a new key. The session id stays out. */
export async function expectKeyPerSession({ hook, vars, changed, service }: { hook: (session: string) => unknown; vars: object; changed: object; service: ServiceMock }) {
    const { wrapper } = setupQueryClient();
    let session = "session-1";
    const { result, rerender } = renderHook(() => hook(session) as SavingHook, { wrapper });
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

    const bodies = bodiesOf(service);
    const keys = bodies.map((body) => body.idempotency_key);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
    expect(keys[3]).not.toBe(keys[0]);
    expect(keys[4]).not.toBe(keys[3]);
    expect(bodies.every((body) => !("sessionId" in body))).toBe(true);
    expect(bodies.map(({ idempotency_key: _key, ...body }) => body)).toEqual([vars, vars, changed, vars, vars]);
}

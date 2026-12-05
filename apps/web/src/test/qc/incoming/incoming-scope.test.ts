/** @vitest-environment jsdom */
import { QueryClient, isCancelledError } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { registerAuthBridge } from "@/features/auth/auth.bridge";
import { authScopeFromStore } from "@/features/auth/auth-scope";
import { accessTokenAtom, actAsTokenAtom, clearSessionAtom, currentUserAtom } from "@/features/auth/auth.store";
import { incomingQueries, qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";
import { watchIncomingScope } from "@/features/qc/incoming/incoming-scope";
import * as service from "@/features/qc/incoming/incoming.service";
import { ApiClientError } from "@/lib/api";
import { jotaiStore } from "@/lib/store";
import { signInWith, testUser } from "../../purchase/tracking/render-with-store";
import { wireIncoming } from "../qc.fixtures";

const reader = testUser(["qc:incoming:read"]);
afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    jotaiStore.set(clearSessionAtom);
});

function heldResponse() {
    let respond!: (value: Response) => void;
    const pending = new Promise<Response>((resolve) => { respond = resolve; });
    const fetch = vi.fn<typeof globalThis.fetch>().mockReturnValueOnce(pending);
    vi.stubGlobal("fetch", fetch);
    return { respond, fetch };
}

it.each(["account", "act-as", "grants"])("T40.5 cancels and removes only outgoing details on a change of %s", async (change) => {
    const store = signInWith(reader.permissions);
    const next = signInWith(reader.permissions);
    const changeScope = (target: typeof store) => {
        if (change === "account") target.set(currentUserAtom, { ...reader, id: "other" });
        else if (change === "act-as") target.set(actAsTokenAtom, "test-target");
        else target.set(currentUserAtom, { ...reader, permissions: [...reader.permissions, "purchase:po:local:read"] });
    };
    changeScope(next);
    const client = new QueryClient();
    const current = () => authScopeFromStore(store);
    const old = incomingQueries.detail("inc-1", current(), current);
    const newKey = [...qcIncomingKeys.detail("inc-1"), authScopeFromStore(next)];
    const listKey = qcIncomingKeys.list({});
    client.setQueryData(newKey, "new");
    client.setQueryData(listKey, ["inc-1"]);
    const stop = watchIncomingScope(client, store);
    const { fetch, respond } = heldResponse();
    const detail = vi.spyOn(service, "detail");
    try {
        const read = client.query(old).catch((error: unknown) => error);
        expect(fetch).toHaveBeenCalledTimes(1);
        const wireRead = detail.mock.results[0]!.value;
        changeScope(store);
        expect(isCancelledError(await read)).toBe(true);
        expect(client.getQueryState(old.queryKey)).toBeUndefined();
        respond(Response.json({ data: wireIncoming }));
        await expect(wireRead).rejects.toMatchObject({ status: 401 });
        expect(client.getQueryState(old.queryKey)).toBeUndefined();
        expect(client.getQueryData(newKey)).toBe("new");
        expect(client.getQueryData(listKey)).toEqual(["inc-1"]);
    } finally {
        stop();
    }
});

it("T40.5 removes every detail after sign-out", () => {
    const store = signInWith(reader.permissions);
    const client = new QueryClient();
    const stop = watchIncomingScope(client, store);
    try {
        for (const slug of ["inc-1", "inc-2"]) {
            client.setQueryData([...qcIncomingKeys.detail(slug), authScopeFromStore(store)], slug);
        }
        store.set(clearSessionAtom);
        expect(client.getQueryCache().findAll({ queryKey: ["qc.incoming", "detail"] })).toHaveLength(0);
    } finally {
        stop();
    }
});

it.each(["account", "act-as"])("T40.6 ignores the late 401 of a cancelled %s read after its grants return", async (session) => {
    registerAuthBridge();
    jotaiStore.set(accessTokenAtom, "test-account");
    jotaiStore.set(currentUserAtom, reader);
    if (session === "act-as") jotaiStore.set(actAsTokenAtom, "test-target");
    const current = () => authScopeFromStore(jotaiStore);
    const client = new QueryClient();
    const stop = watchIncomingScope(client, jotaiStore);
    const { fetch, respond } = heldResponse();
    const detail = vi.spyOn(service, "detail");
    try {
        const scope = current();
        const read = client.query(incomingQueries.detail("inc-1", scope, current)).catch((error: unknown) => error);
        expect(fetch).toHaveBeenCalledTimes(1);
        const [url, init] = fetch.mock.calls[0]!;
        expect(String(url)).toMatch(/\/qc\/incoming\/inc-1$/);
        expect(init?.method ?? "GET").toBe("GET");
        expect(new Headers(init?.headers).get("Authorization")).toBe(`Bearer ${session === "act-as" ? "test-target" : "test-account"}`);
        const guard = detail.mock.calls[0]![1];
        const answer = detail.mock.results[0]!.value;
        expect(guard()).toBe(true);
        jotaiStore.set(currentUserAtom, { ...reader, permissions: [...reader.permissions, "purchase:po:local:read"] });
        jotaiStore.set(currentUserAtom, reader);
        expect(current()).toBe(scope);
        expect(guard()).toBe(false);
        respond(Response.json({}, { status: 401 }));
        await expect(answer).rejects.toBeInstanceOf(ApiClientError);
        await expect(answer).rejects.toMatchObject({ status: 401 });
        expect(isCancelledError(await read)).toBe(true);
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(jotaiStore.get(currentUserAtom)).toEqual(reader);
        expect(jotaiStore.get(accessTokenAtom)).toBe("test-account");
        expect(jotaiStore.get(actAsTokenAtom)).toBe(session === "act-as" ? "test-target" : null);
    } finally {
        stop();
    }
});

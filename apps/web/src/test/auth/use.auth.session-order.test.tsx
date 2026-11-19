/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const navigateMock = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useNavigate: () => navigateMock,
}));
vi.mock("@/features/me/act-as/act-as.service", () => ({
  status: vi.fn(),
  listTargets: vi.fn(),
  startSession: vi.fn(),
  resumeSession: vi.fn(),
  endSession: vi.fn(),
}));

import * as actAsService from "@/features/me/act-as/act-as.service";
import { ApiClientError } from "@/lib/api";
import { useActionAuth, useFormAuth } from "@/features/auth/use.auth";
import * as authService from "@/features/auth/auth.service";
import { accessTokenAtom, actAsGenerationAtom, beginActAsAtom, clearSessionAtom, currentUserAtom } from "@/features/auth/auth.store";
import { currentRefreshSession } from "@/features/auth/auth.refresh-session";
import { enqueueCookieRequest } from "@/features/auth/auth.refresh-lock";
import type { AuthUser } from "@/features/auth/auth.schema";

const USER: AuthUser = {
  id: "u1",
  email: "a@example.test",
  status: "ACTIVE",
  role: "manager",
  permissions: [],
  profile: { first_name: "A", last_name: null, photo: null },
};
const tokens = (accessToken: string) => ({ accessToken, refreshToken: "r", accessTokenExpiresIn: 60, refreshTokenExpiresIn: 600 });
const LOGIN = { user: USER, ...tokens("LOGIN-TOKEN") };
const CREDENTIALS = { email: "a@example.test", password: "x" } as never;

// Every test settles all of its cookie requests, so the shared queue is empty again when the next one starts.
const hooks = { useActionAuth, useFormAuth };
afterEach(() => {
  vi.restoreAllMocks();
  navigateMock.mockClear();
});

function setup() {
  const store = createStore();
  store.set(accessTokenAtom, "OWN-TOKEN");
  store.set(currentUserAtom, USER);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>
      <JotaiProvider store={store}>{children}</JotaiProvider>
    </QueryClientProvider>
  );
  return { store, wrapper };
}

function held<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

describe("cookie-changing auth requests from the real hooks", () => {
  it("login waits for a running refresh and the cookie requests keep the order of the tab", async () => {
    const { wrapper } = setup();
    const refreshHeld = held<ReturnType<typeof tokens>>();
    const order: string[] = [];
    vi.spyOn(authService, "refresh").mockImplementation(() => { order.push("refresh"); return refreshHeld.promise; });
    vi.spyOn(authService, "login").mockImplementation(async () => { order.push("login"); return LOGIN as never; });
    vi.spyOn(authService, "logout").mockImplementation(async () => { order.push("logout"); return undefined as never; });

    const action = renderHook(() => hooks.useActionAuth(), { wrapper });
    const form = renderHook(() => hooks.useFormAuth(), { wrapper });
    act(() => { action.result.current.refresh.mutate(); });
    await waitFor(() => expect(order).toEqual(["refresh"]));
    act(() => { form.result.current.login.mutate(CREDENTIALS); });
    act(() => { action.result.current.logout.mutate(); });
    // Login and logout are queued behind the running refresh.
    expect(order).toEqual(["refresh"]);

    refreshHeld.resolve(tokens("REFRESHED"));
    await waitFor(() => expect(order).toEqual(["refresh", "login", "logout"]));
  });

  it("a new login moves the session generation and installs the new session", async () => {
    const { store, wrapper } = setup();
    vi.spyOn(authService, "login").mockResolvedValue(LOGIN as never);
    const before = store.get(actAsGenerationAtom);
    const form = renderHook(() => hooks.useFormAuth(), { wrapper });
    await act(async () => { await form.result.current.login.mutateAsync(CREDENTIALS); });
    expect(store.get(actAsGenerationAtom)).toBe(before + 1);
    expect(store.get(accessTokenAtom)).toBe("LOGIN-TOKEN");
  });

  it("the login session is installed inside its queue slot: a queued logout bound to the previous session finds the new one and is skipped", async () => {
    const { store, wrapper } = setup();
    const loginHeld = held<typeof LOGIN>();
    const login = vi.spyOn(authService, "login").mockImplementation(() => loginHeld.promise as never);
    const logout = vi.spyOn(authService, "logout").mockResolvedValue({ ok: true });
    const form = renderHook(() => hooks.useFormAuth(), { wrapper });

    // The tab is signed out; an automatic logout is bound to that signed-out session and queued behind the login.
    store.set(clearSessionAtom);
    act(() => { form.result.current.login.mutate(CREDENTIALS); });
    await waitFor(() => expect(login).toHaveBeenCalledTimes(1));
    const signedOut = currentRefreshSession(store);
    const automatic = enqueueCookieRequest(() => authService.logout(), signedOut).catch((error: unknown) => error);

    loginHeld.resolve(LOGIN);
    // The slot of the login is released only after its session is in the store, so the logout sees a replaced session.
    expect(await automatic).toBeInstanceOf(Error);
    expect(logout).not.toHaveBeenCalled();
    expect(store.get(accessTokenAtom)).toBe("LOGIN-TOKEN");
    expect(store.get(currentUserAtom)?.id).toBe("u1");
  });

  it("a refresh action whose session was replaced applies nothing, starts no refresh for the new session and does not clear or redirect it", async () => {
    const { store, wrapper } = setup();
    const refresh = vi.spyOn(authService, "refresh").mockImplementation(() => new Promise(() => undefined));
    const resolvers: Array<(value: ReturnType<typeof tokens>) => void> = [];
    refresh.mockImplementation(() => new Promise((done) => { resolvers.push(done); }));
    const action = renderHook(() => hooks.useActionAuth(), { wrapper });
    act(() => { action.result.current.refresh.mutate(); });
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    store.set(clearSessionAtom);
    store.set(accessTokenAtom, "NEW-ACCOUNT");
    store.set(currentUserAtom, { ...USER, id: "u2" });
    resolvers[0]?.(tokens("OLD-ACCOUNT-REFRESHED"));
    await waitFor(() => expect(action.result.current.refresh.isError).toBe(true));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(store.get(accessTokenAtom)).toBe("NEW-ACCOUNT");
    expect(store.get(currentUserAtom)?.id).toBe("u2");
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it("a rejection that arrives after the session was replaced is stale: it neither clears nor redirects the new session", async () => {
    const { store, wrapper } = setup();
    const calls: Array<{ reject: (error: unknown) => void }> = [];
    const refresh = vi.spyOn(authService, "refresh").mockImplementation(() => new Promise((_resolve, reject) => { calls.push({ reject }); }));
    const action = renderHook(() => hooks.useActionAuth(), { wrapper });
    act(() => { action.result.current.refresh.mutate(); });
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    store.set(clearSessionAtom);
    store.set(accessTokenAtom, "NEW-ACCOUNT");
    store.set(currentUserAtom, { ...USER, id: "u2" });
    calls[0]?.reject(new ApiClientError(401, "401 for the old account"));
    await waitFor(() => expect(action.result.current.refresh.isError).toBe(true));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(store.get(accessTokenAtom)).toBe("NEW-ACCOUNT");
    expect(store.get(currentUserAtom)?.id).toBe("u2");
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it("a rate limit (429) keeps the session and does not redirect; a real failure of the caller's own session clears it", async () => {
    const { store, wrapper } = setup();
    const refresh = vi.spyOn(authService, "refresh").mockRejectedValueOnce(new ApiClientError(429, "Too many requests"));
    const action = renderHook(() => hooks.useActionAuth(), { wrapper });
    await act(async () => { await action.result.current.refresh.mutateAsync().catch(() => undefined); });
    expect(store.get(accessTokenAtom)).toBe("OWN-TOKEN");
    expect(navigateMock).not.toHaveBeenCalled();

    refresh.mockRejectedValueOnce(new ApiClientError(401, "invalid refresh cookie"));
    await act(async () => { await action.result.current.refresh.mutateAsync().catch(() => undefined); });
    expect(store.get(accessTokenAtom)).toBeNull();
    expect(navigateMock).toHaveBeenCalledWith({ to: "/login" });
  });

  it("a refresh action of the live session still applies its tokens", async () => {
    const { store, wrapper } = setup();
    vi.spyOn(authService, "refresh").mockResolvedValue(tokens("OWN-REFRESHED"));
    const action = renderHook(() => hooks.useActionAuth(), { wrapper });
    await act(async () => { await action.result.current.refresh.mutateAsync(); });
    expect(store.get(accessTokenAtom)).toBe("OWN-REFRESHED");
  });

  it("logout during act-as and a login made meanwhile, each held by hand: the order is logout, then login, and the login's user and token survive", async () => {
    const { store, wrapper } = setup();
    store.set(beginActAsAtom, {
      user: { ...USER, id: "target" },
      token: "ACT-TOKEN",
      session: { target: { id: "target", email: "t@example.test", name: "T" }, started_at: new Date(), expires_at: new Date() },
    });
    const order: string[] = [];
    const endHeld = held<{ ended: boolean }>();
    const logoutHeld = held<{ ok: boolean }>();
    const loginHeld = held<typeof LOGIN>();
    vi.mocked(actAsService.endSession).mockImplementation((token) => { order.push(`endSession ${token}`); return endHeld.promise as never; });
    vi.spyOn(authService, "logout").mockImplementation(() => { order.push("logout start"); return logoutHeld.promise.finally(() => order.push("logout end")) as never; });
    vi.spyOn(authService, "login").mockImplementation(() => { order.push("login start"); return loginHeld.promise.finally(() => order.push("login end")) as never; });

    const action = renderHook(() => hooks.useActionAuth(), { wrapper });
    const form = renderHook(() => hooks.useFormAuth(), { wrapper });
    act(() => { action.result.current.logout.mutate(); });
    await waitFor(() => expect(order).toEqual(["endSession ACT-TOKEN"]));
    // The login is made while the act-as end is still pending: it must wait for the whole logout.
    act(() => { form.result.current.login.mutate(CREDENTIALS); });
    expect(order).toEqual(["endSession ACT-TOKEN"]);

    endHeld.resolve({ ended: true });
    await waitFor(() => expect(order).toEqual(["endSession ACT-TOKEN", "logout start"]));
    // The logout is still running: the login has not started.
    expect(order).not.toContain("login start");

    logoutHeld.resolve({ ok: true });
    await waitFor(() => expect(order).toContain("login start"));
    expect(order.indexOf("logout end")).toBeLessThan(order.indexOf("login start"));
    // Between the two the tab is signed out and was sent to the login page, once.
    expect(store.get(currentUserAtom)).toBeNull();
    expect(navigateMock.mock.calls).toEqual([[{ to: "/login" }]]);

    loginHeld.resolve(LOGIN);
    await waitFor(() => expect(store.get(accessTokenAtom)).toBe("LOGIN-TOKEN"));
    expect(store.get(currentUserAtom)?.id).toBe("u1");
    expect(navigateMock.mock.calls).toEqual([[{ to: "/login" }]]);
  });
});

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

import { useActionAuth, useFormAuth } from "@/features/auth/use.auth";
import * as authService from "@/features/auth/auth.service";
import { accessTokenAtom, actAsGenerationAtom, clearSessionAtom, currentUserAtom } from "@/features/auth/auth.store";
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
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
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
    act(() => { form.result.current.login.mutate({ email: "a@example.test", password: "x" } as never); });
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
    await act(async () => { await form.result.current.login.mutateAsync({ email: "a@example.test", password: "x" } as never); });
    expect(store.get(actAsGenerationAtom)).toBe(before + 1);
    expect(store.get(accessTokenAtom)).toBe("LOGIN-TOKEN");
  });

  it("a refresh action whose session ended applies nothing and does not clear or redirect the live session", async () => {
    const { store, wrapper } = setup();
    const resolvers: Array<(value: ReturnType<typeof tokens>) => void> = [];
    const refresh = vi.spyOn(authService, "refresh").mockImplementation(() => new Promise((done) => { resolvers.push(done); }));
    const action = renderHook(() => hooks.useActionAuth(), { wrapper });
    act(() => { action.result.current.refresh.mutate(); });
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    // The user signs out and a new account signs in while the refresh runs.
    store.set(clearSessionAtom);
    store.set(accessTokenAtom, "NEW-ACCOUNT");
    store.set(currentUserAtom, { ...USER, id: "u2" });
    resolvers[0]?.(tokens("OLD-ACCOUNT-REFRESHED"));
    // It starts over once for the live session; that answer is the one applied.
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
    expect(store.get(accessTokenAtom)).toBe("NEW-ACCOUNT");
    resolvers[1]?.(tokens("NEW-ACCOUNT-REFRESHED"));
    await waitFor(() => expect(store.get(accessTokenAtom)).toBe("NEW-ACCOUNT-REFRESHED"));
    expect(store.get(currentUserAtom)?.id).toBe("u2");
    expect(navigateMock).not.toHaveBeenCalled();
  });
});

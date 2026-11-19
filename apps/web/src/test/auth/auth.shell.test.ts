// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { createStore } from "jotai";
import { ApiClientError } from "@/lib/api";
import { bootstrapShell } from "@/features/auth/auth.shell";
import { enqueueCookieRequest } from "@/features/auth/auth.refresh-lock";
import * as authService from "@/features/auth/auth.service";
import { accessTokenAtom, clearSessionAtom, currentUserAtom, setSessionAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";

const user = (id: string): AuthUser => ({
  id,
  email: `${id}@example.test`,
  status: "ACTIVE",
  role: "staff",
  permissions: [],
  profile: { first_name: id, last_name: null, photo: null },
});
const tokens = (accessToken: string) => ({ accessToken, refreshToken: "r", accessTokenExpiresIn: 60, refreshTokenExpiresIn: 600 });
const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

function signedIn(id = "a") {
  const store = createStore();
  store.set(accessTokenAtom, `TOKEN-OF-${id}`);
  store.set(currentUserAtom, user(id));
  return store;
}

/** A /me answer the test releases by hand. */
function heldMe() {
  let resolve: (value: { account: AuthUser }) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<{ account: AuthUser }>((done, fail) => { resolve = done; reject = fail; });
  const me = vi.spyOn(authService, "me").mockImplementation(() => promise as never);
  return { me, resolve, reject };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the protected shell bootstrap (/me)", () => {
  it("hydrates the store from /me for the live session", async () => {
    const store = signedIn("a");
    vi.spyOn(authService, "me").mockResolvedValue({ account: user("a-from-me") } as never);
    expect(await bootstrapShell(store as never, newClient())).toBe("ready");
    expect(store.get(currentUserAtom)?.id).toBe("a-from-me");
  });

  it("a /me success that arrives after a new login does not overwrite the newer session", async () => {
    const store = signedIn("a");
    const held = heldMe();
    const result = bootstrapShell(store as never, newClient());
    await vi.waitFor(() => expect(held.me).toHaveBeenCalledTimes(1));
    store.set(clearSessionAtom);
    store.set(setSessionAtom, { user: user("b"), tokens: tokens("TOKEN-OF-b") });
    held.resolve({ account: user("a") });
    // The live session B decides for itself: the shell goes on, and B is untouched.
    expect(await result).toBe("ready");
    expect(store.get(currentUserAtom)?.id).toBe("b");
    expect(store.get(accessTokenAtom)).toBe("TOKEN-OF-b");
  });

  it("a /me failure that arrives after a new login neither clears the newer session nor logs out", async () => {
    const store = signedIn("a");
    const held = heldMe();
    const logout = vi.spyOn(authService, "logout").mockResolvedValue({ ok: true });
    const result = bootstrapShell(store as never, newClient());
    await vi.waitFor(() => expect(held.me).toHaveBeenCalledTimes(1));
    store.set(clearSessionAtom);
    store.set(setSessionAtom, { user: user("b"), tokens: tokens("TOKEN-OF-b") });
    held.reject(new ApiClientError(401, "Invalid credentials"));
    expect(await result).toBe("ready");
    expect(store.get(currentUserAtom)?.id).toBe("b");
    expect(logout).not.toHaveBeenCalled();
  });

  it("a stale answer when no session is left sends the user to the login page", async () => {
    const store = signedIn("a");
    const held = heldMe();
    const result = bootstrapShell(store as never, newClient());
    await vi.waitFor(() => expect(held.me).toHaveBeenCalledTimes(1));
    store.set(clearSessionAtom);
    held.resolve({ account: user("a") });
    expect(await result).toBe("login");
    expect(store.get(currentUserAtom)).toBeNull();
  });

  it("an inactive account of the live session clears it and logs out once, through the cookie queue", async () => {
    const store = signedIn("a");
    vi.spyOn(authService, "me").mockRejectedValue(new ApiClientError(401, "Invalid credentials"));
    const logout = vi.spyOn(authService, "logout").mockResolvedValue({ ok: true });
    expect(await bootstrapShell(store as never, newClient())).toBe("inactive");
    expect(store.get(currentUserAtom)).toBeNull();
    await vi.waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
  });

  it("the automatic logout waits for the queue and is skipped when a login replaced the signed-out session first", async () => {
    const store = signedIn("a");
    vi.spyOn(authService, "me").mockRejectedValue(new ApiClientError(403, "Account is not active"));
    const logout = vi.spyOn(authService, "logout").mockResolvedValue({ ok: true });
    // A cookie request that is already running holds the queue.
    let release: () => void = () => undefined;
    const running = enqueueCookieRequest(() => new Promise<void>((done) => { release = done; }));

    expect(await bootstrapShell(store as never, newClient())).toBe("inactive");
    expect(logout).not.toHaveBeenCalled();
    // The user signs in again before the logout's turn.
    store.set(setSessionAtom, { user: user("b"), tokens: tokens("TOKEN-OF-b") });
    release();
    await running;
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(logout).not.toHaveBeenCalled();
    expect(store.get(currentUserAtom)?.id).toBe("b");
  });
});

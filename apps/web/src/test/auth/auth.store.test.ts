import { createStore } from "jotai";
import { beforeEach, describe, expect, it } from "vitest";
import {
  accessTokenAtom,
  clearSessionAtom,
  currentUserAtom,
  isAuthenticatedAtom,
  setSessionAtom,
  setTokensAtom,
} from "@/features/auth/auth.store";
import type { AuthTokens, AuthUser } from "@/features/auth/auth.schema";

const user: AuthUser = {
  id: "u1",
  email: "a@b.com",
  status: "ACTIVE",
  role: "STAFF",
  permissions: [],
  profile: { first_name: "Mika", last_name: null, photo: null },
};

const tokens: AuthTokens = {
  accessToken: "access-1",
  refreshToken: "refresh-1",
  accessTokenExpiresIn: 60,
  refreshTokenExpiresIn: 600,
};

// Fresh isolated store per test — atoms are module-defined but state lives in the store.
let store: ReturnType<typeof createStore>;
beforeEach(() => {
  store = createStore();
});

describe("auth.store", () => {
  it("starts unauthenticated with no token or user", () => {
    expect(store.get(accessTokenAtom)).toBeNull();
    expect(store.get(currentUserAtom)).toBeNull();
    expect(store.get(isAuthenticatedAtom)).toBe(false);
  });

  it("setSessionAtom sets user, token, and flips isAuthenticated", () => {
    store.set(setSessionAtom, { user, tokens });

    expect(store.get(accessTokenAtom)).toBe("access-1");
    expect(store.get(currentUserAtom)).toEqual(user);
    expect(store.get(isAuthenticatedAtom)).toBe(true);
  });

  it("setTokensAtom rotates the access token but keeps the user", () => {
    store.set(setSessionAtom, { user, tokens });
    store.set(setTokensAtom, { ...tokens, accessToken: "access-2" });

    expect(store.get(accessTokenAtom)).toBe("access-2");
    expect(store.get(currentUserAtom)).toEqual(user);
  });

  it("clearSessionAtom wipes user and token", () => {
    store.set(setSessionAtom, { user, tokens });
    store.set(clearSessionAtom);

    expect(store.get(accessTokenAtom)).toBeNull();
    expect(store.get(currentUserAtom)).toBeNull();
    expect(store.get(isAuthenticatedAtom)).toBe(false);
  });
});

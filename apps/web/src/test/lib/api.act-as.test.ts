// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACT_AS_BLOCKED_MESSAGE, ApiClientError, apiFetch, apiFetchBlob } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { jotaiStore } from "@/lib/store";
import { registerAuthBridge } from "@/features/auth/auth.bridge";
import * as authService from "@/features/auth/auth.service";
import {
  accessTokenAtom,
  actAsSessionAtom,
  actAsTokenAtom,
  beginActAsAtom,
  clearSessionAtom,
  endActAsAtom,
  currentUserAtom,
} from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";

const OWN_USER: AuthUser = {
  id: "own",
  email: "budi@example.test",
  status: "ACTIVE",
  role: "manager",
  permissions: [],
  profile: { first_name: "Budi", last_name: null, photo: null },
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function authHeader(fetchMock: ReturnType<typeof vi.spyOn>, call: number): string | undefined {
  const init = fetchMock.mock.calls[call]?.[1] as RequestInit | undefined;
  return (init?.headers as Record<string, string> | undefined)?.Authorization;
}

function startActAs(token = "ACT-TOKEN"): void {
  jotaiStore.set(beginActAsAtom, {
    user: { ...OWN_USER, id: "t1", email: "sari@example.test", role: "staff" },
    token,
    session: {
      target: { id: "t1", email: "sari@example.test", name: "Sari" },
      started_at: new Date("2026-11-17T09:00:00.000Z"),
      expires_at: new Date("2026-11-17T10:00:00.000Z"),
    },
  });
}

beforeEach(() => {
  registerAuthBridge();
  jotaiStore.set(accessTokenAtom, "OWN-TOKEN");
  jotaiStore.set(currentUserAtom, OWN_USER);
});

afterEach(() => {
  jotaiStore.set(clearSessionAtom);
  vi.restoreAllMocks();
});

describe("apiFetch with an act-as token (DESIGN r1 F1)", () => {
  it("sends the act-as token instead of the own token", async () => {
    startActAs();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(200, { status: "success", data: {} }));

    await apiFetch("/ping");

    expect(authHeader(fetchMock, 0)).toBe("Bearer ACT-TOKEN");
  });

  it("never refreshes and never retries a 401; it ends the act-as session and throws the original error", async () => {
    startActAs();
    const refresh = vi.spyOn(authService, "refresh");
    const fetchMock = respondByToken();

    const error = await apiFetch("/ping").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiClientError);
    expect((error as ApiClientError).status).toBe(401);
    expect((error as ApiClientError).message).toBe("Act-as ended");
    expect(refresh).not.toHaveBeenCalled();
    expect(sentWithActAsToken(fetchMock)).toBe(1);
    expect(jotaiStore.get(actAsTokenAtom)).toBeNull();
    expect(jotaiStore.get(actAsSessionAtom)).toBeNull();
    expect(jotaiStore.get(currentUserAtom)).toEqual(OWN_USER);
    expect(jotaiStore.get(accessTokenAtom)).toBe("OWN-TOKEN");
  });

  it("does not repeat a write under the own identity after a 401", async () => {
    startActAs();
    const fetchMock = respondByToken();

    await expect(apiFetch("/orders", { method: "POST", json: { qty: 1 } })).rejects.toBeInstanceOf(ApiClientError);

    // The write goes out once, with the act-as token; the only other call is the DELETE of the session.
    expect(sentWithActAsToken(fetchMock)).toBe(1);
    expect(fetchMock.mock.calls.filter(([, init]: [unknown, RequestInit | undefined]) => (init as RequestInit).method === "POST")).toHaveLength(1);
  });

  it("applies the same rule to apiFetchBlob", async () => {
    startActAs();
    const refresh = vi.spyOn(authService, "refresh");
    const fetchMock = respondByToken();

    await expect(apiFetchBlob("/export")).rejects.toBeInstanceOf(ApiClientError);

    expect(refresh).not.toHaveBeenCalled();
    expect(sentWithActAsToken(fetchMock)).toBe(1);
    expect(jotaiStore.get(actAsTokenAtom)).toBeNull();
  });

  it("keeps a non-401 error from ending the session", async () => {
    startActAs();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(403, { code: "ACT_AS_BLOCKED", message: "blocked" }));

    await expect(apiFetch("/me", { method: "PATCH", json: {} })).rejects.toBeInstanceOf(ApiClientError);

    expect(jotaiStore.get(actAsTokenAtom)).toBe("ACT-TOKEN");
  });
});

describe("apiFetch with the own token (no regression)", () => {
  it("still refreshes once and retries once on a 401", async () => {
    vi.spyOn(authService, "refresh").mockResolvedValue({
      accessToken: "OWN-TOKEN-2",
      refreshToken: "r",
      accessTokenExpiresIn: 60,
      refreshTokenExpiresIn: 600,
    });
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(401, { message: "expired" }))
      .mockResolvedValueOnce(jsonResponse(200, { status: "success", data: { ok: 1 } }));

    const data = await apiFetch<{ ok: number }>("/ping");

    expect(data).toEqual({ ok: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(authHeader(fetchMock, 0)).toBe("Bearer OWN-TOKEN");
    expect(authHeader(fetchMock, 1)).toBe("Bearer OWN-TOKEN-2");
  });
});

describe("apiFetch with the opt-in identity guard", () => {
  it("keeps the standard refresh and retry while the identity is current", async () => {
    const refresh = vi.spyOn(authService, "refresh").mockResolvedValue({
      accessToken: "OWN-TOKEN-2",
      refreshToken: "r",
      accessTokenExpiresIn: 60,
      refreshTokenExpiresIn: 600,
    });
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(401, { message: "expired" }))
      .mockResolvedValueOnce(jsonResponse(200, { status: "success", data: { ok: 1 } }));
    await expect(apiFetch("/ping", { isCurrent: () => true })).resolves.toEqual({ ok: 1 });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((fetchMock.mock.calls[0]?.[1] as Record<string, unknown>).isCurrent).toBeUndefined();
  });

  it("does not refresh, replay or end the session on a 401 after the identity changed", async () => {
    const refresh = vi.spyOn(authService, "refresh");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonResponse(401, { message: "expired" }));
    await expect(apiFetch("/ping", { isCurrent: () => false })).rejects.toMatchObject({ status: 401 });
    expect(refresh).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(jotaiStore.get(accessTokenAtom)).toBe("OWN-TOKEN");
  });

  it("does not replay with the new token when the identity changes during the refresh", async () => {
    let current = true;
    vi.spyOn(authService, "refresh").mockImplementation(async () => {
      current = false;
      return { accessToken: "NEW", refreshToken: "r", accessTokenExpiresIn: 60, refreshTokenExpiresIn: 600 };
    });
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonResponse(401, { message: "expired" }));
    await expect(apiFetch("/ping", { isCurrent: () => current })).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not end an act-as session for a 401 of a request that belongs to another identity", async () => {
    startActAs();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonResponse(401, { message: "expired" }));
    await expect(apiFetch("/ping", { isCurrent: () => false })).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(jotaiStore.get(actAsTokenAtom)).toBe("ACT-TOKEN");
  });
});

describe("the auth bridge applies refreshed tokens only to the session that asked", () => {
  const TOKENS = { accessToken: "REFRESHED", refreshToken: "r", accessTokenExpiresIn: 60, refreshTokenExpiresIn: 600 };

  function pendingRefresh() {
    let resolve: (value: typeof TOKENS) => void = () => undefined;
    vi.spyOn(authService, "refresh").mockImplementation(() => new Promise((done) => { resolve = done; }));
    return { finish: () => resolve(TOKENS) };
  }

  it("applies the tokens when the session is unchanged (standard refresh)", async () => {
    const refresh = pendingRefresh();
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(401, { message: "expired" }))
      .mockResolvedValueOnce(jsonResponse(200, { status: "success", data: { ok: 1 } }));
    const request = apiFetch<{ ok: number }>("/ping");
    await vi.waitFor(() => expect(authService.refresh).toHaveBeenCalledTimes(1));
    refresh.finish();
    await expect(request).resolves.toEqual({ ok: 1 });
    expect(jotaiStore.get(accessTokenAtom)).toBe("REFRESHED");
  });

  it("drops the tokens when the session was cleared while the refresh ran", async () => {
    const refresh = pendingRefresh();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(401, { message: "expired" }));
    const request = apiFetch("/ping").catch((error: unknown) => error);
    await vi.waitFor(() => expect(authService.refresh).toHaveBeenCalledTimes(1));
    jotaiStore.set(clearSessionAtom);
    refresh.finish();
    await request;
    expect(jotaiStore.get(accessTokenAtom)).toBeNull();
  });

  it("a later request of a new session gets its own refresh and never applies the previous session's tokens", async () => {
    const resolvers: Array<(tokens: typeof TOKENS) => void> = [];
    const refresh = vi.spyOn(authService, "refresh").mockImplementation(() => new Promise((done) => { resolvers.push(done); }));
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(401, { message: "expired" }));

    // Session A asks for a refresh and then the user signs out and a second session signs in.
    const first = apiFetch("/a").catch((error: unknown) => error);
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    jotaiStore.set(clearSessionAtom);
    jotaiStore.set(accessTokenAtom, "SESSION-B");
    jotaiStore.set(currentUserAtom, OWN_USER);
    const second = apiFetch("/b").catch((error: unknown) => error);
    // The second session does not join the first refresh.
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));

    resolvers[0]?.({ ...TOKENS, accessToken: "PREVIOUS-SESSION" });
    await first;
    expect(jotaiStore.get(accessTokenAtom)).not.toBe("PREVIOUS-SESSION");

    resolvers[1]?.({ ...TOKENS, accessToken: "SESSION-B-REFRESHED" });
    await second;
    expect(jotaiStore.get(accessTokenAtom)).not.toBe("PREVIOUS-SESSION");
  });

  it("drops the tokens when an act-as session started while the refresh ran", async () => {
    const refresh = pendingRefresh();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(401, { message: "expired" }));
    const request = apiFetch("/ping").catch((error: unknown) => error);
    await vi.waitFor(() => expect(authService.refresh).toHaveBeenCalledTimes(1));
    startActAs();
    refresh.finish();
    await request;
    // The refreshed token of the own session is never applied to the act-as session's store. (The unguarded request
    // then fails its replay as before and ends the session through the existing `onAuthFail` flow.)
    expect(jotaiStore.get(accessTokenAtom)).not.toBe("REFRESHED");
  });

});

describe("apiFetch with a 403 ACT_AS_BLOCKED (BR7, BR8)", () => {
  const blocked = () => jsonResponse(403, { success: false, code: "ACT_AS_BLOCKED", message: "Action blocked during act-as" });

  it("shows the Indonesian toast, keeps the session, and throws the 403", async () => {
    startActAs();
    jotaiStore.set(errorAtom, { message: "" });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(blocked());

    const error = await apiFetch("/purchase/po/x/approve", { method: "POST" }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiClientError);
    expect((error as ApiClientError).status).toBe(403);
    expect((error as ApiClientError).message).toBe(ACT_AS_BLOCKED_MESSAGE);
    expect(ACT_AS_BLOCKED_MESSAGE).toBe("Aksi ini tidak tersedia saat act-as");
    expect(jotaiStore.get(errorAtom).message).toBe(ACT_AS_BLOCKED_MESSAGE);
    expect(jotaiStore.get(actAsTokenAtom)).toBe("ACT-TOKEN");
  });

  it("applies the same rule to apiFetchBlob", async () => {
    startActAs();
    jotaiStore.set(errorAtom, { message: "" });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(blocked());

    await expect(apiFetchBlob("/export")).rejects.toMatchObject({ message: ACT_AS_BLOCKED_MESSAGE });

    expect(jotaiStore.get(errorAtom).message).toBe(ACT_AS_BLOCKED_MESSAGE);
  });

  it("leaves another 403 untouched", async () => {
    startActAs();
    jotaiStore.set(errorAtom, { message: "" });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(403, { success: false, code: "FORBIDDEN", message: "Permission required: po:read" }));

    await expect(apiFetch("/po")).rejects.toMatchObject({ message: "Permission required: po:read" });

    expect(jotaiStore.get(errorAtom).message).toBe("");
  });
});

describe("a late 401 of an ended act-as session (F2)", () => {
  it("does not end a newer session: start A, end A, start B, late 401 of A, B stays", async () => {
    startActAs("ACT-TOKEN-A");
    let resolveA: (res: Response) => void = () => {};
    vi.spyOn(globalThis, "fetch").mockImplementationOnce(() => new Promise<Response>((resolve) => { resolveA = resolve; }));

    const pending = apiFetch("/slow").catch((e: unknown) => e);
    jotaiStore.set(endActAsAtom);
    startActAs("ACT-TOKEN-B");
    resolveA(jsonResponse(401, { message: "Act-as ended" }));

    expect(await pending).toBeInstanceOf(ApiClientError);
    expect(jotaiStore.get(actAsTokenAtom)).toBe("ACT-TOKEN-B");
    expect(jotaiStore.get(actAsSessionAtom)).not.toBeNull();
  });
});

// Requests (not the end call) that went out with the act-as token.
function sentWithActAsToken(fetchMock: ReturnType<typeof vi.spyOn>): number {
  return fetchMock.mock.calls.filter(
    ([, init]: [unknown, RequestInit | undefined]) =>
      (init as RequestInit).method !== "DELETE" && ((init as RequestInit).headers as Record<string, string>).Authorization === "Bearer ACT-TOKEN",
  ).length;
}

// A request with the act-as token gets 401; the end call (DELETE) and any other token get 200.
function respondByToken(): ReturnType<typeof vi.spyOn> {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    const header = ((init as RequestInit).headers as Record<string, string>).Authorization;
    return header === "Bearer ACT-TOKEN" && (init as RequestInit).method !== "DELETE"
      ? jsonResponse(401, { success: false, code: "ACT_AS_ENDED", message: "Act-as ended" })
      : jsonResponse(200, { status: "success", data: { ended: false } });
  });
}

describe("a 401 of an act-as token ends the server session too (CODE branch r1 A)", () => {
  it("clears the act-as state, then sends exactly one DELETE /me/act-as/session with the act-as token of the ended session", async () => {
    startActAs();
    const refresh = vi.spyOn(authService, "refresh");
    const fetchMock = respondByToken();

    await expect(apiFetch("/ping")).rejects.toBeInstanceOf(ApiClientError);

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const [first, second] = fetchMock.mock.calls as [[string, RequestInit], [string, RequestInit]];
    expect(authHeader(fetchMock, 0)).toBe("Bearer ACT-TOKEN");
    expect(second[0]).toContain("/me/act-as/session");
    expect(second[1].method).toBe("DELETE");
    expect(authHeader(fetchMock, 1)).toBe("Bearer ACT-TOKEN");
    expect(first[0]).toContain("/ping");
    expect(jotaiStore.get(actAsTokenAtom)).toBeNull();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("ignores an error of the end call and never repeats it", async () => {
    startActAs();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      return (init as RequestInit).method === "DELETE" ? jsonResponse(500, { message: "boom" }) : jsonResponse(401, { message: "Act-as ended" });
    });

    await expect(apiFetch("/ping")).rejects.toMatchObject({ status: 401 });

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("sends no DELETE for a late 401 of an older token (F2)", async () => {
    startActAs("ACT-TOKEN-A");
    let resolveA: (res: Response) => void = () => {};
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementationOnce(() => new Promise<Response>((resolve) => { resolveA = resolve; }));

    const pending = apiFetch("/slow").catch((e: unknown) => e);
    jotaiStore.set(endActAsAtom);
    startActAs("ACT-TOKEN-B");
    resolveA(jsonResponse(401, { message: "Act-as ended" }));
    await pending;
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(jotaiStore.get(actAsTokenAtom)).toBe("ACT-TOKEN-B");
  });
});

describe("two tabs: the end call carries the token of the session it ends (CODE branch r2 F1)", () => {
  it("tab A holds session A, session B replaced it on the server, tab A gets a 401: DELETE goes out with token A, not the own token", async () => {
    startActAs("ACT-TOKEN-A");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) =>
      (init as RequestInit).method === "DELETE"
        ? jsonResponse(200, { status: "success", data: { ended: false } })
        : jsonResponse(401, { success: false, code: "ACT_AS_ENDED", message: "Act-as ended" }),
    );

    await expect(apiFetch("/ping")).rejects.toMatchObject({ status: 401 });

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(authHeader(fetchMock, 1)).toBe("Bearer ACT-TOKEN-A");
    expect(authHeader(fetchMock, 1)).not.toBe("Bearer OWN-TOKEN");
  });

  it("a call with an explicit Authorization header never refreshes and never retries on a 401", async () => {
    const refresh = vi.spyOn(authService, "refresh");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(401, { message: "Act-as ended" }));

    await expect(
      apiFetch("/me/act-as/session", { method: "DELETE", headers: { Authorization: "Bearer ACT-TOKEN-A" } }),
    ).rejects.toMatchObject({ status: 401 });

    expect(refresh).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(authHeader(fetchMock, 0)).toBe("Bearer ACT-TOKEN-A");
  });
});

describe("an explicit Authorization header in any form (CODE branch r3 F1)", () => {
  const forms: Array<[string, () => RequestInit["headers"]]> = [
    ["a plain object with a lowercase key", () => ({ authorization: "Bearer ACT-TOKEN-A" })],
    ["a Headers object", () => new Headers({ authorization: "Bearer ACT-TOKEN-A" })],
    ["an array of pairs", () => [["authorization", "Bearer ACT-TOKEN-A"]]],
    ["a plain object with the canonical key", () => ({ Authorization: "Bearer ACT-TOKEN-A" })],
  ];

  it.each(forms)("%s: sends the explicit token, and a 401 neither refreshes, retries, nor ends the act-as session", async (_name, headers) => {
    startActAs("ACT-TOKEN-B");
    const refresh = vi.spyOn(authService, "refresh");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(401, { message: "Act-as ended" }));

    await expect(apiFetch("/me/act-as/session", { method: "DELETE", headers: headers() })).rejects.toMatchObject({ status: 401 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
    // Exactly one Authorization value reaches fetch, and it is the explicit one (not the session's token B).
    const sent = (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
    const authKeys = Object.keys(sent).filter((key) => key.toLowerCase() === "authorization");
    expect(authKeys).toHaveLength(1);
    expect(sent[authKeys[0]]).toBe("Bearer ACT-TOKEN-A");
    expect(jotaiStore.get(actAsTokenAtom)).toBe("ACT-TOKEN-B");
  });
});

describe("the bridge ends the server session through the auth service (FA02)", () => {
  it("a 401 of the current act-as token calls endActAsSession with that token once", async () => {
    startActAs("ACT-TOKEN-A");
    const end = vi.spyOn(authService, "endActAsSession").mockResolvedValue({ ended: true });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(401, { message: "Act-as ended" }));

    await expect(apiFetch("/ping")).rejects.toMatchObject({ status: 401 });

    expect(end.mock.calls).toEqual([["ACT-TOKEN-A"]]);
  });

  it("ignores an error of the end call", async () => {
    startActAs("ACT-TOKEN-A");
    const end = vi.spyOn(authService, "endActAsSession").mockRejectedValue(new Error("offline"));
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(401, { message: "Act-as ended" }));

    await expect(apiFetch("/ping")).rejects.toMatchObject({ status: 401 });

    expect(end).toHaveBeenCalledTimes(1);
    expect(jotaiStore.get(actAsTokenAtom)).toBeNull();
  });

  it("a late 401 of an older token calls nothing", async () => {
    startActAs("ACT-TOKEN-A");
    const end = vi.spyOn(authService, "endActAsSession").mockResolvedValue({ ended: true });
    let resolveA: (res: Response) => void = () => {};
    vi.spyOn(globalThis, "fetch").mockImplementationOnce(() => new Promise<Response>((resolve) => { resolveA = resolve; }));

    const pending = apiFetch("/slow").catch((e: unknown) => e);
    jotaiStore.set(endActAsAtom);
    startActAs("ACT-TOKEN-B");
    resolveA(jsonResponse(401, { message: "Act-as ended" }));
    await pending;

    expect(end).not.toHaveBeenCalled();
    expect(jotaiStore.get(actAsTokenAtom)).toBe("ACT-TOKEN-B");
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiClientError,
  ApiOutcomeUnknownError,
  StaleSessionError,
  apiFetch,
  setAuthBridge,
  type AuthBridge,
} from "@/lib/api";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeBridge(overrides: Partial<AuthBridge> = {}): AuthBridge {
  return {
    getToken: () => null,
    refresh: async () => {},
    onAuthFail: () => {},
    onAccountInactive: () => {},
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  setAuthBridge(makeBridge());
});

describe("apiFetch mutation outcome option", () => {
  it("wraps a rejected fetch with its network cause when opted in", async () => {
    const cause = new TypeError("Failed to fetch");
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(cause);

    const error = await apiFetch("/shipments", { method: "POST", throwOnUnknownOutcome: true }).catch((value: unknown) => value);

    expect(error).toBeInstanceOf(ApiOutcomeUnknownError);
    expect(error).toMatchObject({ reason: "network", cause });
  });

  it("wraps an unreadable successful body when opted in", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response("<html>saved</html>", { status: 201 }));

    const error = await apiFetch("/shipments", { method: "POST", throwOnUnknownOutcome: true }).catch((value: unknown) => value);

    expect(error).toBeInstanceOf(ApiOutcomeUnknownError);
    expect(error).toMatchObject({ reason: "unreadable", cause: expect.any(SyntaxError) });
  });

  it("wraps an identity check that fails after the send", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonResponse(201, { status: "success", data: { id: 1 } }));

    const error = await apiFetch("/shipments", {
      method: "POST",
      throwOnUnknownOutcome: true,
      isCurrent: () => false,
    }).catch((value: unknown) => value);

    expect(error).toBeInstanceOf(ApiOutcomeUnknownError);
    expect(error).toMatchObject({ reason: "identity", cause: expect.any(ApiClientError) });
    expect((error as ApiOutcomeUnknownError).cause).toMatchObject({ status: 401 });
  });

  it("wraps a stale refresh session as an unknown identity outcome for opted-in writes", async () => {
    const onAuthFail = vi.fn();
    setAuthBridge(makeBridge({ getToken: () => "access-token", refresh: async () => { throw new StaleSessionError(); }, onAuthFail }));
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonResponse(401, { success: false, code: "UNAUTHORIZED", message: "Sesi berubah" }));

    const error = await apiFetch("/shipments", { method: "POST", throwOnUnknownOutcome: true }).catch((value: unknown) => value);

    expect(error).toBeInstanceOf(ApiOutcomeUnknownError);
    expect(error).toMatchObject({ reason: "identity", cause: { status: 401 } });
    expect(onAuthFail).not.toHaveBeenCalled();
  });

  // S1-R2-F3: the resend after a token refresh is a new send. The before-send check of the guard runs before it.
  it("does not resend after a refresh when the before-send check of the guard fails", async () => {
    const refresh = vi.fn(async () => undefined);
    setAuthBridge(makeBridge({ getToken: () => "access-token", refresh }));
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(401, { success: false, code: "UNAUTHORIZED", message: "Token kedaluwarsa" }));
    const isCurrent = Object.assign(() => true, { beforeSend: () => false });

    const error = await apiFetch("/recommendation/approve", { method: "POST", throwOnUnknownOutcome: true, isCurrent }).catch((value: unknown) => value);

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(error).toBeInstanceOf(ApiOutcomeUnknownError);
    expect(error).toMatchObject({ reason: "identity" });
  });

  // S1-R3-F3: a refused refresh keeps its old path, whatever the before-send check says.
  it("a refused refresh ends the session even when the before-send check of the guard would fail", async () => {
    const onAuthFail = vi.fn();
    const beforeSend = vi.fn(() => false);
    setAuthBridge(makeBridge({ getToken: () => "access-token", refresh: async () => { throw new ApiClientError(401, "Sesi berakhir"); }, onAuthFail }));
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(401, { success: false, code: "UNAUTHORIZED", message: "Token kedaluwarsa" }));
    const isCurrent = Object.assign(() => true, { beforeSend });

    const error = await apiFetch("/recommendation/approve", { method: "POST", throwOnUnknownOutcome: true, isCurrent }).catch((value: unknown) => value);

    expect(onAuthFail).toHaveBeenCalledTimes(1);
    expect(beforeSend).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(error).toMatchObject({ status: 401 });
  });

  // R4-F3: a guard without beforeSend is called exactly as often as before T22 (four times on this path).
  it("calls the guard of a caller without beforeSend once per check point on a refreshed resend", async () => {
    setAuthBridge(makeBridge({ getToken: () => "access-token" }));
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(401, { success: false, code: "UNAUTHORIZED", message: "Token kedaluwarsa" }))
      .mockResolvedValueOnce(jsonResponse(200, { status: "success", data: { id: 1 } }));
    const isCurrent = vi.fn(() => true);

    await expect(apiFetch("/tracking", { isCurrent })).resolves.toEqual({ id: 1 });

    // After the 401 answer, after the refresh, after the resend, and after the body read.
    expect(isCurrent).toHaveBeenCalledTimes(4);
  });

  it("resends after a refresh when the before-send check of the guard holds", async () => {
    setAuthBridge(makeBridge({ getToken: () => "access-token" }));
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(401, { success: false, code: "UNAUTHORIZED", message: "Token kedaluwarsa" }))
      .mockResolvedValueOnce(jsonResponse(201, { status: "success", data: { id: 1 } }));
    const isCurrent = Object.assign(() => true, { beforeSend: () => true });

    await expect(apiFetch("/recommendation/approve", { method: "POST", throwOnUnknownOutcome: true, isCurrent })).resolves.toEqual({ id: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("keeps rejected fetches and unreadable successful bodies unchanged without the option", async () => {
    const cause = new TypeError("Failed to fetch");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(cause);

    await expect(apiFetch("/legacy-write", { method: "POST" })).rejects.toBe(cause);

    fetchMock.mockResolvedValueOnce(new Response("<html>saved</html>", { status: 201 }));
    await expect(apiFetch("/legacy-write", { method: "POST" })).resolves.toBeNull();
  });

  it("keeps an opted-in 204 as a readable empty success", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(null, { status: 204 }));

    await expect(apiFetch("/shipments", { method: "POST", throwOnUnknownOutcome: true })).resolves.toBeNull();
  });
});

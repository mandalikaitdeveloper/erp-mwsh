/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, onlineManager, type QueryKey } from "@tanstack/react-query";
import { useCallback, useState, type ReactNode } from "react";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { useCommandOutcome, type CommandAttempt, type CommandOutcomeResult } from "@/hooks/use-command-outcome";

type Payload = { value: number };
type Result = { id: number };
type Identity = "account-a" | "account-b";
type Execute = (payload: Payload, key: string, isCurrent: () => boolean) => Promise<Result>;

function makeClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
}

function makeWrapper(client: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

function useOutcomeHarness(args: {
  execute: Execute;
  identity: { current: Identity };
  refreshQueryKeys?: readonly QueryKey[] | (() => readonly QueryKey[]);
  checkQueryKeys?: readonly QueryKey[];
  onRefreshResult?: (fresh: boolean) => void;
  onCommit?: () => void;
  /** Every attempt the owner receives, in order (null = cleared). */
  onAttempt?: (attempt: CommandAttempt<Payload, Identity> | null) => void;
}) {
  const [pendingAttempt, setPendingAttempt] = useState<CommandAttempt<Payload, Identity> | null>(null);
  const outcome = useCommandOutcome<Payload, Result, Identity>({
    execute: args.execute,
    readIdentity: () => args.identity.current,
    pendingAttempt,
    onPendingAttemptChange: (attempt) => { args.onAttempt?.(attempt); setPendingAttempt(attempt); },
    postReplayCodes: ["STALE_VERSION", "PO_NOT_EDITABLE", "REASON_REQUIRED"],
    refreshQueryKeys: args.refreshQueryKeys ?? [],
    checkQueryKeys: args.checkQueryKeys,
    onRefreshResult: args.onRefreshResult,
    onCommit: args.onCommit,
  });
  return { ...outcome, pendingAttempt };
}

function useStableIdentityHarness(args: { execute: Execute; identity: { current: Identity } }) {
  const [pendingAttempt, setPendingAttempt] = useState<CommandAttempt<Payload, Identity> | null>(null);
  const readIdentity = useCallback(() => args.identity.current, []);
  const outcome = useCommandOutcome<Payload, Result, Identity>({
    execute: args.execute,
    readIdentity,
    pendingAttempt,
    onPendingAttemptChange: setPendingAttempt,
  });
  return { ...outcome, pendingAttempt };
}

function useStateIdentityHarness(execute: Execute) {
  const [identity, setIdentity] = useState<Identity>("account-a");
  const [pendingAttempt, setPendingAttempt] = useState<CommandAttempt<Payload, Identity> | null>(null);
  const outcome = useCommandOutcome<Payload, Result, Identity>({
    execute,
    readIdentity: () => identity,
    pendingAttempt,
    onPendingAttemptChange: setPendingAttempt,
  });
  return { ...outcome, pendingAttempt, setIdentity };
}

afterEach(() => {
  onlineManager.setOnline(true);
});

describe("useCommandOutcome", () => {
  it("does not report an uncertain Periksa Data failure as a saved refresh failure", async () => {
    const client = makeClient();
    const refreshKey = ["target", "uncertain-check"] as const;
    let shouldFail = false;
    await client.query({ queryKey: refreshKey, queryFn: async () => { if (shouldFail) throw new Error("read failed"); return "old"; } });
    const identity = { current: "account-a" as Identity };
    const onRefreshResult = vi.fn();
    const execute = vi.fn<Execute>().mockRejectedValue(new ApiOutcomeUnknownError("network", new TypeError("offline")));
    const { result } = renderHook(
      () => useOutcomeHarness({ execute, identity, refreshQueryKeys: [refreshKey], onRefreshResult }),
      { wrapper: makeWrapper(client) },
    );

    await act(async () => { await result.current.submit({ value: 1 }).catch(() => undefined); });
    expect(result.current.status).toBe("uncertain");
    shouldFail = true;
    await act(async () => { expect(await result.current.checkData()).toBe(false); });
    expect(result.current.reloadError).toMatchObject({ message: "Data terbaru gagal dimuat. Coba lagi." });
    expect(onRefreshResult).not.toHaveBeenCalled();
    expect(result.current.status).toBe("uncertain");
  });

  it("a successful Periksa Data keeps the uncertain attempt and its key", async () => {
    const client = makeClient();
    const refreshKey = ["target", "uncertain-check-ok"] as const;
    await client.query({ queryKey: refreshKey, queryFn: async () => "old" });
    const identity = { current: "account-a" as Identity };
    const onRefreshResult = vi.fn();
    const execute = vi.fn<Execute>().mockRejectedValue(new ApiOutcomeUnknownError("network", new TypeError("offline")));
    const { result } = renderHook(
      () => useOutcomeHarness({ execute, identity, refreshQueryKeys: [refreshKey], onRefreshResult }),
      { wrapper: makeWrapper(client) },
    );
    await act(async () => { await result.current.submit({ value: 1 }).catch(() => undefined); });
    const attempt = result.current.pendingAttempt;

    await act(async () => { expect(await result.current.checkData()).toBe(true); });

    expect(result.current.status).toBe("uncertain");
    expect(result.current.pendingAttempt).toEqual(attempt);
    expect(result.current.canResend).toBe(true);
    expect(result.current.reloadError).toBeNull();
    expect(onRefreshResult).not.toHaveBeenCalled();
  });

  it("treats a target key missing from the cache as a failed refresh", async () => {
    const client = makeClient();
    const cachedKey = ["target", "cached"] as const;
    const missingKey = ["target", "missing"] as const;
    await client.query({ queryKey: cachedKey, queryFn: async () => "old" });
    const identity = { current: "account-a" as Identity };
    const execute = vi.fn<Execute>().mockResolvedValue({ id: 7 });
    const { result } = renderHook(
      () => useOutcomeHarness({ execute, identity, refreshQueryKeys: [cachedKey, missingKey] }),
      { wrapper: makeWrapper(client) },
    );

    await act(async () => { await result.current.submit({ value: 1 }); });
    await waitFor(() => expect(result.current.status).toBe("refresh-failed"));
    expect(result.current.pendingAttempt).toBeNull();
  });

  it("reacts to a changed identity when the reader and attempt setter are stable", async () => {
    const client = makeClient();
    const identity = { current: "account-a" as Identity };
    const execute = vi.fn<Execute>().mockRejectedValue(new ApiOutcomeUnknownError("network", new TypeError("offline")));
    const { result, rerender } = renderHook(() => useStableIdentityHarness({ execute, identity }), { wrapper: makeWrapper(client) });
    await act(async () => { await result.current.submit({ value: 1 }).catch(() => undefined); });

    identity.current = "account-b";
    rerender();
    await waitFor(() => expect(result.current.pendingAttempt).toBeNull());
    expect(result.current.error).toBeInstanceOf(ApiOutcomeUnknownError);
    expect(result.current.error).toMatchObject({ reason: "identity" });
    expect(result.current.canResend).toBe(false);
  });

  it("clears a command whose send result is rejected by a post-send identity check", async () => {
    const client = makeClient();
    const identity = { current: "account-a" as Identity };
    const execute = vi.fn<Execute>().mockRejectedValue(new ApiOutcomeUnknownError("identity", new Error("session changed")));
    const { result } = renderHook(() => useOutcomeHarness({ execute, identity }), { wrapper: makeWrapper(client) });
    await act(async () => { await result.current.submit({ value: 1 }).catch(() => undefined); });

    expect(result.current.status).toBe("uncertain");
    expect(result.current.pendingAttempt).toBeNull();
    expect(result.current.canResend).toBe(false);
    await act(async () => { expect(await result.current.submit({ value: 2 })).toMatchObject({ sent: false }); });
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("reads the live identity when an offline-paused resend resumes after a React state change", async () => {
    const client = makeClient();
    const execute = vi.fn<Execute>().mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")));
    const { result } = renderHook(() => useStateIdentityHarness(execute), { wrapper: makeWrapper(client) });
    await act(async () => { await result.current.submit({ value: 1 }).catch(() => undefined); });
    onlineManager.setOnline(false);
    let resend: Promise<unknown> | undefined;
    await act(async () => { resend = result.current.resend(); await Promise.resolve(); });
    act(() => result.current.setIdentity("account-b"));
    onlineManager.setOnline(true);
    await act(async () => { await resend?.catch(() => undefined); });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(result.current.pendingAttempt).toBeNull();
  });

  it("clears an attempt on discard and blocks discard while a send is in flight", async () => {
    const client = makeClient();
    const identity = { current: "account-a" as Identity };
    let rejectSend: (error: unknown) => void = () => undefined;
    const execute = vi.fn<Execute>()
      .mockImplementationOnce(() => new Promise<Result>((_resolve, reject) => { rejectSend = reject; }))
      .mockRejectedValueOnce(new ApiClientError(400, "Invalid", { code: "INVALID" }));
    const { result } = renderHook(() => useOutcomeHarness({ execute, identity }), { wrapper: makeWrapper(client) });
    let first: Promise<unknown> | undefined;
    await act(async () => {
      first = result.current.submit({ value: 1 });
      await Promise.resolve();
      result.current.discard();
    });
    expect(result.current.status).toBe("saving");
    await act(async () => { rejectSend(new ApiOutcomeUnknownError("network", new TypeError("offline"))); await first?.catch(() => undefined); });
    expect(result.current.pendingAttempt).not.toBeNull();
    act(() => result.current.discard());
    expect(result.current.pendingAttempt).toBeNull();
    expect(result.current.status).toBe("idle");

    await act(async () => { await result.current.submit({ value: 1 }).catch(() => undefined); });
    expect(execute).toHaveBeenCalledTimes(2);
    // The same payload after a discard is a new command: it gets a new key.
    expect(execute.mock.calls[1]?.[1]).not.toBe(execute.mock.calls[0]?.[1]);
    expect(result.current.status).toBe("failure");
    expect(result.current.pendingAttempt).toBeNull();
  });

  it("clears a refresh-failed status after a successful Periksa Data check", async () => {
    const client = makeClient();
    const refreshKey = ["target", "recover-refresh"] as const;
    let shouldFail = false;
    await client.query({ queryKey: refreshKey, queryFn: async () => { if (shouldFail) throw new Error("read failed"); return "fresh"; } });
    shouldFail = true;
    const identity = { current: "account-a" as Identity };
    const execute = vi.fn<Execute>().mockResolvedValue({ id: 7 });
    const onRefreshResult = vi.fn();
    const { result } = renderHook(
      () => useOutcomeHarness({ execute, identity, refreshQueryKeys: [refreshKey], onRefreshResult }),
      { wrapper: makeWrapper(client) },
    );

    await act(async () => { await result.current.submit({ value: 1 }); });
    await waitFor(() => expect(result.current.status).toBe("refresh-failed"));
    expect(onRefreshResult).toHaveBeenCalledWith(false);
    shouldFail = false;
    await act(async () => { expect(await result.current.checkData()).toBe(true); });
    expect(result.current.status).toBe("success");
    expect(result.current.reloadError).toBeNull();
    expect(onRefreshResult).toHaveBeenCalledTimes(1);
  });
  it("keeps the attempt uncertain when result mapping throws after the send", async () => {
    const client = makeClient();
    const identity = { current: "account-a" as Identity };
    const send = vi.fn<() => Promise<Result>>().mockResolvedValue({ id: 7 });
    const execute = vi.fn<Execute>().mockImplementation(async () => {
      await send();
      throw new TypeError("response mapping failed");
    });
    const { result } = renderHook(() => useOutcomeHarness({ execute, identity }), { wrapper: makeWrapper(client) });

    await act(async () => {
      await expect(result.current.submit({ value: 7 })).rejects.toThrow(TypeError);
    });
    await waitFor(() => expect(result.current.status).toBe("uncertain"));

    const attempt = result.current.pendingAttempt;
    expect(send).toHaveBeenCalledTimes(1);
    expect(attempt).toMatchObject({ payload: { value: 7 }, key: expect.any(String), identity: "account-a" });

    await act(async () => {
      await result.current.submit({ value: 8 });
    });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
    expect(result.current.pendingAttempt).toEqual(attempt);
  });

  it("resends the same payload and key, refuses changed input, and serializes fast resends", async () => {
    const client = makeClient();
    const identity = { current: "account-a" as Identity };
    let resolveReplay: (value: Result) => void = () => undefined;
    const execute = vi
      .fn<Execute>()
      .mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")))
      .mockImplementationOnce(() => new Promise<Result>((resolve) => { resolveReplay = resolve; }));
    const { result } = renderHook(() => useOutcomeHarness({ execute, identity }), { wrapper: makeWrapper(client) });

    await act(async () => {
      await result.current.submit({ value: 1 }).catch(() => undefined);
    });
    const attempt = result.current.pendingAttempt;
    expect(result.current.status).toBe("uncertain");
    expect(attempt).toMatchObject({ payload: { value: 1 }, identity: "account-a" });

    await act(async () => {
      await result.current.submit({ value: 2 });
    });
    expect(execute).toHaveBeenCalledTimes(1);

    let firstResend: Promise<CommandOutcomeResult<Result>> | undefined;
    let secondResend: Promise<CommandOutcomeResult<Result>> | undefined;
    await act(async () => {
      firstResend = result.current.resend();
      secondResend = result.current.resend();
      await Promise.resolve();
    });
    expect(execute).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveReplay({ id: 7 });
      await Promise.all([firstResend, secondResend]);
    });
    expect(execute.mock.calls.map(([payload, key]) => [payload, key])).toEqual([
      [{ value: 1 }, attempt?.key],
      [{ value: 1 }, attempt?.key],
    ]);
    expect(result.current.pendingAttempt).toBeNull();
    expect(result.current.status).toBe("success");
  });

  it.each([
    [401, "Unauthorized", { code: "UNAUTHORIZED", message: "Unauthorized" }],
    [403, "Akses ditolak", { code: "FORBIDDEN", message: "Akses ditolak" }],
    [404, "PO tidak ditemukan", { code: "NOT_FOUND", message: "PO tidak ditemukan" }],
    [409, "Kunci sudah digunakan", { code: "IDEMPOTENCY_CONFLICT", message: "Kunci sudah digunakan" }],
    [422, "Input tidak valid", { code: "VALIDATION_ERROR", message: "Input tidak valid", details: [] }],
    [429, "Terlalu banyak permintaan", { code: "TOO_MANY_REQUESTS", message: "Terlalu banyak permintaan" }],
    [500, "Server error", { code: "INTERNAL_SERVER_ERROR", message: "Server error" }],
  ])("keeps a resend response %i uncertain", async (status, message, body) => {
    const client = makeClient();
    const identity = { current: "account-a" as Identity };
    const execute = vi
      .fn<Execute>()
      .mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")))
      .mockRejectedValueOnce(new ApiClientError(status, message, body));
    const { result } = renderHook(() => useOutcomeHarness({ execute, identity }), { wrapper: makeWrapper(client) });

    await act(async () => {
      await result.current.submit({ value: 1 }).catch(() => undefined);
    });
    await act(async () => {
      await result.current.resend().catch(() => undefined);
    });

    expect(result.current.status).toBe("uncertain");
    expect(result.current.pendingAttempt).not.toBeNull();
    expect(result.current.canResend).toBe(![401, 403, 404].includes(status));
    await act(async () => {
      await result.current.submit({ value: 2 });
    });
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it("an identity change before the first send is a failure that sent nothing", async () => {
    const client = makeClient();
    const execute = vi.fn<Execute>().mockResolvedValue({ id: 1 });
    const { result } = renderHook(() => useStateIdentityHarness(execute), { wrapper: makeWrapper(client) });
    onlineManager.setOnline(false);
    let submitted: Promise<unknown> | undefined;
    await act(async () => {
      submitted = result.current.submit({ value: 1 }).catch(() => undefined);
      await Promise.resolve();
    });
    act(() => result.current.setIdentity("account-b"));
    onlineManager.setOnline(true);
    await act(async () => {
      await submitted;
    });

    expect(execute).not.toHaveBeenCalled();
    expect(result.current.status).toBe("failure");
    expect(result.current.pendingAttempt).toBeNull();
    expect(result.current.canResend).toBe(false);
  });

  it("H2: a submit reference captured before an uncertain result sends nothing afterwards", async () => {
    const client = makeClient();
    const identity = { current: "account-a" as Identity };
    const execute = vi.fn<Execute>().mockRejectedValue(new ApiOutcomeUnknownError("network", new TypeError("offline")));
    const { result } = renderHook(() => useOutcomeHarness({ execute, identity }), { wrapper: makeWrapper(client) });
    const staleSubmit = result.current.submit;

    await act(async () => { await staleSubmit({ value: 1 }).catch(() => undefined); });
    expect(execute).toHaveBeenCalledTimes(1);
    await act(async () => { expect(await staleSubmit({ value: 2 })).toEqual({ sent: false, reason: "blocked" }); });

    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("H2: a stale submit reference called in the same turn as the uncertain result is blocked", async () => {
    const client = makeClient();
    const identity = { current: "account-a" as Identity };
    let rejectSend: (error: unknown) => void = () => undefined;
    const execute = vi.fn<Execute>().mockImplementationOnce(() => new Promise<Result>((_resolve, reject) => { rejectSend = reject; }));
    const { result } = renderHook(() => useOutcomeHarness({ execute, identity }), { wrapper: makeWrapper(client) });
    const staleSubmit = result.current.submit;
    let late: Promise<unknown> | undefined;

    await act(async () => {
      const first = staleSubmit({ value: 1 }).catch(() => undefined);
      await Promise.resolve();
      rejectSend(new ApiOutcomeUnknownError("network", new TypeError("offline")));
      await first;
      late = staleSubmit({ value: 2 });
    });
    await late;

    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("H3: the owner holds the attempt from the send start and sees each phase", async () => {
    const client = makeClient();
    const identity = { current: "account-a" as Identity };
    const seen: Array<string> = [];
    let rejectSend: (error: unknown) => void = () => undefined;
    let resolveReplay: (value: Result) => void = () => undefined;
    const execute = vi.fn<Execute>()
      .mockImplementationOnce(() => new Promise<Result>((_resolve, reject) => { rejectSend = reject; }))
      .mockImplementationOnce(() => new Promise<Result>((resolve) => { resolveReplay = resolve; }));
    const onAttempt = vi.fn((attempt: CommandAttempt<Payload, Identity> | null) => { seen.push(attempt === null ? "null" : `${attempt.phase}:${attempt.replay}`); });
    const { result } = renderHook(() => useOutcomeHarness({ execute, identity, onAttempt }), { wrapper: makeWrapper(client) });

    let first: Promise<unknown> | undefined;
    await act(async () => { first = result.current.submit({ value: 1 }).catch(() => undefined); await Promise.resolve(); });
    expect(seen).toEqual(["sending:false"]);
    expect(result.current.pendingAttempt?.phase).toBe("sending");
    expect(result.current.status).toBe("saving");
    expect(result.current.canResend).toBe(false);
    expect(result.current.resending).toBe(false);

    await act(async () => { rejectSend(new ApiOutcomeUnknownError("network", new TypeError("offline"))); await first; });
    expect(seen).toEqual(["sending:false", "uncertain:true"]);
    expect(result.current.status).toBe("uncertain");
    expect(result.current.canResend).toBe(true);

    let second: Promise<unknown> | undefined;
    await act(async () => { second = result.current.resend(); await Promise.resolve(); });
    expect(seen).toEqual(["sending:false", "uncertain:true", "sending:true"]);
    expect(result.current.resending).toBe(true);
    expect(result.current.canResend).toBe(true);
    act(() => { expect(result.current.discard()).toBe(false); });
    expect(result.current.pendingAttempt?.phase).toBe("sending");

    await act(async () => { resolveReplay({ id: 3 }); await second; });
    expect(seen).toEqual(["sending:false", "uncertain:true", "sending:true", "null"]);
    expect(result.current.pendingAttempt).toBeNull();
    expect(result.current.status).toBe("success");
  });

  it("H3: a confirmed failure of the first attempt clears the owner's attempt", async () => {
    const client = makeClient();
    const identity = { current: "account-a" as Identity };
    const seen: Array<string> = [];
    const execute = vi.fn<Execute>().mockRejectedValueOnce(new ApiClientError(422, "Tidak valid", { code: "VALIDATION_ERROR" }));
    const onAttempt = (attempt: CommandAttempt<Payload, Identity> | null) => { seen.push(attempt === null ? "null" : attempt.phase); };
    const { result } = renderHook(() => useOutcomeHarness({ execute, identity, onAttempt }), { wrapper: makeWrapper(client) });

    await act(async () => { await result.current.submit({ value: 1 }).catch(() => undefined); });

    expect(seen).toEqual(["sending", "null"]);
    expect(result.current.pendingAttempt).toBeNull();
  });

  it("H3: a second hook that mounts on a running send cannot send, resend, or discard it", async () => {
    const client = makeClient();
    const identity = { current: "account-a" as Identity };
    const execute = vi.fn<Execute>().mockImplementation(() => new Promise<Result>(() => undefined));
    const sender = renderHook(() => useOutcomeHarness({ execute, identity }), { wrapper: makeWrapper(client) });
    await act(async () => { void sender.result.current.submit({ value: 1 }); await Promise.resolve(); });
    const running = sender.result.current.pendingAttempt;
    expect(running?.phase).toBe("sending");

    const second = renderHook(
      () => useCommandOutcome<Payload, Result, Identity>({
        execute,
        readIdentity: () => identity.current,
        pendingAttempt: running,
        onPendingAttemptChange: vi.fn(),
      }),
      { wrapper: makeWrapper(client) },
    );

    expect(second.result.current.status).toBe("saving");
    expect(second.result.current.isSaving).toBe(true);
    expect(second.result.current.canResend).toBe(false);
    await act(async () => {
      expect(await second.result.current.submit({ value: 2 })).toEqual({ sent: false, reason: "blocked" });
      expect(await second.result.current.resend()).toEqual({ sent: false, reason: "blocked" });
    });
    act(() => { expect(second.result.current.discard()).toBe(false); });
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("M1: a failing commit hook after a confirmed save is a refresh failure, not a save failure", async () => {
    const client = makeClient();
    const identity = { current: "account-a" as Identity };
    const execute = vi.fn<Execute>().mockResolvedValue({ id: 7 });
    const onRefreshResult = vi.fn();
    const { result } = renderHook(
      () => useOutcomeHarness({ execute, identity, onRefreshResult, onCommit: () => { throw new TypeError("commit hook failed"); } }),
      { wrapper: makeWrapper(client) },
    );

    await act(async () => { expect(await result.current.submit({ value: 1 })).toEqual({ sent: true, response: { id: 7 } }); });

    await waitFor(() => expect(result.current.status).toBe("refresh-failed"));
    expect(result.current.pendingAttempt).toBeNull();
    expect(onRefreshResult).toHaveBeenCalledWith(false);
  });

  it("M1: a failing target selection after a confirmed resend is a refresh failure", async () => {
    const client = makeClient();
    const identity = { current: "account-a" as Identity };
    const execute = vi.fn<Execute>()
      .mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")))
      .mockResolvedValueOnce({ id: 7 });
    const { result } = renderHook(
      () => useOutcomeHarness({ execute, identity, refreshQueryKeys: () => { throw new TypeError("no targets"); } }),
      { wrapper: makeWrapper(client) },
    );
    await act(async () => { await result.current.submit({ value: 1 }).catch(() => undefined); });

    await act(async () => { expect(await result.current.resend()).toMatchObject({ sent: true }); });

    await waitFor(() => expect(result.current.status).toBe("refresh-failed"));
    expect(result.current.pendingAttempt).toBeNull();
  });

  it("M3: Periksa Data reads its own targets, so a failing history read does not fail it", async () => {
    const client = makeClient();
    const checkKey = ["target", "check"] as const;
    const historyKey = ["target", "history"] as const;
    let historyFails = false;
    await client.query({ queryKey: checkKey, queryFn: async () => "old" });
    await client.query({ queryKey: historyKey, queryFn: async () => { if (historyFails) throw new Error("history failed"); return "old"; } });
    historyFails = true;
    const identity = { current: "account-a" as Identity };
    const execute = vi.fn<Execute>().mockRejectedValue(new ApiOutcomeUnknownError("network", new TypeError("offline")));
    const { result } = renderHook(
      () => useOutcomeHarness({ execute, identity, refreshQueryKeys: [checkKey, historyKey], checkQueryKeys: [checkKey] }),
      { wrapper: makeWrapper(client) },
    );
    await act(async () => { await result.current.submit({ value: 1 }).catch(() => undefined); });

    await act(async () => { expect(await result.current.checkData()).toBe(true); });
    expect(result.current.reloadError).toBeNull();
  });

  it("a confirmed 4xx on the first submit unlocks the command with no pending attempt", async () => {
    const client = makeClient();
    const identity = { current: "account-a" as Identity };
    const execute = vi.fn<Execute>().mockRejectedValueOnce(new ApiClientError(422, "Tidak valid", { code: "VALIDATION_ERROR" }));
    const { result } = renderHook(() => useOutcomeHarness({ execute, identity }), { wrapper: makeWrapper(client) });

    await act(async () => {
      await result.current.submit({ value: 1 }).catch(() => undefined);
    });

    expect(result.current.status).toBe("failure");
    expect(result.current.pendingAttempt).toBeNull();
    expect(result.current.canResend).toBe(false);
  });

  it("says explicitly whether a send happened", async () => {
    const client = makeClient();
    const identity = { current: "account-a" as Identity };
    const execute = vi
      .fn<Execute>()
      .mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")))
      .mockResolvedValueOnce({ id: 9 });
    const { result } = renderHook(() => useOutcomeHarness({ execute, identity }), { wrapper: makeWrapper(client) });

    await act(async () => {
      await result.current.submit({ value: 1 }).catch(() => undefined);
    });
    await act(async () => {
      expect(await result.current.submit({ value: 2 })).toEqual({ sent: false, reason: 'blocked' });
    });
    identity.current = 'account-b'
    await act(async () => {
      expect(await result.current.resend()).toEqual({ sent: false, reason: 'identity-changed' });
    });
    expect(execute).toHaveBeenCalledTimes(1);

    identity.current = 'account-a'
    act(() => result.current.discard())
    await act(async () => {
      expect(await result.current.submit({ value: 3 })).toEqual({ sent: true, response: { id: 9 } });
    });
  });

  it("unlocks after a listed post-replay code", async () => {
    const client = makeClient();
    const identity = { current: "account-a" as Identity };
    const execute = vi
      .fn<Execute>()
      .mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")))
      .mockRejectedValueOnce(new ApiClientError(409, "Data sudah berubah", { code: "STALE_VERSION", message: "Data sudah berubah" }));
    const { result } = renderHook(() => useOutcomeHarness({ execute, identity }), { wrapper: makeWrapper(client) });

    await act(async () => {
      await result.current.submit({ value: 1 }).catch(() => undefined);
    });
    await act(async () => {
      await result.current.resend().catch(() => undefined);
    });

    expect(result.current.status).toBe("failure");
    expect(result.current.pendingAttempt).toBeNull();
    expect(result.current.canResend).toBe(false);
  });

  it("does not resend after an identity change and drops the caller-owned attempt", async () => {
    const client = makeClient();
    const identity = { current: "account-a" as Identity };
    const execute = vi.fn<Execute>().mockRejectedValue(
      new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")),
    );
    const { result, rerender } = renderHook(() => useOutcomeHarness({ execute, identity }), { wrapper: makeWrapper(client) });

    await act(async () => {
      await result.current.submit({ value: 1 }).catch(() => undefined);
    });
    identity.current = "account-b";
    rerender();
    await waitFor(() => expect(result.current.pendingAttempt).toBeNull());
    await act(async () => {
      await result.current.resend();
    });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe("uncertain");
    expect(result.current.canResend).toBe(false);
  });

  it("checks identity again when an offline resend resumes", async () => {
    const client = makeClient();
    const identity = { current: "account-a" as Identity };
    const execute = vi
      .fn<Execute>()
      .mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")));
    const { result, rerender } = renderHook(() => useOutcomeHarness({ execute, identity }), { wrapper: makeWrapper(client) });

    await act(async () => {
      await result.current.submit({ value: 1 }).catch(() => undefined);
    });
    onlineManager.setOnline(false);
    let resend: Promise<CommandOutcomeResult<Result>> | undefined;
    await act(async () => {
      resend = result.current.resend();
      await Promise.resolve();
    });
    identity.current = "account-b";
    rerender();
    onlineManager.setOnline(true);
    await act(async () => {
      await resend?.catch(() => undefined);
    });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(result.current.pendingAttempt).toBeNull();
  });

  it("keeps a confirmed commit successful when its target refresh fails", async () => {
    const client = makeClient();
    const refreshKey = ["target", "failed"] as const;
    let queryCalls = 0;
    await client.query({
      queryKey: refreshKey,
      queryFn: async () => {
        queryCalls += 1;
        if (queryCalls > 1) throw new Error("read failed");
        return "old";
      },
    });
    const identity = { current: "account-a" as Identity };
    const execute = vi.fn<Execute>().mockResolvedValue({ id: 7 });
    const { result } = renderHook(
      () => useOutcomeHarness({ execute, identity, refreshQueryKeys: [refreshKey] }),
      { wrapper: makeWrapper(client) },
    );

    await act(async () => {
      await result.current.submit({ value: 1 });
    });
    await waitFor(() => expect(result.current.status).toBe("refresh-failed"));

    expect(execute).toHaveBeenCalledTimes(1);
    expect(result.current.error).toBeNull();
    expect(result.current.pendingAttempt).toBeNull();
  });

  it("accepts a fresh target refresh and treats a paused refresh as failed", async () => {
    const client = makeClient();
    const freshKey = ["target", "fresh"] as const;
    let freshCalls = 0;
    await client.query({
      queryKey: freshKey,
      queryFn: async () => {
        freshCalls += 1;
        return freshCalls;
      },
    });
    const identity = { current: "account-a" as Identity };
    const freshExecute = vi.fn<Execute>().mockResolvedValue({ id: 7 });
    const freshHook = renderHook(
      () => useOutcomeHarness({ execute: freshExecute, identity, refreshQueryKeys: [freshKey] }),
      { wrapper: makeWrapper(client) },
    );

    await act(async () => {
      await freshHook.result.current.submit({ value: 1 });
    });
    await waitFor(() => expect(freshHook.result.current.status).toBe("success"));
    expect(client.getQueryState(freshKey)?.dataUpdatedAt).toBeGreaterThan(0);

    const pausedKey = ["target", "paused"] as const;
    await client.query({ queryKey: pausedKey, queryFn: async () => "old" });
    const pausedExecute = vi.fn<Execute>().mockImplementation(async () => {
      onlineManager.setOnline(false);
      return { id: 8 };
    });
    const pausedHook = renderHook(
      () => useOutcomeHarness({ execute: pausedExecute, identity, refreshQueryKeys: [pausedKey] }),
      { wrapper: makeWrapper(client) },
    );

    await act(async () => {
      await pausedHook.result.current.submit({ value: 2 });
    });
    await waitFor(() => expect(pausedHook.result.current.status).toBe("refresh-failed"));
    expect(client.getQueryState(pausedKey)?.fetchStatus).toBe("paused");
    onlineManager.setOnline(true);
  });
});

import { describe, expect, it, vi } from "vitest";
import type { ResponseRefreshDTO } from "@/features/auth/auth.schema";

// The browser path: the dedup slot is active.
vi.mock("@/lib/ssr", () => ({ isServer: false, forwardedCookieHeader: () => null }));

import { dedupRefresh } from "@/features/auth/auth.refresh-lock";

const tokensOf = (accessToken: string): ResponseRefreshDTO => ({ accessToken, refreshToken: "r", accessTokenExpiresIn: 60, refreshTokenExpiresIn: 600 });

function deferred() {
  let resolve: (value: ResponseRefreshDTO) => void = () => undefined;
  const promise = new Promise<ResponseRefreshDTO>((done) => { resolve = done; });
  return { promise, resolve };
}

describe("dedupRefresh in the browser", () => {
  it("shares one refresh between callers of the same session", async () => {
    const pending = deferred();
    const run = vi.fn(() => pending.promise);
    const first = dedupRefresh(run, "1|");
    const second = dedupRefresh(run, "1|");
    pending.resolve(tokensOf("A"));
    expect(await first).toEqual(tokensOf("A"));
    expect(await second).toEqual(tokensOf("A"));
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("never lets a caller of another session join, so it cannot receive the previous session's tokens", async () => {
    const previous = deferred();
    const next = deferred();
    const runPrevious = vi.fn(() => previous.promise);
    const runNext = vi.fn(() => next.promise);
    const first = dedupRefresh(runPrevious, "1|");
    const second = dedupRefresh(runNext, "2|");
    previous.resolve(tokensOf("PREVIOUS"));
    next.resolve(tokensOf("NEXT"));
    expect(await first).toEqual(tokensOf("PREVIOUS"));
    expect(await second).toEqual(tokensOf("NEXT"));
    expect(runPrevious).toHaveBeenCalledTimes(1);
    expect(runNext).toHaveBeenCalledTimes(1);
  });

  it("an older refresh that settles late does not clear the slot of the newer session", async () => {
    const previous = deferred();
    const next = deferred();
    const first = dedupRefresh(() => previous.promise, "1|");
    const second = dedupRefresh(() => next.promise, "2|");
    previous.resolve(tokensOf("PREVIOUS"));
    await first;
    // The newer session's refresh is still running: a further caller of that session joins it.
    const run = vi.fn(async () => tokensOf("EXTRA"));
    const third = dedupRefresh(run, "2|");
    next.resolve(tokensOf("NEXT"));
    expect(await third).toEqual(tokensOf("NEXT"));
    expect(await second).toEqual(tokensOf("NEXT"));
    expect(run).not.toHaveBeenCalled();
  });

  it("a caller without a session joins the running refresh, as the bootstrap guard does", async () => {
    const pending = deferred();
    const run = vi.fn(() => pending.promise);
    const first = dedupRefresh(run, "1|");
    const guard = dedupRefresh(vi.fn(async () => tokensOf("OTHER")));
    pending.resolve(tokensOf("A"));
    expect(await first).toEqual(tokensOf("A"));
    expect(await guard).toEqual(tokensOf("A"));
  });
});

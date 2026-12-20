/** @vitest-environment jsdom */
import { act, render, renderHook, waitFor } from "@testing-library/react";
import { onlineManager } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/qc/incoming/incoming.service", () => ({ detail: vi.fn() }));

import { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { currentUserAtom } from "@/features/auth/auth.store";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import { useIncomingDetail } from "@/features/qc/incoming/use.incoming";
import { useLotCommandRecovery } from "@/features/qc/incoming/use.lot-command-recovery";
import { testUser } from "../../purchase/tracking/render-with-store";
import { wireIncoming } from "../qc.fixtures";
import { invalidatedKeys, keySet } from "../qc.render";
import { DETAIL, LISTS, UUID, signedIn } from "./render-incoming-hook";

type Payload = { lot: string; quantity: number };
const incoming = ResponseQCIncomingSchema.parse(wireIncoming);
const slug = incoming.slug;
const send = vi.fn<(slug: string, payload: Payload, key: string, isCurrent: () => boolean) => Promise<typeof incoming>>();
const onCommit = vi.fn();
const body: Payload = { lot: "LOT-0012", quantity: 998 };
const lost = () => new TypeError("Lost");

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(incomingService.detail).mockResolvedValue(incoming);
  send.mockResolvedValue(incoming);
});

const mountRecovery = async () => {
  const { wrapper, store, client } = signedIn();
  const view = renderHook(() => ({
    detail: useIncomingDetail(slug),
    recovery: useLotCommandRecovery<Payload>({
      slug, send, onCommit, draftOf: () => null, postReplayCodes: ["STALE_VERSION"],
      savedTitle: ({ lot }) => `Hitungan ${lot} tersimpan`,
    }),
  }), { wrapper });
  await waitFor(() => expect(view.result.current.detail.isSuccess).toBe(true));
  return { ...view, store, client };
};

describe("useLotCommandRecovery (FS10, FS12, L472)", () => {
  it("a save sends one UUID key, names the lot in its toast, refreshes the Incoming, and ends clean", async () => {
    const { result, store, client } = await mountRecovery();
    const invalidate = vi.spyOn(client, "invalidateQueries");

    await act(async () => { expect(await result.current.recovery.command.submit(body)).toEqual({ sent: true, response: incoming }); });

    expect(send.mock.calls).toEqual([[slug, body, expect.stringMatching(UUID), expect.any(Function)]]);
    expect(store.get(notificationAtom)).toEqual({ title: "Hitungan LOT-0012 tersimpan", message: "" });
    expect(invalidatedKeys(invalidate)).toEqual(keySet([LISTS, [DETAIL[0]!, DETAIL[1]!, slug]]));
    expect(onCommit).toHaveBeenCalledWith(client);
    await waitFor(() => expect(result.current.recovery.saved).toBeNull());
    expect(incomingService.detail).toHaveBeenCalledTimes(2);
    expect(result.current.recovery.pending).toBe(false);
  });

  it("a lost answer stays with the page, and 'Kirim Ulang' repeats the same key and body", async () => {
    const { result, store } = await mountRecovery();
    send.mockRejectedValueOnce(lost());

    await act(() => expect(result.current.recovery.command.submit(body)).rejects.toThrow("Lost"));
    expect(result.current.recovery.command.attempt).toMatchObject({ phase: "uncertain", payload: body });
    expect(result.current.recovery.pending).toBe(true);
    expect(store.get(notificationAtom).title).toBe("");
    await act(async () => {
      expect(await result.current.recovery.command.submit({ ...body, quantity: 1 })).toEqual({ sent: false, reason: "blocked" });
    });

    await act(async () => { expect(await result.current.recovery.command.resend()).toMatchObject({ sent: true }); });
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1]!.slice(0, 3)).toEqual(send.mock.calls[0]!.slice(0, 3));
    expect(store.get(notificationAtom)).toEqual({ title: "Hitungan LOT-0012 tersimpan", message: "" });
    expect(result.current.recovery.command.attempt).toBeNull();
  });

  it("only a refusal after the replay check ends an uncertain save; another refusal keeps its key", async () => {
    const { result } = await mountRecovery();
    const refusal = (code: string) => new ApiClientError(409, code, { code });
    send.mockRejectedValueOnce(lost()).mockRejectedValueOnce(refusal("QC_OTHER")).mockRejectedValueOnce(refusal("STALE_VERSION"));
    await act(() => expect(result.current.recovery.command.submit(body)).rejects.toThrow("Lost"));
    const key = result.current.recovery.command.attempt!.key;

    await act(() => expect(result.current.recovery.command.resend()).rejects.toThrow("QC_OTHER"));
    expect(result.current.recovery.command.attempt).toMatchObject({ key, phase: "uncertain" });
    expect(result.current.recovery.command.postReplayRejection).toBeNull();

    await act(() => expect(result.current.recovery.command.resend()).rejects.toThrow("STALE_VERSION"));
    act(() => { result.current.recovery.command.acknowledge(result.current.recovery.command.postReplayRejection!.key); });
    expect(result.current.recovery.command.attempt).toBeNull();
    expect(result.current.recovery.pending).toBe(false);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("a save whose refresh fails keeps the mark until the page has read the Incoming again", async () => {
    const { result, store } = await mountRecovery();
    vi.mocked(incomingService.detail).mockRejectedValueOnce(new ApiClientError(403, "Refused"));

    await act(async () => { await result.current.recovery.command.submit(body); });

    await waitFor(() => expect(result.current.recovery.saved).toBe("failed"));
    expect(store.get(notificationAtom)).toEqual({ title: "Hitungan LOT-0012 tersimpan", message: "" });
    expect(result.current.recovery.pending).toBe(true);
    act(() => result.current.recovery.clearSaved());
    expect(result.current.recovery.saved).toBeNull();
    expect(result.current.recovery.pending).toBe(false);
  });

  it("a new session gets no toast, no refresh, and no resend of the save of another user", async () => {
    const { result, store } = await mountRecovery();
    send.mockRejectedValueOnce(lost());
    await act(() => expect(result.current.recovery.command.submit(body)).rejects.toThrow("Lost"));
    const { resend } = result.current.recovery.command;

    act(() => store.set(currentUserAtom, testUser(["qc:incoming:read"], { id: "other" })));
    await act(async () => { expect(await resend()).toMatchObject({ sent: false }); });

    expect(send).toHaveBeenCalledTimes(1);
    expect(result.current.recovery.command.attempt).toBeNull();
    expect(store.get(notificationAtom).title).toBe("");
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("a save queued offline is not sent for another user after the connection returns (FQ08)", async () => {
    const { result, store, client } = await mountRecovery();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    try {
      onlineManager.setOnline(false);
      let queued: Promise<unknown> | undefined;
      act(() => { queued = result.current.recovery.command.submit(body).catch(() => undefined); });
      await waitFor(() => expect(client.getMutationCache().getAll().some((entry) => entry.state.isPaused)).toBe(true));

      act(() => store.set(currentUserAtom, testUser(["qc:incoming:read"], { id: "other" })));
      await act(async () => {
        onlineManager.setOnline(true);
        await queued;
      });

      expect(send).not.toHaveBeenCalled();
      expect(store.get(notificationAtom).title).toBe("");
      expect(invalidate).not.toHaveBeenCalled();
      expect(onCommit).not.toHaveBeenCalled();
    } finally { onlineManager.setOnline(true); }
  });

  it("a page that closes takes its queued save along: nothing is sent later", async () => {
    const { wrapper: Session, client } = signedIn();
    let submit: ((payload: Payload) => Promise<unknown>) | undefined;
    function Page() {
      submit = useLotCommandRecovery<Payload>({ slug, send, draftOf: () => null, postReplayCodes: [], savedTitle: () => "Tersimpan" }).command.submit;
      return null;
    }
    const view = render(<Session><Page /></Session>);
    try {
      onlineManager.setOnline(false);
      let queued: Promise<unknown> | undefined;
      act(() => { queued = submit!(body).catch(() => undefined); });
      await waitFor(() => expect(client.getMutationCache().getAll().some((entry) => entry.state.isPaused)).toBe(true));
      view.rerender(<Session>{null}</Session>);
      onlineManager.setOnline(true);
      await act(async () => { await queued; });

      expect(send).not.toHaveBeenCalled();
    } finally { onlineManager.setOnline(true); }
  });
});

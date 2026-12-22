/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { onlineManager } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/qc/incoming/incoming.service", () => ({ detail: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming-hold-action.service", () => ({ updateDecisionTexts: vi.fn(), updateCountTexts: vi.fn() }));

import { authScopeFromStore } from "@/features/auth/auth-scope";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { BaHold } from "@/features/qc/incoming/incoming-decision-forms";
import * as holdActionService from "@/features/qc/incoming/incoming-hold-action.service";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import { useIncomingDetail } from "@/features/qc/incoming/use.incoming";
import { HOLD_ACTION_POST_REPLAY_CODES, useIncomingHoldAction } from "@/features/qc/incoming/use.incoming-hold-action";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { testUser } from "../../purchase/tracking/render-with-store";
import { invalidatedKeys, keySet } from "../qc.render";
import { incomingWith, wireHold, wireLot } from "./decision.fixtures";
import { DETAIL, LISTS, UUID, signedIn } from "./render-incoming-hook";

const decisionSend = vi.mocked(holdActionService.updateDecisionTexts);
const countSend = vi.mocked(holdActionService.updateCountTexts);
const detail = vi.mocked(incomingService.detail);

const none = { root_cause: null, corrective_action: null, preventive_action: null, conclusion: null };
const typed = { ...none, root_cause: "Segel box rusak", conclusion: "Lot dirilis" };
const hold: BaHold = {
  owner: "DECISION", slug: "qcd-hold", ba_number: "BAH-202612-00001", held_qty: 1000, uom: "Pcs", item_name: "Box Parfum 50 ml", lot_code: "LOT-0012", lot_version: 7, file_count: 0,
};
const loaded = (version: number, hold_action: object | null = null) => incomingWith([wireLot("lot-0012", { version, decisions: [{ ...wireHold(), hold_action }] })]);
const lost = () => new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch"));
const refusal = (status: number, code: string) => new ApiClientError(status, code, { code });
const bodies = () => decisionSend.mock.calls.map((call) => call[2]);
const keys = () => bodies().map((body) => body.idempotency_key);

beforeEach(() => {
  vi.resetAllMocks();
  detail.mockResolvedValue(loaded(7));
  decisionSend.mockResolvedValue(loaded(8, typed));
  countSend.mockResolvedValue(loaded(8));
});

/** The page owns the attempt next to its detail read (N8, L472). */
async function mount() {
  const { wrapper, store, client } = signedIn();
  const { result } = renderHook(() => ({ detail: useIncomingDetail("inc-1"), texts: useIncomingHoldAction("inc-1") }), { wrapper });
  await waitFor(() => expect(result.current.detail.isSuccess).toBe(true));
  detail.mockClear();
  const texts = () => result.current.texts;
  return {
    store, client, texts,
    open: (fields: Partial<BaHold> = {}, stored: typeof typed | typeof none | null = null) => act(() => texts().open({ ...hold, ...fields }, stored)),
    save: (values = typed) => act(async () => { await texts().save(values); }),
    resend: () => act(async () => { await texts().resend(); }),
    /** What the mounted dialog does with a confirmed refusal. */
    refuse: () => act(async () => {
      const { firstSendFailure, postReplayRejection, acknowledge } = texts().command;
      const refused = (firstSendFailure ?? postReplayRejection)!;
      expect(acknowledge(refused.key)).toBe(true);
      texts().refused(refused.error);
    }),
  };
}

describe("useIncomingHoldAction (FS10, FS12, N8)", () => {
  it("BR5 a save sends the four texts with the version of the opening and one key, then toasts, refreshes, and closes", async () => {
    const page = await mount();
    const invalidate = vi.spyOn(page.client, "invalidateQueries");
    const cancel = vi.spyOn(page.client, "cancelQueries");
    page.open();
    expect(page.texts()).toMatchObject({ shown: true, pending: true });
    await page.save();

    expect(decisionSend.mock.calls).toEqual([["inc-1", "qcd-hold", { idempotency_key: expect.stringMatching(UUID), expected_lot_version: 7, ...typed }, expect.any(Function)]]);
    expect(countSend).not.toHaveBeenCalled();
    expect(page.store.get(notificationAtom)).toEqual({ title: "Isi BA BAH-202612-00001 tersimpan", message: "" });
    expect(invalidatedKeys(invalidate)).toEqual(keySet([LISTS, DETAIL]));
    expect(cancel.mock.calls.map(([filters]) => filters)).toEqual([{ queryKey: [...DETAIL, authScopeFromStore(page.store)], exact: true, type: "all" }]);
    await waitFor(() => expect(page.texts().saved).toBeNull());
    expect(detail).toHaveBeenCalledTimes(1);
    expect(page.texts()).toMatchObject({ shown: false, session: null, pending: false, uncertain: false });
  });

  it("BR1 a quantity Hold goes to the endpoint of its count", async () => {
    const page = await mount();
    page.open({ owner: "COUNT", slug: "qcc-hold" });
    await page.save();
    expect(countSend.mock.calls).toEqual([["inc-1", "qcc-hold", { idempotency_key: expect.stringMatching(UUID), expected_lot_version: 7, ...typed }, expect.any(Function)]]);
    expect(decisionSend).not.toHaveBeenCalled();
  });

  it("AB3 a refresh behind the open dialog does not change the version that it sends", async () => {
    const page = await mount();
    page.open();
    act(() => { page.client.setQueryData([...DETAIL, authScopeFromStore(page.store)], loaded(8, { ...none, root_cause: "Teks lain" })); });
    await page.save();
    expect(bodies()[0]!.expected_lot_version).toBe(7);
  });

  it("a lost answer resends the same key, version, and texts, and no other save starts", async () => {
    const page = await mount();
    page.open();
    decisionSend.mockRejectedValueOnce(lost());
    await page.save();
    expect(page.texts()).toMatchObject({ shown: true, uncertain: true, pending: true });

    await page.save({ ...typed, conclusion: "Lain" });
    expect(decisionSend).toHaveBeenCalledTimes(1);
    act(() => page.texts().close());
    expect(page.texts()).toMatchObject({ shown: false, uncertain: true });
    // Another opener shows the kept attempt, not its own Hold (DS-M07).
    page.open({ slug: "qcd-other", ba_number: "BAH-202612-00002", lot_version: 9 });
    expect(page.texts().session?.hold.ba_number).toBe("BAH-202612-00001");

    await page.resend();
    expect(bodies()[1]).toEqual(bodies()[0]);
    expect(decisionSend).toHaveBeenCalledTimes(2);
    expect(page.texts()).toMatchObject({ shown: false, session: null, uncertain: false });
    expect(page.store.get(notificationAtom).title).toBe("Isi BA BAH-202612-00001 tersimpan");
  });

  it.each([[422, "VALIDATION_ERROR"], [429, "RATE_LIMITED"]])("a %i %s on a resend keeps the attempt", async (status, code) => {
    const page = await mount();
    page.open();
    decisionSend.mockRejectedValueOnce(lost()).mockRejectedValueOnce(refusal(status, code));
    await page.save();
    const { key } = page.texts().command.attempt!;
    await page.resend();
    expect(page.texts().command.attempt).toMatchObject({ key, phase: "uncertain" });
    expect(page.texts().command.postReplayRejection).toBeNull();
    expect(page.texts()).toMatchObject({ uncertain: true, shown: true });
    expect(keys()).toEqual([key, key]);
  });

  it("lists exactly the four codes of api.md", () => {
    expect([...HOLD_ACTION_POST_REPLAY_CODES].sort()).toEqual(["QC_HOLD_ACTION_LOCKED", "QC_HOLD_ACTION_UNCHANGED", "QC_STATE_INVALID", "STALE_VERSION"]);
  });

  it.each([[409, "STALE_VERSION"], [400, "QC_STATE_INVALID"], [409, "QC_HOLD_ACTION_LOCKED"], [400, "QC_HOLD_ACTION_UNCHANGED"]])("a %i %s on a resend releases the attempt", async (status, code) => {
    const page = await mount();
    page.open();
    decisionSend.mockRejectedValueOnce(lost()).mockRejectedValueOnce(refusal(status, code));
    await page.save();
    await page.resend();
    await page.refuse();
    expect(page.texts().command.attempt).toBeNull();
    expect(page.texts()).toMatchObject({ uncertain: false, shown: true });
  });

  it.each(["online", "queued offline"])("FQ08 a changed account sends zero further requests: %s resend", async (mode) => {
    const page = await mount();
    page.open();
    decisionSend.mockRejectedValueOnce(lost());
    await page.save();
    const { resend } = page.texts();
    let queued: Promise<unknown> | undefined;
    try {
      if (mode === "queued offline") {
        onlineManager.setOnline(false);
        act(() => { queued = resend(); });
        await waitFor(() => expect(page.client.getMutationCache().getAll().some((entry) => entry.state.isPaused)).toBe(true));
      }
      act(() => page.store.set(currentUserAtom, testUser([], { id: "other" })));
      onlineManager.setOnline(true);
      await act(async () => { await (queued ?? resend()); });
      expect(decisionSend).toHaveBeenCalledTimes(1);
      expect(page.texts().command.attempt).toBeNull();
      expect(page.store.get(notificationAtom).title).toBe("");
    } finally { onlineManager.setOnline(true); }
  });

  it("a confirmed first refusal unlocks the fields, and the corrected request has a new key", async () => {
    const page = await mount();
    page.open();
    decisionSend.mockRejectedValueOnce(refusal(422, "VALIDATION_ERROR"));
    await page.save();
    await page.refuse();
    expect(page.texts()).toMatchObject({ shown: true, uncertain: false });
    expect(page.texts().command.isSaving).toBe(false);
    await page.save({ ...typed, root_cause: "Segel rusak" });
    expect(bodies()[1]).toMatchObject({ root_cause: "Segel rusak", expected_lot_version: 7 });
    expect(keys()[1]).not.toBe(keys()[0]);
  });

  it("FS10 a new opening has a new key, also for the same texts after a refusal", async () => {
    const page = await mount();
    page.open();
    decisionSend.mockRejectedValueOnce(refusal(403, "FORBIDDEN"));
    await page.save();
    await page.refuse();
    act(() => page.texts().close());
    expect(page.texts()).toMatchObject({ shown: false, session: null, pending: false });
    page.open();
    await page.save();
    expect(keys()[1]).toMatch(UUID);
    expect(keys()[1]).not.toBe(keys()[0]);
  });

  it("AB3 STALE_VERSION reads the page again and sends nothing; the next save takes the loaded version", async () => {
    const page = await mount();
    page.open({}, none);
    decisionSend.mockRejectedValueOnce(refusal(409, "STALE_VERSION"));
    detail.mockResolvedValue(loaded(9, { ...none, corrective_action: "Ganti box" }));
    await page.save();
    await page.refuse();
    await waitFor(() => expect(page.texts().session?.reading).toBe(false));
    expect(detail).toHaveBeenCalledTimes(1);
    expect(decisionSend).toHaveBeenCalledTimes(1);
    expect(page.texts().session).toMatchObject({
      opened: none, stored: { version: 9, texts: { ...none, corrective_action: "Ganti box" } }, readFailed: false,
      problem: { kind: "stale", message: "Data lot berubah. Periksa isi terbaru, lalu simpan lagi." },
    });
    await page.save();
    expect(bodies()[1]!.expected_lot_version).toBe(9);
    expect(keys()[1]).not.toBe(keys()[0]);
  });

  it("L197 a failed read after STALE_VERSION holds the save until a read succeeds", async () => {
    const page = await mount();
    page.open();
    decisionSend.mockRejectedValueOnce(refusal(409, "STALE_VERSION"));
    detail.mockRejectedValueOnce(new ApiClientError(403, "Refused")).mockResolvedValueOnce(loaded(8));
    await page.save();
    await page.refuse();
    await waitFor(() => expect(page.texts().session).toMatchObject({ reading: false, readFailed: true, stored: { version: 7 } }));
    await page.save();
    expect(decisionSend).toHaveBeenCalledTimes(1);
    await act(async () => { await page.texts().readAgain(); });
    expect(page.texts().session).toMatchObject({ readFailed: false, stored: { version: 8 } });
  });

  it.each([[409, "QC_HOLD_ACTION_LOCKED"], [400, "QC_STATE_INVALID"]])("%i %s ends the changes of this opening and reads the page again", async (status, code) => {
    const page = await mount();
    page.open();
    decisionSend.mockRejectedValueOnce(refusal(status, code));
    await page.save();
    await page.refuse();
    await waitFor(() => expect(detail).toHaveBeenCalledTimes(1));
    expect(page.texts().session?.problem).toEqual({ kind: "ended", message: code });
    await page.save();
    expect(decisionSend).toHaveBeenCalledTimes(1);
  });

  it.each(["failed", "paused"])("a %s refresh after a save sends nothing again", async (how) => {
    const page = await mount();
    page.open();
    try {
      // A 403 is not retried. A save that ends offline leaves its read waiting for the network.
      if (how === "failed") detail.mockRejectedValueOnce(new ApiClientError(403, "Refused"));
      else decisionSend.mockImplementationOnce(async () => { onlineManager.setOnline(false); return loaded(8); });
      await page.save();
      await waitFor(() => expect(page.texts().saved).toBe("failed"));
      expect(page.texts()).toMatchObject({ shown: false, session: null, pending: true, uncertain: false });
      expect(page.store.get(notificationAtom).title).toBe("Isi BA BAH-202612-00001 tersimpan");
      expect(decisionSend).toHaveBeenCalledTimes(1);
    } finally { onlineManager.setOnline(true); }
    await act(async () => { await page.texts().check(); });
    expect(page.texts().saved).toBeNull();
    expect(decisionSend).toHaveBeenCalledTimes(1);
  });
});

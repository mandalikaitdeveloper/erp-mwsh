/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, useQuery, type QueryKey } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/qc/penyerahan/penyerahan.service", () => ({ create: vi.fn(), reverse: vi.fn() }));
vi.mock("@/features/qc/issue/issue.service", () => ({ create: vi.fn(), recordReturn: vi.fn() }));

import { ApiClientError } from "@/lib/api";
import { currentUserAtom } from "@/features/auth/auth.store";
import * as issueService from "@/features/qc/issue/issue.service";
import { useIssueCreate, useIssueReturn } from "@/features/qc/issue/use.issue";
import * as penyerahanService from "@/features/qc/penyerahan/penyerahan.service";
import { usePenyerahanCreate, usePenyerahanReverse } from "@/features/qc/penyerahan/use.penyerahan";
import type { QCCommand } from "@/features/qc/use.qc-command";
import { notificationAtom } from "@/shared/store";
import { testUser } from "../purchase/tracking/render-with-store";
import { signedIn } from "./incoming/render-incoming-hook";
import { invalidatedKeys, keySet, RM_STOCK_KEYS } from "./qc.render";

// FQ08 for each QC write that a page owns through useQCCommand. The lot writes have their own file (use.lot-command-recovery).
type Command = Pick<QCCommand<object, unknown>, "command" | "uncertain" | "saved" | "clearSaved" | "pending">;
type Case = { name: string; hook: () => Command; send: ReturnType<typeof vi.fn>; target: string[]; body: object; toast: string; read: QueryKey | null; keys: QueryKey[] };
const LOTS = ["qc.penyerahan", "lots"], DOCUMENTS = ["qc.penyerahan", "list"], INCOMING = ["qc.incoming"], PO = ["purchase-po"];
const ISSUES = ["qc.issue", "list"];
// A Goods Issue movement changes the undecided rest of its lot, so every Goods Issue detail goes stale (full-inspection AC23).
const ISSUE_DETAILS = ["qc.issue", "detail"];
const items = [{ issue_item_slug: "iss-item-1", qty: 2, expected_lot_version: 2 }];
const as = (hook: () => unknown) => hook as () => Command;
const mock = (fn: unknown) => fn as ReturnType<typeof vi.fn>;

const CASES: Case[] = [
  {
    name: "Serahkan", hook: as(usePenyerahanCreate), send: mock(penyerahanService.create), target: [], read: null, toast: "Penyerahan QCH-1 tersimpan",
    body: { items: [{ lot_slug: "lot-1", expected_lot_version: 4, qty: 10 }] }, keys: [["qc.penyerahan"], INCOMING, PO],
  },
  {
    name: "Batalkan Penyerahan", hook: as(() => usePenyerahanReverse("qch-1")), send: mock(penyerahanService.reverse), target: ["qch-1"], read: ["qc.penyerahan", "detail", "qch-1"],
    toast: "Penyerahan QCH-1 dibatalkan", body: { expected_version: 1, reason: "Salah gudang" }, keys: [LOTS, DOCUMENTS, INCOMING, PO],
  },
  {
    name: "Catat Pengeluaran", hook: as(useIssueCreate), send: mock(issueService.create), target: [], read: null, toast: "Goods Issue QCG-1 tersimpan",
    body: { type: "LOAN", items: [{ lot_slug: "lot-1", qty: 1 }] }, keys: [ISSUES, ISSUE_DETAILS, INCOMING, PO],
  },
  {
    name: "Catat Pengembalian", hook: as(() => useIssueReturn("iss-1")), send: mock(issueService.recordReturn), target: ["iss-1"], read: ["qc.issue", "detail", "iss-1"],
    toast: "Pengembalian QCG-1 tersimpan", body: { expected_version: 1, event_items: items }, keys: [ISSUES, ISSUE_DETAILS, INCOMING, PO],
  },
];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const lost = () => new TypeError("Failed to fetch");
const refusal = (status: number, code: string) => new ApiClientError(status, code, { code });

beforeEach(() => { vi.resetAllMocks(); });

describe.each(CASES)("$name (FS10, FS12, FQ08)", ({ hook, send, target, body, toast, read, keys }) => {
  const readPage = vi.fn(async (): Promise<object> => ({}));
  async function mount() {
    readPage.mockReset().mockResolvedValue({});
    send.mockResolvedValue({ slug: "new", handover_number: "QCH-1", issue_number: "QCG-1" });
    const { wrapper, store, client } = signedIn();
    const view = renderHook(() => ({ own: hook(), page: useQuery({ queryKey: read ?? ["none"], queryFn: readPage, retry: false }) }), { wrapper });
    await waitFor(() => expect(view.result.current.page.isSuccess).toBe(true));
    return { store, client, own: () => view.result.current.own, act: (run: () => Promise<unknown>) => act(async () => { await run().catch(() => undefined); }) };
  }
  const keyOf = (call: number): string => send.mock.calls[call]!.at(-2).idempotency_key;

  it("a save sends one UUID key, tells the document, and refreshes what it changed", async () => {
    const page = await mount();
    const invalidate = vi.spyOn(page.client, "invalidateQueries");
    await page.act(() => page.own().command.submit(body));
    expect(send.mock.calls).toEqual([[...target, { ...body, idempotency_key: expect.stringMatching(UUID) }, expect.any(Function)]]);
    expect(page.store.get(notificationAtom)).toEqual({ title: toast, message: "" });
    expect(invalidatedKeys(invalidate)).toEqual(expect.arrayContaining(keySet([...keys, ...RM_STOCK_KEYS])));
    await waitFor(() => expect(page.own()).toMatchObject({ saved: null, pending: false }));
    expect(readPage).toHaveBeenCalledTimes(read ? 2 : 1);
  });

  it("a lost answer keeps the key and the body for Kirim Ulang, and blocks another save", async () => {
    const page = await mount();
    send.mockRejectedValueOnce(lost());
    await page.act(() => page.own().command.submit(body));
    expect(page.own().uncertain).toBe(true);
    expect(page.store.get(notificationAtom).title).toBe("");
    await page.act(() => page.own().command.submit({ ...body, other: true }));
    expect(send).toHaveBeenCalledTimes(1);
    await page.act(() => page.own().command.resend());
    expect(send.mock.calls[1]!.slice(0, -1)).toEqual(send.mock.calls[0]!.slice(0, -1));
    expect(page.own()).toMatchObject({ uncertain: false });
    expect(page.store.get(notificationAtom).title).toBe(toast);
  });

  it("a 429, a general 422, and a stock opname leave the result unknown; a stale version ends it", async () => {
    const page = await mount();
    send.mockRejectedValueOnce(lost()).mockRejectedValueOnce(refusal(429, "RATE_LIMITED")).mockRejectedValueOnce(refusal(422, "VALIDATION_ERROR"))
      .mockRejectedValueOnce(refusal(409, "STOCK_WAREHOUSE_FROZEN")).mockRejectedValueOnce(refusal(409, "STALE_VERSION"));
    await page.act(() => page.own().command.submit(body));
    for (let call = 1; call <= 3; call += 1) {
      await page.act(() => page.own().command.resend());
      expect(page.own()).toMatchObject({ uncertain: true, command: { postReplayRejection: null, canResend: true } });
      expect(keyOf(call)).toBe(keyOf(0));
    }
    await page.act(() => page.own().command.resend());
    act(() => { page.own().command.acknowledge(page.own().command.postReplayRejection!.key); });
    expect(page.own()).toMatchObject({ uncertain: false, pending: false });
  });

  it("another user cannot resend the save, and a save that waits offline is not sent for them", async () => {
    const page = await mount();
    const other = () => act(() => page.store.set(currentUserAtom, testUser(["qc:incoming:read"], { id: "other" })));
    send.mockRejectedValueOnce(lost());
    await page.act(() => page.own().command.submit(body));
    const { resend } = page.own().command;
    other();
    await page.act(resend);
    expect(send).toHaveBeenCalledTimes(1);

    const offline = await mount();
    send.mockClear();
    try {
      onlineManager.setOnline(false);
      let queued: Promise<unknown> | undefined;
      act(() => { queued = offline.own().command.submit(body).catch(() => undefined); });
      await waitFor(() => expect(offline.client.getMutationCache().getAll().some((entry) => entry.state.isPaused)).toBe(true));
      act(() => offline.store.set(currentUserAtom, testUser(["qc:incoming:read"], { id: "other" })));
      await act(async () => { onlineManager.setOnline(true); await queued; });
      expect(send).not.toHaveBeenCalled();
    } finally { onlineManager.setOnline(true); }
  });

  // A command without a read of its page opens the new document instead.
  if (read) it("a save whose refresh fails stays a save, and the page offers the read again", async () => {
    const page = await mount();
    readPage.mockRejectedValueOnce(new ApiClientError(503, "x"));
    await page.act(() => page.own().command.submit(body));
    await waitFor(() => expect(page.own().saved).toBe("failed"));
    expect(page.own()).toMatchObject({ uncertain: false, pending: true });
    await page.act(() => page.own().command.checkData());
    expect(send).toHaveBeenCalledTimes(1);
  });
});

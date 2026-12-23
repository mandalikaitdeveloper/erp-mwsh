/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import type { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { uploadMock } = vi.hoisted(() => ({ uploadMock: vi.fn() }));
vi.mock("@/features/qc/attachment/attachment.service", () => ({ upload: uploadMock, download: vi.fn(), remove: vi.fn() }));

import { authScopeFromStore } from "@/features/auth/auth-scope";
import type { BaHold } from "@/features/qc/incoming/incoming-decision-forms";
import { qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";
import { useIncomingBaUpload, type BaUpload } from "@/features/qc/incoming/use.ba-upload";
import { parsePenyerahanSearch } from "@/features/qc/penyerahan/penyerahan-search";
import { qcPenyerahanKeys } from "@/features/qc/penyerahan/penyerahan.queries";
import { usePenyerahanBaUpload } from "@/features/qc/penyerahan/use.penyerahan";
import { selectQCFile } from "@/features/qc/qc-file-selection";
import { ApiClientError } from "@/lib/api";
import { lotPage, wireHoldLot } from "../penyerahan/penyerahan.fixtures";
import { incomingWith, wireBaFile, wireHold, wireLot } from "./decision.fixtures";
import { signedIn } from "./render-incoming-hook";

// AB7: "Unggah BA" sends the lot version of its opening. Both pages that have it share the hook (N6, L229).
type Store = ReturnType<typeof signedIn>["store"];
type Page = { name: string; hook: () => BaUpload; load: (client: QueryClient, store: Store, version: number) => void };
const query = { page: 1, take: 25 };
const search = parsePenyerahanSearch({ tab: "ready", ...query });
const PAGES: Page[] = [
  {
    name: "Incoming", hook: () => useIncomingBaUpload("inc-1"),
    load: (client, store, version) => client.setQueryData(qcIncomingKeys.scopedDetail("inc-1", authScopeFromStore(store)), incomingWith([wireLot("lot-0013", { version, decisions: [wireHold()] })])),
  },
  {
    name: "Penyerahan", hook: () => usePenyerahanBaUpload(search),
    load: (client, _store, version) => client.setQueryData(qcPenyerahanKeys.lotList(query), lotPage([wireHoldLot(0, { version })])),
  },
];
const hold = (lot_version: number): BaHold => ({
  owner: "DECISION", slug: "qcd-hold", ba_number: "BAH-202612-00001", held_qty: 1000, uom: "Pcs", item_name: "TUTUP BOTOL", lot_code: "LOT-0013", lot_version, file_count: 0,
});
const file = (name: string) => selectQCFile(new File(["%PDF"], name, { type: "application/pdf" }));
const stored = (owner_version: number) => ({ ...wireBaFile(), owner_version });
const refusal = (code: string, status = 409) => new ApiClientError(status, code, { code });
const bodies = () => uploadMock.mock.calls.map((call) => call[2]);
const versions = () => bodies().map((body) => body.expected_version);

beforeEach(() => { uploadMock.mockReset(); });

describe.each(PAGES)("Unggah BA on $name (AB7)", ({ hook, load }) => {
  function mount() {
    const { wrapper, client, store } = signedIn();
    client.setDefaultOptions({ queries: { retry: false } });
    load(client, store, 7);
    const { result } = renderHook(hook, { wrapper });
    return {
      upload: () => result.current,
      loaded: (version: number) => act(() => load(client, store, version)),
      choose: (version: number, ...names: string[]) => act(() => { result.current.open(hold(version)); result.current.setFiles(names.map(file)); }),
      run: async (how: "send" | "resend", calls: number) => {
        act(() => result.current[how]());
        await waitFor(() => expect(uploadMock).toHaveBeenCalledTimes(calls));
        await waitFor(() => expect(result.current.busy).toBe(false));
      },
    };
  }

  it("a refresh to version 8 behind the open dialog still sends 7", async () => {
    const page = mount();
    page.choose(7, "a.pdf");
    page.loaded(8);
    uploadMock.mockRejectedValueOnce(refusal("STALE_VERSION"));
    await page.run("send", 1);
    expect(versions()).toEqual([7]);
  });

  it("the refusal ends the session with its files, the next opening takes 8, and a change to 9 is refused again", async () => {
    const page = mount();
    page.choose(7, "a.pdf", "b.pdf");
    uploadMock.mockRejectedValueOnce(refusal("STALE_VERSION"));
    await page.run("send", 1);
    expect(page.upload()).toMatchObject({ shown: false, session: null, problem: null, uncertain: false, refused: [{ ba_number: "BAH-202612-00001", stored: 0, total: 2 }] });

    page.loaded(8);
    page.choose(8, "a.pdf");
    expect(page.upload()).toMatchObject({ shown: true, refused: [] });
    page.loaded(9);
    uploadMock.mockRejectedValueOnce(refusal("STALE_VERSION"));
    await page.run("send", 2);
    expect(versions()).toEqual([7, 8]);
    expect(bodies()[1].idempotency_key).not.toBe(bodies()[0].idempotency_key);
    expect(page.upload()).toMatchObject({ shown: false, session: null, refused: [{ stored: 0, total: 1 }] });
  });

  // CODE review F4. The page of this test has no server read, so its read after the refusal fails.
  it("after a failed read no opening takes the refused version, and another lot opens without ending the notice", async () => {
    const page = mount();
    page.choose(7, "a.pdf");
    uploadMock.mockRejectedValueOnce(refusal("STALE_VERSION"));
    await page.run("send", 1);
    await waitFor(() => expect(page.upload().refused[0]?.read).toBe("failed"));
    page.choose(7, "a.pdf");
    expect(page.upload()).toMatchObject({ shown: false, session: null, pending: true, refused: [{ total: 1 }] });

    act(() => page.upload().open({ ...hold(7), slug: "qcd-other", lot_code: "LOT-0014" }));
    expect(page.upload()).toMatchObject({ shown: true, session: { version: 7 }, refused: [{ lot_code: "LOT-0013" }] });
    act(() => page.upload().close());
    page.choose(8, "a.pdf");
    expect(page.upload()).toMatchObject({ shown: true, refused: [] });
  });

  it("only an own stored file raises the version, and the refusal of the second file counts the first", async () => {
    const page = mount();
    page.choose(7, "a.pdf", "b.pdf");
    // Another account changes the lot after the first file: the page can show 9 already.
    uploadMock.mockImplementationOnce(async () => { page.loaded(9); return stored(8); }).mockRejectedValueOnce(refusal("STALE_VERSION"));
    await page.run("send", 2);
    expect(versions()).toEqual([7, 8]);
    expect(page.upload()).toMatchObject({ shown: false, session: null, refused: [{ stored: 1, total: 2 }] });
  });

  it("FS10 FS12 a resend after a lost answer is the same request, also when the page shows 8", async () => {
    const page = mount();
    page.choose(7, "a.pdf", "b.pdf");
    uploadMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await page.run("send", 1);
    expect(page.upload()).toMatchObject({ uncertain: true, shown: true, refused: [] });
    page.loaded(8);
    uploadMock.mockResolvedValueOnce(stored(8)).mockResolvedValueOnce(stored(9));
    await page.run("resend", 3);
    expect(bodies()[1]).toEqual(bodies()[0]);
    expect(versions()).toEqual([7, 7, 8]);
    // The server refuses an upload on changed texts without this marker (CODE branch review B1).
    expect(bodies().map((body) => body.keeps_opening_version)).toEqual([true, true, true]);
    expect(page.upload()).toMatchObject({ shown: false, session: null, refused: [] });
  });

  it("FS12 a resend that gets STALE_VERSION did not store the file, so it ends the session too", async () => {
    const page = mount();
    page.choose(7, "a.pdf", "b.pdf");
    uploadMock.mockResolvedValueOnce(stored(8)).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await page.run("send", 2);
    uploadMock.mockRejectedValueOnce(refusal("STALE_VERSION"));
    await page.run("resend", 3);
    expect(page.upload()).toMatchObject({ shown: false, session: null, uncertain: false, refused: [{ stored: 1, total: 2 }] });
  });

  it("another refusal keeps the dialog and its files", async () => {
    const page = mount();
    page.choose(7, "a.pdf");
    uploadMock.mockRejectedValueOnce(refusal("QC_ATTACHMENT_LOCKED"));
    await page.run("send", 1);
    expect(page.upload()).toMatchObject({ shown: true, refused: [], problem: { message: "QC_ATTACHMENT_LOCKED" } });
    expect(page.upload().session?.files).toHaveLength(1);
  });
});

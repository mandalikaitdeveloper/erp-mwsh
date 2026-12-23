/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";

// A sent save keeps its lot until its answer is shown, and the next lot opens on its own draft (full-inspection BR20, AC45; FS12). The detail of
// the page changes while the answer waits. incoming-count-stage.test.tsx has the same cases for Cek Kuantitas. A map stands in for IndexedDB.
const drafts = new Map<string, Record<string, unknown>>();
vi.mock("@/lib/draft-store", () => ({
  readDraft: async (key: string, parse: (value: unknown) => object | null) => ({ available: true, value: drafts.has(key) ? parse(structuredClone(drafts.get(key))) : null }),
  writeDraft: async (key: string, value: Record<string, unknown>) => { drafts.set(key, structuredClone(value)); return true; },
  removeDraft: async (key: string) => { drafts.delete(key); return true; },
}));
const { decideMock, decideFinalMock } = vi.hoisted(() => ({ decideMock: vi.fn(), decideFinalMock: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming-decision.service", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/incoming-decision.service")>(), decide: decideMock, decideFinal: decideFinalMock,
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...await original<typeof import("@tanstack/react-router")>(), useBlocker: () => ({ status: "idle" }),
}));

import * as incomingService from "@/features/qc/incoming/incoming.service";
import { ApiClientError } from "@/lib/api";
import { incomingWith, planFields, wireDecision, wireLot } from "./decision.fixtures";
import { click, field, openDecision, openFinal, total, type, typeTotal } from "./decision.render";

type Wire = Record<string, unknown>;
const RESTORED = "Isian terakhir dipulihkan.";
const RESTART = "Mulai dari awal";
const UNKNOWN = "Status penyimpanan belum pasti";
const settled = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const stale = () => new ApiClientError(409, "Versi lama", { code: "STALE_VERSION" });
const dialogText = () => screen.getByRole("dialog").textContent ?? "";
const button = (name: string) => screen.queryByRole<HTMLButtonElement>("button", { name });
const draftLots = () => [...drafts.keys()].map((key) => key.split(":").at(-1));
/** A request whose answer the test gives later. */
function waitingAnswer(mock: typeof decideMock) {
  let refuse: (error: unknown) => void = () => {};
  mock.mockReturnValueOnce(new Promise((_resolve, reject) => { refuse = reject; }));
  return (error: unknown) => act(async () => { refuse(error); await Promise.resolve(); });
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.spyOn(incomingService, "destinationWarehouses").mockResolvedValue([{ slug: "wh-rm", name: "Gudang RM", kind: "RM" }]);
  drafts.clear();
});
afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); });

const released = (slug: string) => wireDecision(`qcd-${slug}`, { result: "RELEASED", sample_defect_qty: 0, sampling_plan: planFields });
const ready = (slug: string) => wireLot(slug, { version: 3, sampling_plan: planFields, decisions: [released(slug)] });
const A = "lot-0012";
const B = "lot-0013";

describe("Keputusan Akhir keeps the lot of its sent save (F1)", () => {
  const GONE = "Lot LOT-0012 tidak menunggu keputusan akhir lagi. Isian lot itu belum tersimpan. Periksa statusnya di halaman Incoming.";
  const sample = () => within(screen.getByRole("group", { name: "Sampel QC" }));
  const entries = () => [field("Jumlah", sample()).value, field("Keterangan", sample()).value, field(/^Catatan/).value];
  const TYPED = ["8", "Uji segel", "Catatan lot A"];
  const enter = () => {
    type("Jumlah", "8", sample());
    type("Keterangan", "Uji segel", sample());
    type(/^Catatan/, "Catatan lot A");
  };
  /** QC sends lot A. Another user decided it, and the page learns that before the answer of this save. */
  async function sendA(next: Wire[]) {
    const refuse = waitingAnswer(decideFinalMock);
    const view = await openFinal(incomingWith([ready(A), ready(B)]));
    enter();
    click("Simpan");
    await waitFor(() => expect(decideFinalMock).toHaveBeenCalledTimes(1));
    view.update(incomingWith(next, { version: 4 }));
    await settled();
    return { ...view, refuse };
  }
  const keepsA = () => {
    expect(dialogText()).toContain("LOT-0012");
    expect(entries()).toEqual(TYPED);
    expect(field("Jumlah", sample()).matches(":disabled")).toBe(true);
    expect(screen.queryByText(GONE)).toBeNull();
  };

  it("with another lot: A stays until the 409, then B opens empty with the message, and no entry of A goes out for B", async () => {
    const { refuse } = await sendA([ready(B)]);
    keepsA();
    await refuse(stale());
    expect(await screen.findByText(GONE)).toBeTruthy();
    await settled();
    expect(screen.getByText(/^LOT-0013 · /)).toBeTruthy();
    expect(entries()).toEqual(["", "", ""]);
    expect(screen.queryByText(RESTORED)).toBeNull();
    expect(draftLots()).toEqual([A]);

    decideFinalMock.mockResolvedValueOnce({ ...incomingWith([]), version: 5 });
    click("Simpan");
    await waitFor(() => expect(decideFinalMock).toHaveBeenCalledTimes(2));
    expect(decideFinalMock.mock.calls[1]![1]).toEqual({
      expected_version: 4, lot_slug: B, expected_lot_version: 3, idempotency_key: expect.any(String), destination_warehouse_slug: "wh-rm",
    });
  });

  it("without another lot: A stays until the 409, then the closing text has the message", async () => {
    const { refuse } = await sendA([]);
    keepsA();
    await refuse(stale());
    expect((await screen.findByRole("alert")).textContent).toBe(GONE);
    expect(dialogText()).toContain("Tidak ada lot yang menunggu keputusan akhir.");
    expect(button("Simpan")).toBeNull();
  });

  it("with a stored draft of B: B opens on that draft", async () => {
    const { refuse } = await sendA([ready(B)]);
    keepsA();
    const [key, ofA] = [...drafts][0]!;
    drafts.set(key.replace(A, B), { ...ofA, notes: "Catatan lot B" });
    await refuse(stale());
    expect(await screen.findByText(RESTORED)).toBeTruthy();
    expect(screen.getByText(GONE)).toBeTruthy();
    expect(entries()).toEqual(["8", "Uji segel", "Catatan lot B"]);
  });

  it("a refusal before the page loads the change shows at A first, then the message goes with B", async () => {
    decideFinalMock.mockRejectedValueOnce(stale());
    const { update } = await openFinal(incomingWith([ready(A), ready(B)]));
    enter();
    click("Simpan");
    await screen.findByText("Data Incoming berubah. Periksa lagi isian Anda.");
    expect(entries()).toEqual(TYPED);
    expect(screen.queryByText(GONE)).toBeNull();
    update(incomingWith([ready(B)], { version: 4 }));
    expect(await screen.findByText(GONE)).toBeTruthy();
    await settled();
    expect(entries()).toEqual(["", "", ""]);
  });

  it("a lost answer keeps A after a close and a new open, and a refused resend then shows the message", async () => {
    decideFinalMock.mockRejectedValueOnce(new TypeError("Lost")).mockRejectedValueOnce(stale());
    const { update } = await openFinal(incomingWith([ready(A), ready(B)]));
    enter();
    click("Simpan");
    await screen.findByText(UNKNOWN);
    const next = incomingWith([ready(B)], { version: 4 });
    update(next, false);
    update(next);
    await settled();
    keepsA();
    click("Kirim Ulang");
    expect(await screen.findByText(GONE)).toBeTruthy();
    await settled();
    expect(entries()).toEqual(["", "", ""]);
  });

  describe("Mulai dari awal of a restored draft (F2)", () => {
    async function restored() {
      await openFinal(incomingWith([ready(A)]));
      enter();
      cleanup();
      await openFinal(incomingWith([ready(A)]));
      await screen.findByText(RESTORED);
      expect(button(RESTART)).toBeTruthy();
    }

    it("is not there while the save waits; a refusal brings it back with the entries", async () => {
      const refuse = waitingAnswer(decideFinalMock);
      await restored();
      click("Simpan");
      await waitFor(() => expect(decideFinalMock).toHaveBeenCalledTimes(1));
      expect(button(RESTART)).toBeNull();
      expect(entries()).toEqual(TYPED);
      await refuse(new ApiClientError(409, "Gudang tujuan sudah diarsipkan", { code: "WAREHOUSE_ARCHIVED" }));
      await screen.findByText("Gudang tujuan sudah diarsipkan");
      expect(entries()).toEqual(TYPED);
      expect(draftLots()).toEqual([A]);
      click(RESTART);
      await waitFor(() => expect(entries()).toEqual(["", "", ""]));
      await waitFor(() => expect(drafts.size).toBe(0));
    });

    it("is not there after a lost answer", async () => {
      decideFinalMock.mockRejectedValueOnce(new TypeError("Lost"));
      await restored();
      click("Simpan");
      await screen.findByText(UNKNOWN);
      expect(button(RESTART)).toBeNull();
      expect(entries()).toEqual(TYPED);
      expect(draftLots()).toEqual([A]);
    });
  });
});

describe("Cek Kualitas keeps the lot of its sent save (F1)", () => {
  const open = (slug: string) => wireLot(slug);
  const notes = () => field(/^Catatan/).value;
  async function sendA() {
    const refuse = waitingAnswer(decideMock);
    const view = await openDecision(incomingWith([open(A), open(B)]));
    typeTotal("0");
    type(/^Catatan/, "Catatan lot A");
    click("Simpan");
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(1));
    return { ...view, refuse };
  }
  const next = () => incomingWith([ready(A), open(B)], { version: 4 });
  const keepsA = () => {
    expect(dialogText()).toContain("LOT-0012");
    expect([total().value, notes()]).toEqual(["0", "Catatan lot A"]);
  };

  it.each([["no draft", null], ["its own draft", "Catatan lot B"]] as const)("A stays through the 409 until QC takes the new data; B then opens with %s", async (_name, ofB) => {
    const { update, refuse } = await sendA();
    update(next());
    await settled();
    keepsA();
    expect(total().matches(":disabled")).toBe(true);
    const [key, ofA] = [...drafts][0]!;
    if (ofB) drafts.set(key.replace(A, B), { ...ofA, notes: ofB, origin: { lot: B, stage: "CHECK", hold: null } });
    await refuse(new ApiClientError(409, "Data sudah berubah. Muat ulang.", { code: "STALE_VERSION" }));
    await screen.findByText("Data sudah berubah. Muat ulang.");
    keepsA();
    click("Tampilkan Rencana Terbaru");
    await settled();
    expect(dialogText()).toContain("LOT-0013");
    expect([total().value, notes()]).toEqual(ofB ? ["0", ofB] : ["", ""]);
  });

  it("a dialog that opens again while the answer waits shows A, and the refusal of A never shows at B", async () => {
    const { update, refuse } = await sendA();
    update(next(), false);
    update(next());
    await settled();
    keepsA();
    await refuse(new ApiClientError(409, "Data sudah berubah. Muat ulang.", { code: "STALE_VERSION" }));
    await screen.findByText("Data sudah berubah. Muat ulang.");
    keepsA();
  });
});

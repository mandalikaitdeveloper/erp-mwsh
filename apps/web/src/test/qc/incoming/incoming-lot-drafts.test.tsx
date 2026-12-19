/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";

// jsdom has no IndexedDB, so a map stands in for the browser storage (lib/draft-store.test.ts covers the storage itself).
const drafts = new Map<string, object>();
vi.mock("@/lib/draft-store", () => ({
  readDraft: async (key: string, parse: (value: unknown) => object | null) => ({ available: true, value: drafts.has(key) ? parse(structuredClone(drafts.get(key))) : null }),
  writeDraft: async (key: string, value: object) => { drafts.set(key, structuredClone(value)); return true; },
  removeDraft: async (key: string) => { drafts.delete(key); return true; },
}));
const { countMock, decideMock, decideFinalMock } = vi.hoisted(() => ({ countMock: vi.fn(), decideMock: vi.fn(), decideFinalMock: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming-count.service", () => ({ count: countMock, correctCount: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming.service", () => ({ detail: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming-decision.service", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/incoming-decision.service")>(), decide: decideMock, decideFinal: decideFinalMock,
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...await original<typeof import("@tanstack/react-router")>(), useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }),
}));

import { incomingWith, planFields, wireDecision, wireLot } from "./decision.fixtures";
import { click, field, fillDefect, line, openDecision, openFinal, pick, total, type, typeTotal } from "./decision.render";
import { countIncoming, countLot, openCount } from "./render-count-dialog";

const RESTORED = "Isian terakhir dipulihkan.";
const sampleQc = () => within(screen.getByRole("group", { name: "Sampel QC" }));
const checked = () => incomingWith([wireLot("lot-0012", { sampling_plan: planFields, decisions: [wireDecision("qcd-1", { result: "RELEASED", good_qty: 0, reject_qty: 0, sample_defect_qty: 0 })] })]);

/** One row per form: how it opens, what QC types, how the entries read back, and its save. */
const forms = [
  {
    name: "Cek Kuantitas", open: () => void openCount(countIncoming([countLot("a", 1_000)])), save: "Simpan", close: "Batal", sent: countMock, finish: () => {},
    enter: async () => { type("Isi per Box", "25"); type("Jumlah Box Fisik", "40"); },
    values: () => [field("Isi per Box").value, field("Jumlah Box Fisik").value], typed: ["25", "40"], blank: ["", ""],
  },
  {
    name: "Cek Kualitas", open: () => void openDecision(incomingWith([wireLot("lot-0012")])), save: "Simpan", close: "Batal", sent: decideMock, finish: () => pick("Release"),
    enter: async () => { typeTotal("2"); await fillDefect(1, "2", "Bocor"); },
    values: () => [total().value, screen.queryByRole("group", { name: "Issue 1" }) && line(1).getByRole<HTMLInputElement>("textbox", { name: /^Keterangan/ }).value], typed: ["2", "Bocor"], blank: ["", null],
  },
  {
    name: "Keputusan Akhir", open: () => void openFinal(checked()), save: "Simpan & Transfer", close: "Tutup", sent: decideFinalMock, finish: () => {},
    enter: async () => { type("Jumlah", "8", sampleQc()); type("Keterangan", "Uji segel", sampleQc()); },
    values: () => [field("Jumlah", sampleQc()).value, field("Keterangan", sampleQc()).value], typed: ["8", "Uji segel"], blank: ["", ""],
  },
];
const footerClose = (close: string) => screen.getAllByRole("button", { name: close }).find((button) => button.textContent === close);
/** The read of the storage ends, so the form knows that its entries stay on this device. Keputusan Akhir then says "Tutup" in place of "Batal". */
const kept = async (close: string) => {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  await waitFor(() => expect(footerClose(close)).toBeDefined());
};

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
  drafts.clear();
});
afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); });

describe.each(forms)("$name keeps its entries on this device (final-decision BR21)", ({ open, enter, values, typed, blank, save, close, sent, finish }) => {
  const visit = async () => {
    open();
    await kept(close);
  };

  it("AC22 a close asks nothing, and the next open shows the entries", async () => {
    await visit();
    expect(screen.queryByText(RESTORED)).toBeNull();
    await enter();
    footerClose(close)!.click();
    expect(screen.queryByRole("dialog", { name: "Buang perubahan?" })).toBeNull();
    cleanup();

    await visit();
    expect(await screen.findByText(RESTORED)).toBeTruthy();
    expect(values()).toEqual(typed);
  });

  it("'Mulai dari awal' empties the form and forgets the entries", async () => {
    await visit();
    await enter();
    cleanup();
    await visit();
    click("Mulai dari awal");
    await waitFor(() => expect(values()).toEqual(blank));
    expect(screen.queryByText(RESTORED)).toBeNull();
    cleanup();
    expect(drafts.size).toBe(0);
  });

  it("AC23 a saved form leaves no entries behind, and a refused one keeps them", async () => {
    sent.mockRejectedValueOnce(new TypeError("Lost"));
    await visit();
    await enter();
    finish();
    click(save);
    await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
    sent.mockResolvedValue({ ...checked(), version: 4 });
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Kirim Ulang" }).length).toBeGreaterThan(0));
    expect(drafts.size).toBe(1);
    within(screen.getByRole("dialog")).getByRole("button", { name: "Kirim Ulang" }).click();
    await waitFor(() => expect(sent).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(drafts.size).toBe(0));
    cleanup();
    expect(drafts.size).toBe(0);
  });
});

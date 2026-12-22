/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";

// jsdom has no IndexedDB, so a map stands in for the browser storage (lib/draft-store.test.ts covers the storage itself).
const drafts = new Map<string, object>();
/** Null answers a read at once. A list holds each started read, and the test ends it. */
const storage: { reads: (() => void)[] | null; fails: boolean } = { reads: null, fails: false };
vi.mock("@/lib/draft-store", () => ({
  readDraft: async (key: string, parse: (value: unknown) => object | null) => {
    const value = drafts.has(key) ? parse(structuredClone(drafts.get(key))) : null;
    if (storage.reads) await new Promise<void>((end) => { storage.reads!.push(end); });
    return storage.fails ? { available: false, value: null } : { available: true, value };
  },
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

import { incomingWith, planFields, wireBaFile, wireDecision, wireHold, wireLot } from "./decision.fixtures";
import { click, field, fillDefect, line, openDecision, openFinal, pick, total, type, typeTotal } from "./decision.render";
import { countIncoming, countLot, openCount } from "./render-count-dialog";

const RESTORED = "Isian terakhir dipulihkan.";
const sampleQc = () => within(screen.getByRole("group", { name: "Sampel QC" }));
const FAILED = "Isian terakhir gagal dimuat. Form dibuka kosong.";
const LOADING = "Memuat data";
const checkedLot = (slug: string) => wireLot(slug, { sampling_plan: planFields, decisions: [wireDecision("qcd-1", { result: "RELEASED", good_qty: 0, reject_qty: 0, sample_defect_qty: 0 })] });
const checked = () => incomingWith([checkedLot("lot-0012")]);

/** One row per form: how it opens, what QC types, how the entries read back, and its save. */
const forms = [
  {
    name: "Cek Kuantitas", open: (): Promise<unknown> => openCount(countIncoming([countLot("a", 1_000)])), two: (): Promise<unknown> => openCount(countIncoming([countLot("a", 1_000), countLot("b", 1_000)])), save: "Simpan", close: "Batal", sent: countMock, finish: () => {},
    enter: async () => { type("Isi per Box", "25"); type("Jumlah Box Fisik", "40"); },
    values: () => [field("Isi per Box").value, field("Jumlah Box Fisik").value], typed: ["25", "40"], blank: ["", ""],
  },
  {
    name: "Cek Kualitas", open: (): Promise<unknown> => openDecision(incomingWith([wireLot("lot-0012")])), two: (): Promise<unknown> => openDecision(incomingWith([wireLot("lot-0012"), wireLot("lot-0013")])), save: "Simpan", close: "Batal", sent: decideMock, finish: () => pick("Release"),
    enter: async () => { typeTotal("2"); await fillDefect(1, "2", "Bocor"); },
    values: () => [total().value, screen.queryByRole("group", { name: "Issue 1" }) && line(1).getByRole<HTMLInputElement>("textbox", { name: /^Keterangan/ }).value], typed: ["2", "Bocor"], blank: ["", null],
  },
  {
    name: "Keputusan Akhir", open: (): Promise<unknown> => openFinal(checked()), two: (): Promise<unknown> => openFinal(incomingWith([checkedLot("lot-0012"), checkedLot("lot-0013")])), save: "Simpan", close: "Tutup", sent: decideFinalMock, finish: () => {},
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

/** A read starts after the last write of its lot. */
const endRead = (index: number) => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); storage.reads![index]!(); });
/** Longer than the delay of a write. */
const pause = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 350)); });
/** The loading state of a form (BR20): no field, and no save. */
const loads = (save: string) => {
  expect(screen.getByLabelText(LOADING)).toBeTruthy();
  expect(screen.queryAllByRole("textbox")).toEqual([]);
  expect(screen.queryAllByRole("radio")).toEqual([]);
  expect(screen.getByRole<HTMLButtonElement>("button", { name: save }).disabled).toBe(true);
};
const chooseLot = (position: number) => {
  fireEvent.keyDown(screen.getByRole("combobox", { name: /^Lot \d dari 2$/ }), { key: "Enter" });
  fireEvent.click(screen.getAllByRole("option")[position - 1]!);
};

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
  drafts.clear();
  Object.assign(storage, { reads: null, fails: false });
});
afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); });

describe.each(forms)("$name keeps its entries on this device (final-decision BR21)", ({ open, two, enter, values, typed, blank, save, close, sent, finish }) => {
  const visit = async () => {
    await open();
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

  it("AC45 the form shows its loading state until the draft is read: it takes no entry, sends nothing, and writes nothing", async () => {
    await visit();
    await enter();
    cleanup();
    const before = structuredClone([...drafts]);
    storage.reads = [];
    await open();
    loads(save);
    fireEvent.submit(screen.getByRole("dialog").querySelector("form")!);
    await pause();
    loads(save);
    expect(sent).not.toHaveBeenCalled();
    expect([...drafts]).toEqual(before);

    await endRead(0);
    expect(screen.queryByLabelText(LOADING)).toBeNull();
    expect(screen.getByText(RESTORED)).toBeTruthy();
    expect(values()).toEqual(typed);
    // The first field takes the focus that the loading form could not.
    expect(document.activeElement?.closest("fieldset")).toBeTruthy();
    click("Mulai dari awal");
    await waitFor(() => expect(values()).toEqual(blank));
    await waitFor(() => expect(drafts.size).toBe(0));
});

  it("AC45 a close during the read asks nothing and leaves the draft as it was", async () => {
    await visit();
    await enter();
    cleanup();
    const before = structuredClone([...drafts]);
    storage.reads = [];
    await open();
    screen.getAllByRole("button", { name: /^(Batal|Tutup)$/ })[0]!.click();
    expect(screen.queryByRole("dialog", { name: "Buang perubahan?" })).toBeNull();
    cleanup();
    await endRead(0);
    await pause();
    expect([...drafts]).toEqual(before);
  });

  it("AC45 lot A, B, and A again during the read leaves both drafts, and A shows its own entries", async () => {
    await two();
    await kept(close);
    await enter();
    cleanup();
    const before = structuredClone([...drafts]);
    expect(before).toHaveLength(1);
    storage.reads = [];
    await two();
    chooseLot(2);
    loads(save);
    chooseLot(1);
    loads(save);
    await pause();
    expect([...drafts]).toEqual(before);
    for (let index = 0; index < storage.reads.length; index += 1) await endRead(index);
    expect(values()).toEqual(typed);
    expect(screen.getByText(RESTORED)).toBeTruthy();
    expect([...drafts]).toEqual(before);
  });

  it("AC45 a read that fails opens the form empty with a message, and the form takes entries", async () => {
    storage.fails = true;
    storage.reads = [];
    await open();
    loads(save);
    expect(screen.queryByText(FAILED)).toBeNull();
    await endRead(0);
    expect(screen.getByText(FAILED).getAttribute("role")).toBe("status");
    expect(values()).toEqual(blank);
    await enter();
    expect(values()).toEqual(typed);
  });
});

describe("a restored Tolak seluruh lot waits for the supplier batch (final-decision BR43, ui.md → Batch gate)", () => {
  const heldIncoming = (supplier_batch: string | null) => incomingWith([wireLot("lot-0012", {
    version: 3, quality_status: "HOLD", decisions: [wireHold([wireBaFile()])], sampling_plan: planFields, supplier_batch,
  })]);

  it("AC59 the restored choice shows the Alert, its save is off, and Enter sends nothing", async () => {
    // The entries of an earlier visit, while the lot still showed a batch.
    await openDecision(heldIncoming("B-2411"));
    await kept("Tutup");
    pick("Tolak seluruh lot");
    footerClose("Tutup")!.click();
    cleanup();

    await openDecision(heldIncoming(null));
    expect(await screen.findByText(RESTORED)).toBeTruthy();
    await waitFor(() => expect(screen.getByRole("radio", { name: "Tolak seluruh lot" }).getAttribute("aria-checked")).toBe("true"));
    const alerts = screen.getAllByRole("alert").map((alert) => alert.textContent).join(" ");
    expect(alerts).toContain("Batch supplier belum diisi");
    expect(alerts).toContain("LOT-0012");
    expect(alerts).toContain("Ubah Terima Fisik");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Simpan" }).disabled).toBe(true);
    fireEvent.submit(screen.getByRole("radio", { name: "Tolak seluruh lot" }).closest("form")!);
    await waitFor(() => expect(document.activeElement?.textContent).toContain("Batch supplier belum diisi"));
    expect(decideMock).not.toHaveBeenCalled();
  });

  // FE1-01: a count correction can keep the HOLD and clear counted_at, so the rejection is no longer offered (BR28).
  it.each([["B-2411", false], [null, true]] as const)("a restored choice on a lot without its count (batch %s) sends nothing on Save or Enter", async (batch, alert) => {
    await openDecision(heldIncoming("B-2411"));
    await kept("Tutup");
    pick("Tolak seluruh lot");
    footerClose("Tutup")!.click();
    cleanup();

    await openDecision(incomingWith([wireLot("lot-0012", {
      version: 3, quality_status: "HOLD", decisions: [wireHold([wireBaFile()])], sampling_plan: planFields, supplier_batch: batch, counted_at: null,
    })]));
    expect(await screen.findByText(RESTORED)).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "Tolak seluruh lot" })).toBeNull();
    expect(screen.queryAllByRole("alert").some((shown) => shown.textContent?.includes("Batch supplier belum diisi"))).toBe(alert);
    fireEvent.submit(screen.getByRole("radio", { name: "Release" }).closest("form")!);
    expect(await screen.findByText("Pilih tindakan untuk lot ini")).toBeTruthy();
    click("Simpan");
    await waitFor(() => expect(screen.getByText("Pilih tindakan untuk lot ini")).toBeTruthy());
    expect(decideMock).not.toHaveBeenCalled();
  });
});

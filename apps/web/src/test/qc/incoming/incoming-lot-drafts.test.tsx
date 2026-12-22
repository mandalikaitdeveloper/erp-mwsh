/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";

// jsdom has no IndexedDB, so a map stands in for the browser storage (lib/draft-store.test.ts covers the storage itself).
const drafts = new Map<string, object>();
/** Null answers a read at once. A list holds each started read, and the test ends it. */
const storage: { reads: (() => void)[] | null } = { reads: null };
vi.mock("@/lib/draft-store", () => ({
  readDraft: async (key: string, parse: (value: unknown) => object | null) => {
    const value = drafts.has(key) ? parse(structuredClone(drafts.get(key))) : null;
    if (storage.reads) await new Promise<void>((end) => { storage.reads!.push(end); });
    return { available: true, value };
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

import { ApiClientError } from "@/lib/api";
import { incomingWith, planFields, wireBaFile, wireDecision, wireHold, wireLot } from "./decision.fixtures";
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
    name: "Keputusan Akhir", open: () => void openFinal(checked()), save: "Simpan", close: "Tutup", sent: decideFinalMock, finish: () => {},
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
  storage.reads = null;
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

  it("FE-r3 F1 a save that loses its answer before the read ends keeps its entries through a lost session", async () => {
    storage.reads = [];
    sent.mockRejectedValueOnce(new TypeError("Lost"));
    open();
    await enter();
    finish();
    click(save);
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Kirim Ulang" }).length).toBeGreaterThan(0));
    expect(storage.reads).toHaveLength(1);
    expect(drafts.size).toBe(1);
    await act(async () => { storage.reads![0]!(); });
    expect(values()).toEqual(typed);
    expect(screen.queryByText(RESTORED)).toBeNull();
    cleanup();

    storage.reads = null;
    await visit();
    expect(await screen.findByText(RESTORED)).toBeTruthy();
    expect(values()).toEqual(typed);
  });
});

describe("FE-r3 F3 Keputusan Akhir sends its start values while a draft waits (FF06, N12)", () => {
  const CHANGED = "Data Incoming berubah. Periksa lagi isian Anda.";
  const sample = () => field("Jumlah", sampleQc()).value;
  /** An earlier visit leaves 8 samples. The next one saves without typing, before its read ends. */
  async function sendWithoutTyping() {
    const [, , final] = forms;
    final!.open();
    await kept("Tutup");
    await final!.enter();
    cleanup();
    expect(drafts.size).toBe(1);
    storage.reads = [];
    let refuse: () => void = () => {};
    decideFinalMock.mockReturnValueOnce(new Promise((_resolve, reject) => { refuse = () => reject(new ApiClientError(409, "Versi lama", { code: "STALE_VERSION" })); }));
    final!.open();
    // The fixture has its warehouse, so a save without a sample is valid.
    click("Simpan");
    await waitFor(() => expect(decideFinalMock).toHaveBeenCalledTimes(1));
    return { refuse: () => act(async () => { refuse(); }), endRead: () => act(async () => { storage.reads![0]!(); }) };
  }

  it.each(["during the send", "after the refusal"])("a read that ends %s keeps the message and the values", async (when) => {
    const { refuse, endRead } = await sendWithoutTyping();
    if (when === "during the send") await endRead();
    expect(sample()).toBe("");
    await refuse();
    await screen.findByText(CHANGED);
    if (when === "after the refusal") await endRead();
    expect(screen.getByText(CHANGED)).toBeTruthy();
    expect(sample()).toBe("");
    expect(screen.queryByText(RESTORED)).toBeNull();
    cleanup();
    expect(JSON.stringify([...drafts.values()])).toContain("Uji segel");
  });
});

describe("a restored Tolak seluruh lot waits for the supplier batch (final-decision BR43, ui.md → Batch gate)", () => {
  const heldIncoming = (supplier_batch: string | null) => incomingWith([wireLot("lot-0012", {
    version: 3, quality_status: "HOLD", decisions: [wireHold([wireBaFile()])], sampling_plan: planFields, supplier_batch,
  })]);

  it("AC59 the restored choice shows the Alert, its save is off, and Enter sends nothing", async () => {
    // The entries of an earlier visit, while the lot still showed a batch.
    openDecision(heldIncoming("B-2411"));
    await kept("Tutup");
    pick("Tolak seluruh lot");
    footerClose("Tutup")!.click();
    cleanup();

    openDecision(heldIncoming(null));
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
    openDecision(heldIncoming("B-2411"));
    await kept("Tutup");
    pick("Tolak seluruh lot");
    footerClose("Tutup")!.click();
    cleanup();

    openDecision(incomingWith([wireLot("lot-0012", {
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

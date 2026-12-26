/** @vitest-environment jsdom */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// "Hitung 100%" of Cek Kuantitas (docs/modules/qc/full-inspection/ui.md). The lot of README → Acceptance criteria: 1.000 pcs in 40 boxes of
// 25, of which the count opens 8. "Staff" has no release key.

vi.mock("@tanstack/react-router", () => ({ useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }) }));
vi.mock("@/features/qc/incoming/incoming-count.service", () => ({ count: vi.fn(), correctCount: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming.service", () => ({ detail: vi.fn() }));
// jsdom has no IndexedDB, so a map stands in for the entries that stay on the device.
const drafts = new Map<string, object>();
vi.mock("@/lib/draft-store", () => ({
  readDraft: async (key: string, parse: (value: unknown) => object | null) => ({ available: true, value: drafts.has(key) ? parse(structuredClone(drafts.get(key))) : null }),
  writeDraft: async (key: string, value: object) => { drafts.set(key, structuredClone(value)); return true; },
  removeDraft: async (key: string) => { drafts.delete(key); return true; },
}));

import { ApiClientError } from "@/lib/api";
import * as incomingCountService from "@/features/qc/incoming/incoming-count.service";
import { wireCount } from "./decision.fixtures";
import { choose, click, countIncoming, countLot, dialog, dialogText, field, openCount, openedBoxCount, text, type } from "./render-count-dialog";

type Wire = Record<string, unknown>;
const FULL = "Hitung 100%";
const RESULT = "Hasil Hitung 100%";
const WITHOUT = "Putuskan tanpa hasil";
const HINT = "Semua box dibuka dan dihitung. Lot ditahan dan Berita Acara dibuat.";
const ALL_BOXES = "Semua box dibuka: 40 box";
const STAFF = ["qc:incoming:read", "qc:incoming:count", "qc:category:local:read", "purchase:po:local:receive"];
const KEPALA = [...STAFF, "qc:incoming:release"];

const count = vi.mocked(incomingCountService.count);
const correctCount = vi.mocked(incomingCountService.correctCount);
const sent = (call = 0) => count.mock.calls[call]?.[1].count_items[0];

const order = { at_check: true, reason: null, created_by: "qc@example.com", created_at: "2026-12-16T03:00:00.000Z" };
/** The count of 998 that ended in "Hitung 100%". */
const orderedHold = (fields: Wire = {}) => wireCount("c-1", { outcome: "HOLD", ba_number: "KTS-202612-00001", full_inspection: order, ...fields });
const boxes = (content: number, total: number) => ({ packing_lines: [{ box_content_qty: content, box_count: total }] });
const fresh = () => countIncoming([countLot("a", 1_000, boxes(25, 40))]);
const waiting = (hold = orderedHold()) => countIncoming([countLot("a", 1_000, { ...boxes(25, 40), version: 3, counts: [hold] })]);
const done = () => countIncoming([countLot("a", 1_000, { version: 4, counted_at: "2026-12-16T04:00:00.000Z", counts: [orderedHold(), wireCount("c-2", { full_count: true, opened_box_count: 40 })] })], "PCS", 4);

const openStaff = (incoming = fresh()) => openCount(incoming, { kind: "COUNT" }, STAFF);
const openResult = (grants = STAFF, incoming = waiting()) => openCount(incoming, { kind: "COUNT" }, grants);
/** Types the boxes and the pcs of one row of "Issue". */
const issue = (place: number, count_of_boxes: string, pcs: string) => {
  const row = within(dialog().getByRole("group", { name: `Issue ${place}` }));
  fireEvent.change(row.getByRole("textbox", { name: /^Jumlah Box/ }), { target: { value: count_of_boxes } });
  fireEvent.change(row.getByRole("textbox", { name: /per Box$/ }), { target: { value: pcs } });
};
const radios = () => dialog().queryAllByRole("radio").map((radio) => text(radio.parentElement));
const checked = (name: string) => dialog().getByRole("radio", { name }).getAttribute("aria-checked");
const button = (name: string) => dialog().queryByRole("button", { name });
const weights = () => dialog().queryAllByRole("textbox", { name: /^Berat Bersih Box/ });

beforeEach(() => {
  vi.resetAllMocks();
  drafts.clear();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
  count.mockResolvedValue(done());
  correctCount.mockResolvedValue(done());
});

describe("the choice Hitung 100% of Cek Kuantitas", () => {
  it("AC2 staff save a count of 998 as Hitung 100%, between Cek ulang and Hold, and the dialog closes", async () => {
    await openStaff();
    issue(1, "1", "23");
    expect(radios()).toEqual(["Cek ulang", FULL, "Hold", "Release"]);
    choose(FULL);
    expect([checked(FULL), checked("Hold")]).toEqual(["true", "false"]);
    expect(dialogText()).toContain(HINT);
    click("Simpan");
    await waitFor(() => expect(sent()).toEqual({
      lot_slug: "a", expected_lot_version: 2, outcome: "HOLD", full_inspection: true, opened_box_count: 8,
      box_lines: [{ box_content_qty: 25, box_count: 40, has_remainder_box: false }], findings: [{ line_position: 1, box_count: 1, content_qty: 23 }],
    }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("a change from Hitung 100% to Hold sends a plain Hold", async () => {
    await openStaff();
    issue(1, "1", "23");
    choose(FULL);
    choose("Hold");
    expect([checked(FULL), checked("Hold")]).toEqual(["false", "true"]);
    expect(dialogText()).not.toContain(HINT);
    click("Simpan");
    await waitFor(() => expect(sent()).toMatchObject({ outcome: "HOLD" }));
    expect(sent()).not.toHaveProperty("full_inspection");
  });

  it("AC5 a lot of 3 boxes with a shortage has no Hitung 100%, because the count opened every box", async () => {
    await openStaff(countIncoming([countLot("a", 75, boxes(25, 3))]));
    issue(1, "1", "23");
    expect(radios()).toEqual(["Cek ulang", "Hold", "Release"]);
  });

  it("BR4 a chosen Hitung 100% that the new boxes no longer offer asks for a choice again", async () => {
    await openStaff(countIncoming([countLot("a", 1_000)]));
    type("Isi per Box", "25");
    type("Jumlah Box Fisik", "30");
    choose(FULL);
    type("Jumlah Box Fisik", "2");
    expect(radios()).toEqual(["Cek ulang", "Hold", "Release"]);
    expect(dialogText()).not.toContain(HINT);
    expect(dialogText()).toContain("Ada selisih. Pilih kelanjutan lot ini.");
    click("Simpan");
    expect(await dialog().findByText("Pilih cek ulang, hold, atau release")).toBeDefined();
    expect(count).not.toHaveBeenCalled();
  });

  it.each([
    { total: 501, choices: ["Cek ulang", "Hold", "Release"] },
    { total: 500, choices: ["Cek ulang", FULL, "Hold", "Release"] },
  ])("AC29 a KG lot of $total boxes offers $choices", async ({ total, choices }) => {
    await openStaff(countIncoming([countLot("a", total, boxes(1, total))], "KG"));
    type("Berat Bersih Box 1", "0,5");
    expect(radios()).toEqual(choices);
  });

  it("AC32 shows why a count of 0 is refused while Cek Kualitas holds the lot, and keeps the entries", async () => {
    const refusal = "Lot ditahan di Cek Kualitas. Jumlah hitung tidak boleh 0.";
    count.mockRejectedValueOnce(new ApiClientError(400, refusal, { code: "QC_STATE_INVALID" }));
    await openStaff(countIncoming([countLot("a", 1_000)]));
    type("Isi per Box", "25");
    type("Jumlah Box Fisik", "0");
    choose("Release");
    click("Simpan");
    expect(text(await dialog().findByRole("alert"))).toBe(refusal);
    expect(field("Jumlah Box Fisik")).toHaveProperty("value", "0");
    expect(button("Kirim Ulang")).toBeNull();
  });
});

// full-inspection BR19 (A10): the 5 units of a "Cek ulang" of Cek Kualitas stay in the lot, so the count must leave more than them.
describe("AC44 the refusal Koreksi Cek ulang dulu", () => {
  const RECHECK_FIRST = "Koreksi Cek ulang dulu";
  const refused = () => new ApiClientError(400, RECHECK_FIRST, { code: "QC_STATE_INVALID" });

  it("a count of 5 shows it above Simpan, and keeps the entries", async () => {
    count.mockRejectedValueOnce(refused());
    await openStaff(countIncoming([countLot("a", 1_000)]));
    type("Isi per Box", "5");
    type("Jumlah Box Fisik", "1");
    choose("Release");
    click("Simpan");
    const alert = await dialog().findByRole("alert");
    expect(text(alert)).toBe(RECHECK_FIRST);
    expect(alert.compareDocumentPosition(button("Simpan")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(field("Jumlah Box Fisik")).toHaveProperty("value", "1");
    expect(button("Kirim Ulang")).toBeNull();
  });

  it("the reversal of a count shows it above Simpan Koreksi, and keeps the reason", async () => {
    correctCount.mockRejectedValueOnce(refused());
    await openCount(
      countIncoming([countLot("a", 1_000, { version: 4, counted_at: "2026-12-16T04:00:00.000Z", counts: [wireCount("c-1", { reason: "Dipakai segera" })] })]),
      { kind: "CORRECTION", sourceSlug: "c-1", lotSlug: "a" }, STAFF,
    );
    choose("Release");
    type("Alasan Koreksi", "Salah baca");
    click("Simpan Koreksi");
    const alert = await dialog().findByRole("alert");
    expect(text(alert)).toBe(RECHECK_FIRST);
    expect(alert.compareDocumentPosition(button("Simpan Koreksi")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(field("Alasan Koreksi")).toHaveProperty("value", "Salah baca");
    expect(button("Kirim Ulang")).toBeNull();
  });
});

describe("the dialog Hasil Hitung 100%", () => {
  it("AC10, AC11 opens the count form at once with all 40 boxes, the issues of the Hold, and no choice", async () => {
    await openResult();
    expect(screen.getByRole("dialog", { name: RESULT })).toBeDefined();
    expect(dialogText()).toContain("Hitung semua box lot, lalu isi hasilnya.");
    expect(dialogText()).toContain("Ditahan 1.000 PCS");
    expect(dialog().getAllByRole("tab").map(text)).toEqual(["Cek 1 · Hold", "Hasil Hitung"]);
    expect(openedBoxCount()).toBe("40 box");
    expect(dialogText()).toContain(ALL_BOXES);
    expect(dialogText()).toContain("Issue diisi dari Cek 1. Periksa lagi.");
    expect(dialog().queryByText("Kelanjutan lot")).toBeNull();
    expect(radios()).toEqual([]);
    expect(button("Mulai Cek 2")).toBeNull();
    expect(button("Batal")).not.toBeNull();
  });

  it("AC10 staff find 995 in 40 boxes: the shortage is 5, not 7, and the result ends the check", async () => {
    await openResult();
    click("Tambah Issue");
    issue(2, "1", "22");
    expect(dialogText()).toContain("Good 995 PCS · Issue 5 PCS");
    click("Simpan");
    await waitFor(() => expect(sent()).toEqual({
      lot_slug: "a", expected_lot_version: 3, outcome: "RELEASED", full_count: true, opened_box_count: 40,
      box_lines: [{ box_content_qty: 25, box_count: 40, has_remainder_box: false }],
      findings: [{ line_position: 1, box_count: 1, content_qty: 23 }, { line_position: 1, box_count: 1, content_qty: 22 }],
    }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("AC12 staff save the held 998 again without a reason", async () => {
    await openResult();
    expect(dialog().queryByRole("textbox", { name: /^Alasan/ })).toBeNull();
    click("Simpan");
    await waitFor(() => expect(sent()).toMatchObject({ outcome: "RELEASED", full_count: true, opened_box_count: 40 }));
    expect(sent()).not.toHaveProperty("release_reason");
  });

  it("a full count without a difference sends no outcome", async () => {
    await openResult();
    click("Hapus issue 1");
    expect(dialogText()).toContain("Good 1.000 PCS · Issue 0 PCS");
    click("Simpan");
    await waitFor(() => expect(sent()).toMatchObject({ full_count: true, findings: [] }));
    expect(sent()).not.toHaveProperty("outcome");
  });

  it("says that every box is opened also before the boxes can be read", async () => {
    await openResult();
    click("Jumlah box berbeda");
    type("Jumlah Box Fisik", "");
    expect(openedBoxCount()).toBe("—");
    expect(dialogText()).toContain("Terhitung otomatis: semua box dibuka.");
    expect(dialogText()).not.toContain("√");
  });

  it("a KG lot has one empty weight field per box, and sends each weight", async () => {
    const weighed = { position: 1, box_count: 1, content_qty: 24, tolerance_qty: 0.25, is_remainder_box: false, counted_content_qty: 24, effect_qty: -1, is_strong_shortage: true };
    const hold = orderedHold({
      expected_qty: 500, previous_qty: 500, actual_qty: 499, delta_qty: -1, opened_box_count: 6, minimum_opened_box_count: 6,
      box_lines: [{ position: 1, box_content_qty: 25, box_count: 20, remainder_qty: null, normal_box_count: 19, average_weight_qty: 24.83, is_average_below: true, findings: [weighed] }],
    });
    await openResult(STAFF, countIncoming([countLot("a", 500, { ...boxes(25, 20), version: 3, counts: [hold] })], "KG"));
    await waitFor(() => expect(weights()).toHaveLength(20));
    expect(weights().every((input) => (input as HTMLInputElement).value === "")).toBe(true);
    for (let box = 1; box <= 19; box++) type(`Berat Bersih Box ${box}`, "25");
    click("Simpan");
    await waitFor(() => expect(field("Berat Bersih Box 20").getAttribute("aria-invalid")).toBe("true"));
    expect(count).not.toHaveBeenCalled();
    type("Berat Bersih Box 20", "24");
    click("Simpan");
    await waitFor(() => expect(sent()).toMatchObject({ full_count: true, opened_box_count: 20 }));
    expect(sent()?.weights).toEqual(Array.from({ length: 20 }, (_box, index) => ({ line_position: 1, weight_qty: index === 19 ? 24 : 25, is_remainder_box: false })));
  });

  describe("a KG Hold that gets its order by a move (final-decision BR32)", () => {
    const row = (position: number, content_qty: number) => ({
      position, box_count: 1, content_qty, tolerance_qty: 0.25, is_remainder_box: false, counted_content_qty: content_qty, effect_qty: 0, is_strong_shortage: false,
    });
    const held = (full_inspection: Wire | null) => countIncoming([countLot("a", 500, { ...boxes(25, 20), version: full_inspection ? 4 : 3, counts: [orderedHold({
      full_inspection, expected_qty: 500, previous_qty: 500, actual_qty: 499, delta_qty: -1, opened_box_count: 6, minimum_opened_box_count: 6,
      box_lines: [{ position: 1, box_content_qty: 25, box_count: 20, remainder_qty: null, normal_box_count: 14, average_weight_qty: 24.83, is_average_below: true,
        findings: [24, 25, 25, 25, 25, 25].map((content, index) => row(index + 1, content)) }],
    })] })], "KG");
    const values = () => weights().map((input) => (input as HTMLInputElement).value);
    const empty = Array.from({ length: 20 }, () => "");

    it("empties the weights of the Hold in an open dialog, and closes without a question", async () => {
      const { show } = await openResult(KEPALA, held(null));
      expect(screen.getByRole("dialog", { name: "Tindak Lanjut Hold" })).toBeDefined();
      show(held({ ...order, at_check: false }));
      expect(await screen.findByRole("dialog", { name: RESULT })).toBeDefined();
      await waitFor(() => expect(values()).toEqual(empty));
      click(WITHOUT);
      expect(screen.queryByRole("dialog", { name: "Buang perubahan?" })).toBeNull();
      expect(screen.getByRole("dialog", { name: "Tindak Lanjut Hold" })).toBeDefined();
    });

    it("empties the weights of the Hold in a draft from before the move, and a later draft keeps the typed ones", async () => {
      const first = await openResult(KEPALA, held(null));
      type("Alasan release", "Dipakai segera");
      await waitFor(() => expect(drafts.size).toBe(1));
      fireEvent.click(dialog().getAllByRole("button", { name: "Tutup" })[0]!);
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      first.show(held({ ...order, at_check: false }));
      first.open();
      await waitFor(() => expect(values()).toEqual(empty));
      // FE-r2 F3, F4: the reason of the Release is no entry of the full count, so nothing says that it came back, and it stays stored.
      await new Promise((resolve) => setTimeout(resolve, 350));
      expect(dialogText()).not.toContain("Isian terakhir dipulihkan.");
      expect(JSON.stringify([...drafts.values()])).toContain("Dipakai segera");

      type("Berat Bersih Box 1", "24");
      await waitFor(() => expect(JSON.stringify([...drafts.values()])).toContain('"weight_qty":"24"'));
      click("Batal");
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      first.open();
      await dialog().findByText("Isian terakhir dipulihkan.");
      await waitFor(() => expect(values()).toEqual(["24", ...empty.slice(1)]));
    });

    it("keeps the weights that QC typed in Cek lagi, also when they equal those of the Hold", async () => {
      const typed = ["24", "25", "25", "25", "25", "25"];
      const { show } = await openResult(KEPALA, held(null));
      click("Mulai Cek 2");
      await waitFor(() => expect(weights()).toHaveLength(6));
      typed.forEach((value, index) => type(`Berat Bersih Box ${index + 1}`, value));
      choose("Release");
      show(held({ ...order, at_check: false }));
      await waitFor(() => expect(values()).toEqual([...typed, ...empty.slice(6)]));
    });
  });

  it("a lost answer keeps the result read-only, also after the page shows it as stored, and Kirim Ulang sends the same body (DS-M07)", async () => {
    count.mockRejectedValueOnce(new TypeError("Lost"));
    const { show } = await openResult(KEPALA);
    click("Simpan");
    expect(await dialog().findByText("Status penyimpanan belum pasti")).toBeDefined();
    expect(field("Isi Aktual per Box").closest("fieldset")?.disabled).toBe(true);
    expect([button("Simpan"), button(WITHOUT)]).toEqual([null, null]);
    show(done());
    expect(screen.getByRole("dialog", { name: RESULT })).toBeDefined();
    expect(openedBoxCount()).toBe("40 box");
    click("Kirim Ulang");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(2));
    expect(count.mock.calls[1]?.[1]).toEqual(count.mock.calls[0]?.[1]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("Putuskan tanpa hasil of a count (BR10)", () => {
  it("AC13 staff find no Cek lagi and no Putuskan tanpa hasil", async () => {
    await openResult();
    expect(button(WITHOUT)).toBeNull();
    expect(dialog().queryByText("Cek lagi")).toBeNull();
    expect(button("Simpan")).not.toBeNull();
  });

  it("AC13, AC25 Kepala QC releases the held 998 with a reason, without a full count and without Cek lagi", async () => {
    await openResult(KEPALA);
    click(WITHOUT);
    expect(screen.getByRole("dialog", { name: "Tindak Lanjut Hold" })).toBeDefined();
    expect(dialogText()).toContain("Kuantitas lot ditahan.");
    expect(dialog().queryByText("Cek lagi")).toBeNull();
    expect(button("Mulai Cek 2")).toBeNull();
    expect(dialogText()).not.toMatch(/cek lagi/i);
    click("Release");
    expect(await dialog().findByText("Alasan release wajib diisi")).toBeDefined();
    expect(count).not.toHaveBeenCalled();
    type("Alasan release", "Dipakai segera");
    click("Release");
    await waitFor(() => expect(sent()).toMatchObject({ outcome: "RELEASED", release_reason: "Dipakai segera", opened_box_count: 8 }));
    expect(sent()).not.toHaveProperty("full_count");
  });

  it("asks before it drops the typed result (DS-M03)", async () => {
    await openResult(KEPALA);
    issue(1, "1", "20");
    click(WITHOUT);
    const question = within(await screen.findByRole("dialog", { name: "Buang perubahan?" }));
    fireEvent.click(question.getByRole("button", { name: "Batal" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Buang perubahan?" })).toBeNull());
    expect(field("Isi Aktual per Box")).toHaveProperty("value", "20");
    click(WITHOUT);
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Buang perubahan?" })).getByRole("button", { name: "Buang" }));
    expect(await screen.findByRole("dialog", { name: "Tindak Lanjut Hold" })).toBeDefined();
    expect(dialogText()).toContain("Good 998 PCS · Issue 2 PCS");
  });

  it("drops the entries that a close kept, and Mulai dari awal goes back to the result", async () => {
    const restored = () => dialog().findByText("Isian terakhir dipulihkan.");
    const { open } = await openResult(KEPALA);
    issue(1, "1", "20");
    await waitFor(() => expect(drafts.size).toBe(1));
    click("Batal");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    open();
    await restored();
    expect(field("Isi Aktual per Box")).toHaveProperty("value", "20");

    click(WITHOUT);
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Buang perubahan?" })).getByRole("button", { name: "Buang" }));
    await waitFor(() => expect(dialog().queryByText("Isian terakhir dipulihkan.")).toBeNull());
    await waitFor(() => expect(drafts.size).toBe(0));

    type("Alasan release", "Dipakai segera");
    await waitFor(() => expect(drafts.size).toBe(1));
    fireEvent.click(dialog().getAllByRole("button", { name: "Tutup" })[0]!);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    open();
    await restored();
    expect(field("Alasan release")).toHaveProperty("value", "Dipakai segera");
    click("Mulai dari awal");
    expect(screen.getByRole("dialog", { name: RESULT })).toBeDefined();
    expect(field("Isi Aktual per Box")).toHaveProperty("value", "23");
  });

  it("a plain Hold keeps Cek lagi and shows no result form", async () => {
    await openResult(KEPALA, waiting(orderedHold({ full_inspection: null })));
    expect(screen.getByRole("dialog", { name: "Tindak Lanjut Hold" })).toBeDefined();
    expect(button("Mulai Cek 2")).not.toBeNull();
    expect(button(WITHOUT)).toBeNull();
  });
});

describe("Koreksi Hitung of a full count", () => {
  /** The full count of 995: one box misses 5. */
  const full = wireCount("c-2", {
    actual_qty: 995, delta_qty: -5, opened_box_count: 40, minimum_opened_box_count: 8, full_count: true,
    box_lines: [{
      position: 1, box_content_qty: 25, box_count: 40, remainder_qty: null, normal_box_count: 39, average_weight_qty: null, is_average_below: false,
      findings: [{ position: 1, box_count: 1, content_qty: 20, tolerance_qty: null, is_remainder_box: false, counted_content_qty: 20, effect_qty: -5, is_strong_shortage: false }],
    }],
  });
  const openCorrection = () => openCount(
    countIncoming([countLot("a", 1_000, { version: 4, counted_at: "2026-12-16T04:00:00.000Z", counts: [orderedHold(), full] })]),
    { kind: "CORRECTION", sourceSlug: "c-2", lotSlug: "a" }, STAFF,
  );

  it("AC26 opens all boxes again, and 996 gives a shortage of 4 without a choice or a release reason", async () => {
    await openCorrection();
    expect(screen.getByRole("dialog", { name: "Koreksi Hitung" })).toBeDefined();
    expect(openedBoxCount()).toBe("40 box");
    expect(dialogText()).toContain(ALL_BOXES);
    expect(radios()).toEqual([]);
    expect(button(WITHOUT)).toBeNull();
    issue(1, "1", "21");
    expect(dialogText()).toContain("Good 996 PCS · Issue 4 PCS");
    type("Alasan Koreksi", "Salah baca");
    click("Simpan Koreksi");
    await waitFor(() => expect(correctCount).toHaveBeenCalledTimes(1));
    expect(correctCount.mock.calls[0]?.[1]).toMatchObject({
      correction_kind: "COUNT", source_event_slug: "c-2", reason: "Salah baca",
      count_items: [{ full_count: true, outcome: "RELEASED", opened_box_count: 40, findings: [{ line_position: 1, box_count: 1, content_qty: 21 }] }],
    });
  });

  describe("FE-r1 F5 of a Release without a result: the order is open again", () => {
    const correct = (hold: Wire, released: Wire, received = 1_000, uom = "PCS") => openCount(
      countIncoming([countLot("a", received, { version: 4, counted_at: "2026-12-16T04:00:00.000Z", counts: [hold, released] })], uom),
      { kind: "CORRECTION", sourceSlug: "c-2", lotSlug: "a" }, STAFF,
    );

    it("998 corrected to 996 opens all 40 boxes, and offers no outcome that the server refuses", async () => {
      await correct(orderedHold(), wireCount("c-2", { reason: "Dipakai segera" }));
      expect(openedBoxCount()).toBe("40 box");
      issue(1, "1", "21");
      expect(radios()).toEqual([]);
      type("Alasan Koreksi", "Salah baca");
      click("Simpan Koreksi");
      await waitFor(() => expect(correctCount).toHaveBeenCalledTimes(1));
      const [item] = correctCount.mock.calls[0]![1].count_items!;
      expect(item).toMatchObject({ full_count: true, outcome: "RELEASED", opened_box_count: 40, findings: [{ line_position: 1, box_count: 1, content_qty: 21 }] });
      expect(item).not.toHaveProperty("full_inspection");
    });

    const weighed = (total: number, opened: number) => ({
      expected_qty: 500, previous_qty: 500, actual_qty: 499, delta_qty: -1, opened_box_count: opened, minimum_opened_box_count: 6,
      box_lines: [{ position: 1, box_content_qty: 25, box_count: total, remainder_qty: null, normal_box_count: total - 1, average_weight_qty: 24.8, is_average_below: false,
        findings: Array.from({ length: opened }, (_box, index) => ({
          position: index + 1, box_count: 1, content_qty: index === 0 ? 24 : 25, tolerance_qty: 0.25, is_remainder_box: false, counted_content_qty: 25, effect_qty: 0, is_strong_shortage: false,
        })) }],
    });
    const values = () => weights().map((input) => (input as HTMLInputElement).value);

    it("a KG lot starts without weights when the source weighed 6 of 20 boxes", async () => {
      await correct(orderedHold(weighed(20, 6)), wireCount("c-2", { ...weighed(20, 6), reason: "Dipakai segera" }), 500, "KG");
      await waitFor(() => expect(values()).toEqual(Array.from({ length: 20 }, () => "")));
    });

    it("a KG lot keeps the weights of a source that weighed all 20 boxes", async () => {
      await correct(orderedHold(weighed(20, 6)), wireCount("c-2", { ...weighed(20, 20), full_count: true }), 500, "KG");
      await waitFor(() => expect(values()).toEqual(["24", ...Array.from({ length: 19 }, () => "25")]));
    });
  });

  it("AC28 shows why the count cannot change while a sort result is active, and keeps the entries", async () => {
    const refusal = "Lot sudah disortir. Koreksi hasil sortir dulu.";
    correctCount.mockRejectedValueOnce(new ApiClientError(400, refusal, { code: "QC_DOWNSTREAM_EXISTS" }));
    await openCorrection();
    type("Alasan Koreksi", "Salah baca");
    click("Simpan Koreksi");
    expect(text(await dialog().findByRole("alert"))).toBe(refusal);
    expect(field("Alasan Koreksi")).toHaveProperty("value", "Salah baca");
    expect(button("Kirim Ulang")).toBeNull();
  });
});

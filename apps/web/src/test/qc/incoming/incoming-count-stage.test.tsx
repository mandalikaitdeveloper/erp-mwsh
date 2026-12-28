/** @vitest-environment jsdom */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The entries of Cek Kuantitas belong to one lot, one stage (check, follow-up, or result), and one HOLD (full-inspection BR8, BR10, BR13).
// The lot of README → Acceptance criteria: 1.000 pcs in 40 boxes of 25, of which the count opens 8.

vi.mock("@tanstack/react-router", () => ({ useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }) }));
vi.mock("@/features/qc/incoming/incoming-count.service", () => ({ count: vi.fn(), correctCount: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming.service", () => ({ detail: vi.fn() }));
// jsdom has no IndexedDB, so a map stands in for the entries that stay on the device.
const drafts = new Map<string, object>();
/** `gate`: a read answers after it. `reads`: how many reads started. */
const storage: { gate: Promise<void> | null; reads: number } = { gate: null, reads: 0 };
vi.mock("@/lib/draft-store", () => ({
  readDraft: async (key: string, parse: (value: unknown) => object | null) => {
    storage.reads += 1;
    const stored = structuredClone(drafts.get(key));
    await storage.gate;
    return { available: true, value: stored ? parse(stored) : null };
  },
  writeDraft: async (key: string, value: object) => { drafts.set(key, structuredClone(value)); return true; },
  removeDraft: async (key: string) => { drafts.delete(key); return true; },
}));

import { ApiClientError } from "@/lib/api";
import * as incomingCountService from "@/features/qc/incoming/incoming-count.service";
import { wireCount } from "./decision.fixtures";
import { choose, click, countIncoming, countLot, dialog, dialogText, field, openCount, openedBoxCount, text, type } from "./render-count-dialog";
import { leaveUnknown } from "../qc.render";
import { clickWithFocus, RENDER_ORDERS, rendersAfterTimers } from "../render-order";

type Wire = Record<string, unknown>;
const RESULT = "Hasil Hitung 100%";
const FOLLOW = "Tindak Lanjut Hold";
const UNKNOWN = "Status penyimpanan belum pasti";
const RESTORED = "Isian terakhir dipulihkan.";
const CHANGED = "Data Incoming berubah. Periksa lagi isian Anda.";
const STAFF = ["qc:incoming:read", "qc:incoming:count", "qc:category:local:read", "purchase:po:local:receive"];
const KEPALA = [...STAFF, "qc:incoming:release"];

const count = vi.mocked(incomingCountService.count);
const body = (call = 0) => count.mock.calls[call]![1];
const sent = (call = 0) => body(call).count_items[0]!;

const order = { at_check: false, reason: null, created_by: "kepala@example.com", created_at: "2026-12-16T04:00:00.000Z" };
/** A HOLD of `actual`: one box of 25 misses the pcs. */
const hold = (slug: string, actual = 998, fields: Wire = {}) => wireCount(slug, {
  outcome: "HOLD", ba_number: `KTS-${slug}`, actual_qty: actual, delta_qty: actual - 1000, note: null,
  box_lines: [{
    position: 1, box_content_qty: 25, box_count: 40, remainder_qty: null, normal_box_count: 39, average_weight_qty: null, is_average_below: false,
    findings: [{ position: 1, box_count: 1, content_qty: 25 - (1000 - actual), tolerance_qty: null, is_remainder_box: false, counted_content_qty: 25 - (1000 - actual), effect_qty: actual - 1000, is_strong_shortage: false }],
  }], ...fields,
});
const lot = (counts: Wire[], version: number, fields: Wire = {}, incomingVersion = version) =>
  countIncoming([countLot("a", 1_000, { version, counts, surplus_remainder_qty: 100_000, ...fields })], "PCS", incomingVersion);
const fresh = () => lot([], 2);
const plain = (slug = "c-1", actual = 998) => lot([hold(slug, actual)], 3);
const moved = (version = 4) => lot([hold("c-1", 998, { full_inspection: order })], version);

const box = (count_of_boxes: string) => { type("Isi per Box", "25"); type("Jumlah Box Fisik", count_of_boxes); };
const issue = (pcs: string) => {
  const row = within(dialog().getByRole("group", { name: "Issue 1" }));
  fireEvent.change(row.getByRole("textbox", { name: /^Jumlah Box/ }), { target: { value: "1" } });
  fireEvent.change(row.getByRole("textbox", { name: /per Box$/ }), { target: { value: pcs } });
};
const button = (name: string) => dialog().queryByRole("button", { name });
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
const kept = () => waitFor(() => expect(drafts.size).toBe(1));
const reason = () => field("Alasan release") as HTMLInputElement;
/** Leaves the dialog; its entries stay on the device. */
const leave = async () => {
  await kept();
  fireEvent.click(dialog().getAllByRole("button", { name: /^(Batal|Tutup)$/ })[0]!);
  await closed();
};
/** The entries of a visit from before the stage was kept. */
const withoutOrigin = () => { for (const [key, value] of drafts) { const { origin: _origin, ...before } = value as Wire; drafts.set(key, before); } };
/** The read of the storage ends. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

beforeEach(() => {
  vi.resetAllMocks();
  drafts.clear();
  Object.assign(storage, { gate: null, reads: 0 });
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
  count.mockResolvedValue(lot([], 9, { counted_at: "2026-12-16T05:00:00.000Z" }));
});

describe("FE-r1 F1 the confirmation above 110% sends the request that was checked (BR8, BR10)", () => {
  const TITLE = "Simpan 1.125 PCS?";
  const question = () => screen.findByRole("dialog", { name: TITLE });
  const confirm = async () => fireEvent.click(within(await question()).getByRole("button", { name: "Simpan" }));
  /** Staff count 45 boxes of 25 in Cek lagi of a plain HOLD. */
  async function recount() {
    const view = await openCount(plain(), { kind: "COUNT" }, STAFF);
    click("Mulai Cek 2");
    box("45");
    click("Hapus issue 1");
    choose("Release");
    click("Simpan");
    return view;
  }

  it("a move while the question is open closes it, sends nothing, and the form says that the data changed", async () => {
    const { show } = await recount();
    await question();
    show(moved());
    await waitFor(() => expect(screen.queryByRole("dialog", { name: TITLE })).toBeNull());
    expect(await screen.findByRole("dialog", { name: RESULT })).toBeDefined();
    expect(dialogText()).toContain(CHANGED);
    expect(count).not.toHaveBeenCalled();
  });

  it.each([
    ["a new version of the lot", () => lot([hold("c-1")], 4)],
    ["another HOLD", () => lot([hold("c-1", 998, { reversed: true }), hold("c-9", 995)], 3)],
  ])("%s ends the question too", async (_name, next) => {
    const { show } = await recount();
    await question();
    show(next());
    await waitFor(() => expect(dialogText()).toContain(CHANGED));
    expect(screen.queryByRole("dialog", { name: TITLE })).toBeNull();
    expect(count).not.toHaveBeenCalled();
  });

  it("the answer adds only the confirmation, with the versions that were checked", async () => {
    const { show } = await recount();
    await question();
    // Another lot of the Incoming was saved: this lot did not change.
    show(lot([hold("c-1")], 3, {}, 7));
    await confirm();
    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    expect(body()).toEqual({
      expected_version: 3, expected_po_version: 5, idempotency_key: expect.any(String),
      count_items: [{
        lot_slug: "a", expected_lot_version: 3, outcome: "RELEASED", opened_box_count: 8, findings: [], confirm_over_tolerance: true,
        box_lines: [{ box_content_qty: 25, box_count: 45, has_remainder_box: false }],
      }],
    });
  });

  describe("the question of a server refusal", () => {
    const refusal = () => new ApiClientError(422, "Konfirmasi", { code: "QC_COUNT_CONFIRMATION_REQUIRED", details: { received_qty: 1_000, counted_qty: 1_125 } });
    const refused = async () => {
      count.mockRejectedValueOnce(refusal());
      const view = await openCount(plain(), { kind: "COUNT" }, STAFF);
      click("Mulai Cek 2");
      box("41");
      click("Hapus issue 1");
      choose("Release");
      click("Simpan");
      await question();
      return view;
    };

    it("sends the refused request with the confirmation", async () => {
      await refused();
      await confirm();
      await waitFor(() => expect(count).toHaveBeenCalledTimes(2));
      const { idempotency_key: _first, ...first } = body(0);
      const { idempotency_key: _second, ...second } = body(1);
      expect(second).toEqual({ ...first, count_items: [{ ...first.count_items[0], confirm_over_tolerance: true }] });
    });

    it("closes on a move, and sends nothing", async () => {
      const { show } = await refused();
      show(moved());
      await waitFor(() => expect(dialogText()).toContain(CHANGED));
      expect(screen.queryByRole("dialog", { name: TITLE })).toBeNull();
      expect(count).toHaveBeenCalledTimes(1);
    });
  });
});

describe("FE-r1 F2 the follow-up sends the HOLD on the screen (BR1, BR8, BR10, AC25)", () => {
  const release = async (why = "Dipakai segera") => {
    type("Alasan release", why);
    click("Release");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    expect(sent()).toEqual({
      lot_slug: "a", expected_lot_version: 3, outcome: "RELEASED", release_reason: why, opened_box_count: 8,
      box_lines: [{ box_content_qty: 25, box_count: 40, has_remainder_box: false }], findings: [{ line_position: 1, box_count: 1, content_qty: 20 }],
    });
  };
  /** A first check of 998, left on this device. */
  async function firstCheck(choice: "Hitung 100%" | "Release") {
    const view = await openCount(fresh(), { kind: "COUNT" }, KEPALA);
    box("40");
    issue("23");
    choose(choice);
    return view;
  }

  it.each(["Hitung 100%", "Release"] as const)("a draft of a first check with %s never fills the follow-up of a HOLD of 995", async (choice) => {
    const { show, open } = await firstCheck(choice);
    await leave();
    show(plain("c-1", 995));
    open();
    expect(screen.getByRole("dialog", { name: FOLLOW })).toBeDefined();
    await settled();
    expect(dialogText()).toContain("Good 995 PCS · Issue 5 PCS");
    expect(dialogText()).not.toContain(RESTORED);
    await release();
  });

  it("a HOLD of 995 that arrives in the open dialog replaces the entries of the first check", async () => {
    const { show } = await firstCheck("Hitung 100%");
    show(plain("c-1", 995));
    expect(await screen.findByRole("dialog", { name: FOLLOW })).toBeDefined();
    await release();
  });

  it("another HOLD in the open dialog starts with its own boxes and an empty reason", async () => {
    const { show } = await openCount(plain(), { kind: "COUNT" }, KEPALA);
    type("Alasan release", "Untuk Hold lama");
    show(plain("c-9", 995));
    await waitFor(() => expect(reason().value).toBe(""));
    await release();
  });

  it("a draft of the follow-up returns its reason for the same HOLD, and nothing for another HOLD", async () => {
    const { show, open } = await openCount(plain("c-1", 995), { kind: "COUNT" }, KEPALA);
    type("Alasan release", "Dipakai segera");
    await leave();
    open();
    await dialog().findByText(RESTORED);
    expect(reason().value).toBe("Dipakai segera");
    await leave();
    show(plain("c-9", 998));
    open();
    await settled();
    expect(reason().value).toBe("");
    expect(dialogText()).not.toContain(RESTORED);
  });

  it("a draft from before the stage was kept fills a first check only", async () => {
    const { show, open } = await firstCheck("Hitung 100%");
    await leave();
    withoutOrigin();
    open();
    await dialog().findByText(RESTORED);
    expect(field("Isi Aktual per Box")).toHaveProperty("value", "23");
    await leave();
    withoutOrigin();
    show(plain("c-1", 995));
    open();
    await settled();
    expect(dialogText()).not.toContain(RESTORED);
    await release();
  });
});

describe("FE-r1 F3 a full count takes the entries of its own HOLD only (final-decision BR32)", () => {
  it("a draft of a first check does not fill the full count of a HOLD", async () => {
    const { show, open } = await openCount(fresh(), { kind: "COUNT" }, STAFF);
    box("40");
    issue("18");
    choose("Hold");
    await leave();
    show(moved());
    open();
    expect(screen.getByRole("dialog", { name: RESULT })).toBeDefined();
    await settled();
    expect(field("Isi Aktual per Box")).toHaveProperty("value", "23");
    expect(dialogText()).not.toContain(RESTORED);
  });
});

describe("FE-r1 F12 the focus of a refused save (FU05, DS-A02)", () => {
  it("skips the Cek ulang that is off after three of them", async () => {
    await openCount(lot([1, 2, 3].map((number) => hold(`c-${number}`, 998, { outcome: "RECHECK", ba_number: null })), 5), { kind: "COUNT" }, STAFF);
    expect(dialog().getByRole("radio", { name: "Cek ulang" })).toHaveProperty("disabled", true);
    click("Simpan");
    await waitFor(() => expect(text(document.activeElement?.parentElement ?? null)).toBe("Hitung 100%"));
    expect(count).not.toHaveBeenCalled();
  });

  it.each(RENDER_ORDERS)("%s: the first error in reading order gets the focus", async (_name, order) => {
    await openCount(fresh(), { kind: "COUNT" }, STAFF);
    box("40");
    issue("23");
    order();
    clickWithFocus(button("Simpan")!);
    await dialog().findByText("Pilih cek ulang, hold, atau release");
    await waitFor(() => expect(document.activeElement).toBe(dialog().getByRole("radio", { name: "Cek ulang" })));
    type("Jumlah Box Fisik", "");
    clickWithFocus(button("Simpan")!);
    await waitFor(() => expect(document.activeElement).toBe(field("Jumlah Box Fisik")));
    expect(count).not.toHaveBeenCalled();
  });

  it("a slow computer: a refusal of the server without a field gives the focus to its message", async () => {
    count.mockRejectedValueOnce(new ApiClientError(409, "Stok opname berjalan", { code: "STOCK_OPNAME_ACTIVE" }));
    await openCount(fresh(), { kind: "COUNT" }, STAFF);
    box("40");
    rendersAfterTimers();
    clickWithFocus(button("Simpan")!);
    const message = await dialog().findByText("Stok opname berjalan");
    await waitFor(() => expect(document.activeElement).toBe(message));
  });
});

describe("the question above 110% gives the focus back before a refusal takes it (DS-O04)", () => {
  const QUESTION = "Simpan 1.125 PCS?";
  /** 45 boxes of 25 on a lot of 1.000: 1.125 is above 110%. */
  const askAbove = async () => {
    const view = await openCount(fresh(), { kind: "COUNT" }, KEPALA);
    box("45");
    choose("Release");
    clickWithFocus(button("Simpan")!);
    await screen.findByRole("dialog", { name: QUESTION });
    return view;
  };

  it("another version of the lot ends the question, and its message gets the focus", async () => {
    const { show } = await askAbove();
    show(lot([], 3));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: QUESTION })).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByText(CHANGED)));
  });

  it("a refusal of the confirmed count gets the focus at its message", async () => {
    count.mockRejectedValueOnce(new ApiClientError(409, "Stok opname berjalan", { code: "STOCK_OPNAME_ACTIVE" }));
    await askAbove();
    clickWithFocus(within(screen.getByRole("dialog", { name: QUESTION })).getByRole("button", { name: "Simpan" }));
    const message = await screen.findByText("Stok opname berjalan");
    await waitFor(() => expect(document.activeElement).toBe(message));
  });
});

describe("FE-r1 F8 the draft notice while a save is not certain (FS12, DS-M07)", () => {
  it("a restored result that loses its answer offers no Mulai dari awal", async () => {
    const { open } = await openCount(moved(), { kind: "COUNT" }, STAFF);
    issue("20");
    await leave();
    open();
    await dialog().findByText(RESTORED);
    expect(button("Mulai dari awal")).not.toBeNull();
    count.mockRejectedValueOnce(new TypeError("Lost"));
    click("Simpan");
    await dialog().findByText(UNKNOWN);
    expect(button("Mulai dari awal")).toBeNull();
    expect(field("Isi Aktual per Box")).toHaveProperty("value", "20");
  });
});

describe("FE-r1 F7 an uncertain count shows what was sent (FS12, DS-M07)", () => {
  /** Kepala QC releases a plain HOLD and loses the answer. Then the page loads the move of that HOLD. */
  async function loseRelease() {
    count.mockRejectedValueOnce(new TypeError("Lost"));
    const view = await openCount(plain(), { kind: "COUNT" }, KEPALA);
    type("Alasan release", "Dipakai segera");
    click("Release");
    await dialog().findByText(UNKNOWN);
    view.show(moved());
    return view;
  }
  const showsRelease = () => {
    expect(screen.getByRole("dialog", { name: FOLLOW })).toBeDefined();
    expect(reason().value).toBe("Dipakai segera");
    expect(dialogText()).toContain("Release tanpa cek lagi");
    expect(dialog().queryByRole("group", { name: "Jumlah box dibuka" })).toBeNull();
  };

  it("the Release of 8 boxes stays on the screen, and a sure refusal of the resend opens the full count", async () => {
    await loseRelease();
    showsRelease();
    count.mockRejectedValueOnce(new ApiClientError(409, "Versi lama", { code: "STALE_VERSION" }));
    click("Kirim Ulang");
    expect(await screen.findByRole("dialog", { name: RESULT })).toBeDefined();
    expect(count).toHaveBeenCalledTimes(2);
    expect(body(1)).toEqual(body(0));
    expect(openedBoxCount()).toBe("40 box");
    expect(dialogText()).toContain(CHANGED);
    expect(button("Kirim Ulang")).toBeNull();
  });

  it("a reopened dialog shows the same Release", async () => {
    const { open } = await loseRelease();
    fireEvent.click(dialog().getAllByRole("button", { name: "Tutup" })[0]!);
    await leaveUnknown();
    await closed();
    open();
    showsRelease();
  });
});

describe("FE-r2 F1 the entries belong to one lot (final-decision BR21, FS12)", () => {
  const TAKEN = "Lot A sudah dihitung oleh pengguna lain. Isian lot itu tidak disimpan.";
  const lots = (a: Wire = {}, version = 3) => countIncoming([countLot("a", 1_000, a), countLot("b", 1_000)], "PCS", version);
  const taken = () => lots({ version: 3, counted_at: "2026-12-16T05:00:00.000Z" }, 4);
  /** Staff send 998 of lot A as a Release, and the answer waits. */
  async function sendA() {
    let refuse: (error: unknown) => void = () => {};
    count.mockReturnValueOnce(new Promise((_resolve, reject) => { refuse = reject; }));
    const view = await openCount(lots(), { kind: "COUNT" }, STAFF);
    box("40");
    issue("23");
    choose("Release");
    await kept();
    click("Simpan");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    // The page learns that another user counted lot A before the answer of this save.
    view.show(taken());
    await settled();
    expect(field("Jumlah Box Fisik")).toHaveProperty("value", "40");
    expect(field("Jumlah Box Fisik").closest("fieldset")?.disabled).toBe(true);
    expect(dialogText()).not.toContain("sudah dihitung oleh pengguna lain");
    return { ...view, refuse: () => refuse(new ApiClientError(409, "Sudah dihitung", { code: "QC_LOT_ALREADY_COUNTED" })) };
  }

  it("the sent lot stays until the answer; after the 409 lot B starts empty, and no entry of A goes out for B", async () => {
    const { refuse } = await sendA();
    refuse();
    // Lot B has a new dialog.
    await screen.findByText(TAKEN);
    expect(text(dialog().getByText(/· Bahan b/))).toBe("B · Bahan b");
    expect([field("Isi per Box"), field("Jumlah Box Fisik"), field("Isi Aktual per Box")].map((input) => (input as HTMLInputElement).value)).toEqual(["", "", ""]);
    await settled();
    expect(dialogText()).not.toContain(RESTORED);
    click("Simpan");
    await dialog().findByText("Isi per box wajib diisi");
    expect(count).toHaveBeenCalledTimes(1);
  });

  it("lot B starts with its own draft", async () => {
    const { refuse } = await sendA();
    const [key, ofA] = [...drafts.entries()][0]! as [string, Wire];
    drafts.set(key.replace(/:a$/, ":b"), { ...ofA, box_lines: [{ box_content_qty: "50", box_count: "20", has_remainder_box: true }], outcome: "", origin: { lot: "b", stage: "CHECK", hold: null } });
    refuse();
    await screen.findByText(TAKEN);
    await screen.findByText(RESTORED);
    expect(field("Jumlah Box Fisik")).toHaveProperty("value", "20");
  });

  describe("FE-r3 F4 the refused lot is not in the Incoming any more (FS12, FF06, N12)", () => {
    // FE-r4 F3: the form is gone, so the message names the next step.
    const GONE = "Lot A tidak ada lagi di daftar. Isian lot itu belum tersimpan. Periksa daftar lot di halaman Incoming.";
    const withoutA = (others: Wire = {}) => countIncoming([countLot("b", 1_000, others)], "PCS", 4);
    /** Lot A loses its answer, the page loads the Incoming without it, and the resend is refused. */
    async function loseA(next: ReturnType<typeof withoutA>) {
      count.mockRejectedValueOnce(new TypeError("Lost")).mockRejectedValueOnce(new ApiClientError(409, "Versi lama", { code: "STALE_VERSION" }));
      const view = await openCount(lots(), { kind: "COUNT" }, STAFF);
      box("40");
      issue("23");
      choose("Release");
      click("Simpan");
      await dialog().findByText(UNKNOWN);
      view.show(next);
      expect(field("Jumlah Box Fisik")).toHaveProperty("value", "40");
      expect(dialogText()).not.toContain(GONE);
      click("Kirim Ulang");
      await screen.findByText(GONE);
      expect(count).toHaveBeenCalledTimes(2);
      return view;
    }

    it("lot B opens empty with the message, which stays through a fresh Incoming, and the entries of A stay stored", async () => {
      const { show } = await loseA(withoutA());
      expect(text(dialog().getByText(/· Bahan b/))).toBe("B · Bahan b");
      expect(field("Jumlah Box Fisik")).toHaveProperty("value", "");
      expect(dialogText()).not.toContain("sudah dihitung oleh pengguna lain");
      show(countIncoming([countLot("b", 1_000)], "PCS", 5));
      await settled();
      expect(dialogText()).toContain(GONE);
      expect([...drafts.keys()].map((key) => key.split(":").at(-1))).toEqual(["a"]);
      expect(JSON.stringify([...drafts.values()])).toContain('"content_qty":"23"');
    });

    it("a first send that is refused before the page loads the Incoming without lot A gets the message too", async () => {
      count.mockRejectedValueOnce(new ApiClientError(409, "Versi lama", { code: "STALE_VERSION" }));
      const { show } = await openCount(lots(), { kind: "COUNT" }, STAFF);
      box("40");
      issue("23");
      choose("Release");
      click("Simpan");
      await dialog().findByText(CHANGED);
      expect(dialogText()).not.toContain(GONE);
      show(withoutA());
      await screen.findByText(GONE);
      expect(text(dialog().getByText(/· Bahan b/))).toBe("B · Bahan b");
    });

    it("without another lot to count, the closing dialog has the message too", async () => {
      await loseA(withoutA({ version: 3, counted_at: "2026-12-16T05:00:00.000Z" }));
      expect(dialogText()).toContain("Semua lot sudah dihitung.");
      expect(button("Simpan")).toBeNull();
    });
  });

  describe("FE-r4 F1 another user counted the refused lot (FS12, FF06, N12)", () => {
    const TAKEN_B = "Lot B sudah dihitung oleh pengguna lain. Isian lot itu tidak disimpan.";
    const COUNTED: Wire = { version: 3, counted_at: "2026-12-16T05:00:00.000Z" };
    const stale = () => new ApiClientError(409, "Versi lama", { code: "STALE_VERSION" });
    const onlyA = (a: Wire = {}, version = 3) => countIncoming([countLot("a", 1_000, a)], "PCS", version);
    const release = () => {
      box("40");
      issue("23");
      choose("Release");
      click("Simpan");
    };
    /** No lot is left: the message of the refusal stands above the closing text. */
    const closesWith = async (message: string) => {
      await screen.findByText(message);
      expect(dialogText().indexOf(message)).toBeLessThan(dialogText().indexOf("Semua lot sudah dihitung."));
      expect(dialog().getAllByRole("alert").map(text)).toEqual([message]);
      expect(button("Simpan")).toBeNull();
    };

    it("the last lot, a first send that is refused before the page loads the count", async () => {
      count.mockRejectedValueOnce(stale());
      const { show } = await openCount(onlyA(), { kind: "COUNT" }, STAFF);
      release();
      await dialog().findByText(CHANGED);
      show(onlyA(COUNTED, 4));
      await closesWith(TAKEN);
    });

    it("the last lot, a first send that is refused after the page loaded the count", async () => {
      let refuse: (error: unknown) => void = () => {};
      count.mockReturnValueOnce(new Promise((_resolve, reject) => { refuse = reject; }));
      const { show } = await openCount(onlyA(), { kind: "COUNT" }, STAFF);
      release();
      await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
      show(onlyA(COUNTED, 4));
      expect(dialogText()).not.toContain(TAKEN);
      refuse(stale());
      await closesWith(TAKEN);
    });

    it("the last lot, a resend that is refused", async () => {
      count.mockRejectedValueOnce(new TypeError("Lost")).mockRejectedValueOnce(stale());
      const { show } = await openCount(onlyA(), { kind: "COUNT" }, STAFF);
      release();
      await dialog().findByText(UNKNOWN);
      show(onlyA(COUNTED, 4));
      expect(dialogText()).not.toContain(TAKEN);
      click("Kirim Ulang");
      await closesWith(TAKEN);
      expect(count).toHaveBeenCalledTimes(2);
    });

    it("the own save of the last lot never says that another user counted it", async () => {
      const seen: string[] = [];
      let save: () => void = () => {};
      count.mockReturnValueOnce(new Promise((resolve) => { save = () => resolve(onlyA(COUNTED, 4)); }));
      const { show } = await openCount(onlyA(), { kind: "COUNT" }, STAFF);
      release();
      await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
      const watch = new MutationObserver(() => seen.push(document.body.textContent ?? ""));
      watch.observe(document.body, { childList: true, subtree: true, characterData: true });
      show(onlyA(COUNTED, 4));
      save();
      await closed();
      watch.disconnect();
      expect(seen.length).toBeGreaterThan(0);
      expect(seen.filter((shown) => shown.includes("oleh pengguna lain"))).toEqual([]);
    });

    it("two lots in a row: the message of lot B replaces the one of lot A", async () => {
      const { refuse, show } = await sendA();
      refuse();
      await screen.findByText(TAKEN);
      count.mockRejectedValueOnce(new TypeError("Lost")).mockRejectedValueOnce(stale());
      release();
      await dialog().findByText(UNKNOWN);
      show(countIncoming([countLot("a", 1_000, COUNTED), countLot("b", 1_000, COUNTED)], "PCS", 5));
      click("Kirim Ulang");
      await closesWith(TAKEN_B);
    });

    it("a refusal of lot B that keeps its form ends the message of lot A", async () => {
      const { refuse } = await sendA();
      refuse();
      await screen.findByText(TAKEN);
      count.mockRejectedValueOnce(stale());
      release();
      await dialog().findByText(CHANGED);
      expect(text(dialog().getByText(/· Bahan b/))).toBe("B · Bahan b");
      expect(dialogText()).not.toContain(TAKEN);
    });
  });
});

describe("FE-r2 F2 a draft that names no stage returns without a choice (BR10, ui.md → States)", () => {
  const nothingChosen = () => dialog().queryAllByRole("radio").every((radio) => radio.getAttribute("aria-checked") === "false");

  it("the follow-up of a HOLD that was reversed returns its boxes, and sends nothing before QC chooses", async () => {
    const { show, open } = await openCount(plain(), { kind: "COUNT" }, KEPALA);
    type("Alasan release", "Dipakai segera");
    await leave();
    withoutOrigin();
    show(lot([hold("c-1", 998, { reversed: true })], 4));
    open();
    await dialog().findByText(RESTORED);
    expect(field("Jumlah Box Fisik")).toHaveProperty("value", "40");
    expect(field("Isi Aktual per Box")).toHaveProperty("value", "23");
    expect(nothingChosen()).toBe(true);
    click("Simpan");
    await settled();
    expect(count).not.toHaveBeenCalled();
  });

  it("an old Cek lagi returns on its plain HOLD, and never on an ordered HOLD", async () => {
    const { show, open } = await openCount(plain(), { kind: "COUNT" }, STAFF);
    click("Mulai Cek 2");
    issue("20");
    choose("Release");
    await leave();
    withoutOrigin();
    open();
    await dialog().findByText(RESTORED);
    expect(screen.getByRole("dialog", { name: "Cek Kuantitas" })).toBeDefined();
    expect(field("Isi Aktual per Box")).toHaveProperty("value", "20");
    expect(nothingChosen()).toBe(true);
    await leave();

    withoutOrigin();
    show(moved());
    open();
    await settled();
    expect(screen.getByRole("dialog", { name: RESULT })).toBeDefined();
    expect(field("Isi Aktual per Box")).toHaveProperty("value", "23");
    expect(dialogText()).not.toContain(RESTORED);
  });
});

describe("FE-r2 F3 a draft waits for its stage (final-decision BR21, AC22)", () => {
  const reversed = () => lot([hold("c-1", 995, { reversed: true })], 4);
  /** Longer than the delay of a write. */
  const written = () => new Promise((resolve) => setTimeout(resolve, 350));
  async function checkThenHold() {
    const view = await openCount(fresh(), { kind: "COUNT" }, KEPALA);
    box("40");
    issue("18");
    await leave();
    view.show(plain("c-1", 995));
    view.open();
    expect(screen.getByRole("dialog", { name: FOLLOW })).toBeDefined();
    await written();
    return view;
  }

  it("opening and closing the follow-up of a HOLD keeps the first check, which returns after the reversal", async () => {
    const { show, open } = await checkThenHold();
    await leave();
    show(reversed());
    open();
    await dialog().findByText(RESTORED);
    expect(field("Isi Aktual per Box")).toHaveProperty("value", "18");
  });

  it("a reversal behind the open dialog brings the first check back at once", async () => {
    const { show } = await checkThenHold();
    show(reversed());
    await dialog().findByText(RESTORED);
    expect(field("Isi Aktual per Box")).toHaveProperty("value", "18");
  });

  it("a typed reason replaces the waiting draft, and Mulai dari awal clears it", async () => {
    const { open } = await checkThenHold();
    type("Alasan release", "Dipakai segera");
    await waitFor(() => expect(JSON.stringify([...drafts.values()])).toContain("Dipakai segera"));
    expect(drafts.size).toBe(1);
    await leave();
    open();
    await dialog().findByText(RESTORED);
    click("Mulai dari awal");
    await waitFor(() => expect(drafts.size).toBe(0));
  });

  it("a save clears it", async () => {
    await checkThenHold();
    type("Alasan release", "Dipakai segera");
    click("Release");
    await closed();
    await written();
    expect(drafts.size).toBe(0);
  });

  it("the entries of an open check wait too when another user saves a HOLD", async () => {
    const { show } = await openCount(fresh(), { kind: "COUNT" }, KEPALA);
    box("40");
    issue("18");
    show(plain("c-1", 995));
    await screen.findByRole("dialog", { name: FOLLOW });
    await written();
    expect(JSON.stringify([...drafts.values()])).toContain('"content_qty":"18"');
    show(reversed());
    await dialog().findByText(RESTORED);
    expect(field("Isi Aktual per Box")).toHaveProperty("value", "18");
  });
});

describe("FE-r2 F4 the message of a refusal stays until the user acts (FS12, DS-M07)", () => {
  /** Kepala QC releases a HOLD from a stored draft and loses the answer. Then the page loads the move of that HOLD. */
  async function loseStoredRelease(reopen: boolean) {
    count.mockRejectedValueOnce(new TypeError("Lost"));
    const view = await openCount(plain(), { kind: "COUNT" }, KEPALA);
    type("Alasan release", "Dipakai segera");
    await kept();
    click("Release");
    await dialog().findByText(UNKNOWN);
    view.show(moved());
    if (reopen) {
      fireEvent.click(dialog().getAllByRole("button", { name: "Tutup" })[0]!);
      await leaveUnknown();
      await closed();
    }
    return view;
  }

  it.each([["in the same dialog", false], ["in a reopened dialog", true]])("a read of the draft that ends after the refusal changes nothing %s", async (_name, reopen) => {
    const { open } = await loseStoredRelease(reopen);
    let answer: () => void = () => {};
    storage.gate = new Promise((resolve) => { answer = resolve; });
    if (reopen) open();
    count.mockRejectedValueOnce(new ApiClientError(409, "Versi lama", { code: "STALE_VERSION" }));
    click("Kirim Ulang");
    await dialog().findByText(CHANGED);
    expect(screen.getByRole("dialog", { name: RESULT })).toBeDefined();
    answer();
    await settled();
    expect(dialogText()).toContain(CHANGED);
    expect(dialogText()).not.toContain(RESTORED);
    // One read per visit.
    expect(storage.reads).toBe(reopen ? 2 : 1);
    // The Release that was not saved waits; it is no entry of the full count.
    expect(JSON.stringify([...drafts.values()])).toContain("Dipakai segera");
    expect(field("Isi Aktual per Box")).toHaveProperty("value", "23");
  });

  it.each([["before", true], ["after", false]])("a saved Hold that is sent again from the page leaves no draft, with its answer %s the read of the draft", async (_name, lateRead) => {
    let save: () => void = () => {};
    let read: () => void = () => {};
    count.mockRejectedValueOnce(new TypeError("Lost")).mockReturnValueOnce(new Promise((resolve) => { save = () => resolve(plain()); }));
    const { show } = await openCount(fresh(), { kind: "COUNT" }, STAFF);
    box("40");
    issue("23");
    choose("Hold");
    await kept();
    click("Simpan");
    await dialog().findByText(UNKNOWN);
    fireEvent.click(dialog().getAllByRole("button", { name: "Tutup" })[0]!);
    await leaveUnknown();
    await closed();
    show(plain());
    /** The one draft: lot A, with its Hold. */
    const holdsA = () => {
      expect([...drafts.keys()].map((key) => key.split(":").slice(-2))).toEqual([["count", "a"]]);
      expect([...drafts.values()]).toEqual([expect.objectContaining({ outcome: "HOLD", origin: { lot: "a", stage: "CHECK", hold: null } })]);
    };
    holdsA();
    expect(storage.reads).toBe(1);
    storage.gate = new Promise((resolve) => { read = resolve; });
    fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(count).toHaveBeenCalledTimes(2));
    // The reopened dialog started its own read. The test ends it before or after the answer.
    expect(storage.reads).toBe(2);
    if (!lateRead) read();
    await settled();
    expect(field("Jumlah Box Fisik")).toHaveProperty("value", "40");
    expect(dialogText()).not.toContain(RESTORED);
    holdsA();
    save();
    await closed();
    expect([...drafts]).toEqual([]);
    if (lateRead) read();
    await new Promise((resolve) => setTimeout(resolve, 350));
    expect([...drafts]).toEqual([]);
  });
});

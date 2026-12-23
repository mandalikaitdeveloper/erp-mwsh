/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { ApiClientError } from "@/lib/api";
import type { ResponseQCSamplingStandardListItemDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";

// "Cek Kualitas" with the special tests (docs/modules/qc/special-test/ui.md → Cek Kualitas dialog). The data of the examples is lot L1
// of README → Acceptance criteria: 1.000 Pcs, counted, in Gudang QC, with a plan. The visual default "Umum AQL 4,0" gives n 80, Ac 7 / Re 8.
// The Default Uji Khusus "Uji Khusus AQL 1,0" (level S2) gives n 13, Ac 0 / Re 1. "Kritis AQL 0,65" (level S2) gives n 20, Ac 0 / Re 1.

const { decideMock, copyMock, samplingPlansMock, listMock, drafts } = vi.hoisted(() => ({
  decideMock: vi.fn(), copyMock: vi.fn(), samplingPlansMock: vi.fn(), listMock: vi.fn(), drafts: new Map<string, object>(),
}));
// jsdom has no IndexedDB, so a map stands in for the browser storage of the entries (final-decision BR21). A browser stores a file as it
// is; the clone of Node knows no File of jsdom, so `copy` keeps the file.
vi.mock("@/lib/draft-store", () => {
  const copy = (value: unknown): unknown => (Array.isArray(value) ? value.map(copy)
    : value !== null && typeof value === "object" && !(value instanceof File) ? Object.fromEntries(Object.entries(value).map(([name, field]) => [name, copy(field)])) : value);
  return {
    readDraft: async (key: string, parse: (value: unknown) => object | null) => ({ available: true, value: drafts.has(key) ? parse(copy(drafts.get(key))) : null }),
    writeDraft: async (key: string, value: object) => { drafts.set(key, Object(copy(value))); return true; },
    removeDraft: async (key: string) => { drafts.delete(key); return true; },
  };
});
vi.mock("@/features/qc/incoming/incoming-decision.service", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/incoming-decision.service")>(), decide: decideMock, samplingPlans: samplingPlansMock,
}));
vi.mock("@/features/qc/incoming/defect-photo-copy", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/defect-photo-copy")>(), copyDefectPhoto: copyMock,
}));
vi.mock("@/features/qc/sampling-standard/sampling-standard.service", async (original) => ({
  ...await original<typeof import("@/features/qc/sampling-standard/sampling-standard.service")>(), list: listMock,
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...await original<typeof import("@tanstack/react-router")>(), useBlocker: () => ({ status: "idle" }),
}));

import { incomingWith, livePlan, noPlan, PLAN_KEY, planFields, wireHold, wireLot } from "./decision.fixtures";
import { click, fillDefect, image, openDecision, pick, RELEASE_GRANTS, reload, typeTotal } from "./decision.render";

const SAVE = "Simpan";
const SPECIAL_KEY = "c".repeat(64);
const KRITIS_KEY = "d".repeat(64);
const MOVED_KEY = "e".repeat(64);
const KRITIS_MOVED_KEY = "f".repeat(64);
const CHOOSER = [...RELEASE_GRANTS, "qc:incoming:sampling-choose", "qc:sampling-standard:read"];

type Wire = Record<string, unknown>;
const ujiKhusus = { slug: "uji-khusus", version_number: 3, document_code: "STD", revision: "01", name: "Uji Khusus AQL 1,0", is_special_default: true };
const kritis = { slug: "kritis", version_number: 4, document_code: "STD", revision: "01", name: "Kritis AQL 0,65", is_special_default: false };
/** The SPECIAL plan of a version for L1: level S2, Ac 0 / Re 1. */
const specialPlan = (fields: Wire = {}): Wire => ({
  ...livePlan, standard: ujiKhusus, level: "S2", cell_sample_size: 13, cell_ac: 0, sample_size: 13, ac: 0, re: 1, plan_key: SPECIAL_KEY, ...fields,
});
const kritisPlan = (plan_key = KRITIS_KEY) => specialPlan({ standard: kritis, cell_sample_size: 20, sample_size: 20, plan_key });
/** L1 with its Default Uji Khusus. */
const l1 = (lot: Wire = {}, rest: Wire = {}) => incomingWith([wireLot("lot-0012", { special_plan: specialPlan(), ...lot })], rest);
const plansRead = (plan: Wire) => ({ standard: kritis, lots: [{ lot_slug: "lot-0012", sampling_plan: plan }] });
const listRow = (slug: string, name: string, version_number: number, is_default: boolean): ResponseQCSamplingStandardListItemDTO => ({
  slug, name, status: "PUBLISHED", is_default, iso_based: true, version_number, document_code: "", revision: "", basis: "", aql: 1,
  default_level: "S2", full_inspection_limit: 0, effective_from: "2026-12-09", notes: "", version: 1, created_by: "kepala@example.test",
  created_at: new Date("2026-12-09T01:00:00Z"), published_by: "kepala@example.test", published_at: new Date("2026-12-09T02:00:00Z"),
});
const rows = [listRow("umum", "Umum AQL 4,0", 1, true), listRow("uji-khusus", "Uji Khusus AQL 1,0", 3, false), listRow("kritis", "Kritis AQL 0,65", 4, false)];

const tick = () => fireEvent.click(screen.getByRole("checkbox", { name: "Ada uji khusus" }));
const cardGroup = (n: number) => screen.getByRole("group", { name: `Uji Khusus ${n}` });
const card = (n: number) => within(cardGroup(n));
const named = (label: string) => new RegExp(`^${label}`);
const cardField = (n: number, label: string) => card(n).getByRole<HTMLInputElement>("textbox", { name: named(label) });
const typeCard = (n: number, label: string, value: string) => fireEvent.change(cardField(n, label), { target: { value } });
/** Names the card and types its Total Issue. */
function fillCard(n: number, name: string, totalIssue: string) {
  typeCard(n, "Nama uji", name);
  typeCard(n, "Total Issue", totalIssue);
}
const cardLine = (n: number, position: number) => within(card(n).getByRole("group", { name: `Issue ${position} (Uji Khusus ${n})` }));
/** Fills a baris issue of a card. The first one opens with the Total Issue. */
async function fillCardLine(n: number, position: number, qty: string, reason: string, photos: string[] = []) {
  const entry = cardLine(n, position);
  fireEvent.change(entry.getByRole("textbox", { name: named("Jumlah") }), { target: { value: qty } });
  fireEvent.change(entry.getByRole("textbox", { name: named("Keterangan") }), { target: { value: reason } });
  if (photos.length === 0) return;
  fireEvent.change(entry.getByLabelText(`File foto issue ${position} (Uji Khusus ${n})`), { target: { files: photos.map((name) => image(name)) } });
  await entry.findByRole("button", { name: `Lihat Foto ${Math.min(photos.length, 5)}: ${reason}` });
}
const formula = (n: number) => card(n).getByRole("group", { name: "Rumus pengecekan" }).textContent;
const save = () => screen.getByRole("button", { name: SAVE });
const item = (call = 0) => decideMock.mock.calls[call]![1].decision_items[0];
/** One sent special test: the names of the shared item, the plan key of the plan that the card showed. */
const sentTest = (fields: Wire = {}) => ({ name: "Uji Bocor", sampling_plan_key: SPECIAL_KEY, total_issue_qty: 0, ...fields });

beforeEach(() => {
  drafts.clear();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
  copyMock.mockImplementation(async (file: File) => file);
  reload.mockResolvedValue(true);
  decideMock.mockResolvedValue({ ...l1({ hold_qty: 0, good_qty: 1000 }), version: 4 });
  listMock.mockResolvedValue({ items: rows, total: rows.length, page: 1, take: 25, query: { status: "PUBLISHED", page: 1, take: 25 } });
  samplingPlansMock.mockResolvedValue(plansRead(kritisPlan()));
});
afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); });

describe("the tick Ada uji khusus", () => {
  it("AC1 opens with the visual test and Ada uji khusus unticked, and no special test", async () => {
    await openDecision(l1());
    expect(screen.getByRole("heading", { name: "Uji Visual" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Ada uji khusus" }).getAttribute("aria-checked")).toBe("false");
    expect(screen.queryByRole("group", { name: "Uji Khusus 1" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Tambah Uji Khusus" })).toBeNull();
  });

  it("AC2 the tick shows Uji Khusus 1 with Uji Khusus AQL 1,0, 13 Pcs, Diterima 0, Ditahan 1 or more", async () => {
    await openDecision(l1());
    tick();
    expect(card(1).getByText("Uji Khusus AQL 1,0 (Default Uji Khusus)")).toBeTruthy();
    // n 13, Ac 0 / Re 1 of the Default Uji Khusus (level S2).
    expect(formula(1)).toContain("Diperiksa13 Pcs");
    expect(formula(1)).toContain("DiterimaIssue 0 Pcs (Ac 0)DitahanIssue 1 Pcs atau lebih (Re 1)");
    expect(card(1).getByRole("status", { name: "Diperiksa" }).textContent).toBe("13 Pcs");
    expect(screen.queryByRole("group", { name: "Uji Khusus 2" })).toBeNull();
  });

  it("AC3 three special tests turn Tambah Uji Khusus off with Paling banyak 3 uji khusus", async () => {
    await openDecision(l1());
    tick();
    click("Tambah Uji Khusus");
    click("Tambah Uji Khusus");
    expect(cardGroup(3)).toBeTruthy();
    expect(save().hasAttribute("disabled")).toBe(false);
    expect(screen.getByRole("button", { name: "Tambah Uji Khusus" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByText("Paling banyak 3 uji khusus")).toBeTruthy();
  });

  it("AC17 without a Default Uji Khusus, a user without the choose key finds the tick off with Belum ada standar default uji khusus", async () => {
    await openDecision(l1({ special_plan: null }));
    expect(screen.getByRole("checkbox", { name: "Ada uji khusus" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByText("Belum ada standar default uji khusus")).toBeTruthy();
  });

  it("AC17 without a Default Uji Khusus, a chooser opens the card with an empty Standar to pick", async () => {
    await openDecision(l1({ special_plan: null }), CHOOSER);
    typeTotal("0");
    tick();
    expect(card(1).getByRole("combobox", { name: "Standar sampling Uji Khusus 1" }).textContent).toBe("Pilih standar sampling");
    fillCard(1, "Uji Bocor", "0");
    click(SAVE);
    expect(await card(1).findByText("Pilih standar sampling")).toBeTruthy();
    expect(decideMock).not.toHaveBeenCalled();
  });

  it("AC18 a KG lot without a plan shows no tick", async () => {
    await openDecision(l1({ sampling_plan: noPlan, special_plan: null }, { uom: "KG" }));
    expect(screen.queryByRole("checkbox", { name: "Ada uji khusus" })).toBeNull();
  });

  it("AC37 a check without the tick sends the visual form of today: no special test", async () => {
    await openDecision(l1());
    typeTotal("0");
    click(SAVE);
    await waitFor(() => expect(item()).toEqual({ lot_slug: "lot-0012", expected_lot_version: 2, result: "RELEASED", total_reject_qty: 0, sampling_plan_key: PLAN_KEY }));
  });
});

describe("the fields of a card", () => {
  it("AC5 the tick with every card removed refuses the save with Tambahkan minimal satu uji khusus", async () => {
    await openDecision(l1());
    typeTotal("0");
    tick();
    // An empty card leaves without a question (DS-M03).
    click("Keluarkan uji khusus 1");
    expect(screen.queryByRole("group", { name: "Uji Khusus 1" })).toBeNull();
    click(SAVE);
    expect(await screen.findByText("Tambahkan minimal satu uji khusus")).toBeTruthy();
    expect(decideMock).not.toHaveBeenCalled();
  });

  it("AC7 AC8 an empty name and an empty Total Issue show their messages at the fields", async () => {
    await openDecision(l1());
    typeTotal("0");
    tick();
    click(SAVE);
    expect(await card(1).findByText("Nama uji wajib diisi")).toBeTruthy();
    expect(card(1).getByText("Total issue wajib diisi")).toBeTruthy();
    expect(cardField(1, "Nama uji").getAttribute("aria-invalid")).toBe("true");
    expect(decideMock).not.toHaveBeenCalled();
  });

  it("AC6 AC9 a name used twice and a Total Issue of 14 above 13 unit show their messages at the fields", async () => {
    await openDecision(l1());
    typeTotal("0");
    tick();
    click("Tambah Uji Khusus");
    // AC9: Jumlah cacat is at most n unit, 13.
    fillCard(1, "Uji Bocor", "14");
    // AC6: the name compares without case and outer spaces.
    fillCard(2, " uji bocor ", "0");
    click(SAVE);
    expect(await card(1).findByText("Total issue melebihi 13 unit yang diperiksa")).toBeTruthy();
    expect(card(2).getByText("Nama uji sudah dipakai")).toBeTruthy();
    expect(card(1).queryByText("Nama uji sudah dipakai")).toBeNull();
    expect(decideMock).not.toHaveBeenCalled();
  });

  it("F10 the last issue line of a card leaves, and Tambah Keterangan stays while Total Issue is 1, so the line comes back", async () => {
    await openDecision(l1());
    tick();
    fillCard(1, "Uji Bocor", "1");
    fireEvent.click(cardLine(1, 1).getByRole("button", { name: "Hapus issue 1 (Uji Khusus 1)" }));
    expect(card(1).queryByRole("group", { name: "Issue 1 (Uji Khusus 1)" })).toBeNull();
    fireEvent.click(card(1).getByRole("button", { name: "Tambah Keterangan Uji Khusus 1" }));
    expect(cardLine(1, 1).getByRole("textbox", { name: named("Jumlah") })).toBeTruthy();
    expect(cardField(1, "Total Issue").value).toBe("1");
  });

  it("Keluarkan uji khusus asks first when the card has entries: Batal keeps it, Keluarkan removes it (DS-W01)", async () => {
    await openDecision(l1());
    tick();
    typeCard(1, "Nama uji", "Uji Bocor");
    click("Keluarkan uji khusus 1");
    const ask = within(screen.getByRole("dialog", { name: "Keluarkan uji khusus ini?" }));
    expect(ask.getByText("Isiannya hilang.")).toBeTruthy();
    fireEvent.click(ask.getByRole("button", { name: "Batal" }));
    expect(cardField(1, "Nama uji").value).toBe("Uji Bocor");
    click("Keluarkan uji khusus 1");
    fireEvent.click(within(screen.getByRole("dialog", { name: "Keluarkan uji khusus ini?" })).getByRole("button", { name: "Keluarkan" }));
    expect(screen.queryByRole("group", { name: "Uji Khusus 1" })).toBeNull();
  });

  it("AC15 a chooser picks Kritis AQL 0,65 with the reason Botol kaca baru: 20 Pcs, Ac 0 / Re 1, and the save sends the version and the reason", async () => {
    await openDecision(l1(), CHOOSER);
    typeTotal("0");
    tick();
    fillCard(1, "Uji Bocor", "0");
    fireEvent.click(card(1).getByRole("button", { name: "Ubah Standar" }));
    const combobox = () => card(1).getByRole("combobox", { name: "Standar sampling Uji Khusus 1" });
    await waitFor(() => expect(combobox().hasAttribute("disabled")).toBe(false));
    fireEvent.click(combobox());
    fireEvent.click(await screen.findByRole("option", { name: "Kritis AQL 0,65" }));
    // n 20, Ac 0 / Re 1 of "Kritis AQL 0,65" (level S2).
    await waitFor(() => expect(formula(1)).toContain("Diperiksa20 Pcs"));
    expect(formula(1)).toContain("DiterimaIssue 0 Pcs (Ac 0)DitahanIssue 1 Pcs atau lebih (Re 1)");
    expect(samplingPlansMock.mock.calls).toEqual([["inc-1", "kritis", expect.any(Function), "SPECIAL"]]);
    click(SAVE);
    expect(await card(1).findByText("Alasan wajib diisi")).toBeTruthy();
    expect(decideMock).not.toHaveBeenCalled();
    typeCard(1, "Alasan memakai standar ini", "Botol kaca baru");
    click(SAVE);
    await waitFor(() => expect(item().special_tests).toEqual([
      sentTest({ sampling_plan_key: KRITIS_KEY, sampling_standard_slug: "kritis", sampling_reason: "Botol kaca baru" }),
    ]));
  });
});

describe("a special test follows the visual test (BR25)", () => {
  it("AC46 the card has its name, standard, formula, Total Issue, lines, and photos, and no tick Uji merusak sampel", async () => {
    await openDecision(l1());
    typeTotal("0");
    tick();
    expect(card(1).queryByRole("checkbox")).toBeNull();
    expect(card(1).queryByText(/merusak|keluar dari stok/)).toBeNull();
    expect(card(1).getByText("Uji Khusus AQL 1,0 (Default Uji Khusus)")).toBeTruthy();
    expect(formula(1)).toContain("Diperiksa13 Pcs");
    fillCard(1, "Uji Bocor", "1");
    await fillCardLine(1, 1, "1", "Bocor di segel", ["segel.jpg"]);
    pick("Hold");
    click(SAVE);
    // The request names no sample quantity (AB1) and no tick (BR25).
    await waitFor(() => expect(item().special_tests).toEqual([
      sentTest({ total_issue_qty: 1, defects: [{ defect_qty: 1, reason: "Bocor di segel", photos: [{ file_position: 1 }] }] }),
    ]));
  });

  it("AC58 BR30 kept entries whose card has the old tick open with every visual and special-test entry, without the tick, and save", async () => {
    const visit = async () => {
      await openDecision(l1());
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    };
    // The entries are written 300 ms after the last change.
    const written = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 350)); });
    await visit();
    typeTotal("3");
    await fillDefect(1, "3", "Tutup retak", "retak.jpg");
    tick();
    fillCard(1, "Uji Bocor", "1");
    await fillCardLine(1, 1, "1", "Bocor di segel", ["segel.jpg"]);
    pick("Hold");
    await written();
    cleanup();
    // The device kept the card with the tick of the old form.
    const [key, kept] = [...drafts.entries()][0]! as [string, { special_tests: Wire[] }];
    drafts.set(key, { ...kept, special_tests: kept.special_tests.map((entry) => ({ ...entry, destructive: true })) });

    await visit();
    expect(await screen.findByText("Isian terakhir dipulihkan.")).toBeTruthy();
    expect(screen.getAllByRole<HTMLInputElement>("textbox", { name: /^Total Issue/ })[0]!.value).toBe("3");
    expect(screen.getByRole("button", { name: "Lihat Foto 1: Tutup retak" })).toBeTruthy();
    expect(cardField(1, "Nama uji").value).toBe("Uji Bocor");
    expect(cardField(1, "Total Issue").value).toBe("1");
    expect(cardLine(1, 1).getByRole("button", { name: "Lihat Foto 1: Bocor di segel" })).toBeTruthy();
    expect(card(1).queryByRole("checkbox")).toBeNull();
    click(SAVE);
    await waitFor(() => expect(item()).toMatchObject({
      result: "HOLD", total_reject_qty: 3,
      special_tests: [sentTest({ total_issue_qty: 1, defects: [{ defect_qty: 1, reason: "Bocor di segel", photos: [{ file_position: 2 }] }] })],
    }));
  });

  it("AB13 the 422 of the old tick at the bare card path shows as the form message, not at Standar; the dialog keeps every entry", async () => {
    const refusal = 'Unrecognized key: "destructive"';
    await openDecision(l1());
    typeTotal("3");
    await fillDefect(1, "3", "Tutup retak", "retak.jpg");
    tick();
    fillCard(1, "Uji Bocor", "1");
    await fillCardLine(1, 1, "1", "Bocor di segel", ["segel.jpg"]);
    pick("Hold");
    // The answer of the API to a card that still sends the old tick (special-test BR30, AB13).
    decideMock.mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", {
      code: "VALIDATION_ERROR", details: [{ path: ["decision_items", 0, "special_tests", 0], message: refusal }],
    }));
    click(SAVE);

    const alert = await screen.findByText(refusal);
    expect(alert.getAttribute("role")).toBe("alert");
    expect(alert.hasAttribute("data-form-error")).toBe(true);
    expect(cardGroup(1).contains(alert)).toBe(false);
    expect(cardGroup(1).querySelector("[data-field-error]")).toBeNull();
    expect(screen.getByRole("dialog", { name: "Cek Kualitas" })).toBeTruthy();
    expect(save().hasAttribute("disabled")).toBe(false);
    expect(screen.getAllByRole<HTMLInputElement>("textbox", { name: /^Total Issue/ })[0]!.value).toBe("3");
    expect(screen.getByRole("button", { name: "Lihat Foto 1: Tutup retak" })).toBeTruthy();
    expect(card(1).getByText("Uji Khusus AQL 1,0 (Default Uji Khusus)")).toBeTruthy();
    expect(cardField(1, "Nama uji").value).toBe("Uji Bocor");
    expect(cardField(1, "Total Issue").value).toBe("1");
    expect(cardLine(1, 1).getByRole("button", { name: "Lihat Foto 1: Bocor di segel" })).toBeTruthy();
    expect(decideMock).toHaveBeenCalledTimes(1);
  });
});

describe("the recommendation and the outcome read every test", () => {
  it("AC19 visual 3 and a special test with 1 recommend HOLD and name the special test", async () => {
    await openDecision(l1());
    typeTotal("3");
    tick();
    fillCard(1, "Uji Bocor", "1");
    // Visual 3 is below Re 8; the special test reaches its Re 1 (BR9).
    expect(screen.getByText("Rekomendasi: HOLD")).toBeTruthy();
    expect(screen.getByText("Uji Bocor: 1 cacat, batas 0")).toBeTruthy();
  });

  it("AC20 visual 3 and a special test with 0: Release saves without a deviation reason", async () => {
    await openDecision(l1());
    typeTotal("3");
    await fillDefect(1, "3", "Gores");
    tick();
    fillCard(1, "Uji Bocor", "0");
    expect(screen.getByText("Rekomendasi: Terima")).toBeTruthy();
    pick("Release");
    expect(screen.queryByRole("textbox", { name: named("Alasan release di atas batas") })).toBeNull();
    click(SAVE);
    await waitFor(() => expect(item()).toMatchObject({ result: "RELEASED", total_reject_qty: 3, special_tests: [sentTest()] }));
    expect(item()).not.toHaveProperty("deviation_reason");
  });

  it("AC21 Release against HOLD is refused without a reason and saves with one", async () => {
    await openDecision(l1());
    typeTotal("3");
    await fillDefect(1, "3", "Gores");
    tick();
    fillCard(1, "Uji Bocor", "1");
    await fillCardLine(1, 1, "1", "Bocor");
    pick("Release");
    click(SAVE);
    expect(await screen.findByText("Alasan wajib diisi")).toBeTruthy();
    expect(decideMock).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("textbox", { name: named("Alasan release di atas batas") }), { target: { value: "Bocor kecil, dipakai" } });
    click(SAVE);
    await waitFor(() => expect(item()).toMatchObject({
      result: "RELEASED", deviation_reason: "Bocor kecil, dipakai",
      special_tests: [sentTest({ total_issue_qty: 1, defects: [{ defect_qty: 1, reason: "Bocor", photos: [] }] })],
    }));
  });

  it("AC43 visual 0 and a special test with 1 show Cek ulang (off at Re, full-inspection BR15), Sortir 100%, Hold, and Release; Release asks a reason", async () => {
    await openDecision(l1());
    typeTotal("0");
    expect(screen.queryByRole("radio")).toBeNull();
    tick();
    fillCard(1, "Uji Bocor", "1");
    expect(screen.getAllByRole("radio").map((radio) => radio.getAttribute("value"))).toEqual(["RECHECK", "FULL_INSPECTION", "HOLD", "RELEASED"]);
    expect(screen.getByRole("radio", { name: "Cek ulang" })).toHaveProperty("disabled", true);
    pick("Release");
    expect(screen.getByRole("textbox", { name: named("Alasan release di atas batas") })).toBeTruthy();
  });
});

describe("the photos of every test", () => {
  it("AC22 5 visual photos and 5 special photos are accepted and sent", async () => {
    await openDecision(l1());
    typeTotal("3");
    await fillDefect(1, "3", "Gores");
    fireEvent.change(screen.getByLabelText("File foto issue 1"), { target: { files: ["v1", "v2", "v3", "v4", "v5"].map((name) => image(`${name}.jpg`)) } });
    await screen.findByRole("button", { name: "Lihat Foto 5: Gores" });
    tick();
    fillCard(1, "Uji Bocor", "1");
    await fillCardLine(1, 1, "1", "Bocor", ["s1.jpg", "s2.jpg", "s3.jpg", "s4.jpg", "s5.jpg"]);
    pick("Hold");
    click(SAVE);
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(1));
    expect(decideMock.mock.calls[0]![2]).toHaveLength(10);
    expect(item().special_tests[0].defects[0].photos).toEqual([6, 7, 8, 9, 10].map((file_position) => ({ file_position })));
  });

  it("AC23 a special test at 5 photos shows Paling banyak 5 foto per uji and keeps the sixth file out", async () => {
    await openDecision(l1());
    typeTotal("0");
    tick();
    fillCard(1, "Uji Bocor", "1");
    await fillCardLine(1, 1, "1", "Bocor", ["s1.jpg", "s2.jpg", "s3.jpg", "s4.jpg", "s5.jpg", "s6.jpg"]);
    expect(cardLine(1, 1).queryByRole("button", { name: "Lihat Foto 6: Bocor" })).toBeNull();
    expect(card(1).getByText("Paling banyak 5 foto per uji")).toBeTruthy();
    expect(cardLine(1, 1).getByRole("button", { name: "Tambah Foto issue 1 (Uji Khusus 1)" }).hasAttribute("disabled")).toBe(true);
  });

  it("F13 a 422 QC_DEFECT_PHOTO_LIMIT at the defects of a card shows in the photo part of that card, not at its Total Issue", async () => {
    await openDecision(l1());
    typeTotal("0");
    tick();
    fillCard(1, "Uji Bocor", "1");
    await fillCardLine(1, 1, "1", "Bocor", ["s1.jpg"]);
    pick("Hold");
    decideMock.mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", {
      code: "QC_DEFECT_PHOTO_LIMIT", details: [{ path: ["decision_items", 0, "special_tests", 0, "defects"], message: "Paling banyak 5 foto per uji khusus" }],
    }));
    click(SAVE);
    const photoPart = within(screen.getByRole("region", { name: "Rincian issue (Uji Khusus 1)" }));
    expect(await photoPart.findByText("Paling banyak 5 foto per uji khusus")).toBeTruthy();
    expect(cardField(1, "Total Issue").getAttribute("aria-invalid")).not.toBe("true");
  });

  describe("C3 BR10 an earlier card leaves while a photo copies (CODE review branch r1 C3)", () => {
    /** The copies wait until the test lets them finish. */
    function holdCopies() {
      const held: (() => void)[] = [];
      copyMock.mockImplementation((file: File) => new Promise<File>((resolve) => held.push(() => resolve(file))));
      // Every held copy finishes, also one that starts after another, until no photo is preparing: "Simpan" is on again.
      return () => waitFor(() => {
        held.splice(0).forEach((resolve) => resolve());
        expect(save().hasAttribute("disabled")).toBe(false);
      });
    }
    const files = (count: number, prefix: string) => Array.from({ length: count }, (_, at) => `${prefix}${at + 1}.jpg`);
    /** Uji Khusus 1 stays empty; Uji Khusus 2 has one line with `photos` photos. */
    async function cardsWithEmptyFirst(photos: number) {
      await openDecision(l1());
      typeTotal("0");
      tick();
      click("Tambah Uji Khusus");
      fillCard(2, "Uji Bocor", "1");
      await fillCardLine(2, 1, "1", "Bocor", files(photos, "b"));
    }
    const choosePhotos = (n: number, names: string[]) =>
      fireEvent.change(cardLine(n, 1).getByLabelText(`File foto issue 1 (Uji Khusus ${n})`), { target: { files: names.map((name) => image(name)) } });

    it("the fifth photo of a card lands on that card when the card after it is full", async () => {
      await cardsWithEmptyFirst(4);
      click("Tambah Uji Khusus");
      fillCard(3, "Uji Tekan", "1");
      await fillCardLine(3, 1, "1", "Retak", files(5, "c"));
      const finish = holdCopies();
      choosePhotos(2, ["b5.jpg"]);
      click("Keluarkan uji khusus 1");
      await finish();
      expect(cardLine(1, 1).getByRole("button", { name: "Lihat Foto 5: Bocor" })).toBeTruthy();
      expect(cardLine(2, 1).queryByRole("button", { name: "Lihat Foto 6: Retak" })).toBeNull();
    });

    it("two photos chosen at 4 keep the local cap of 5 on the card that moved up", async () => {
      await cardsWithEmptyFirst(4);
      const finish = holdCopies();
      choosePhotos(2, ["b5.jpg", "b6.jpg"]);
      click("Keluarkan uji khusus 1");
      await finish();
      expect(cardLine(1, 1).getByRole("button", { name: "Lihat Foto 5: Bocor" })).toBeTruthy();
      expect(cardLine(1, 1).queryByRole("button", { name: "Lihat Foto 6: Bocor" })).toBeNull();
    });
  });

  it("AC24 Hold with a special line without a photo shows Foto wajib untuk Hold at the line and sends nothing", async () => {
    await openDecision(l1());
    typeTotal("0");
    tick();
    fillCard(1, "Uji Bocor", "1");
    await fillCardLine(1, 1, "1", "Bocor");
    pick("Hold");
    click(SAVE);
    expect(await cardLine(1, 1).findByText("Foto wajib untuk Hold")).toBeTruthy();
    expect(decideMock).not.toHaveBeenCalled();
  });
});

describe("the save", () => {
  it("AC29 two special tests of 13 on a lot of 30 refuse the save above Simpan, which stays on; with one test it saves", async () => {
    // Visual 13 + 13 + 13 = 39 above the undecided 30; without the second test 26.
    const visual13 = { ...livePlan, lot_qty: 30, sample_size: 13, cell_sample_size: 13, ac: 1, re: 2 };
    await openDecision(l1({ received_qty: 30, accepted_qty: 30, hold_qty: 30, sampling_plan: visual13, special_plan: specialPlan({ lot_qty: 30 }) }));
    typeTotal("0");
    tick();
    click("Tambah Uji Khusus");
    fillCard(1, "Uji Bocor", "0");
    fillCard(2, "Uji Tekan", "0");
    click(SAVE);
    expect(await screen.findByText("Jumlah sampel semua uji melebihi sisa lot")).toBeTruthy();
    expect(save().hasAttribute("disabled")).toBe(false);
    expect(decideMock).not.toHaveBeenCalled();
    click("Keluarkan uji khusus 2");
    fireEvent.click(within(screen.getByRole("dialog", { name: "Keluarkan uji khusus ini?" })).getByRole("button", { name: "Keluarkan" }));
    click(SAVE);
    await waitFor(() => expect(item().special_tests).toEqual([sentTest()]));
  });

  it("AC10 Tampilkan Rencana Terbaru reads the plan of every card again and the save sends the new keys", async () => {
    const { update } = await openDecision(l1(), CHOOSER);
    typeTotal("0");
    tick();
    click("Tambah Uji Khusus");
    fillCard(1, "Uji Bocor", "0");
    fillCard(2, "Uji Tekan", "0");
    fireEvent.click(card(2).getByRole("button", { name: "Ubah Standar" }));
    const combobox = () => card(2).getByRole("combobox", { name: "Standar sampling Uji Khusus 2" });
    await waitFor(() => expect(combobox().hasAttribute("disabled")).toBe(false));
    fireEvent.click(combobox());
    fireEvent.click(await screen.findByRole("option", { name: "Kritis AQL 0,65" }));
    await waitFor(() => expect(formula(2)).toContain("Diperiksa20 Pcs"));
    typeCard(2, "Alasan memakai standar ini", "Botol kaca baru");
    // A publisher moves the mark: the Default Uji Khusus of the lot and the plan of "Kritis AQL 0,65" change.
    decideMock.mockRejectedValueOnce(new ApiClientError(409, "Rencana sampling berubah", { code: "SAMPLING_PLAN_CHANGED" }));
    samplingPlansMock.mockResolvedValue(plansRead(kritisPlan(KRITIS_MOVED_KEY)));
    click(SAVE);
    await waitFor(() => expect(reload).toHaveBeenCalled());
    update(l1({ version: 3, special_plan: specialPlan({ plan_key: MOVED_KEY, sample_size: 20, cell_sample_size: 20 }) }));
    fireEvent.click(await screen.findByRole("button", { name: "Tampilkan Rencana Terbaru" }));
    await waitFor(() => expect(formula(1)).toContain("Diperiksa20 Pcs"));
    click(SAVE);
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(2));
    expect(item(1).special_tests).toEqual([
      sentTest({ sampling_plan_key: MOVED_KEY }),
      sentTest({ name: "Uji Tekan", sampling_plan_key: KRITIS_MOVED_KEY, sampling_standard_slug: "kritis", sampling_reason: "Botol kaca baru" }),
    ]);
  });

  it("a lost answer keeps the cards locked with Kirim Ulang, and the resend repeats the same body", async () => {
    await openDecision(l1());
    typeTotal("0");
    tick();
    fillCard(1, "Uji Bocor", "0");
    decideMock.mockRejectedValueOnce(new TypeError("Lost"));
    click(SAVE);
    await screen.findByText("Status penyimpanan belum pasti");
    expect(cardField(1, "Nama uji").matches(":disabled")).toBe(true);
    expect(screen.getByRole("checkbox", { name: "Ada uji khusus" }).matches(":disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Tambah Uji Khusus" }).matches(":disabled")).toBe(true);
    click("Kirim Ulang");
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(2));
    expect(decideMock.mock.calls[1]![1]).toEqual(decideMock.mock.calls[0]![1]);
    expect(item().special_tests).toEqual([sentTest()]);
  });
});

// ─── The plan reads of the cards (special-test ui.md → States; CODE review fe r1 F1, F2, F3, F9) ───────────────────────
const PADAT_KEY = "a".repeat(64);
const padat = { slug: "padat", version_number: 5, document_code: "STD", revision: "01", name: "Padat AQL 0,4", is_special_default: false };
const padatPlan = () => specialPlan({ standard: padat, cell_sample_size: 32, sample_size: 32, plan_key: PADAT_KEY });
const readOf = (standard: Wire, plan: Wire) => ({ standard, lots: [{ lot_slug: "lot-0012", sampling_plan: plan }] });
const withPadat = () => listMock.mockResolvedValue({
  items: [...rows, listRow("padat", "Padat AQL 0,4", 5, false)], total: rows.length + 1, page: 1, take: 25, query: { status: "PUBLISHED", page: 1, take: 25 },
});
function deferred() {
  let resolve!: (value: unknown) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<unknown>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}
/** "Ubah Standar" of a card, then a version of its combobox. */
async function chooseCard(n: number, option: string) {
  const change = card(n).queryByRole("button", { name: "Ubah Standar" });
  if (change) fireEvent.click(change);
  const combobox = () => card(n).getByRole("combobox", { name: `Standar sampling Uji Khusus ${n}` });
  await waitFor(() => expect(combobox().hasAttribute("disabled")).toBe(false));
  fireEvent.click(combobox());
  fireEvent.click(await screen.findByRole("option", { name: option }));
}
const unavailable = () => new ApiClientError(503, "Unavailable");
const retryOf = (n: number) => card(n).queryByRole("button", { name: "Coba Lagi" });

describe("the plan reads of the cards", () => {
  /** Opens "Cek Kualitas" as a chooser, after the read of the kept entries. */
  const visit = async (incoming = l1()) => {
    await openDecision(incoming, CHOOSER);
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  };
  // The entries are written 300 ms after the last change.
  const written = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 350)); });

  it.each([
    ["success", (late: ReturnType<typeof deferred>) => late.resolve(plansRead(kritisPlan()))],
    ["404", (late: ReturnType<typeof deferred>) => late.reject(new ApiClientError(404, "Versi tidak ditemukan", { code: "NOT_FOUND" }))],
  ])("F1 a late %s of a removed card leaves the card that took its place, its version, and its reason", async (_, settle) => {
    withPadat();
    const late = deferred();
    samplingPlansMock.mockImplementation(async (_slug: string, standard: string) => (standard === "kritis" ? late.promise : readOf(padat, padatPlan())));
    await openDecision(l1(), CHOOSER);
    typeTotal("0");
    tick();
    click("Tambah Uji Khusus");
    await chooseCard(1, "Kritis AQL 0,65");
    // The read of Kritis waits. The card has no entries, so it leaves without a question.
    click("Keluarkan uji khusus 1");
    expect(screen.queryByRole("group", { name: "Uji Khusus 2" })).toBeNull();
    fillCard(1, "Uji Tekan", "0");
    await chooseCard(1, "Padat AQL 0,4");
    await waitFor(() => expect(formula(1)).toContain("Diperiksa32 Pcs"));
    typeCard(1, "Alasan memakai standar ini", "Supplier baru");

    await act(async () => { settle(late); await late.promise.catch(() => undefined); });
    expect(formula(1)).toContain("Diperiksa32 Pcs");
    expect(cardField(1, "Alasan memakai standar ini").value).toBe("Supplier baru");
    click(SAVE);
    await waitFor(() => expect(item().special_tests).toEqual([
      sentTest({ name: "Uji Tekan", sampling_plan_key: PADAT_KEY, sampling_standard_slug: "padat", sampling_reason: "Supplier baru" }),
    ]));
  });

  it("F1 a removed card leaves the failed read of the card after it: the retry stays and Simpan waits for it", async () => {
    withPadat();
    samplingPlansMock.mockRejectedValue(unavailable());
    await openDecision(l1(), CHOOSER);
    typeTotal("0");
    tick();
    click("Tambah Uji Khusus");
    fillCard(2, "Uji Tekan", "0");
    await chooseCard(2, "Padat AQL 0,4");
    await waitFor(() => expect(retryOf(2)).toBeTruthy());

    click("Keluarkan uji khusus 1");
    expect(retryOf(1)).toBeTruthy();
    expect(save().hasAttribute("disabled")).toBe(true);
    samplingPlansMock.mockResolvedValue(readOf(padat, padatPlan()));
    fireEvent.click(retryOf(1)!);
    await waitFor(() => expect(formula(1)).toContain("Diperiksa32 Pcs"));
    expect(save().hasAttribute("disabled")).toBe(false);
  });

  it.each([
    ["failed", () => samplingPlansMock.mockRejectedValue(unavailable())],
    ["waiting", () => samplingPlansMock.mockImplementation(() => deferred().promise)],
  ])("F2 a %s card read does not hold the visual save once Ada uji khusus is unticked", async (_, read) => {
    read();
    await openDecision(l1(), CHOOSER);
    typeTotal("0");
    tick();
    await chooseCard(1, "Kritis AQL 0,65");
    await waitFor(() => expect(samplingPlansMock).toHaveBeenCalledTimes(1));
    tick();
    click(SAVE);
    await waitFor(() => expect(item()).toEqual({ lot_slug: "lot-0012", expected_lot_version: 2, result: "RELEASED", total_reject_qty: 0, sampling_plan_key: PLAN_KEY }));
  });

  it("F3 a restored version keeps its reason through a failed read, its retry, a close, and the next open", async () => {
    const stored = () => [...drafts.values()][0];
    await visit();
    typeTotal("0");
    tick();
    fillCard(1, "Uji Bocor", "0");
    await chooseCard(1, "Kritis AQL 0,65");
    await waitFor(() => expect(formula(1)).toContain("Diperiksa20 Pcs"));
    typeCard(1, "Alasan memakai standar ini", "Botol kaca baru");
    await written();
    cleanup();

    samplingPlansMock.mockRejectedValue(unavailable());
    await visit();
    expect(await screen.findByText("Isian terakhir dipulihkan.")).toBeTruthy();
    await waitFor(() => expect(retryOf(1)).toBeTruthy());
    expect(cardField(1, "Alasan memakai standar ini").value).toBe("Botol kaca baru");
    expect(save().hasAttribute("disabled")).toBe(true);
    await written();
    expect(stored()).toMatchObject({ special_tests: [{ sampling_standard_slug: "kritis", sampling_reason: "Botol kaca baru" }] });

    samplingPlansMock.mockResolvedValue(plansRead(kritisPlan()));
    fireEvent.click(retryOf(1)!);
    await waitFor(() => expect(formula(1)).toContain("Diperiksa20 Pcs"));
    expect(cardField(1, "Alasan memakai standar ini").value).toBe("Botol kaca baru");
    await written();
    cleanup();

    await visit();
    await waitFor(() => expect(formula(1)).toContain("Diperiksa20 Pcs"));
    expect(cardField(1, "Alasan memakai standar ini").value).toBe("Botol kaca baru");
    click(SAVE);
    await waitFor(() => expect(item().special_tests).toEqual([
      sentTest({ sampling_plan_key: KRITIS_KEY, sampling_standard_slug: "kritis", sampling_reason: "Botol kaca baru" }),
    ]));
  });

  it.each([
    ["failed", () => samplingPlansMock.mockRejectedValue(unavailable())],
    ["stalled", () => samplingPlansMock.mockImplementation(() => deferred().promise)],
  ])("F18 a restored draft with Kritis on a lot that another operator held: a %s SPECIAL read keeps Simpan on, and the follow-up saves", async (_, read) => {
    await visit();
    typeTotal("0");
    tick();
    fillCard(1, "Uji Bocor", "0");
    await chooseCard(1, "Kritis AQL 0,65");
    await waitFor(() => expect(formula(1)).toContain("Diperiksa20 Pcs"));
    typeCard(1, "Alasan memakai standar ini", "Botol kaca baru");
    await written();
    cleanup();

    // Another operator saved a HOLD of 9 issue in 80 (version 3). The SPECIAL read of Kritis fails or never answers.
    read();
    await visit(l1({ version: 3, quality_status: "HOLD", decisions: [wireHold()], sampling_plan: planFields }));
    // FE-r1 F2: the entries of a first check fill no follow-up of a HOLD, so no notice says that they came back.
    expect(screen.queryByText("Isian terakhir dipulihkan.")).toBeNull();
    expect(screen.queryByRole("checkbox", { name: "Ada uji khusus" })).toBeNull();
    pick("Release");
    fireEvent.change(screen.getByRole("textbox", { name: /^Alasan release/ }), { target: { value: "Disetujui pembeli" } });
    await waitFor(() => expect(save().hasAttribute("disabled")).toBe(false));
    click(SAVE);
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(1));
    expect(item()).toEqual({ lot_slug: "lot-0012", expected_lot_version: 3, result: "RELEASED", total_reject_qty: 0, deviation_reason: "Disetujui pembeli" });
    // Only the choice of the first visit read Kritis: the hidden card of the draft reads no plan.
    expect(samplingPlansMock.mock.calls.map(([, standard, , purpose]) => `${standard}:${purpose}`)).toEqual(["kritis:SPECIAL"]);
  });

  describe("F23 a restored card on Kritis reads its plan when the card becomes active", () => {
    const reads = () => samplingPlansMock.mock.calls.map(([, standard, , purpose]) => `${standard}:${purpose}`);
    /** Kritis with its reason on card 1. */
    async function chooseKritis() {
      fillCard(1, "Uji Bocor", "0");
      await chooseCard(1, "Kritis AQL 0,65");
      await waitFor(() => expect(formula(1)).toContain("Diperiksa20 Pcs"));
      typeCard(1, "Alasan memakai standar ini", "Botol kaca baru");
    }
    /** The card shows 20 Pcs and its reason, and Simpan sends the version, the reason, and the Kritis plan key. */
    async function savesKritis() {
      await waitFor(() => expect(formula(1)).toContain("Diperiksa20 Pcs"));
      expect(cardField(1, "Alasan memakai standar ini").value).toBe("Botol kaca baru");
      await waitFor(() => expect(save().hasAttribute("disabled")).toBe(false));
      click(SAVE);
      await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(1));
      expect(item().special_tests).toEqual([
        sentTest({ sampling_plan_key: KRITIS_KEY, sampling_standard_slug: "kritis", sampling_reason: "Botol kaca baru" }),
      ]);
      expect(reads()).toEqual(["kritis:SPECIAL", "kritis:SPECIAL"]);
    }

    it("Mulai Cek 2 on a HOLD, Kritis with its reason, a close of the unsaved entries, and the next open", async () => {
      const held = () => l1({ version: 3, quality_status: "HOLD", decisions: [wireHold()] });
      await visit(held());
      click("Mulai Cek 2");
      fireEvent.change(screen.getByRole("textbox", { name: named("Alasan cek lagi") }), { target: { value: "Diganti supplier" } });
      typeTotal("0");
      tick();
      await chooseKritis();
      await written();
      cleanup();

      await visit(held());
      expect(await screen.findByText("Isian terakhir dipulihkan.")).toBeTruthy();
      await savesKritis();
      expect(item()).toMatchObject({ recheck_reason: "Diganti supplier" });
    });

    it("an unticked draft with a card on Kritis, then the tick", async () => {
      await visit();
      typeTotal("0");
      tick();
      await chooseKritis();
      tick();
      await written();
      cleanup();

      await visit();
      expect(await screen.findByText("Isian terakhir dipulihkan.")).toBeTruthy();
      // The hidden card reads nothing until the tick shows it.
      expect(reads()).toEqual(["kritis:SPECIAL"]);
      tick();
      await savesKritis();
    });

    it("FE-r2 F3 a first check with a photo and Kritis outlives an open and a close of the HOLD of another operator", async () => {
      await visit();
      typeTotal("2");
      await fillDefect(1, "2", "Tutup retak", "retak.jpg");
      tick();
      await chooseKritis();
      await written();
      cleanup();

      const held = l1({ version: 3, quality_status: "HOLD", decisions: [wireHold()], sampling_plan: planFields });
      await visit(held);
      expect(screen.queryByText("Isian terakhir dipulihkan.")).toBeNull();
      await written();
      cleanup();
      expect(drafts.size).toBe(1);

      // The HOLD was reversed.
      await visit(l1({ version: 4 }));
      expect(await screen.findByText("Isian terakhir dipulihkan.")).toBeTruthy();
      // The first Total Issue is the one of Uji Visual.
      expect(screen.getAllByRole<HTMLInputElement>("textbox", { name: /^Total Issue/ })[0]!.value).toBe("2");
      expect(screen.getByRole("button", { name: "Lihat Foto 1: Tutup retak" })).toBeTruthy();
      await waitFor(() => expect(formula(1)).toContain("Diperiksa20 Pcs"));
      expect(cardField(1, "Alasan memakai standar ini").value).toBe("Botol kaca baru");
      cleanup();

      // A typed reason of the follow-up replaces it.
      await visit(held);
      pick("Release");
      fireEvent.change(screen.getByRole("textbox", { name: /^Alasan release/ }), { target: { value: "Disetujui pembeli" } });
      await written();
      expect([...drafts.values()]).toMatchObject([{ deviation_reason: "Disetujui pembeli", special_tests: [] }]);
    });

    // F26: at the HOLD the mark is on Kritis, and the reversal moves it back to Uji Khusus AQL 1,0. The card keeps Kritis against
    // the accepted default, not against the default of the render before the click.
    const kritisDefault = () => specialPlan({ standard: { ...kritis, is_special_default: true }, cell_sample_size: 20, sample_size: 20, plan_key: KRITIS_MOVED_KEY });
    it.each([
      ["the mark stays on Uji Khusus AQL 1,0", {}],
      ["the mark is on Kritis at the HOLD and moves back to Uji Khusus AQL 1,0 with the reversal", { special_plan: kritisDefault() }],
    ])("a draft hidden by the HOLD of another operator, then the reversal of that HOLD and Tampilkan Rencana Terbaru: %s", async (_, mark) => {
      await visit();
      typeTotal("0");
      tick();
      await chooseKritis();
      await written();
      cleanup();

      const { update } = await openDecision(l1({ version: 3, quality_status: "HOLD", decisions: [wireHold()], sampling_plan: planFields, ...mark }), CHOOSER);
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
      // FE-r1 F2: the draft of the first check waits while the HOLD is open, and fills nothing.
      expect(screen.queryByText("Isian terakhir dipulihkan.")).toBeNull();
      expect(screen.queryByRole("checkbox", { name: "Ada uji khusus" })).toBeNull();
      expect(reads()).toEqual(["kritis:SPECIAL"]);
      // The HOLD was reversed (version 4): the lot waits for its first check again, so the plans of the dialog change.
      update(l1({ version: 4 }));
      fireEvent.click(await screen.findByRole("button", { name: "Tampilkan Rencana Terbaru" }));
      expect(await screen.findByText("Isian terakhir dipulihkan.")).toBeTruthy();
      await savesKritis();
    });
  });

  it("F9 the mark moves to Kritis AQL 0,65 at the same lot version: the card on Kritis becomes the default and loses its reason", async () => {
    const { update } = await openDecision(l1(), CHOOSER);
    typeTotal("0");
    tick();
    click("Tambah Uji Khusus");
    fillCard(1, "Uji Bocor", "0");
    fillCard(2, "Uji Tekan", "0");
    await chooseCard(2, "Kritis AQL 0,65");
    await waitFor(() => expect(formula(2)).toContain("Diperiksa20 Pcs"));
    typeCard(2, "Alasan memakai standar ini", "Botol kaca baru");

    // A publisher moves the mark. The lot version stays 2; the SPECIAL read of Kritis names it the Default Uji Khusus now.
    const marked = { ...kritis, is_special_default: true };
    const moved = specialPlan({ standard: marked, cell_sample_size: 20, sample_size: 20, plan_key: KRITIS_MOVED_KEY });
    samplingPlansMock.mockResolvedValue(readOf(marked, moved));
    update(l1({ special_plan: moved }));
    fireEvent.click(await screen.findByRole("button", { name: "Tampilkan Rencana Terbaru" }));

    await waitFor(() => expect(formula(1)).toContain("Diperiksa20 Pcs"));
    expect(formula(2)).toContain("Diperiksa20 Pcs");
    expect(cardGroup(1).textContent).toContain("Kritis AQL 0,65 (Default Uji Khusus)");
    expect(cardGroup(2).textContent).toContain("Kritis AQL 0,65 (Default Uji Khusus)");
    expect(card(2).queryByRole("textbox", { name: named("Alasan memakai standar ini") })).toBeNull();
    click(SAVE);
    await waitFor(() => expect(item().special_tests).toEqual([
      sentTest({ sampling_plan_key: KRITIS_MOVED_KEY }),
      sentTest({ name: "Uji Tekan", sampling_plan_key: KRITIS_MOVED_KEY }),
    ]));
    expect(samplingPlansMock.mock.calls.map(([, standard, , purpose]) => `${standard}:${purpose}`)).toEqual(["kritis:SPECIAL"]);
  });
});

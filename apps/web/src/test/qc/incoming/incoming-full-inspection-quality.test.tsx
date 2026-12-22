/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useQuery } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "jotai";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";

// "Sortir 100%" of Cek Kualitas (docs/modules/qc/full-inspection/ui.md). The lot of README → Acceptance criteria: 1.000 Pcs, counted, with a
// sample of 80, Ac 7 and Re 8. "Staff" has no release key.

const { decideMock, copyMock, moveMock } = vi.hoisted(() => ({ decideMock: vi.fn(), copyMock: vi.fn(), moveMock: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming-decision.service", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/incoming-decision.service")>(), decide: decideMock,
}));
vi.mock("@/features/qc/incoming/incoming.service", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/incoming.service")>(), orderFullInspection: moveMock,
}));
vi.mock("@/features/qc/incoming/defect-photo-copy", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/defect-photo-copy")>(), copyDefectPhoto: copyMock,
}));
// jsdom has no IndexedDB, so a map stands in for the entries that stay on the device.
const drafts = new Map<string, object>();
vi.mock("@/lib/draft-store", () => ({
  readDraft: async (key: string, parse: (value: unknown) => object | null) => ({ available: true, value: drafts.has(key) ? parse(structuredClone(drafts.get(key))) : null }),
  writeDraft: async (key: string, value: object) => { drafts.set(key, structuredClone(value)); return true; },
  removeDraft: async (key: string) => { drafts.delete(key); return true; },
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...await original<typeof import("@tanstack/react-router")>(), useBlocker: () => ({ status: "idle" }),
}));

import { SortMoveCard } from "@/features/qc/incoming/components/full-inspection-move-card";
import { qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";
import { useIncomingFullInspection } from "@/features/qc/incoming/use.incoming";
import { useQCSession } from "@/features/qc/use.qc-session";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { setupQueryClient } from "../qc.render";
import { incomingWith, livePlan, noPlan, planFields, PLAN_KEY, wireDecision, wireDefect, wireHold, wireLot } from "./decision.fixtures";
import { click, DECIDE_GRANTS, field, fillDefect, line, openDecision, pick, RELEASE_GRANTS, total, type, typeTotal } from "./decision.render";

type Wire = Record<string, unknown>;
const SAVE = "Simpan";
const SORT = "Sortir 100%";
const WITHOUT = "Putuskan tanpa hasil";
const HINT = "Sisa lot disortir semua. Lot ditahan dan Berita Acara dibuat.";
const WARNING = "Uji khusus merusak sampel: sortir tidak bisa memeriksa karakteristik ini.";
const AT_RE = "Issue sudah mencapai batas tolak. Sampel baru tidak boleh menggantikannya.";
const REQUIRED = "Alasan wajib diisi";
const CHECKED = /^Jumlah diperiksa/;

const order = { at_check: true, reason: null, created_by: "qc@example.com", created_at: "2026-12-16T03:00:00.000Z" };
/** The Default Uji Khusus: 13 unit, Ac 0 / Re 1. */
const specialFields = {
  ...planFields, standard: { slug: "uji-khusus", version_number: 3, document_code: "STD", revision: "01", name: "Uji Khusus AQL 1,0" },
  level: "S2", cell_sample_size: 13, cell_ac: 0, sample_size: 13, ac: 0, re: 1,
};
const special = { special_plan: { ...livePlan, ...specialFields, is_special_default: true, plan_key: "c".repeat(64) }, special_test_blockers: [], special_sample_qty: 0 };
/** The stored destructive test "Uji Bocor" with 1 failure of 13, at its Re. */
const bocor = {
  position: 1, name: "Uji Bocor", destructive: true, sampling_plan: { ...specialFields, was_default: true, chosen_reason: null }, defect_qty: 1, recommendation: "HOLD",
  issue: { slug: "iss-13", issue_number: "QCG-202612-00013", qty: 13, status: "POSTED" },
};

const lot = (fields: Wire = {}) => incomingWith([wireLot("lot-0012", fields)]);
const held = (hold: Wire = {}, fields: Wire = {}) => lot({ version: 3, quality_status: "HOLD", decisions: [{ ...wireHold(), ...hold }], ...fields });
const ordered = (hold: Wire = {}, fields: Wire = {}) => held({ full_inspection: order, ...hold }, fields);
/** AC24: 3 visual issues and the failed destructive test. Its 13 unit left the lot, so 987 are held. */
const bocorHold = {
  sample_defect_qty: 3, held_qty: 987, defects: [wireDefect(1, 3, "Tutup retak"), { ...wireDefect(2, 1, "Bocor di segel"), special_test_position: 1 }], special_tests: [bocor],
};
const bocorLot = { hold_qty: 987, special_sample_qty: 13 };

const item = (call = 0) => decideMock.mock.calls[call]![1].decision_items[0];
const radio = (name: string) => screen.getByRole<HTMLButtonElement>("radio", { name });
const radios = () => screen.queryAllByRole("radio").map((option) => option.parentElement?.textContent);
const summary = (text: string) => expect(screen.getByText(text)).toBeTruthy();
const good = () => screen.getByRole("status", { name: "Good" }).textContent;
const refusedAt = async (name: RegExp, message: string) => {
  await waitFor(() => expect(field(name).getAttribute("aria-invalid")).toBe("true"));
  expect(screen.getByText(message)).toBeTruthy();
  expect(decideMock).not.toHaveBeenCalled();
};
/** The visual issues of the first check, on one line. */
async function issues(count: number, photo?: string) {
  typeTotal(String(count));
  await fillDefect(1, String(count), "Tutup bocor", photo);
}
/** "Uji Bocor" as the first card, with its failure. */
async function failedDestructiveTest() {
  fireEvent.click(screen.getByRole("checkbox", { name: "Ada uji khusus" }));
  const card = within(screen.getByRole("group", { name: "Uji Khusus 1" }));
  fireEvent.change(card.getByRole("textbox", { name: /^Nama uji/ }), { target: { value: "Uji Bocor" } });
  fireEvent.click(card.getByRole("checkbox", { name: /^Uji merusak sampel/ }));
  fireEvent.change(card.getByRole("textbox", { name: /^Total Issue/ }), { target: { value: "1" } });
  const entry = within(card.getByRole("group", { name: "Issue 1 (Uji Khusus 1)" }));
  fireEvent.change(entry.getByRole("textbox", { name: /^Jumlah/ }), { target: { value: "1" } });
  fireEvent.change(entry.getByRole("textbox", { name: /^Keterangan/ }), { target: { value: "Bocor di segel" } });
  fireEvent.change(entry.getByLabelText("File foto issue 1 (Uji Khusus 1)"), { target: { files: [new File(["x"], "segel.jpg", { type: "image/jpeg" })] } });
  await entry.findByRole("button", { name: "Lihat Foto 1: Bocor di segel" });
}

beforeEach(() => {
  drafts.clear();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  copyMock.mockImplementation(async (file: File) => file);
  decideMock.mockResolvedValue({ ...held(), version: 4 });
});
afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); });

describe("the choice Sortir 100% of Cek Kualitas", () => {
  it("AC1 staff save 9 issues with photos as Sortir 100%, between Cek ulang and Hold, and the dialog closes", async () => {
    const { onOpenChange } = await openDecision(lot(), DECIDE_GRANTS);
    await issues(9, "tutup.jpg");
    expect(radios()).toEqual(["Cek ulang", SORT, "Hold", "Release"]);
    pick(SORT);
    expect(radio(SORT).getAttribute("aria-checked")).toBe("true");
    expect(radio("Hold").getAttribute("aria-checked")).toBe("false");
    summary(HINT);
    expect(screen.queryByRole("textbox", { name: /^Alasan/ })).toBeNull();
    click(SAVE);
    await waitFor(() => expect(item()).toEqual({
      lot_slug: "lot-0012", expected_lot_version: 2, result: "HOLD", full_inspection: true, total_reject_qty: 9, sampling_plan_key: PLAN_KEY,
      defects: [{ defect_qty: 9, reason: "Tutup bocor", photos: [{ file_position: 1 }] }],
    }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it("a change from Sortir 100% to Hold sends a plain Hold", async () => {
    await openDecision(lot());
    await issues(9, "tutup.jpg");
    pick(SORT);
    pick("Hold");
    expect(radio(SORT).getAttribute("aria-checked")).toBe("false");
    expect(screen.queryByText(HINT)).toBeNull();
    click(SAVE);
    await waitFor(() => expect(item()).toMatchObject({ result: "HOLD", total_reject_qty: 9 }));
    expect(item()).not.toHaveProperty("full_inspection");
  });

  it("AC3 a line without a photo refuses Sortir 100% at that line", async () => {
    await openDecision(lot());
    await issues(9);
    pick(SORT);
    click(SAVE);
    expect(await line(1).findByText("Foto wajib untuk Hold")).toBeTruthy();
    expect(decideMock).not.toHaveBeenCalled();
  });

  it("AC4 3 issues without a reason are refused at Alasan menahan lot, and saved with it", async () => {
    await openDecision(lot(), DECIDE_GRANTS);
    await issues(3, "tutup.jpg");
    pick(SORT);
    click(SAVE);
    await refusedAt(/^Alasan menahan lot/, REQUIRED);
    type(/^Alasan menahan lot/, "Diminta produksi");
    click(SAVE);
    await waitFor(() => expect(item()).toMatchObject({ result: "HOLD", full_inspection: true, deviation_reason: "Diminta produksi" }));
  });

  it.each([
    ["a lot without a plan", { sampling_plan: noPlan }],
    ["a sample of the whole lot", { received_qty: 80, accepted_qty: 80, hold_qty: 80 }],
  ])("BR4 %s has no choice Sortir 100%", async (_name, fields) => {
    await openDecision(lot(fields));
    await issues(3);
    expect(radios()).toEqual(["Cek ulang", "Hold", "Release"]);
  });

  it("AC17 a destructive test at its Re shows the warning and needs a reason", async () => {
    await openDecision(lot(special), DECIDE_GRANTS);
    await issues(3, "tutup.jpg");
    await failedDestructiveTest();
    pick("Hold");
    expect(screen.queryByText(WARNING)).toBeNull();
    pick(SORT);
    summary(WARNING);
    click(SAVE);
    await refusedAt(/^Alasan menahan lot/, REQUIRED);
    type(/^Alasan menahan lot/, "Visual juga buruk");
    click(SAVE);
    await waitFor(() => expect(item()).toMatchObject({ result: "HOLD", full_inspection: true, deviation_reason: "Visual juga buruk", special_tests: [{ destructive: true, total_issue_qty: 1 }] }));
  });
});

describe("Cek ulang of Cek Kualitas (BR15)", () => {
  it("AC18 8 issues turn Cek ulang off with its text; 7 issues and a reason save it", async () => {
    await openDecision(lot(), DECIDE_GRANTS);
    await issues(8);
    expect(radio("Cek ulang").disabled).toBe(true);
    summary(AT_RE);
    await issues(7);
    expect(radio("Cek ulang").disabled).toBe(false);
    expect(screen.queryByText(AT_RE)).toBeNull();
    pick("Cek ulang");
    type(/^Alasan cek ulang/, "Salah ambil sampel");
    click(SAVE);
    await waitFor(() => expect(item()).toMatchObject({ result: "RECHECK", total_reject_qty: 7, deviation_reason: "Salah ambil sampel" }));
  });

  it("AC18 Cek ulang chosen at 7 is refused after a change to 8, with one text", async () => {
    await openDecision(lot());
    await issues(7);
    pick("Cek ulang");
    await issues(8);
    click(SAVE);
    await waitFor(() => expect(screen.getAllByText(AT_RE).map((text) => text.getAttribute("role"))).toEqual(["alert"]));
    expect(decideMock).not.toHaveBeenCalled();
  });

  it("AC19 3 issues and Cek ulang without a reason are refused at the reason", async () => {
    await openDecision(lot());
    await issues(3);
    pick("Cek ulang");
    click(SAVE);
    await refusedAt(/^Alasan cek ulang/, REQUIRED);
  });
});

describe("the dialog Hasil Sortir 100%", () => {
  const openResult = (incoming = ordered(), grants = DECIDE_GRANTS) => openDecision(incoming, grants);
  async function result(checked: string, found: string) {
    type(CHECKED, checked);
    typeTotal(found);
    if (Number(found) > 0) await fillDefect(1, found, "Tutup bocor");
  }

  it("AC7 staff type 991 checked and 91 issues without a photo or a reason: Good 900 and Issue 100", async () => {
    await openResult();
    expect(screen.getByRole("dialog", { name: "Hasil Sortir 100%" })).toBeTruthy();
    summary("Ditahan 1.000 Pcs");
    summary("Sampel: 9 issue dari 80 unit. Sisa yang disortir: 991 Pcs");
    expect(screen.queryByText("Kelanjutan lot")).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(field(CHECKED).value).toBe("");
    expect(total().value).toBe("");
    await result("991", "91");
    expect(good()).toBe("900 Pcs");
    summary("Good 900 · Issue 100 Pcs (9 sebelum sortir + 91 sortir)");
    expect(screen.queryByRole("textbox", { name: /^Alasan/ })).toBeNull();
    click(SAVE);
    await waitFor(() => expect(item()).toEqual({
      lot_slug: "lot-0012", expected_lot_version: 3, result: "RELEASED", checked_qty: 991, total_reject_qty: 91, defects: [{ defect_qty: 91, reason: "Tutup bocor", photos: [] }],
    }));
  });

  it("AC9 0 issues give Good 991 and Issue 9", async () => {
    await openResult();
    await result("991", "0");
    summary("Good 991 · Issue 9 Pcs (9 sebelum sortir + 0 sortir)");
    click(SAVE);
    await waitFor(() => expect(item()).toEqual({ lot_slug: "lot-0012", expected_lot_version: 3, result: "RELEASED", checked_qty: 991, total_reject_qty: 0 }));
  });

  it("AC9 992 issues are refused at Total Issue", async () => {
    await openResult();
    await result("991", "992");
    click(SAVE);
    await waitFor(() => expect(total().getAttribute("aria-invalid")).toBe("true"));
    expect(decideMock).not.toHaveBeenCalled();
  });

  it.each([["990", "Jumlah diperiksa harus 991"], ["", "Jumlah diperiksa wajib diisi"]])("AC8 \"%s\" checked is refused at the checked quantity, and no Good shows", async (checked, message) => {
    await openResult();
    await result(checked, "91");
    expect(good()).toBe("—");
    expect(screen.queryByText(/^Good \d/)).toBeNull();
    click(SAVE);
    await refusedAt(CHECKED, message);
    expect(document.activeElement).toBe(field(CHECKED));
  });

  it("AC22 20 issues of 80 and a sort of 980 with 150 give Good 830 and Issue 170", async () => {
    await openResult(ordered({ sample_defect_qty: 20, defects: [wireDefect(1, 20, "Tutup bocor")] }));
    summary("Sampel: 20 issue dari 80 unit. Sisa yang disortir: 980 Pcs");
    await result("980", "150");
    summary("Good 830 · Issue 170 Pcs (20 sebelum sortir + 150 sortir)");
  });

  it("AC24 after a destructive test of 13 the rest to sort is 984, with the warning", async () => {
    await openResult(ordered(bocorHold, bocorLot));
    summary("Ditahan 987 Pcs");
    summary("Sampel: 3 issue dari 80 unit. Sisa yang disortir: 984 Pcs");
    summary(WARNING);
    await result("984", "0");
    click(SAVE);
    await waitFor(() => expect(item()).toMatchObject({ result: "RELEASED", checked_qty: 984, total_reject_qty: 0 }));
    expect(item()).not.toHaveProperty("special_tests");
  });

  it("the form waits for the finished count", async () => {
    await openResult(ordered({}, { counted_at: null }), RELEASE_GRANTS);
    summary("Selesaikan Cek Kuantitas dulu, lalu isi hasil sortir.");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: SAVE })).toBeNull();
    expect(screen.getByRole("button", { name: WITHOUT })).toBeTruthy();
  });

  it("AC30 a count of 9 leaves nothing to sort: Kepala QC decides without a result", async () => {
    await openResult(ordered({}, { accepted_qty: 9, hold_qty: 9 }), RELEASE_GRANTS);
    summary("Tidak ada sisa untuk disortir. Kepala QC memutuskan tanpa hasil.");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: SAVE })).toBeNull();
    click(WITHOUT);
    pick("Release");
    type(/^Alasan release/, "Semua sisa sudah issue");
    click(SAVE);
    await waitFor(() => expect(item()).toEqual({ lot_slug: "lot-0012", expected_lot_version: 3, result: "RELEASED", total_reject_qty: 0, deviation_reason: "Semua sisa sudah issue" }));
  });

  it("AC13 staff find no Cek lagi and no Putuskan tanpa hasil", async () => {
    await openResult();
    expect(screen.queryByRole("button", { name: /^Mulai Cek/ })).toBeNull();
    expect(screen.queryByRole("button", { name: WITHOUT })).toBeNull();
    expect(screen.getByRole("button", { name: SAVE })).toBeTruthy();
  });

  it("AC13 Kepala QC decides without a result: Release with a reason or Tolak seluruh lot, and no Cek lagi", async () => {
    await openResult(ordered(), RELEASE_GRANTS);
    expect(screen.queryByRole("button", { name: /^Mulai Cek/ })).toBeNull();
    click(WITHOUT);
    expect(screen.getByRole("dialog", { name: "Tindak Lanjut Hold" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Mulai Cek/ })).toBeNull();
    expect(screen.queryByRole("textbox", { name: CHECKED })).toBeNull();
    expect(radios()).toEqual(["Release", "Tolak seluruh lot"]);
    pick("Release");
    click(SAVE);
    await refusedAt(/^Alasan release/, REQUIRED);
    type(/^Alasan release/, "Disetujui pembeli");
    click(SAVE);
    await waitFor(() => expect(item()).toEqual({ lot_slug: "lot-0012", expected_lot_version: 3, result: "RELEASED", total_reject_qty: 0, deviation_reason: "Disetujui pembeli" }));
  });

  it("Putuskan tanpa hasil asks before it drops the typed result", async () => {
    await openResult(ordered(), RELEASE_GRANTS);
    type(CHECKED, "991");
    click(WITHOUT);
    const question = within(await screen.findByRole("dialog", { name: "Buang perubahan?" }));
    expect(screen.queryByRole("dialog", { name: "Tindak Lanjut Hold" })).toBeNull();
    fireEvent.click(question.getByRole("button", { name: "Buang" }));
    expect(await screen.findByRole("dialog", { name: "Tindak Lanjut Hold" })).toBeTruthy();
  });

  it("a lost answer keeps the result read-only, with Kirim Ulang as the one way to send (DS-M07)", async () => {
    decideMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")));
    await openResult(ordered(), RELEASE_GRANTS);
    await result("991", "0");
    click(SAVE);
    expect(await screen.findByText("Status penyimpanan belum pasti")).toBeTruthy();
    expect(field(CHECKED).value).toBe("991");
    expect(field(CHECKED).matches(":disabled")).toBe(true);
    expect(screen.queryByRole("button", { name: WITHOUT })).toBeNull();
    expect(screen.queryByRole("button", { name: SAVE })).toBeNull();
    click("Kirim Ulang");
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(2));
    expect(decideMock.mock.calls[1]![1]).toEqual(decideMock.mock.calls[0]![1]);
  });

  it("FE-r1 F8 a restored result that loses its answer offers no Mulai dari awal", async () => {
    const { update } = await openDecision(ordered(), DECIDE_GRANTS);
    type(CHECKED, "991");
    fireEvent.change(total(), { target: { value: "0" } });
    await waitFor(() => expect(drafts.size).toBe(1));
    update(ordered(), false);
    update(ordered());
    await screen.findByText("Isian terakhir dipulihkan.");
    expect(screen.getByRole("button", { name: "Mulai dari awal" })).toBeTruthy();
    let lose = () => {};
    decideMock.mockImplementationOnce(() => new Promise((_resolve, reject) => { lose = () => reject(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch"))); }));
    click(SAVE);
    // Also while the save runs: a new start would show other values than the ones that went out.
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("button", { name: "Mulai dari awal" })).toBeNull();
    lose();
    await screen.findByText("Status penyimpanan belum pasti");
    expect(screen.queryByRole("button", { name: "Mulai dari awal" })).toBeNull();
    expect(field(CHECKED).value).toBe("991");
  });

  it("FE-r1 F7 an unknown Release stays on the screen after a move, and a sure refusal opens the result (FS12)", async () => {
    decideMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")))
      .mockRejectedValueOnce(new ApiClientError(409, "Data berubah", { code: "STALE_VERSION" }));
    const { update } = await openDecision(held(), RELEASE_GRANTS);
    pick("Release");
    type(/^Alasan release/, "Disetujui pembeli");
    click(SAVE);
    await screen.findByText("Status penyimpanan belum pasti");
    const showsRelease = () => {
      expect(screen.getByRole("dialog", { name: "Tindak Lanjut Hold" })).toBeTruthy();
      expect(radio("Release").getAttribute("aria-checked")).toBe("true");
      expect(field(/^Alasan release/).value).toBe("Disetujui pembeli");
      expect(screen.queryByRole("textbox", { name: CHECKED })).toBeNull();
    };
    update(ordered({}, { version: 4 }));
    showsRelease();
    // The dialog closes and opens again.
    update(ordered({}, { version: 4 }), false);
    update(ordered({}, { version: 4 }));
    showsRelease();

    click("Kirim Ulang");
    expect(await screen.findByRole("dialog", { name: "Hasil Sortir 100%" })).toBeTruthy();
    expect(decideMock.mock.calls[1]![1]).toEqual(decideMock.mock.calls[0]![1]);
    expect(field(CHECKED).value).toBe("");
    expect(total().value).toBe("");
  });
});

describe("Cek lagi of a quality Hold (BR16)", () => {
  const recheck = () => held({}, { sampling_plan: livePlan });

  it("AC20 names the goods that it is for, and refuses a save without Alasan cek lagi", async () => {
    await openDecision(recheck(), DECIDE_GRANTS);
    expect(document.body.textContent).toContain("Pakai bila supplier sudah mengganti atau memperbaiki barang.");
    expect(document.body.textContent).not.toContain("sudah disortir");
    expect(screen.queryByRole("textbox", { name: /^Alasan cek lagi/ })).toBeNull();
    click("Mulai Cek 2");
    typeTotal("0");
    click(SAVE);
    await refusedAt(/^Alasan cek lagi/, REQUIRED);
    type(/^Alasan cek lagi/, "Diganti supplier");
    click(SAVE);
    await waitFor(() => expect(item()).toEqual({
      lot_slug: "lot-0012", expected_lot_version: 3, result: "RELEASED", total_reject_qty: 0, sampling_plan_key: PLAN_KEY, recheck_reason: "Diganti supplier",
    }));
  });

  it("a first check has no Alasan cek lagi", async () => {
    await openDecision(lot());
    expect(screen.queryByRole("textbox", { name: /^Alasan cek lagi/ })).toBeNull();
  });

  it("AC31 a new check that ends in Cek ulang asks both reasons, each with its own label and error", async () => {
    await openDecision(recheck(), DECIDE_GRANTS);
    click("Mulai Cek 2");
    await issues(3);
    pick("Cek ulang");
    click(SAVE);
    await waitFor(() => expect(field(/^Alasan cek ulang/).getAttribute("aria-invalid")).toBe("true"));
    expect(field(/^Alasan cek lagi/).getAttribute("aria-invalid")).toBe("true");
    expect(screen.getAllByText(REQUIRED)).toHaveLength(2);
    expect(decideMock).not.toHaveBeenCalled();
    type(/^Alasan cek lagi/, "Diganti supplier");
    type(/^Alasan cek ulang/, "Salah ambil sampel");
    click(SAVE);
    await waitFor(() => expect(item()).toMatchObject({ result: "RECHECK", recheck_reason: "Diganti supplier", deviation_reason: "Salah ambil sampel" }));
  });
});

describe("the card Pindahkan ke Sortir 100% (BR13)", () => {
  const MOVE = "Pindahkan ke Sortir 100%";
  const onMoved = vi.fn();
  const refresh = vi.fn();
  function Page({ incoming, blocked }: { incoming: ResponseQCIncomingDTO; blocked: boolean }) {
    const move = useIncomingFullInspection(incoming.slug);
    useQuery({ queryKey: qcIncomingKeys.scopedDetail(incoming.slug, useQCSession().scope), queryFn: () => { refresh(); return null; } });
    const [first] = incoming.items!;
    return <SortMoveCard incoming={incoming} row={{ item: first!, lot: first!.lots[0]! }} move={move} disabled={blocked} onMoved={onMoved} />;
  }
  function openCard(incoming: ResponseQCIncomingDTO, { grants = RELEASE_GRANTS, blocked = false } = {}) {
    const { wrapper } = setupQueryClient();
    render(<Provider store={signInWith(grants)}><Page incoming={incoming} blocked={blocked} /></Provider>, { wrapper });
  }
  const button = () => screen.queryByRole<HTMLButtonElement>("button", { name: MOVE });
  const sent = (reason?: string) => ["inc-1", { expected_version: held().version, lot_slug: "lot-0012", expected_lot_version: 3, check: "QUALITY", ...(reason && { reason }) }, expect.any(String), expect.any(Function)];
  beforeEach(() => { moveMock.mockResolvedValue({ ...ordered(), version: 9 }); });

  it("Kepala QC moves the Hold with one click, and the old BA stays", async () => {
    openCard(held());
    summary("Berita Acara lama tetap berlaku.");
    expect(screen.queryByText(WARNING)).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(button()!);
    await waitFor(() => expect(onMoved).toHaveBeenCalledTimes(1));
    expect(moveMock.mock.calls).toEqual([sent()]);
  });

  it("FQ04 staff, and Kepala QC without the category read key, see no move", () => {
    openCard(held(), { grants: DECIDE_GRANTS });
    expect(button()).toBeNull();
    openCard(held(), { grants: ["qc:incoming:read", "qc:incoming:release"] });
    expect(button()).toBeNull();
  });

  it.each([
    ["AC29 a Hold without its own sample", lot({
      version: 3, quality_status: "HOLD", good_qty: 600, hold_qty: 400,
      decisions: [
        wireDecision("qcd-1", { good_qty: 600, sample_defect_qty: 0, recommendation: "ACCEPT", sampling_plan: planFields }),
        { ...wireHold(), sample_defect_qty: null, sample_decision_slug: "qcd-1", defects: [], held_qty: 400 },
      ],
    })],
    ["BR4 a Hold without a plan", held({ sampling_plan: undefined })],
    ["a Hold that waits for its result", ordered()],
    ["a lot without a Hold", lot()],
  ])("%s has no move", (_name, incoming) => {
    openCard(incoming);
    expect(button()).toBeNull();
  });

  it("BR14 a destructive test at its Re shows the warning and needs a reason", async () => {
    openCard(held(bocorHold, bocorLot));
    summary(WARNING);
    fireEvent.click(button()!);
    expect(await screen.findByText(REQUIRED)).toBeTruthy();
    expect(field(/^Alasan/).getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(field(/^Alasan/));
    expect(moveMock).not.toHaveBeenCalled();
    type(/^Alasan/, "Visual juga buruk");
    fireEvent.click(button()!);
    await waitFor(() => expect(moveMock.mock.calls).toEqual([sent("Visual juga buruk")]));
  });

  it("a refusal shows in the card, and a 409 reads the Incoming again", async () => {
    moveMock.mockRejectedValueOnce(new ApiClientError(409, "Data sudah berubah. Muat ulang.", { code: "STALE_VERSION" }));
    openCard(held());
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    fireEvent.click(button()!);
    expect((await screen.findByText("Data sudah berubah. Muat ulang.")).getAttribute("role")).toBe("alert");
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
    expect(onMoved).not.toHaveBeenCalled();
    expect(button()!.disabled).toBe(false);
  });

  it("a reason that only the server asks for shows as a message of the card", async () => {
    moveMock.mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", { code: "VALIDATION_ERROR", details: [{ path: "reason", message: REQUIRED }] }));
    openCard(held());
    fireEvent.click(button()!);
    expect((await screen.findByText(REQUIRED)).getAttribute("role")).toBe("alert");
  });

  it("DS-M07 a lost answer keeps the reason read-only, and Kirim Ulang sends the same move", async () => {
    moveMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")));
    openCard(held(bocorHold, bocorLot));
    type(/^Alasan/, "Visual juga buruk");
    fireEvent.click(button()!);
    expect(await screen.findByText("Status penyimpanan belum pasti")).toBeTruthy();
    expect(field(/^Alasan/).matches(":disabled")).toBe(true);
    expect(button()).toBeNull();
    click("Kirim Ulang");
    await waitFor(() => expect(onMoved).toHaveBeenCalledTimes(1));
    expect(moveMock.mock.calls[1]!.slice(0, 3)).toEqual(moveMock.mock.calls[0]!.slice(0, 3));
  });

  it("another write with an unknown result turns the move off", () => {
    openCard(held(), { blocked: true });
    expect(button()!.disabled).toBe(true);
  });
});

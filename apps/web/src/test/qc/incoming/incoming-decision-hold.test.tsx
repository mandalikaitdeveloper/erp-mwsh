/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { ApiClientError } from "@/lib/api";

const { decideMock, textsMock, uploadMock, removeMock, printMock, copyMock } = vi.hoisted(() => ({ decideMock: vi.fn(), textsMock: vi.fn(), uploadMock: vi.fn(), removeMock: vi.fn(), printMock: vi.fn(), copyMock: vi.fn() }));
vi.mock("@/lib/utils/print-host", () => ({ printHtmlInHost: printMock }));
vi.mock("@/features/qc/incoming/incoming-decision.service", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/incoming-decision.service")>(), decide: decideMock,
  defectPhotoLink: vi.fn(async (_slug: string, photo: string) => ({ url: `https://files.example.com/${photo}.jpg`, expires_at: new Date() })),
  // The BA print reads every link of its decision in one call (final-decision BR52).
  // The link of the one photo of wireHold: the BA prints exactly the photos of its decision (final-decision BR52).
  decisionPhotoLinks: vi.fn(async () => ({ photos: [{ slug: "photo-1", url: "https://files.example.com/photo-1.jpg", expires_at: new Date() }] })),
}));
vi.mock("@/features/qc/incoming/incoming-hold-action.service", () => ({ updateCountTexts: vi.fn(), updateDecisionTexts: textsMock }));
// A Hold line needs a photo (final-decision BR50); jsdom cannot draw the copy.
vi.mock("@/features/qc/incoming/defect-photo-copy", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/defect-photo-copy")>(), copyDefectPhoto: copyMock,
}));
vi.mock("@/features/qc/attachment/attachment.service", () => ({ upload: uploadMock, download: vi.fn(), remove: removeMock }));
vi.mock("@tanstack/react-router", async (original) => ({
  ...await original<typeof import("@tanstack/react-router")>(), useBlocker: () => ({ status: "idle" }),
}));

import * as incomingService from "@/features/qc/incoming/incoming.service";
import { leaveUnknown } from "../qc.render";
import { incomingWith, livePlan, noPlan, planFields, PLAN_KEY, wireBaFile, wireDecision, wireHold, wireLot } from "./decision.fixtures";
import { click, DECIDE_GRANTS, field, fillDefect, openDecision, pick, RELEASE_GRANTS, reload, total, type, typeTotal } from "./decision.render";
import { clickWithFocus, RENDER_ORDERS, rendersAfterTimers } from "../render-order";

const SAVE = "Simpan";
const NO_BA = "BA bertanda tangan belum ada. Lot tetap bisa dilanjutkan.";
const item = (call = 0) => decideMock.mock.calls[call]![1].decision_items[0];
const heldLot = (files: Record<string, unknown>[] = [], fields = {}) =>
  wireLot("lot-0012", { version: 3, quality_status: "HOLD", decisions: [wireHold(files)], sampling_plan: planFields, ...fields });
const held = (files?: Record<string, unknown>[], fields = {}) => incomingWith([heldLot(files)], fields);
/** An older lot: GOOD 600 without a reject, then a HOLD of the rest. */
const heldRest = () => incomingWith([heldLot([], {
  good_qty: 600, hold_qty: 400,
  decisions: [
    wireDecision("qcd-1", { good_qty: 600, sample_defect_qty: 0, recommendation: "ACCEPT", sampling_plan: planFields }),
    { ...wireHold([wireBaFile()]), sample_defect_qty: null, sample_decision_slug: "qcd-1", defects: [], held_qty: 400, deviation_reason: "Cetakan pudar" },
  ],
})]);

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  decideMock.mockResolvedValue({ ...incomingWith([wireLot("lot-0012", { hold_qty: 0 })]), version: 4 });
  copyMock.mockImplementation(async (file: File) => file);
});
afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); });

describe("Hold", () => {
  it("AC37 Cek Kualitas has a tab per check with its rejects, and a corrected check has none (final-decision BR27)", async () => {
    await openDecision(incomingWith([heldLot([wireBaFile()], {
      decisions: [wireDecision("qcd-0", { result: "RECHECK", sample_defect_qty: 1, reversed: true }), wireHold([wireBaFile()])],
    })]));
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Cek 1 · Hold", "Tindak Lanjut"]);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Cek 1 · Hold" }), { button: 0 });
    const shown = screen.getByRole("tabpanel").textContent;
    expect(shown).toContain("Total Issue9 Pcs");
    expect(shown).toContain("Tutup bocor");
    expect(shown).toContain("BAH-202612-00001");
    expect(screen.queryByRole("button", { name: SAVE })).toBeNull();
    click("Kembali ke Tindak Lanjut");
    expect(screen.getByRole("button", { name: SAVE })).toBeTruthy();
  });

  it("AC43 9 rejects are sent as HOLD, and the check ends: the dialog closes", async () => {
    const other = wireLot("lot-0013");
    const { onOpenChange, onFinal } = await openDecision(incomingWith([wireLot("lot-0012"), other]));
    typeTotal("9");
    // Each line of a Hold has a photo (final-decision BR50).
    await fillDefect(1, "9", "Tutup bocor", "tutup.jpg");
    pick("Hold");
    click(SAVE);
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(1));
    expect(item()).toEqual({
      lot_slug: "lot-0012", expected_lot_version: 2, result: "HOLD", total_reject_qty: 9, sampling_plan_key: PLAN_KEY,
      defects: [{ defect_qty: 9, reason: "Tutup bocor", photos: [{ file_position: 1 }] }],
    });

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onFinal).not.toHaveBeenCalled();
  });

  it("a KG lot without a plan needs Alasan menahan lot", async () => {
    await openDecision(incomingWith([wireLot("lot-0012", { received_qty: 100, accepted_qty: 100, hold_qty: 100, sampling_plan: noPlan })], { uom: "KG" }));
    typeTotal("5,5");
    await fillDefect(1, "5,5", "Bau", "bau.jpg");
    pick("Hold");
    const reason = /^Alasan menahan lot/;
    click(SAVE);
    await waitFor(() => expect(field(reason).getAttribute("aria-invalid")).toBe("true"));
    expect(decideMock).not.toHaveBeenCalled();
    type(reason, "Bau tidak sesuai");
    click(SAVE);
    await waitFor(() => expect(item()).toMatchObject({ result: "HOLD", deviation_reason: "Bau tidak sesuai" }));
  });
});

describe("a lot on HOLD without a signed BA", () => {
  it("AC43 shows why it is held, and a Release needs only its reason (final-decision BR35)", async () => {
    await openDecision(held());
    expect(screen.getByRole("heading", { name: "Tindak Lanjut Hold" })).toBeTruthy();
    expect(screen.getByText("Ditahan 1.000 Pcs")).toBeTruthy();
    expect(screen.getByText("Lot ditahan.")).toBeTruthy();
    expect(screen.getByText("9 issue dari 80 unit, tolak mulai 8.")).toBeTruthy();
    expect(screen.getByText(NO_BA)).toBeTruthy();
    pick("Release");
    click(SAVE);
    await waitFor(() => expect(field(/^Alasan release/).getAttribute("aria-invalid")).toBe("true"));
    expect(decideMock).not.toHaveBeenCalled();
    type(/^Alasan release/, "Disetujui pembeli");
    click(SAVE);
    await waitFor(() => expect(item()).toEqual({ lot_slug: "lot-0012", expected_lot_version: 3, result: "RELEASED", total_reject_qty: 0, deviation_reason: "Disetujui pembeli" }));
  });

  it("AC44 Cek lagi opens Cek 2 with the plan and the issues of the Hold, and sends a new check (final-decision BR34)", async () => {
    await openDecision(incomingWith([heldLot([], { sampling_plan: livePlan })]));
    expect(screen.queryByText("Rumus pengecekan")).toBeNull();
    click("Mulai Cek 2");
    expect(screen.getByRole("heading", { name: "Cek Kualitas" })).toBeTruthy();
    expect(screen.getByText("Rumus pengecekan")).toBeTruthy();
    expect(total().value).toBe("9");
    type(/^Alasan cek lagi/, "Diganti supplier");
    typeTotal("2");
    await fillDefect(1, "2", "Tutup bocor");
    pick("Release");
    expect(screen.queryByRole("textbox", { name: /^Alasan release/ })).toBeNull();
    click(SAVE);
    await waitFor(() => expect(item()).toEqual({
      lot_slug: "lot-0012", expected_lot_version: 3, result: "RELEASED", total_reject_qty: 2, sampling_plan_key: PLAN_KEY, recheck_reason: "Diganti supplier", defects: [{ defect_qty: 2, reason: "Tutup bocor", photos: [] }],
    }));
  });

  it("D12 Unduh BA prints the Berita Acara before a file exists", async () => {
    vi.spyOn(incomingService, "detail").mockResolvedValue(held());
    await openDecision(held());
    click("Unduh BA");
    await waitFor(() => expect(printMock).toHaveBeenCalledTimes(1));
    const html = await printMock.mock.calls[0]![0]();
    expect(html).toContain("BAH-202612-00001");
    expect(html).toContain('<img src="https://files.example.com/photo-1.jpg"');
  });

  it("a deleted BA file does not count", async () => {
    await openDecision(held([{ ...wireBaFile(), deleted_at: "2026-12-16T04:00:00.000Z" }]));
    expect(screen.getByText(NO_BA)).toBeTruthy();
    expect(screen.queryByText("ba-1.pdf")).toBeNull();
  });

  it("a held lot is no lot to check: Cek Kualitas opens the other lot alone, and Batal closes the dialog", async () => {
    const { onOpenChange } = await openDecision(incomingWith([heldLot(), wireLot("lot-0013")]));
    expect(screen.getByText("Cek ke-1 · Hasil hitung 1.000 Pcs")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Simpan & Lanjut" })).toBeNull();
    click("Batal");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("Tutup leaves the lot on HOLD", async () => {
    const { onOpenChange } = await openDecision(held());
    click("Tutup");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("an uploaded BA takes the warning away, and the entries stay (final-decision BR13)", async () => {
    uploadMock.mockResolvedValue({ ...wireBaFile(), owner_version: 4 });
    const { update } = await openDecision(held());
    click("Unggah BA");
    const dialog = within(screen.getByRole("dialog", { name: "Unggah BA BAH-202612-00001" }));
    expect(dialog.getByText("Box Parfum 50 ml · LOT-0012 · HOLD 1.000 Pcs")).toBeTruthy();
    fireEvent.change(dialog.getByLabelText("File BA bertanda tangan"), { target: { files: [new File(["%PDF"], "ba.pdf", { type: "application/pdf" })] } });
    fireEvent.click(dialog.getByRole("button", { name: "Unggah" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /^Unggah BA/ })).toBeNull());
    expect(uploadMock.mock.calls[0]!.slice(0, 2)).toEqual(["DECISION", "qcd-hold"]);

    update(incomingWith([heldLot([wireBaFile()], { version: 4 })]));

    expect(screen.queryByText(NO_BA)).toBeNull();
    expect(screen.queryByRole("button", { name: "Tampilkan Rencana Terbaru" })).toBeNull();
    pick("Tolak seluruh lot");
    click(SAVE);
    await waitFor(() => expect(item()).toMatchObject({ expected_lot_version: 4, result: "REJECT_LOT" }));
  });
});

describe("a lot on HOLD with its signed BA", () => {
  it("a save without an action is refused at the radio", async () => {
    await openDecision(held([wireBaFile()]));
    click(SAVE);
    expect((await screen.findByText("Pilih tindakan untuk lot ini")).getAttribute("role")).toBe("alert");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Release" })));
    expect(decideMock).not.toHaveBeenCalled();
  });

  it("Tolak seluruh lot asks for no numbers, names the result, and does not go on to Keputusan Akhir", async () => {
    const { onOpenChange, onFinal } = await openDecision(held([wireBaFile()]));
    pick("Tolak seluruh lot");
    expect(screen.queryByRole("textbox", { name: /^Total Issue/ })).toBeNull();
    expect(screen.getByText("ISSUE 1.000 Pcs")).toBeTruthy();
    click(SAVE);
    await waitFor(() => expect(item()).toEqual({ lot_slug: "lot-0012", expected_lot_version: 3, result: "REJECT_LOT" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onFinal).not.toHaveBeenCalled();
  });

  it("Release takes the sorted rejects on top of the sample, then goes on to Keputusan Akhir", async () => {
    const fresh = incomingWith([wireLot("lot-0012", { decisions: [wireHold(), wireDecision("qcd-2", { result: "RELEASED", good_qty: 0, reject_qty: 0 })] })], { version: 4 });
    const { onFinal, update } = await openDecision(held([wireBaFile()]));
    pick("Release");
    typeTotal("51");
    await fillDefect(1, "51", "Tutup bocor");
    expect(screen.getByText("Good 940 · Issue 60 Pcs (9 sebelum sortir + 51 sortir)")).toBeTruthy();
    expect(screen.getByText("9 issue dari 80 unit, tolak mulai 8.")).toBeTruthy();
    const reason = screen.queryByRole("textbox", { name: /^Alasan release/ });
    if (reason) fireEvent.change(reason, { target: { value: "Sudah disortir" } });
    click(SAVE);
    await waitFor(() => expect(item()).toMatchObject({ result: "RELEASED", total_reject_qty: 51, defects: [{ defect_qty: 51, reason: "Tutup bocor", photos: [] }] }));
    update(fresh);
    await waitFor(() => expect(onFinal.mock.calls).toEqual([["lot-0012"]]));
  });

  it("BR36 without the release key the follow-up has only Cek lagi and says who decides", async () => {
    await openDecision(held([wireBaFile()]), DECIDE_GRANTS);
    expect(document.body.textContent).toContain("Menunggu keputusan rilis. Release atau penolakan lot hanya bisa disimpan oleh Kepala QC");
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("button", { name: SAVE })).toBeNull();
    click("Mulai Cek 2");
    expect(total()).toBeTruthy();
    expect(screen.getByRole("button", { name: SAVE })).toBeTruthy();
  });

  it("a held rest of 400 is rejected with its lines, so only Release is offered (lot-inspection AC66)", async () => {
    await openDecision(heldRest());
    expect(screen.getByText("Alasan: Cetakan pudar")).toBeTruthy();
    expect(screen.queryByRole("radio", { name: /^Tolak/ })).toBeNull();
    pick("Release");
    expect(screen.getByText(/Semua sisa lot issue\? Isi 400 Pcs/)).toBeTruthy();
  });

  it("lists the file with its size and deletes it with a reason and the lot version", async () => {
    removeMock.mockResolvedValue({ ...wireBaFile(), deleted_at: "2026-12-16T04:00:00.000Z" });
    await openDecision(held([wireBaFile()]));
    const files = within(screen.getByRole("list", { name: "BA bertanda tangan" }));
    expect(files.getByText("1 KB")).toBeTruthy();
    fireEvent.click(files.getByRole("button", { name: "Hapus ba-1.pdf" }));
    const dialog = within(screen.getByRole("alertdialog", { name: "Hapus Lampiran" }));
    fireEvent.change(dialog.getByRole("textbox", { name: /^Alasan penghapusan/ }), { target: { value: "Salah file" } });
    fireEvent.click(dialog.getByRole("button", { name: "Hapus" }));
    await waitFor(() => expect(removeMock).toHaveBeenCalledTimes(1));
    expect(removeMock.mock.calls[0]).toEqual(["DECISION", "qcd-hold", "ba-1", { expected_version: 3, reason: "Salah file", idempotency_key: expect.any(String) }]);
    expect(decideMock).not.toHaveBeenCalled();
  });

  it("five files leave no Unggah BA", async () => {
    await openDecision(held([1, 2, 3, 4, 5].map((n) => wireBaFile(`ba-${n}`))));
    expect(screen.queryByRole("button", { name: "Unggah BA" })).toBeNull();
  });
});

describe("Isi Berita Acara in the follow-up of a quality Hold (form-templates)", () => {
  const LOCK = "Isi Berita Acara terkunci karena BA bertanda tangan sudah diunggah. Hapus semua file itu dulu untuk mengubahnya.";
  const UNKNOWN = "Status penyimpanan belum pasti";
  const withTexts = (hold_action: Record<string, string | null> | null, files: Record<string, unknown>[] = [], version = 3) =>
    incomingWith([heldLot([], { version, decisions: [{ ...wireHold(files), hold_action }] })]);
  const shownText = (label: string) => screen.getAllByRole("term").find((term) => term.textContent === label)?.nextElementSibling?.textContent;
  const openTexts = () => { click("Isi Berita Acara"); return within(screen.getByRole("dialog", { name: "Isi Berita Acara BAH-202612-00001" })); };

  it("AC2 shows the four texts with their line breaks, and opens them", async () => {
    await openDecision(withTexts({ root_cause: "Segel rusak\nBox basah", corrective_action: null, preventive_action: null, conclusion: "Dirilis" }));
    expect(["Akar Permasalahan", "Tindakan Perbaikan", "Tindakan Pencegahan", "Kesimpulan"].map(shownText)).toEqual(["Segel rusak\nBox basah", "Belum diisi", "Belum diisi", "Dirilis"]);
    expect(screen.getByText(/Segel rusak/).className).toContain("whitespace-pre-wrap");
    expect(openTexts().getByLabelText("Akar Permasalahan")).toHaveProperty("value", "Segel rusak\nBox basah");
  });

  it("AC6 a signed file locks the texts with its note, also one of two, and the last delete opens them", async () => {
    const removed = (slug: string) => ({ ...wireBaFile(slug), deleted_at: "2026-12-16T04:00:00.000Z" });
    const { update } = await openDecision(withTexts(null, [wireBaFile("ba-1"), wireBaFile("ba-2")]));
    expect(screen.getByText(LOCK)).toBeTruthy();
    update(withTexts(null, [removed("ba-1"), wireBaFile("ba-2")], 4));
    expect(screen.getByText(LOCK)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Isi Berita Acara" })).toBeNull();
    update(withTexts(null, [removed("ba-1"), removed("ba-2")], 5));
    expect(screen.queryByText(LOCK)).toBeNull();
    expect(screen.getByRole("button", { name: "Isi Berita Acara" })).toBeTruthy();
  });

  it.each([["a QC reader", ["qc:incoming:read", "purchase:po:local:read"], false], ["a reader with PO category receive", ["qc:incoming:read", "purchase:po:local:read", "purchase:po:local:receive"], false],
    ["QC staff", DECIDE_GRANTS, true], ["Kepala QC", RELEASE_GRANTS, true]])("FS01 the permission matrix: %s reads the texts, and only the keys of Simpan change them", async (_who, grants, allowed) => {
    const { update } = await openDecision(withTexts({ root_cause: "Segel rusak", corrective_action: null, preventive_action: null, conclusion: null }), grants);
    expect(shownText("Akar Permasalahan")).toBe("Segel rusak");
    expect(screen.getByRole("button", { name: "Unduh BA" })).toBeTruthy();
    expect(Boolean(screen.queryByRole("button", { name: "Isi Berita Acara" }))).toBe(allowed);
    update(withTexts(null, [wireBaFile()], 4));
    expect(Boolean(screen.queryByText(LOCK))).toBe(allowed);
  });

  it("a saved text keeps the entries, and the Release sends the new version of the lot", async () => {
    textsMock.mockResolvedValue(withTexts({ root_cause: "Segel rusak", corrective_action: null, preventive_action: null, conclusion: null }, [], 4));
    const { update } = await openDecision(withTexts(null));
    pick("Release");
    type(/^Alasan release/, "Disetujui pembeli");
    const texts = openTexts();
    fireEvent.change(texts.getByLabelText("Akar Permasalahan"), { target: { value: "Segel rusak" } });
    fireEvent.click(texts.getByRole("button", { name: SAVE }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /^Isi Berita Acara/ })).toBeNull());
    expect(textsMock.mock.calls[0]).toEqual(["inc-1", "qcd-hold", expect.objectContaining({ expected_lot_version: 3, root_cause: "Segel rusak" }), expect.any(Function)]);
    update(withTexts({ root_cause: "Segel rusak", corrective_action: null, preventive_action: null, conclusion: null }, [], 4));
    expect(shownText("Akar Permasalahan")).toBe("Segel rusak");
    click(SAVE);
    await waitFor(() => expect(item()).toMatchObject({ expected_lot_version: 4, result: "RELEASED", deviation_reason: "Disetujui pembeli" }));
  });

  it("DS-M07 while a text save is unknown every other save of the follow-up waits, also with Enter, and the original attempt opens again", async () => {
    textsMock.mockRejectedValueOnce(new TypeError("Lost"));
    const { update } = await openDecision(withTexts(null));
    pick("Release");
    type(/^Alasan release/, "Disetujui pembeli");
    const texts = openTexts();
    fireEvent.change(texts.getByLabelText("Akar Permasalahan"), { target: { value: "Segel rusak" } });
    fireEvent.click(texts.getByRole("button", { name: SAVE }));
    await texts.findByText(UNKNOWN);
    fireEvent.click(texts.getByRole("button", { name: "Tutup" }));
    await leaveUnknown();

    const follow = within(await screen.findByRole("dialog", { name: "Tindak Lanjut Hold" }));
    expect(follow.getByText(UNKNOWN)).toBeTruthy();
    expect(follow.getByRole("button", { name: SAVE })).toHaveProperty("disabled", true);
    expect(follow.getByRole("button", { name: "Mulai Cek 2" })).toHaveProperty("disabled", true);
    expect(follow.queryByRole("button", { name: "Unggah BA" })).toBeNull();
    expect(follow.queryByRole("button", { name: "Isi Berita Acara" })).toBeNull();
    fireEvent.submit(screen.getByRole("dialog", { name: "Tindak Lanjut Hold" }).querySelector("form")!);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(decideMock).not.toHaveBeenCalled();
    // Another account stored a file in the meantime.
    update(withTexts(null, [wireBaFile()], 4));
    expect(screen.getByRole("button", { name: "Hapus ba-1.pdf" })).toHaveProperty("disabled", true);

    click("Lihat Isi Berita Acara");
    const again = within(screen.getByRole("dialog", { name: "Isi Berita Acara BAH-202612-00001" }));
    expect(again.getByLabelText("Akar Permasalahan")).toHaveProperty("value", "Segel rusak");
    textsMock.mockResolvedValueOnce(withTexts(null, [], 4));
    fireEvent.click(again.getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(screen.queryByText(UNKNOWN)).toBeNull());
    expect(textsMock.mock.calls[1]!.slice(0, 3)).toEqual(textsMock.mock.calls[0]!.slice(0, 3));
    expect(screen.getByRole("button", { name: SAVE })).toHaveProperty("disabled", false);
  });

  it("DS-M07 while the Release is unknown the texts offer no change", async () => {
    decideMock.mockRejectedValueOnce(new TypeError("Lost"));
    await openDecision(withTexts(null));
    pick("Release");
    type(/^Alasan release/, "Disetujui pembeli");
    click(SAVE);
    await screen.findByText(UNKNOWN);
    expect(shownText("Kesimpulan")).toBe("Belum diisi");
    expect(screen.queryByRole("button", { name: "Isi Berita Acara" })).toBeNull();
  });
});

describe("the batch gate of Tolak seluruh lot (final-decision BR43, ui.md → Batch gate)", () => {
  const BATCH_ALERT = "Batch supplier belum diisi";
  const REFUSAL = "Batch supplier belum diisi: isi batch supplier LOT-0012 lewat Ubah Terima Fisik sebelum keputusan akhir.";
  const withBatch = (supplier_batch: string | null) => incomingWith([heldLot([wireBaFile()], { supplier_batch })]);
  const radio = (name: string) => screen.getByRole<HTMLButtonElement>("radio", { name });
  const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
  const alertText = () => screen.queryAllByRole("alert").map((alert) => alert.textContent).join(" ");

  it("AC59 a lot without a batch: Tolak seluruh lot is off with the Alert, and Mulai Cek 2 and Release stay", async () => {
    await openDecision(withBatch(null));
    expect(alertText()).toContain(BATCH_ALERT);
    expect(alertText()).toContain("LOT-0012");
    expect(alertText()).toContain("Ubah Terima Fisik");
    expect(radio("Tolak seluruh lot").disabled).toBe(true);
    expect(radio("Release").disabled).toBe(false);
    expect(button("Mulai Cek 2").disabled).toBe(false);
    expect(button("Tutup").disabled).toBe(false);

    pick("Release");
    typeTotal("0");
    const reason = screen.queryByRole("textbox", { name: /^Alasan release/ });
    if (reason) fireEvent.change(reason, { target: { value: "Disetujui pembeli" } });
    click(SAVE);
    await waitFor(() => expect(item()).toMatchObject({ lot_slug: "lot-0012", result: "RELEASED", total_reject_qty: 0 }));
  });

  // BR1-S2-02: the detail stays fresh for minutes and has no focus read, so the Alert itself reads the Incoming again.
  it("AC59 Muat Ulang on the Alert reads the Incoming again: a batch saved in another session turns Tolak seluruh lot on", async () => {
    const { update } = await openDecision(withBatch(null));
    const alert = within(screen.getAllByRole("alert").find((shown) => shown.textContent?.includes(BATCH_ALERT))!);
    fireEvent.click(alert.getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));

    update(withBatch("B-2412"));
    await waitFor(() => expect(radio("Tolak seluruh lot").disabled).toBe(false));
    expect(alertText()).not.toContain(BATCH_ALERT);
  });

  it("AC59 with the batch B-2412 the lot has no Alert and saves the rejection", async () => {
    await openDecision(withBatch("B-2412"));
    expect(alertText()).not.toContain(BATCH_ALERT);
    expect(radio("Tolak seluruh lot").disabled).toBe(false);
    pick("Tolak seluruh lot");
    click(SAVE);
    await waitFor(() => expect(item()).toEqual({ lot_slug: "lot-0012", expected_lot_version: 3, result: "REJECT_LOT" }));
  });

  it("a held rest that cannot be rejected whole shows no batch Alert (lot-inspection AC66)", async () => {
    await openDecision(incomingWith([heldLot([wireBaFile()], { supplier_batch: null, good_qty: 600, hold_qty: 400 })]));
    expect(alertText()).not.toContain(BATCH_ALERT);
  });

  it("BR36 without the release key the follow-up shows no batch Alert", async () => {
    await openDecision(withBatch(null), DECIDE_GRANTS);
    expect(alertText()).not.toContain(BATCH_ALERT);
  });

  it("a server 422 QC_SUPPLIER_BATCH_REQUIRED keeps the entries, reloads, names the lot and Ubah Terima Fisik, and leaves the other actions usable", async () => {
    decideMock.mockRejectedValueOnce(new ApiClientError(422, REFUSAL, { code: "QC_SUPPLIER_BATCH_REQUIRED" }));
    await openDecision(withBatch("B-2411"));
    pick("Tolak seluruh lot");
    click(SAVE);

    await waitFor(() => expect(alertText()).toContain(BATCH_ALERT));
    expect(alertText()).toContain("LOT-0012");
    expect(alertText()).toContain("Ubah Terima Fisik");
    expect(reload).toHaveBeenCalledTimes(1);
    expect(radio("Tolak seluruh lot").getAttribute("aria-checked")).toBe("true");
    expect(radio("Tolak seluruh lot").disabled).toBe(true);
    expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull();
    await waitFor(() => expect(radio("Release").disabled).toBe(false));
    expect(button("Mulai Cek 2").disabled).toBe(false);
    expect(button(SAVE).disabled).toBe(true);
    expect(button("Tutup").disabled).toBe(false);
    expect(decideMock).toHaveBeenCalledTimes(1);
  });

  it("a slow computer: a refusal for the missing batch gives the focus to its Alert", async () => {
    decideMock.mockRejectedValueOnce(new ApiClientError(422, REFUSAL, { code: "QC_SUPPLIER_BATCH_REQUIRED" }));
    await openDecision(withBatch("B-2411"));
    pick("Tolak seluruh lot");
    rendersAfterTimers();
    clickWithFocus(screen.getByRole("button", { name: SAVE }));
    const alert = (await screen.findByText(BATCH_ALERT)).closest("[role=alert]");
    await waitFor(() => expect(document.activeElement).toBe(alert));
  });

  it.each(RENDER_ORDERS)("%s: the first error of a refused save gets the focus", async (_name, order) => {
    await openDecision(withBatch("B-2411"));
    order();
    clickWithFocus(screen.getByRole("button", { name: SAVE }));
    await waitFor(() => expect(radio("Release").getAttribute("aria-invalid")).toBe("true"));
    await waitFor(() => expect(document.activeElement).toBe(radio("Release")));
    expect(decideMock).not.toHaveBeenCalled();
  });

  // BR2-F2: Muat Ulang of the Alert runs the refresh cycle of the dialog, so it also ends a failed read of the refusal.
  it("AC59 a 422 whose read fails, then a successful Muat Ulang with B-2412: Simpan sends REJECT_LOT without another read", async () => {
    decideMock.mockRejectedValueOnce(new ApiClientError(422, REFUSAL, { code: "QC_SUPPLIER_BATCH_REQUIRED" }));
    reload.mockResolvedValueOnce(false);
    const { update } = await openDecision(withBatch("B-2411"));
    pick("Tolak seluruh lot");
    click(SAVE);
    await waitFor(() => expect(alertText()).toContain("Rencana sampling terbaru gagal dimuat."));
    expect(alertText()).toContain(BATCH_ALERT);
    expect(button(SAVE).disabled).toBe(true);

    const alert = within(screen.getAllByRole("alert").find((shown) => shown.textContent?.includes(BATCH_ALERT))!);
    fireEvent.click(alert.getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(2));
    update(withBatch("B-2412"));
    await waitFor(() => expect(button(SAVE).disabled).toBe(false));
    expect(alertText()).not.toContain(BATCH_ALERT);
    expect(alertText()).not.toContain("Rencana sampling terbaru gagal dimuat.");
    expect(radio("Tolak seluruh lot").getAttribute("aria-checked")).toBe("true");

    click(SAVE);
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(2));
    expect(item(1)).toEqual({ lot_slug: "lot-0012", expected_lot_version: 3, result: "REJECT_LOT" });
    expect(reload).toHaveBeenCalledTimes(2);
  });
});

/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";

const { decideMock, copyMock, uploadMock, removeMock, printMock } = vi.hoisted(() => ({ decideMock: vi.fn(), copyMock: vi.fn(), uploadMock: vi.fn(), removeMock: vi.fn(), printMock: vi.fn() }));
vi.mock("@/lib/utils/print-host", () => ({ printHtmlInHost: printMock }));
vi.mock("@/features/qc/incoming/incoming-decision.service", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/incoming-decision.service")>(), decide: decideMock,
}));
vi.mock("@/features/qc/incoming/defect-photo-copy", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/defect-photo-copy")>(), copyDefectPhoto: copyMock,
}));
vi.mock("@/features/qc/attachment/attachment.service", () => ({ upload: uploadMock, download: vi.fn(), remove: removeMock }));
vi.mock("@tanstack/react-router", async (original) => ({
  ...await original<typeof import("@tanstack/react-router")>(), useBlocker: () => ({ status: "idle" }),
}));

import { incomingWith, noPlan, planFields, PLAN_KEY, wireBaFile, wireDecision, wireHold, wireLot } from "./decision.fixtures";
import { addDefect, click, field, openDecision, type } from "./decision.render";

const SAVE = "Simpan Keputusan";
const HINT = "Unggah BA yang sudah ditandatangani dulu.";
const radio = (name: string) => screen.getByRole("radio", { name });
const pick = (name: string) => fireEvent.click(radio(name));
const item = (call = 0) => decideMock.mock.calls[call]![1].decision_items[0];
const quantities = () => ({ good: field("GOOD").value, reject: field("REJECT").value });
const heldLot = (files: Record<string, unknown>[] = [], fields = {}) =>
  wireLot("lot-0012", { version: 3, quality_status: "HOLD", decisions: [wireHold(files)], sampling_plan: planFields, ...fields });
const held = (files?: Record<string, unknown>[], fields = {}) => incomingWith([heldLot(files)], fields);
/** AC66: GOOD 600 without cacat, then a HOLD of the rest. */
const heldRest = () => incomingWith([heldLot([], {
  good_qty: 600, hold_qty: 400,
  decisions: [
    wireDecision("qcd-1", { good_qty: 600, sample_defect_qty: 0, recommendation: "ACCEPT", sampling_plan: planFields }),
    { ...wireHold([wireBaFile()]), sample_defect_qty: null, sample_decision_slug: "qcd-1", defects: [], held_qty: 400, deviation_reason: "Cetakan pudar" },
  ],
})]);

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  copyMock.mockImplementation(async (file: File) => file);
  decideMock.mockResolvedValue(incomingWith([wireLot("lot-0012", { hold_qty: 0 })]));
});
afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); });

describe("Tahan Lot", () => {
  it("AC45 D12 9 cacat are sent as HOLD without quantities, and the dialog stays on the lot with its BA number", async () => {
    const other = wireLot("lot-0013");
    const fresh = incomingWith([heldLot(), other], { version: 9 });
    decideMock.mockResolvedValue(fresh);
    const { onOpenChange, update } = openDecision(incomingWith([wireLot("lot-0012"), other]));
    await addDefect("cacat sampel", 1, "9", "Tutup bocor");
    click("Tahan Lot");
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(1));
    expect(item()).toEqual({
      lot_slug: "lot-0012", expected_lot_version: 2, result: "HOLD", sampling_plan_key: PLAN_KEY,
      defects: [{ source: "SAMPLE", defect_qty: 9, reason: "Tutup bocor", photos: [{ file_position: 1 }] }],
    });

    update(fresh);

    expect(await screen.findByRole("heading", { name: "Berita Acara BAH-202612-00001" })).toBeTruthy();
    expect(screen.getByText("HOLD 1.000 Pcs")).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("AC59 a KG lot without a plan needs Alasan Menahan Lot", async () => {
    openDecision(incomingWith([wireLot("lot-0012", { received_qty: 100, accepted_qty: 100, hold_qty: 100, sampling_plan: noPlan })], { uom: "KG" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Tidak ada cacat" }));
    pick("Tahan lot (HOLD)");
    const reason = /^Alasan Menahan Lot/;
    click("Tahan Lot");
    await waitFor(() => expect(field(reason).getAttribute("aria-invalid")).toBe("true"));
    expect(document.getElementById(field(reason).getAttribute("aria-describedby")!)?.textContent).toBe("Alasan wajib diisi");
    expect(decideMock).not.toHaveBeenCalled();

    type(reason, "Bau tidak sesuai");
    click("Tahan Lot");
    await waitFor(() => expect(item()).toMatchObject({ result: "HOLD", deviation_reason: "Bau tidak sesuai" }));
    expect(item()).not.toHaveProperty("good_qty");
  });
});

describe("a lot on HOLD without a signed BA", () => {
  it("AC45 AC62 shows why it is held, and both actions are off with the hint", () => {
    openDecision(held());
    expect(screen.getByText("Lot ditahan.")).toBeTruthy();
    expect(screen.getByText("9 cacat dari 80 unit, tolak mulai 8.")).toBeTruthy();
    expect(screen.getByText("BA bertanda tangan: belum ada")).toBeTruthy();
    for (const name of ["Sortir lot", "Tolak seluruh lot"]) expect(radio(name).hasAttribute("disabled")).toBe(true);
    const group = screen.getByRole("radiogroup", { name: "Tindakan untuk lot ini" });
    expect(document.getElementById(group.getAttribute("aria-describedby")!)?.textContent).toBe(HINT);
    expect(screen.queryByRole("textbox", { name: "GOOD" })).toBeNull();
    expect(screen.queryByRole("button", { name: SAVE })).toBeNull();
    expect(screen.getByText("Belum diputuskan 1.000")).toBeTruthy();
  });

  it("D12 Unduh BA prints the Berita Acara before a file exists", async () => {
    openDecision(held());
    click("Unduh BA");
    await waitFor(() => expect(printMock).toHaveBeenCalledTimes(1));
    expect(await printMock.mock.calls[0]![0]()).toContain("BAH-202612-00001");
  });

  it("a deleted BA file does not count", () => {
    openDecision(held([{ ...wireBaFile(), deleted_at: "2026-12-16T04:00:00.000Z" }]));
    expect(screen.getByText(HINT)).toBeTruthy();
    expect(screen.queryByText("ba-1.pdf")).toBeNull();
  });

  it("Lot Berikutnya opens the next lot, and Tutup closes the dialog", () => {
    const { onOpenChange } = openDecision(incomingWith([heldLot(), wireLot("lot-0013")]));
    click("Lot Berikutnya");
    expect(screen.getByText("Belum diputuskan 1.000 Pcs")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tambah Cacat" })).toBeTruthy();
    click("Batal");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("without another lot only Tutup is there", () => {
    const { onOpenChange } = openDecision(held());
    expect(screen.queryByRole("button", { name: "Lot Berikutnya" })).toBeNull();
    click("Tutup");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("AC62 an uploaded BA opens the actions in the same dialog without a warning", async () => {
    uploadMock.mockResolvedValue({ ...wireBaFile(), owner_version: 4 });
    const { update } = openDecision(held());
    click("Unggah BA");
    const dialog = within(screen.getByRole("dialog", { name: "Unggah BA BAH-202612-00001" }));
    expect(dialog.getByText("Box Parfum 50 ml · LOT-0012 · HOLD 1.000 Pcs")).toBeTruthy();
    fireEvent.change(dialog.getByLabelText("File BA bertanda tangan"), { target: { files: [new File(["%PDF"], "ba.pdf", { type: "application/pdf" })] } });
    fireEvent.click(dialog.getByRole("button", { name: "Unggah" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /^Unggah BA/ })).toBeNull());
    expect(uploadMock.mock.calls[0]!.slice(0, 2)).toEqual(["DECISION", "qcd-hold"]);

    update(incomingWith([heldLot([wireBaFile()], { version: 4 })]));

    expect(screen.queryByText(HINT)).toBeNull();
    expect(screen.queryByRole("button", { name: "Tampilkan Rencana Terbaru" })).toBeNull();
    pick("Tolak seluruh lot");
    click(SAVE);
    await waitFor(() => expect(item()).toMatchObject({ expected_lot_version: 4, good_qty: 0, reject_qty: 1000 }));
  });
});

describe("a lot on HOLD with its signed BA", () => {
  it("a save without an action is refused at the radio", async () => {
    openDecision(held([wireBaFile()]));
    click(SAVE);
    expect((await screen.findByText("Pilih tindakan untuk lot ini")).getAttribute("role")).toBe("alert");
    await waitFor(() => expect(document.activeElement).toBe(radio("Sortir lot")));
    expect(decideMock).not.toHaveBeenCalled();
  });

  it("AC45 Tolak seluruh lot fills REJECT 1.000 and is saved without cacat sortir, plan, or tick", async () => {
    openDecision(held([wireBaFile()]));
    pick("Tolak seluruh lot");
    expect(quantities()).toEqual({ good: "0", reject: "1.000" });
    expect(screen.queryByRole("button", { name: "Tambah Cacat Sortir" })).toBeNull();
    click(SAVE);
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(1));
    expect(item()).toEqual({ lot_slug: "lot-0012", expected_lot_version: 3, result: "DECIDED", good_qty: 0, reject_qty: 1000 });
  });

  it("AC53 Sortir lot starts empty; 51 cacat sortir fill REJECT 60 and GOOD 940", async () => {
    openDecision(held([wireBaFile()]));
    pick("Sortir lot");
    expect(quantities()).toEqual({ good: "", reject: "" });
    await addDefect("cacat sortir", 1, "51", "Tutup bocor");
    expect(quantities()).toEqual({ good: "940", reject: "60" });
    expect(screen.getByText("9 cacat dari 80 unit, tolak mulai 8.")).toBeTruthy();
    type(/^Alasan Berbeda dari Rekomendasi/, "Sudah disortir");
    click(SAVE);
    await waitFor(() => expect(item()).toMatchObject({
      good_qty: 940, reject_qty: 60, deviation_reason: "Sudah disortir",
      defects: [{ source: "SORTING", defect_qty: 51, reason: "Tutup bocor", photos: [{ file_position: 1 }] }],
    }));
  });

  it("AC53 REJECT 60 without cacat sortir is refused", async () => {
    openDecision(held([wireBaFile()]));
    pick("Sortir lot");
    type("REJECT", "60");
    type("GOOD", "940");
    type(/^Alasan Berbeda dari Rekomendasi/, "Sudah disortir");
    click(SAVE);
    await waitFor(() => expect(field("REJECT").getAttribute("aria-invalid")).toBe("true"));
    expect(decideMock).not.toHaveBeenCalled();
  });

  it("AC56 REJECT 9 without cacat sortir is saved", async () => {
    openDecision(held([wireBaFile()]));
    pick("Sortir lot");
    type("REJECT", "9");
    type("GOOD", "0");
    click(SAVE);
    await waitFor(() => expect(item()).toEqual({ lot_slug: "lot-0012", expected_lot_version: 3, result: "DECIDED", good_qty: 0, reject_qty: 9 }));
  });

  it("another action drops the typed quantities", () => {
    openDecision(held([wireBaFile()]));
    pick("Sortir lot");
    type("REJECT", "9");
    pick("Tolak seluruh lot");
    expect(quantities()).toEqual({ good: "0", reject: "1.000" });
  });

  it("AC66 a held rest of 400 offers Tolak sisa lot, which needs the cacat sortir", async () => {
    openDecision(heldRest());
    expect(screen.getByText("Alasan: Cetakan pudar")).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "Tolak seluruh lot" })).toBeNull();
    pick("Tolak sisa lot");
    expect(quantities()).toEqual({ good: "0", reject: "400" });
    click(SAVE);
    await waitFor(() => expect(field("REJECT").getAttribute("aria-invalid")).toBe("true"));
    expect(decideMock).not.toHaveBeenCalled();

    await addDefect("cacat sortir", 1, "400", "Cetakan pudar");
    expect(quantities()).toEqual({ good: "0", reject: "400" });
    const reason = screen.queryByRole("textbox", { name: /^Alasan Berbeda/ });
    if (reason) fireEvent.change(reason, { target: { value: "Semua pudar" } });
    click(SAVE);
    await waitFor(() => expect(item()).toMatchObject({ good_qty: 0, reject_qty: 400, defects: [{ source: "SORTING", defect_qty: 400 }] }));
  });

  it("lists the file with its size and deletes it with a reason and the lot version", async () => {
    removeMock.mockResolvedValue({ ...wireBaFile(), deleted_at: "2026-12-16T04:00:00.000Z" });
    openDecision(held([wireBaFile()]));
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

  it("five files leave no Unggah BA", () => {
    openDecision(held([1, 2, 3, 4, 5].map((n) => wireBaFile(`ba-${n}`))));
    expect(screen.queryByRole("button", { name: "Unggah BA" })).toBeNull();
  });
});

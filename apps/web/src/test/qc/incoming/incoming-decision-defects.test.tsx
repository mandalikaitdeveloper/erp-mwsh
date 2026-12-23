/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { ApiClientError } from "@/lib/api";

const { decideMock, copyMock } = vi.hoisted(() => ({ decideMock: vi.fn(), copyMock: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming-decision.service", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/incoming-decision.service")>(), decide: decideMock,
}));
vi.mock("@/features/qc/incoming/defect-photo-copy", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/defect-photo-copy")>(), copyDefectPhoto: copyMock,
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...await original<typeof import("@tanstack/react-router")>(), useBlocker: () => ({ status: "idle" }),
}));

import { draftRead } from "../draft-read";
import { incomingWith, noPlan, planFields, PLAN_KEY, wireCount, wireDecision, wireDefect, wireLot } from "./decision.fixtures";
import { click, field, fillDefect, image, line, openDecision, pick, total, type, typeTotal } from "./decision.render";

const SAVE = "Simpan";
const pcs = (fields = {}, rest = {}) => incomingWith([wireLot("lot-0012", fields)], rest);
const save = () => screen.getByRole("button", { name: SAVE });
const good = () => screen.getByRole("status", { name: "Good" }).textContent;
const item = (call = 0) => decideMock.mock.calls[call]![1].decision_items[0];
const recheck = (slug: string) => wireDecision(slug, { result: "RECHECK", sample_defect_qty: 1, sampling_plan: planFields, defects: [wireDefect(1, 1, "Salah lihat")] });

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  copyMock.mockImplementation(async (file: File) => file);
  decideMock.mockResolvedValue({ ...pcs({ hold_qty: 0, good_qty: 1000 }), version: 4 });
});
afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); });

describe("the first check of a lot with a plan", () => {
  it("AC7 shows the units to check with the opened boxes, and Good follows Total Issue", async () => {
    await openDecision(pcs({ counts: [wireCount("c-1")] }));
    const formula = screen.getByRole("group", { name: "Rumus pengecekan" }).textContent;
    expect(formula).toContain("Jumlah lot1.000 PcsMasuk rentang 501–1.200, level II");
    expect(formula).toContain("Diperiksa80 Pcs dari 8 box yang dibuka10 Pcs per box");
    expect(formula).toContain("DiterimaIssue 0–7 Pcs (Ac 7)DitahanIssue 8 Pcs atau lebih (Re 8)");
    expect(screen.getByRole("status", { name: "Diperiksa" }).textContent).toBe("80 Pcs");
    expect(screen.getByText("Total issue belum diisi")).toBeTruthy();
    expect(good()).toBe("—");
    typeTotal("3");
    expect(good()).toBe("77 Pcs");
    expect(screen.getByText("Good 77 · Issue 3 Pcs")).toBeTruthy();
  });

  it("without a issue there are no lines and no choice, and the save is a Release", async () => {
    await openDecision(pcs());
    typeTotal("0");
    expect(screen.queryByRole("region", { name: "Rincian issue" })).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
    click(SAVE);
    await waitFor(() => expect(item()).toEqual({ lot_slug: "lot-0012", expected_lot_version: 2, result: "RELEASED", total_reject_qty: 0, sampling_plan_key: PLAN_KEY }));
  });

  it("an empty Total Issue is refused at its field", async () => {
    await openDecision(pcs());
    click(SAVE);
    await waitFor(() => expect(total().getAttribute("aria-invalid")).toBe("true"));
    expect(document.activeElement).toBe(total());
    expect(decideMock).not.toHaveBeenCalled();
  });

  it("the first line opens by itself, and the save stays off until the lines are the Total Issue (final-decision BR11)", async () => {
    await openDecision(pcs());
    typeTotal("5");
    await fillDefect(1, "3", "Tutup bocor");
    expect(screen.getByText(/^Jumlah baris 3 dari 5\. Samakan dulu untuk menyimpan\.$/)).toBeTruthy();
    expect(save()).toHaveProperty("disabled", true);
    fireEvent.submit(save().closest("form")!);
    await fillDefect(2, "3", "Cetakan miring");
    expect(save()).toHaveProperty("disabled", true);
    await fillDefect(2, "2", "Cetakan miring");
    expect(screen.getByText("Jumlah baris 5 dari 5")).toBeTruthy();
    expect(save()).toHaveProperty("disabled", false);
    expect(decideMock).not.toHaveBeenCalled();
  });

  it("the lines are sent with their keterangan; photos are optional", async () => {
    await openDecision(pcs());
    typeTotal("3");
    await fillDefect(1, "2", "Tutup bocor", "tutup.jpg");
    await fillDefect(2, "1", "Cetakan miring");
    pick("Release");
    click(SAVE);
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(1));
    expect(item()).toEqual({
      lot_slug: "lot-0012", expected_lot_version: 2, result: "RELEASED", total_reject_qty: 3, sampling_plan_key: PLAN_KEY,
      defects: [{ defect_qty: 2, reason: "Tutup bocor", photos: [{ file_position: 1 }] }, { defect_qty: 1, reason: "Cetakan miring", photos: [] }],
    });
    expect(decideMock.mock.calls[0]![2].map((file: File) => file.name)).toEqual(["tutup.jpg"]);
  });

  it("a line without a keterangan and a check without a choice are refused at their fields", async () => {
    await openDecision(pcs());
    typeTotal("1");
    await fillDefect(1, "1", " ");
    click(SAVE);
    await waitFor(() => expect(field(/^Keterangan/, line(1)).getAttribute("aria-invalid")).toBe("true"));
    expect(document.activeElement).toBe(field(/^Keterangan/, line(1)));
    expect(screen.getByText("Pilih cek ulang, release, atau hold").getAttribute("role")).toBe("alert");
    expect(decideMock).not.toHaveBeenCalled();
  });

  it("7 recommend Terima in green; 8 recommend HOLD in red, and a Release then needs its reason", async () => {
    await openDecision(pcs());
    typeTotal("7");
    await fillDefect(1, "7", "Tutup bocor");
    const box = (name: string) => screen.getByText(name).closest("div.rounded-md")!;
    expect(box("Rekomendasi: Terima").className).toContain("text-success");
    expect(box("Rekomendasi: Terima").textContent).toContain("7 issue dari 80 unit, terima sampai 7.");
    pick("Release");
    expect(screen.queryByRole("textbox", { name: /^Alasan release/ })).toBeNull();

    typeTotal("8");
    await fillDefect(1, "8", "Tutup bocor");
    expect(box("Rekomendasi: HOLD").className).toContain("text-destructive");
    expect(box("Rekomendasi: HOLD").textContent).toContain("Release di atas batas ini wajib memakai alasan.");
    const reason = /^Alasan release di atas batas/;
    click(SAVE);
    await waitFor(() => expect(document.activeElement).toBe(field(reason)));
    expect(decideMock).not.toHaveBeenCalled();
    type(reason, "Disetujui Kepala QC");
    await waitFor(() => expect(screen.queryByText("Alasan wajib diisi")).toBeNull());
    click(SAVE);
    await waitFor(() => expect(item()).toMatchObject({ result: "RELEASED", total_reject_qty: 8, deviation_reason: "Disetujui Kepala QC" }));
  });

  it("Cek ulang keeps the dialog on the lot and starts the next check empty (final-decision BR12, full-inspection AC37)", async () => {
    const { onOpenChange, onFinal, update } = await openDecision(pcs());
    typeTotal("1");
    await fillDefect(1, "1", "Salah lihat");
    pick("Cek ulang");
    type(/^Alasan cek ulang/, "Salah ambil sampel");
    const fresh = pcs({ version: 3, decisions: [recheck("qcd-1")] }, { version: 9 });
    decideMock.mockResolvedValue(fresh);
    click(SAVE);
    await waitFor(() => expect(item()).toMatchObject({ result: "RECHECK", deviation_reason: "Salah ambil sampel" }));
    update(fresh);
    expect(await screen.findByText("Cek ke-2 · Hasil hitung 1.000 Pcs")).toBeTruthy();
    await draftRead();
    expect(total().value).toBe("");
    expect(screen.queryByDisplayValue("Salah lihat")).toBeNull();
    expect(screen.queryByText("Diisi dari Cek 1. Periksa lagi.")).toBeNull();
    expect(screen.queryByText("foto-1.jpg")).toBeNull();
    // QC saved those entries, so nothing was dropped.
    expect(screen.queryByText("Isian dari cek sebelumnya tidak dipakai.")).toBeNull();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(onFinal).not.toHaveBeenCalled();
  });

  it("after 3 Cek ulang the choice is off", async () => {
    await openDecision(pcs({ decisions: ["a", "b", "c"].map(recheck) }));
    typeTotal("1");
    expect(screen.getByRole("radio", { name: "Cek ulang" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("radio", { name: "Hold" }).hasAttribute("disabled")).toBe(false);
  });

  it("a removed line gives the focus to Tambah Keterangan", async () => {
    await openDecision(pcs());
    typeTotal("1");
    click("Hapus issue 1");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Tambah Keterangan" }));
  });

  it("AB11 a corrected first check starts with its lines and asks to check them again", async () => {
    await openDecision(pcs({ decisions: [wireDecision("qcd-1", { result: "RELEASED", reversed: true, sample_defect_qty: 3, recommendation: "ACCEPT", defects: [wireDefect(1, 3, "Bocor")] })] }));
    expect(screen.getByText("Diisi dari pemeriksaan yang dikoreksi. Periksa lagi.")).toBeTruthy();
    expect(total().value).toBe("3");
    expect(screen.getByRole("button", { name: "Lihat Foto 1: Bocor" }).textContent).toBe("foto-1.jpg");
  });
});

describe("the photos of a line", () => {
  const choose = (files: File[]) => fireEvent.change(screen.getByLabelText("File foto issue 1"), { target: { files } });
  beforeEach(async () => {
    await openDecision(pcs());
    typeTotal("1");
    await fillDefect(1, "1", "Tutup bocor");
    pick("Release");
  });

  it("the add button reads Tambah Foto, without an opsional mark", () => {
    const add = line(1).getByRole("button", { name: "Tambah Foto issue 1" });
    expect(add.textContent?.trim()).toBe("Tambah Foto");
  });

  it("holds the save while a copy runs, then keeps the copy", async () => {
    const copy = Promise.withResolvers<File>();
    copyMock.mockReturnValueOnce(copy.promise);
    choose([image("besar.png")]);
    expect((await screen.findByText("Menyiapkan foto…")).getAttribute("role")).toBe("status");
    expect(save()).toHaveProperty("disabled", true);
    await act(async () => copy.resolve(image("besar.jpg")));
    expect(screen.getByRole("button", { name: "Lihat Foto 1: Tutup bocor" }).textContent).toBe("besar.jpg");
    expect(save()).toHaveProperty("disabled", false);
  });

  it("refuses an unreadable file and a sixth photo at the line", async () => {
    copyMock.mockRejectedValueOnce(new Error("unreadable"));
    choose([image("rusak.heic")]);
    expect((await screen.findByText("Foto tidak bisa dibaca. Gunakan JPEG, PNG, atau WebP.")).getAttribute("role")).toBe("alert");
    choose([1, 2, 3, 4, 5, 6].map((number) => image(`${number}.jpg`)));
    // The cap of the test (BR53, special-test BR10) is the cap of a line too.
    expect(await screen.findByText("Paling banyak 5 foto per uji")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Lihat Foto/ })).toHaveLength(5);
    click("Hapus Foto 5: Tutup bocor");
    expect(screen.queryByText("Paling banyak 5 foto per uji")).toBeNull();
  });

  it("drops the copy of a line that went away, and the save is free again", async () => {
    const copy = Promise.withResolvers<File>();
    copyMock.mockReturnValueOnce(copy.promise);
    choose([image()]);
    await screen.findByText("Menyiapkan foto…");
    click("Hapus issue 1");
    await fillDefect(1, "1", "Baru");
    await act(async () => copy.resolve(image()));
    expect(screen.queryByRole("button", { name: /^Lihat Foto/ })).toBeNull();
    expect(save()).toHaveProperty("disabled", false);
  });

  it("opens the local photo with the keterangan as its title", async () => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:local", revokeObjectURL: vi.fn() }));
    choose([image()]);
    fireEvent.click(await screen.findByRole("button", { name: "Lihat Foto 1: Tutup bocor" }));
    const dialog = within(screen.getByRole("dialog", { name: "Foto 1: Tutup bocor" }));
    expect(dialog.getByRole("img").getAttribute("src")).toBe("blob:local");
    fireEvent.click(dialog.getByRole("button", { name: "Tutup" }));
    expect(screen.queryByRole("dialog", { name: "Foto 1: Tutup bocor" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "Cek Kualitas" })).toBeTruthy();
  });
});

describe("the photo rules of a check (final-decision BR50, BR51, BR53)", () => {
  // special-test ui.md → Uji Visual: the visual test has its own 5 photos.
  const LIMIT = "Paling banyak 5 foto per uji";
  const choose = (position: number, files: File[]) => fireEvent.change(screen.getByLabelText(`File foto issue ${position}`), { target: { files } });
  const addButtons = () => screen.getAllByRole<HTMLButtonElement>("button", { name: /^Tambah Foto issue/ });
  const photoCount = () => screen.queryAllByRole("button", { name: /^Lihat Foto/ }).length;
  const photoNames = () => screen.queryAllByRole("button", { name: /^Lihat Foto/ }).map((button) => button.textContent);
  const images = (count: number, prefix = "f") => Array.from({ length: count }, (_value, index) => image(`${prefix}${index + 1}.jpg`));

  it("AC65: a Hold with a line without a photo shows Foto wajib untuk Hold at that line and sends nothing; a photo frees it", async () => {
    await openDecision(pcs());
    typeTotal("10");
    await fillDefect(1, "6", "Tutup bocor", "tutup.jpg");
    await fillDefect(2, "4", "Cetakan miring");
    pick("Hold");
    click(SAVE);

    expect(await line(2).findByText("Foto wajib untuk Hold")).toBeTruthy();
    expect(line(1).queryByText("Foto wajib untuk Hold")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(line(2).getByRole("button", { name: "Tambah Foto issue 2" })));
    expect(decideMock).not.toHaveBeenCalled();

    choose(2, [image("cetakan.jpg")]);
    await line(2).findByRole("button", { name: "Lihat Foto 1: Cetakan miring" });
    await waitFor(() => expect(line(2).queryByText("Foto wajib untuk Hold")).toBeNull());
    click(SAVE);
    await waitFor(() => expect(item()).toMatchObject({ result: "HOLD", defects: [{ photos: [{ file_position: 1 }] }, { photos: [{ file_position: 2 }] }] }));
  });

  it("AC65: Cek ulang sends a line without a photo", async () => {
    await openDecision(pcs());
    typeTotal("5");
    await fillDefect(1, "3", "Tutup bocor", "tutup.jpg");
    await fillDefect(2, "2", "Cetakan miring");
    pick("Cek ulang");
    type(/^Alasan cek ulang/, "Salah ambil sampel");
    click(SAVE);
    await waitFor(() => expect(item()).toMatchObject({ result: "RECHECK", deviation_reason: "Salah ambil sampel", defects: [{ photos: [{ file_position: 1 }] }, { reason: "Cetakan miring", photos: [] }] }));
  });

  it("AC68: the photo part of a line shows no opsional text", async () => {
    await openDecision(pcs());
    typeTotal("1");
    await fillDefect(1, "1", "Tutup bocor");
    expect(screen.getByRole("region", { name: "Rincian issue" }).textContent).not.toMatch(/opsional/i);
  });

  it("AC71: a pick of 6 files keeps 5, turns every Tambah Foto off, and shows the cap below the lines", async () => {
    await openDecision(pcs());
    typeTotal("2");
    await fillDefect(1, "1", "Tutup bocor");
    choose(1, images(6));
    await waitFor(() => expect(photoCount()).toBe(5));
    await fillDefect(2, "1", "Cetakan miring");

    expect(addButtons().map((button) => button.disabled)).toEqual([true, true]);
    expect(within(screen.getByRole("region", { name: "Rincian issue" })).getByText(LIMIT)).toBeTruthy();
    click("Hapus Foto 5: Tutup bocor");
    expect(addButtons().map((button) => button.disabled)).toEqual([false, false]);
    expect(screen.queryByText(LIMIT)).toBeNull();
    // FU05: the removed button is gone, so the focus moves to Tambah Foto of the line, which is on again.
    await waitFor(() => expect(document.activeElement).toBe(addButtons()[0]));
  });

  it("AC71: two lines that copy at once stay at 5", async () => {
    await openDecision(pcs());
    typeTotal("2");
    await fillDefect(1, "1", "Tutup bocor");
    choose(1, images(4));
    await waitFor(() => expect(photoCount()).toBe(4));
    await fillDefect(2, "1", "Cetakan miring");
    const [first, second] = [Promise.withResolvers<File>(), Promise.withResolvers<File>()];
    copyMock.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    choose(1, [image("a.jpg")]);
    choose(2, [image("b.jpg")]);

    await act(async () => { first.resolve(image("a.jpg")); second.resolve(image("b.jpg")); });

    expect(photoCount()).toBe(5);
    expect(line(2).queryByRole("button", { name: /^Lihat Foto/ })).toBeNull();
    expect(screen.getByText(LIMIT)).toBeTruthy();
  });

  it("AC71: a photo removed during a copy frees a place for the copy, and the count stays at 5", async () => {
    await openDecision(pcs());
    typeTotal("1");
    await fillDefect(1, "1", "Tutup bocor");
    choose(1, images(4));
    await waitFor(() => expect(photoCount()).toBe(4));
    const pending = Promise.withResolvers<File>();
    copyMock.mockReturnValueOnce(pending.promise);
    choose(1, images(3, "n"));
    await screen.findByText("Menyiapkan foto…");

    click("Hapus Foto 1: Tutup bocor");
    await act(async () => pending.resolve(image("n1.jpg")));

    await waitFor(() => expect(screen.queryByText("Menyiapkan foto…")).toBeNull());
    // The removed photo stays out, the copy and the next file fill the places, and the third file is past the cap.
    expect(photoNames()).toEqual(["f2.jpg", "f3.jpg", "f4.jpg", "n1.jpg", "n2.jpg"]);
  });

  it("AC65 with 5 + 0 photos: Simpan puts the focus on the message of line 2, whose Tambah Foto is off", async () => {
    await openDecision(pcs());
    typeTotal("10");
    await fillDefect(1, "6", "Tutup bocor");
    choose(1, images(5));
    await waitFor(() => expect(photoCount()).toBe(5));
    await fillDefect(2, "4", "Cetakan miring");
    pick("Hold");
    click(SAVE);

    await line(2).findByText("Foto wajib untuk Hold");
    const add = line(2).getByRole("button", { name: "Tambah Foto issue 2" });
    expect(add).toHaveProperty("disabled", true);
    // The exact element that the button names, so a focus on the dialog or the body fails.
    const message = document.getElementById(add.getAttribute("aria-describedby") ?? "");
    expect(message?.textContent).toContain("Foto wajib untuk Hold");
    await waitFor(() => expect(document.activeElement).toBe(message));
    expect(decideMock).not.toHaveBeenCalled();
  });

  it("AC65 after an unreadable file: Simpan shows Foto wajib untuk Hold first and keeps the file problem", async () => {
    const unreadable = "Foto tidak bisa dibaca. Gunakan JPEG, PNG, atau WebP.";
    await openDecision(pcs());
    typeTotal("10");
    await fillDefect(1, "10", "Tutup bocor");
    copyMock.mockRejectedValueOnce(new Error("unreadable"));
    choose(1, [image("rusak.heic")]);
    await line(1).findByText(unreadable);
    pick("Hold");
    click(SAVE);

    const required = await line(1).findByText("Foto wajib untuk Hold");
    const problem = line(1).getByText(unreadable);
    expect(required.compareDocumentPosition(problem) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const described = line(1).getByRole("button", { name: "Tambah Foto issue 1" }).getAttribute("aria-describedby") ?? "";
    expect(described.split(" ").map((id) => document.getElementById(id)?.textContent ?? "").join(" ")).toMatch(/Foto wajib untuk Hold.*Foto tidak bisa dibaca/);
    expect(decideMock).not.toHaveBeenCalled();
  });

  it("AC71: a corrected check with 6 earlier photos shows the cap as an error and sends nothing until a photo goes", async () => {
    const stored = (from: number) => [from, from + 1, from + 2].map((position) => ({ slug: `photo-${position}`, position: position - from + 1, original_name: `foto-${position}.jpg` }));
    await openDecision(pcs({ decisions: [wireDecision("qcd-1", {
      result: "RELEASED", reversed: true, sample_defect_qty: 3, recommendation: "ACCEPT",
      defects: [{ ...wireDefect(1, 2, "Bocor"), photos: stored(1) }, { ...wireDefect(2, 1, "Miring"), photos: stored(4) }],
    })] }));
    pick("Release");
    const cap = screen.getByText(LIMIT);
    expect(cap.getAttribute("role")).toBe("alert");
    expect(addButtons().map((button) => button.disabled)).toEqual([true, true]);

    click(SAVE);
    await waitFor(() => expect(document.activeElement).toBe(cap));
    expect(decideMock).not.toHaveBeenCalled();

    click("Hapus Foto 3: Bocor");
    // FU05: Tambah Foto stays off at 5 photos, so the focus moves to the photo that took the place, here the last of the line.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Lihat Foto 2: Bocor" })));
    click(SAVE);
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(1));
    expect(item().defects.flatMap((defect: { photos: unknown[] }) => defect.photos)).toHaveLength(5);
  });
});

describe("refused saves", () => {
  beforeEach(async () => {
    await openDecision(pcs());
    typeTotal("3");
    await fillDefect(1, "2", "Tutup bocor", "tutup.jpg");
    await fillDefect(2, "1", "Cetakan miring", "cetakan.jpg");
    pick("Release");
  });

  it("AB9 a failed storage keeps every line and photo, and the next save sends them again with the same key", async () => {
    decideMock.mockRejectedValueOnce(new ApiClientError(502, "Foto gagal disimpan. Coba lagi.", { code: "STORAGE_ERROR" }));
    click(SAVE);
    expect(await screen.findByText("Foto gagal disimpan. Coba lagi.")).toBeTruthy();
    expect([1, 2].map((position) => field(/^Keterangan/, line(position)).value)).toEqual(["Tutup bocor", "Cetakan miring"]);
    expect(screen.getAllByRole("button", { name: /^Lihat Foto 1/ })).toHaveLength(2);
    click(SAVE);
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(2));
    expect(decideMock.mock.calls[1]!.slice(0, 3)).toEqual(decideMock.mock.calls[0]!.slice(0, 3));
  });

  it("a refused photo and a refused number show at their line", async () => {
    decideMock.mockRejectedValueOnce(new ApiClientError(422, "Invalid", { code: "VALIDATION_ERROR", details: [
      { path: ["photos", 1], message: "File bukan gambar" }, { path: ["decision_items", 0, "defects", 0, "defect_qty"], message: "Jumlah tidak cocok" },
    ] }));
    click(SAVE);
    expect(await line(2).findByText("File bukan gambar")).toBeTruthy();
    expect(line(1).getByText("Jumlah tidak cocok")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(field(/^Jumlah/, line(1))));
  });
});

it("a KG lot has no plan and no recommendation, and takes decimals", async () => {
  await openDecision(incomingWith([wireLot("lot-0012", { received_qty: 100, accepted_qty: 100, hold_qty: 100, sampling_plan: noPlan })], { uom: "KG" }));
  expect(screen.getByText("Lot ini tidak memakai rencana sampling.")).toBeTruthy();
  typeTotal("5,5");
  expect(good()).toBe("94,5 KG");
  expect(screen.queryByText(/^Rekomendasi/)).toBeNull();
  expect(total().getAttribute("inputmode")).toBe("decimal");
});

it("a later check of a partly decided lot shows the issue sampel read-only (final-decision BR19)", async () => {
  await openDecision(pcs({
    good_qty: 597, reject_qty: 3, hold_qty: 400, sampling_plan: planFields,
    decisions: [wireDecision("qcd-1", { good_qty: 597, reject_qty: 3, sample_defect_qty: 3, recommendation: "ACCEPT", defects: [wireDefect(1, 3, "Bocor")], sampling_plan: planFields })],
  }));
  const earlier = within(screen.getByRole("region", { name: "Issue sampel" }));
  expect(earlier.getByText("Bocor")).toBeTruthy();
  expect(earlier.getByRole("button", { name: "Lihat Foto 1: Bocor" })).toBeTruthy();
  typeTotal("10");
  expect(good()).toBe("390 Pcs");
});

// special-test BR13, BR16: the first check holds visual baris issue 3 and "Uji Kekuatan" with baris issue 1 (n 13, Ac 0 / Re 1).
it("a later check shows only the visual lines of the first check as Issue sampel, never a special test line", async () => {
  const specialPlan = { ...planFields, standard: { ...planFields.standard, slug: "uji-khusus", name: "Uji Khusus AQL 1,0" }, cell_sample_size: 13, cell_ac: 0, sample_size: 13, ac: 0, re: 1 };
  await openDecision(pcs({
    good_qty: 597, reject_qty: 3, hold_qty: 400, sampling_plan: planFields,
    decisions: [wireDecision("qcd-1", {
      good_qty: 597, reject_qty: 3, sample_defect_qty: 3, recommendation: "ACCEPT", sampling_plan: planFields,
      defects: [wireDefect(1, 3, "Bocor"), { ...wireDefect(2, 1, "Retak di segel"), special_test_position: 1 }],
      special_tests: [{ position: 1, name: "Uji Kekuatan", destructive: false, sampling_plan: { ...specialPlan, was_default: true, chosen_reason: null }, defect_qty: 1, recommendation: "HOLD", issue: null }],
    })],
  }));
  const earlier = within(screen.getByRole("region", { name: "Issue sampel" }));
  expect(earlier.getByText("Bocor")).toBeTruthy();
  expect(earlier.queryByText("Retak di segel")).toBeNull();
  expect(earlier.queryByRole("button", { name: "Lihat Foto 1: Retak di segel" })).toBeNull();
});

// special-test BR9, BR16, ui.md Elements (CODE review branch r1 C4): the first sample has visual 3 below Ac 7 and "Uji Kekuatan" 1 above
// Ac 0, so only the special test holds it. The later check reuses that sample and its recommendation.
it("C4 a later check names the stored special test that holds the first sample in the HOLD recommendation", async () => {
  const specialPlan = { ...planFields, standard: { ...planFields.standard, slug: "uji-khusus", name: "Uji Khusus AQL 1,0" }, cell_sample_size: 13, cell_ac: 0, sample_size: 13, ac: 0, re: 1 };
  const passed = { position: 2, name: "Uji Tekan", destructive: false, sampling_plan: { ...specialPlan, was_default: true, chosen_reason: null }, defect_qty: 0, recommendation: "ACCEPT", issue: null };
  await openDecision(pcs({
    good_qty: 597, reject_qty: 3, hold_qty: 400, sampling_plan: planFields,
    decisions: [wireDecision("qcd-1", {
      good_qty: 597, reject_qty: 3, sample_defect_qty: 3, recommendation: "HOLD", sampling_plan: planFields, deviation_reason: "Bocor kecil, dipakai",
      defects: [wireDefect(1, 3, "Bocor"), { ...wireDefect(2, 1, "Retak di segel"), special_test_position: 1 }],
      special_tests: [
        { position: 1, name: "Uji Kekuatan", destructive: false, sampling_plan: { ...specialPlan, was_default: true, chosen_reason: null }, defect_qty: 1, recommendation: "HOLD", issue: null },
        passed,
      ],
    })],
  }));
  expect(screen.getByText("Rekomendasi: HOLD")).toBeTruthy();
  expect(screen.getByText("Uji Visual: 3 issue dari 80 unit, terima sampai 7.")).toBeTruthy();
  expect(screen.getByText("Uji Kekuatan: 1 cacat, batas 0")).toBeTruthy();
  expect(screen.queryByText(/^Uji Tekan: /)).toBeNull();
});

// special-test BR16, ui.md Elements: the first check destroyed 13 Pcs for "Uji Kekuatan" (QCG-202612-00013). The later check reuses that sample.
it("F11 a later check shows the stored special test read-only with its line and Goods Issue, offers no card or tick, and sends no special test", async () => {
  const specialPlan = { ...planFields, standard: { ...planFields.standard, slug: "uji-khusus", name: "Uji Khusus AQL 1,0" }, cell_sample_size: 13, cell_ac: 0, sample_size: 13, ac: 0, re: 1 };
  const issue = { slug: "iss-13", issue_number: "QCG-202612-00013", qty: 13, status: "POSTED" };
  await openDecision(pcs({
    good_qty: 584, reject_qty: 3, hold_qty: 400, special_sample_qty: 13, sampling_plan: planFields,
    decisions: [wireDecision("qcd-1", {
      good_qty: 584, reject_qty: 3, sample_defect_qty: 3, recommendation: "ACCEPT", sampling_plan: planFields,
      defects: [wireDefect(1, 3, "Bocor"), { ...wireDefect(2, 1, "Retak di segel"), special_test_position: 1 }],
      special_tests: [{ position: 1, name: "Uji Kekuatan", destructive: true, sampling_plan: { ...specialPlan, was_default: true, chosen_reason: null }, defect_qty: 1, recommendation: "HOLD", issue }],
    })],
  }));
  const stored = within(screen.getByRole("region", { name: "Uji khusus" }));
  expect(stored.getByText(/^Uji khusus 1: Uji Kekuatan/).textContent)
    .toBe("Uji khusus 1: Uji Kekuatan · Sampel 13 pcs · Ac 0 / Re 1 · Uji Khusus AQL 1,0 Default Uji Khusus · 1 cacat · Uji merusak sampel: QCG-202612-00013 13 Pcs (Diposting)");
  expect(stored.getByText(/^Issue Uji Kekuatan/).textContent).toContain("Issue Uji Kekuatan 1 · Retak di segel");
  expect(stored.getByRole("button", { name: "Lihat Foto 1: Retak di segel" })).toBeTruthy();
  expect(stored.queryByRole("textbox")).toBeNull();
  expect(screen.queryByRole("checkbox", { name: "Ada uji khusus" })).toBeNull();
  expect(screen.queryByRole("group", { name: "Uji Khusus 1" })).toBeNull();
  typeTotal("0");
  click(SAVE);
  await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(1));
  expect(item()).not.toHaveProperty("special_tests");
});

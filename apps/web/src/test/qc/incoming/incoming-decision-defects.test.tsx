/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { ApiClientError } from "@/lib/api";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";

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

import { incomingWith, noPlan, planFields, PLAN_KEY, wireDecision, wireDefect, wireLot } from "./decision.fixtures";
import { addDefect, click, field, image, openDecision, type } from "./decision.render";

const SAVE = "Simpan Keputusan";
const PLAN_LINE = "Periksa 80 unit · Terima sampai 7 cacat (Ac) · Tolak mulai 8 cacat (Re)";
const ONCE_HINT = "Satu unit dicatat satu kali. Bila ada dua cacat, tulis keduanya di alasan.";
const pcs = (fields = {}) => incomingWith([wireLot("lot-0012", fields)]);
const kg = () => incomingWith([wireLot("lot-0012", { received_qty: 100, accepted_qty: 100, hold_qty: 100, sampling_plan: noPlan })], { uom: "KG" });
const quantities = () => ({ good: field("GOOD").value, reject: field("REJECT").value });
const tick = () => fireEvent.click(screen.getByRole("checkbox", { name: "Tidak ada cacat" }));
const item = (call = 0) => decideMock.mock.calls[call]![1].decision_items[0];

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  copyMock.mockImplementation(async (file: File) => file);
  decideMock.mockResolvedValue(pcs({ hold_qty: 0, good_qty: 1000 }));
});
afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); });

describe("the first decision of a lot with a plan", () => {
  it("AC42 shows the plan and the hint, and a save without a line or the tick is refused at the section", async () => {
    openDecision(pcs());
    expect(screen.getByText(PLAN_LINE)).toBeTruthy();
    expect(screen.getByText(ONCE_HINT)).toBeTruthy();
    expect(screen.getByText("Belum diputuskan 1.000 Pcs")).toBeTruthy();
    expect(quantities()).toEqual({ good: "", reject: "" });

    click(SAVE);

    expect((await screen.findByText("Isi cacat sampel atau pilih tidak ada cacat")).getAttribute("role")).toBe("alert");
    expect(document.activeElement).toBe(screen.getByRole("checkbox", { name: "Tidak ada cacat" }));
    expect(decideMock).not.toHaveBeenCalled();
  });

  it("AC43 7 cacat recommend Terima in green; 8 recommend HOLD in red and leave only Tahan Lot", async () => {
    openDecision(pcs());
    await addDefect("cacat sampel", 1, "7", "Tutup bocor");
    const accept = screen.getByText("Rekomendasi: Terima").closest("div.rounded-md")!;
    expect(accept.className).toContain("text-success");
    expect(accept.textContent).toContain("7 cacat dari 80 unit, terima sampai 7.");
    expect(screen.getByRole("radio", { name: "Terima" }).getAttribute("aria-checked")).toBe("true");

    type("Jumlah", "8");

    const hold = screen.getByText("Rekomendasi: HOLD").closest("div.rounded-md")!;
    expect(hold.className).toContain("text-destructive");
    expect(hold.textContent).toContain("8 cacat dari 80 unit, tolak mulai 8.");
    expect(hold.textContent).toContain("Tahan lot. Setelah BA diunggah, sortir atau tolak seluruh lot.");
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("textbox", { name: "GOOD" })).toBeNull();
    expect(screen.getByRole("button", { name: "Tahan Lot" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: SAVE })).toBeNull();
  });

  it("AC44 AC52 2 and 1 fill REJECT 3 and GOOD 997, and the save sends the lines with their photos", async () => {
    openDecision(pcs());
    await addDefect("cacat sampel", 1, "2", "Tutup bocor", "tutup.jpg");
    await addDefect("cacat sampel", 2, "1", "Bocor dan cetakan miring", "cetakan.jpg");
    expect(quantities()).toEqual({ good: "997", reject: "3" });
    expect(screen.getByText("Jumlah cacat 3 dari 80 · Belum diputuskan 0")).toBeTruthy();

    click(SAVE);

    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(1));
    expect(item()).toEqual({
      lot_slug: "lot-0012", expected_lot_version: 2, result: "DECIDED", good_qty: 997, reject_qty: 3, sampling_plan_key: PLAN_KEY,
      defects: [
        { source: "SAMPLE", defect_qty: 2, reason: "Tutup bocor", photos: [{ file_position: 1 }] },
        { source: "SAMPLE", defect_qty: 1, reason: "Bocor dan cetakan miring", photos: [{ file_position: 2 }] },
      ],
    });
    expect(decideMock.mock.calls[0]![2].map((file: File) => file.name)).toEqual(["tutup.jpg", "cetakan.jpg"]);
  });

  it("AC46 GOOD 1.000 with 3 cacat asks for the reason, and the error goes away with the text", async () => {
    openDecision(pcs());
    await addDefect("cacat sampel", 1, "3", "Tutup bocor");
    expect(screen.queryByRole("textbox", { name: /^Alasan Berbeda/ })).toBeNull();
    type("GOOD", "1.000");
    type("REJECT", "0");
    const reason = /^Alasan Berbeda dari Rekomendasi/;
    click(SAVE);
    await waitFor(() => expect(document.activeElement).toBe(field(reason)));
    const error = document.getElementById(field(reason).getAttribute("aria-describedby") ?? "");
    expect(error?.textContent).toBe("Alasan wajib diisi");
    type(reason, "Cacat ringan");
    await waitFor(() => expect(screen.queryByText("Alasan wajib diisi")).toBeNull());
    click(SAVE);
    await waitFor(() => expect(item()).toMatchObject({ good_qty: 1000, reject_qty: 0, deviation_reason: "Cacat ringan" }));
  });

  it("AC50 D9 the tick fills GOOD 1.000 and REJECT 0 and hides Tambah Cacat; a line hides the tick", async () => {
    openDecision(pcs());
    tick();
    expect(quantities()).toEqual({ good: "1.000", reject: "0" });
    expect(screen.queryByRole("button", { name: "Tambah Cacat" })).toBeNull();
    tick();
    expect(quantities()).toEqual({ good: "", reject: "" });
    await addDefect("cacat sampel", 1, "1", "Tutup bocor");
    expect(screen.queryByRole("checkbox", { name: "Tidak ada cacat" })).toBeNull();
    click("Hapus cacat sampel 1");
    expect(screen.getByRole("checkbox", { name: "Tidak ada cacat" })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Tambah Cacat" }));
  });

  it("AC51 an empty line has its errors at the number, the reason, and the photo", async () => {
    openDecision(pcs());
    click("Tambah Cacat");
    await waitFor(() => expect(document.activeElement).toBe(field("Jumlah")));
    type("Jumlah", "0");
    click(SAVE);
    await waitFor(() => expect(field("Jumlah").getAttribute("aria-invalid")).toBe("true"));
    expect(field("Alasan").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Minimal 1 foto")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tambah Foto cacat sampel 1" }).getAttribute("aria-invalid")).toBe("true");
    expect(decideMock).not.toHaveBeenCalled();
  });

  it("BR47 a cacat sortir adds to REJECT and not to the recommendation", async () => {
    openDecision(pcs());
    await addDefect("cacat sampel", 1, "3", "Tutup bocor");
    await addDefect("cacat sortir", 1, "20", "Penyok");
    expect(quantities()).toEqual({ good: "977", reject: "23" });
    expect(screen.getByText("Rekomendasi: Terima")).toBeTruthy();
    expect(screen.getByText(/^Jumlah cacat 3 dari 80/)).toBeTruthy();
  });

  it("AB11 a corrected first decision starts with its lines and asks to check them again", () => {
    openDecision(pcs({ decisions: [wireDecision("qcd-1", { reversed: true, good_qty: 997, reject_qty: 3, sample_defect_qty: 3, recommendation: "ACCEPT", defects: [wireDefect(1, 3, "Bocor")] })] }));
    expect(screen.getByText("Diisi dari keputusan yang dikoreksi. Periksa lagi.")).toBeTruthy();
    expect(field("Jumlah").value).toBe("3");
    expect(screen.getByRole("button", { name: "Lihat Foto 1: Bocor" }).textContent).toBe("foto-1.jpg");
  });
});

describe("the photos of a line", () => {
  const choose = (files: File[]) => fireEvent.change(screen.getByLabelText("File foto cacat sampel 1"), { target: { files } });

  it("holds the save while a copy runs, then keeps the copy", async () => {
    openDecision(pcs());
    click("Tambah Cacat");
    const copy = Promise.withResolvers<File>();
    copyMock.mockReturnValueOnce(copy.promise);
    choose([image("besar.png")]);
    expect((await screen.findByText("Menyiapkan foto…")).getAttribute("role")).toBe("status");
    expect(screen.getByRole("button", { name: SAVE })).toHaveProperty("disabled", true);
    await act(async () => copy.resolve(image("besar.jpg")));
    expect(screen.getByRole("button", { name: "Lihat Foto 1" }).textContent).toBe("besar.jpg");
    expect(screen.getByRole("button", { name: SAVE })).toHaveProperty("disabled", false);
  });

  it("refuses an unreadable file and a sixth photo at the line", async () => {
    openDecision(pcs());
    click("Tambah Cacat");
    copyMock.mockRejectedValueOnce(new Error("unreadable"));
    choose([image("rusak.heic")]);
    expect((await screen.findByText("Foto tidak bisa dibaca. Gunakan JPEG, PNG, atau WebP.")).getAttribute("role")).toBe("alert");
    choose([1, 2, 3, 4, 5, 6].map((number) => image(`${number}.jpg`)));
    expect(await screen.findByText("Paling banyak 5 foto per cacat.")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Lihat Foto/ })).toHaveLength(5);
    click("Hapus Foto 5");
    expect(screen.queryByText("Paling banyak 5 foto per cacat.")).toBeNull();
  });

  it("drops the copy of a line that went away, and the save is free again", async () => {
    openDecision(pcs());
    click("Tambah Cacat");
    const copy = Promise.withResolvers<File>();
    copyMock.mockReturnValueOnce(copy.promise);
    choose([image()]);
    await screen.findByText("Menyiapkan foto…");
    click("Hapus cacat sampel 1");
    click("Tambah Cacat");
    await act(async () => copy.resolve(image()));
    expect(screen.queryByRole("button", { name: /^Lihat Foto/ })).toBeNull();
    expect(screen.getByRole("button", { name: SAVE })).toHaveProperty("disabled", false);
  });

  it("opens the local photo with the reason as its title", async () => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:local", revokeObjectURL: vi.fn() }));
    openDecision(pcs());
    await addDefect("cacat sampel", 1, "1", "Tutup bocor");
    click("Lihat Foto 1: Tutup bocor");
    const dialog = within(screen.getByRole("dialog", { name: "Foto 1: Tutup bocor" }));
    expect(dialog.getByRole("img").getAttribute("src")).toBe("blob:local");
    fireEvent.click(dialog.getByRole("button", { name: "Tutup" }));
    expect(screen.queryByRole("dialog", { name: "Foto 1: Tutup bocor" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "Keputusan Kualitas" })).toBeTruthy();
  });
});

describe("refused saves", () => {
  it("AB9 a failed storage keeps every line and photo, and the next save sends them again with the same key", async () => {
    openDecision(pcs());
    await addDefect("cacat sampel", 1, "2", "Tutup bocor");
    await addDefect("cacat sampel", 2, "1", "Cetakan miring");
    decideMock.mockRejectedValueOnce(new ApiClientError(502, "Foto gagal disimpan. Coba lagi.", { code: "STORAGE_ERROR" }));
    click(SAVE);
    expect(await screen.findByText("Foto gagal disimpan. Coba lagi.")).toBeTruthy();
    expect(screen.getAllByRole<HTMLInputElement>("textbox", { name: "Alasan" }).map((input) => input.value)).toEqual(["Tutup bocor", "Cetakan miring"]);
    expect(screen.getAllByRole("button", { name: /^Lihat Foto 1/ })).toHaveLength(2);
    click(SAVE);
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(2));
    expect(decideMock.mock.calls[1]!.slice(0, 3)).toEqual(decideMock.mock.calls[0]!.slice(0, 3));
  });

  it("a refused photo and a refused number show at their line", async () => {
    openDecision(pcs());
    await addDefect("cacat sampel", 1, "2", "Tutup bocor");
    await addDefect("cacat sampel", 2, "1", "Cetakan miring");
    decideMock.mockRejectedValueOnce(new ApiClientError(422, "Invalid", { code: "VALIDATION_ERROR", details: [
      { path: ["photos", 1], message: "File bukan gambar" }, { path: ["decision_items", 0, "defects", 0, "defect_qty"], message: "Jumlah tidak cocok" },
    ] }));
    click(SAVE);
    const second = within(screen.getByRole("group", { name: "Cacat sampel 2" }));
    expect(await second.findByText("File bukan gambar")).toBeTruthy();
    expect(within(screen.getByRole("group", { name: "Cacat sampel 1" })).getByText("Jumlah tidak cocok")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(field("Jumlah", within(screen.getByRole("group", { name: "Cacat sampel 1" })))));
  });
});

it("AC48 a KG lot has no unit count and no recommendation; 5 fills REJECT 5 and GOOD 95", async () => {
  openDecision(kg());
  expect(screen.getByText("Lot ini tidak memakai rencana sampling.")).toBeTruthy();
  expect(screen.queryByText(/^Periksa/)).toBeNull();
  await addDefect("cacat", 1, "5", "Basah");
  expect(quantities()).toEqual({ good: "95", reject: "5" });
  expect(screen.getByText("Jumlah cacat 5 · Belum diputuskan 0")).toBeTruthy();
  expect(screen.queryByText(/^Rekomendasi/)).toBeNull();
  expect(field("Jumlah").getAttribute("inputmode")).toBe("decimal");
});

it("AC49 a later decision shows the cacat sampel read-only and starts with GOOD 400 and REJECT 0", async () => {
  const later: ResponseQCIncomingDTO = pcs({
    good_qty: 597, reject_qty: 3, hold_qty: 400, sampling_plan: planFields,
    decisions: [wireDecision("qcd-1", { good_qty: 597, reject_qty: 3, sample_defect_qty: 3, recommendation: "ACCEPT", defects: [wireDefect(1, 3, "Bocor")], sampling_plan: planFields })],
  });
  const { onOpenChange } = openDecision(later);
  const earlier = within(screen.getByRole("region", { name: "Cacat sampel" }));
  expect(earlier.getByText("Bocor")).toBeTruthy();
  expect(earlier.getByRole("button", { name: "Lihat Foto 1: Bocor" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Tambah Cacat" })).toBeNull();
  expect(screen.queryByRole("checkbox", { name: "Tidak ada cacat" })).toBeNull();
  expect(quantities()).toEqual({ good: "400", reject: "0" });
  // D5: the form filled GOOD and REJECT itself, so a close has nothing to ask.
  click("Batal");
  expect(onOpenChange.mock.calls).toEqual([[false]]);
  click(SAVE);
  await waitFor(() => expect(item()).toEqual({ lot_slug: "lot-0012", expected_lot_version: 2, result: "DECIDED", good_qty: 400, reject_qty: 0 }));
});

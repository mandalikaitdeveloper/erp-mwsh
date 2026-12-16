/** @vitest-environment jsdom */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({ useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }) }));
vi.mock("@/features/qc/incoming/incoming-count.service", () => ({ count: vi.fn(), correctCount: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming.service", () => ({ detail: vi.fn() }));

import { ApiClientError } from "@/lib/api";
import * as incomingCountService from "@/features/qc/incoming/incoming-count.service";
import { breakdown, click, countIncoming, countLot, dialog, dialogText, field, openCount, pick, text, type } from "./render-count-dialog";

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);
Element.prototype.scrollIntoView = vi.fn();
Element.prototype.hasPointerCapture = vi.fn(() => false);

const count = vi.mocked(incomingCountService.count);
const counted = (slug: string, received: number) => countLot(slug, received, { counted_at: "2026-10-17T11:00:00.000Z", version: 3 });
const REASON_SURPLUS = /^Alasan jumlah melebihi sisa PO/;
const REASON_OPENED = /^Alasan box dibuka kurang dari minimal/;

/** Baris isi, then the opened boxes. */
const enter = (content: string, boxes: string, opened?: string) => {
  type("Isi per Box", content);
  type("Jumlah Box Fisik", boxes);
  if (opened !== undefined) type("Jumlah Box Dibuka", opened);
};
const addFinding = (place: number, boxes: string, content: string) => {
  click("Tambah Temuan");
  const row = within(dialog().getByRole("group", { name: `Temuan ${place}` }));
  fireEvent.change(row.getByRole("textbox", { name: /^Jumlah Box/ }), { target: { value: boxes } });
  fireEvent.change(row.getByRole("textbox", { name: /^Isi Sebenarnya/ }), { target: { value: content } });
  return row;
};
const sentItem = () => count.mock.calls.at(-1)?.[1].count_items[0];

beforeEach(() => {
  vi.resetAllMocks();
  count.mockResolvedValue(countIncoming([counted("a", 9_000)]));
});

describe("Hitung Kuantitas: the boxes of one lot", () => {
  it("counts 300 box @ 30 as received, shows no SJ quantity, and sends the boxes only (AC1, BR11)", async () => {
    openCount(countIncoming([countLot("a", 9_000)]));
    expect(dialogText()).toContain("Jumlah diterima 9.000 PCS");
    expect(dialogText()).not.toContain("777");
    expect(dialogText()).toContain("Hasil hitung — · Selisih —");

    enter("30", "300", "19");
    expect(dialogText()).toContain("= 9.000 PCS");
    expect(dialogText()).toContain("Minimal 19 dari 300 box");
    expect(dialogText()).toContain("Hasil hitung 9.000 PCS · Selisih 0 PCS");
    click("Simpan Hitung");

    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    expect(count.mock.calls[0]?.[1]).toEqual({
      expected_version: 3, expected_po_version: 5, idempotency_key: expect.any(String),
      count_items: [{
        lot_slug: "a", expected_lot_version: 2, opened_box_count: 19, findings: [],
        box_lines: [{ box_content_qty: 30, box_count: 300, has_remainder_box: false }],
      }],
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("puts a finding on the second baris isi: 3.998 and −2 (AC2)", () => {
    openCount(countIncoming([countLot("a", 4_000)]));
    enter("30", "100");
    click("Tambah Isi Lain");
    type("Isi per Box baris 2", "50");
    type("Jumlah Box Fisik baris 2", "20");
    type("Jumlah Box Dibuka", "12");
    const row = addFinding(1, "1", "48");
    pick(row.getByRole("combobox"), /Baris 2 \(@ 50 PCS\)/);

    expect(text(row.getByText("−2 PCS"))).toBe("−2 PCS");
    expect(dialogText()).toContain("Hasil hitung 3.998 PCS · Selisih −2 PCS");
  });

  it("shows the normal boxes and both findings: 298 and 8.999 (AC4, AC8)", () => {
    openCount(countIncoming([countLot("a", 9_000)]));
    enter("30", "300", "19");
    addFinding(1, "1", "28");
    addFinding(2, "1", "31");

    expect(breakdown()).toEqual([
      ["Box normal", "298", "30", "8.940 PCS"], ["Temuan", "1", "28", "28 PCS"], ["Temuan", "1", "31", "31 PCS"],
    ]);
    expect(dialogText()).toContain("Hasil hitung 8.999 PCS · Selisih −1 PCS");
  });

  it("adds the box sisa, and counts without it after the check is removed (AC6, AC7)", () => {
    openCount(countIncoming([countLot("a", 1_000)]));
    enter("30", "34", "7");
    const remainder = dialog().getByRole("checkbox", { name: /1 box sisa berisi 10 PCS/ });
    expect(remainder.getAttribute("aria-checked")).toBe("true");
    expect(breakdown()).toEqual([["Box normal", "33", "30", "990 PCS"], ["Box sisa", "1", "10", "10 PCS"]]);
    expect(dialogText()).toContain("Hasil hitung 1.000 PCS · Selisih 0 PCS");

    type("Jumlah Box Fisik", "33");
    expect(dialogText()).toContain("Hasil hitung 970 PCS · Selisih −30 PCS");
    fireEvent.click(dialog().getByRole("checkbox", { name: /1 box sisa/ }));
    expect(dialogText()).toContain("Hasil hitung 990 PCS · Selisih −10 PCS");
  });

  it("counts a lot of one box that holds only the remainder (BR5)", () => {
    openCount(countIncoming([countLot("a", 10)]));
    enter("30", "1", "1");
    expect(dialogText()).toContain("Hasil hitung 10 PCS · Selisih 0 PCS");
  });

  it.each([["1", "1"], ["2", "2"], ["20", "6"], ["60", "9"], ["240", "17"], ["300", "19"]])("for %s boxes the minimum is %s (AC10)", (boxes, minimum) => {
    openCount(countIncoming([countLot("a", 9_000)]));
    enter("30", boxes);
    expect(dialogText()).toContain(`Minimal ${minimum} dari ${boxes} box`);
  });

  it("a removed baris isi takes its findings with it and leaves no empty row", async () => {
    openCount(countIncoming([countLot("a", 4_000)]));
    enter("30", "100", "12");
    click("Tambah Isi Lain");
    type("Isi per Box baris 2", "50");
    type("Jumlah Box Fisik baris 2", "20");
    addFinding(1, "1", "28");
    pick(addFinding(2, "1", "48").getByRole("combobox"), /Baris 2/);
    click("Hapus baris isi 1");
    expect(dialogText()).toContain("Hasil hitung 998 PCS");
    click("Simpan Hitung");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    expect(sentItem()).toMatchObject({
      box_lines: [{ box_content_qty: 50, box_count: 20, has_remainder_box: false }], findings: [{ line_position: 1, box_count: 1, content_qty: 48 }],
    });
  });

  it("removes a baris isi and a temuan by name, and gives the focus to the add button", () => {
    openCount(countIncoming([countLot("a", 4_000)]));
    enter("30", "100", "12");
    click("Tambah Isi Lain");
    addFinding(1, "1", "28");
    click("Hapus temuan 1");
    expect(document.activeElement).toBe(dialog().getByRole("button", { name: "Tambah Temuan" }));
    click("Hapus baris isi 2");
    expect(document.activeElement).toBe(dialog().getByRole("button", { name: "Tambah Isi Lain" }));
    expect(dialog().queryByRole("button", { name: /Hapus baris isi/ })).toBeNull();
    expect(dialogText()).toContain("Catat box yang isinya berbeda. Box lain dihitung sesuai isi per box.");
  });
});

describe("Hitung Kuantitas: what stops a save", () => {
  it("an empty 'Jumlah Box Dibuka' shows its error, takes the focus, and sends nothing (AC3)", async () => {
    openCount(countIncoming([countLot("a", 9_000)]));
    enter("30", "300");
    click("Simpan Hitung");

    await waitFor(() => expect(document.activeElement).toBe(field("Jumlah Box Dibuka")));
    expect(field("Jumlah Box Dibuka").getAttribute("aria-invalid")).toBe("true");
    const described = (field("Jumlah Box Dibuka").getAttribute("aria-describedby") ?? "").split(" ").map((id) => text(document.getElementById(id)));
    expect(described).toContain("Jumlah box dibuka wajib diisi");
    expect(count).not.toHaveBeenCalled();
  });

  it("a finding with the same contents as 'Isi per Box' shows its error at the line (AC5)", async () => {
    openCount(countIncoming([countLot("a", 9_000)]));
    enter("30", "300", "19");
    const row = addFinding(1, "1", "30");
    click("Simpan Hitung");

    await waitFor(() => expect(row.getByRole("alert")).toBeDefined());
    expect(count).not.toHaveBeenCalled();
  });

  it("16 of 17 boxes ask for the reason, and the reason is sent (AC11)", async () => {
    openCount(countIncoming([countLot("a", 7_200)]));
    enter("30", "240", "16");
    click("Simpan Hitung");
    await waitFor(() => expect(field(REASON_OPENED).getAttribute("aria-invalid")).toBe("true"));
    expect(count).not.toHaveBeenCalled();

    type(REASON_OPENED, "Forklift rusak");
    click("Simpan Hitung");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    expect(sentItem()).toMatchObject({ opened_box_count: 16, opened_box_reason: "Forklift rusak" });
  });

  it("a surplus above the PO remainder needs a typed reason (AC23, AC24, AC58)", async () => {
    openCount(countIncoming([countLot("a", 1_800, { surplus_remainder_qty: 0 })]));
    enter("30", "62", "9");
    expect(dialogText()).toContain("Hasil hitung 1.860 PCS · Selisih +60 PCS");
    click("Simpan Hitung");
    await waitFor(() => expect(field(REASON_SURPLUS).getAttribute("aria-invalid")).toBe("true"));
    expect(count).not.toHaveBeenCalled();

    type(REASON_SURPLUS, "Bonus supplier");
    click("Simpan Hitung");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    expect(sentItem()).toMatchObject({ over_receipt_reason: "Bonus supplier" });
  });

  it("a surplus within the PO remainder needs no reason (AC25)", async () => {
    openCount(countIncoming([countLot("a", 1_800, { surplus_remainder_qty: 7_200 })]));
    enter("30", "62", "9");
    expect(dialog().queryByRole("textbox", { name: REASON_SURPLUS })).toBeNull();
    click("Simpan Hitung");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    expect(sentItem()).not.toHaveProperty("over_receipt_reason");
  });

  it("shows the reason field when the server asks for it, and keeps the entries", async () => {
    count.mockRejectedValueOnce(new ApiClientError(422, "Periksa isian", {
      code: "VALIDATION_ERROR", details: [{ path: "count_items.0.over_receipt_reason", message: "Alasan wajib diisi" }],
    }));
    openCount(countIncoming([countLot("a", 1_800, { surplus_remainder_qty: 7_200 })]));
    enter("30", "62", "9");
    click("Simpan Hitung");

    expect(await dialog().findByText("Alasan wajib diisi")).toBeDefined();
    expect(field(REASON_SURPLUS).getAttribute("aria-invalid")).toBe("true");
    expect(dialogText()).toContain("Hasil hitung 1.860 PCS");

    type(REASON_SURPLUS, "Bonus supplier");
    click("Simpan Hitung");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(2));
    const [first, second] = count.mock.calls.map(([, sent]) => sent);
    expect(second?.count_items).toEqual([{ ...first?.count_items[0], over_receipt_reason: "Bonus supplier" }]);
    expect(second?.idempotency_key).not.toBe(first?.idempotency_key);
  });
});

describe("Hitung Kuantitas: a server error without one field", () => {
  const refuse = (path: string, message: string) => count.mockRejectedValueOnce(new ApiClientError(422, message, { code: "VALIDATION_ERROR", details: [{ path, message }] }));

  it("shows an error of the whole list 'Isi box' at the top, and the next save clears it", async () => {
    refuse("count_items.0.box_lines", "Hasil hitung melebihi 1.000.000.000");
    openCount(countIncoming([countLot("a", 9_000)]));
    enter("30", "300", "19");
    click("Simpan Hitung");

    expect(text(await dialog().findByRole("alert"))).toBe("Hasil hitung melebihi 1.000.000.000");
    count.mockReturnValueOnce(new Promise(() => undefined));
    click("Simpan Hitung");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(2));
    expect(dialog().queryByRole("alert")).toBeNull();
  });

  it("shows an error of the weights at the top when this lot has no weights on the screen", async () => {
    refuse("count_items.0.weights", "Berat bersih wajib diisi untuk setiap box yang dibuka");
    openCount(countIncoming([countLot("a", 9_000)]));
    enter("30", "300", "19");
    click("Simpan Hitung");

    expect(text(await dialog().findByRole("alert"))).toBe("Berat bersih wajib diisi untuk setiap box yang dibuka");
  });
});

describe("Hitung Kuantitas: the confirmation above 110% (AC26, BR25)", () => {
  const typed = () => {
    openCount(countIncoming([countLot("a", 7_200, { surplus_remainder_qty: 100_000 })]));
    enter("30", "2400", "50");
    click("Simpan Hitung");
  };
  const question = () => screen.findByRole("dialog", { name: "Simpan 72.000 PCS?" });

  it("names both quantities, and 'Batal' saves nothing", async () => {
    typed();
    const asked = await question();
    expect(text(asked)).toContain("Jumlah diterima7.200 PCS");
    expect(text(asked)).toContain("Hasil hitung72.000 PCS");
    fireEvent.click(within(asked).getByRole("button", { name: "Batal" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Simpan 72.000 PCS?" })).toBeNull());
    expect(count).not.toHaveBeenCalled();
    expect(dialogText()).toContain("Hasil hitung 72.000 PCS");
  });

  it("'Simpan' sends the confirmation", async () => {
    typed();
    fireEvent.click(within(await question()).getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    expect(sentItem()).toMatchObject({ confirm_over_tolerance: true });
  });

  it("also asks when only the server sees the excess", async () => {
    count.mockRejectedValueOnce(new ApiClientError(422, "Konfirmasi", { code: "QC_COUNT_CONFIRMATION_REQUIRED", details: { received_qty: 7_200, counted_qty: 72_000 } }));
    openCount(countIncoming([countLot("a", 72_000)]));
    enter("30", "2400", "50");
    click("Simpan Hitung");
    fireEvent.click(within(await question()).getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(count).toHaveBeenCalledTimes(2));
    expect(sentItem()).toMatchObject({ confirm_over_tolerance: true });
  });
});

describe("Hitung Kuantitas: several lots (AC16, BR15)", () => {
  const two = () => countIncoming([countLot("a", 9_000), countLot("b", 600)]);

  it("'Simpan & Lanjut' waits for the fresh Incoming, then starts the next lot empty", async () => {
    const { show } = openCount(two());
    expect(dialogText()).toContain("Lot 1 dari 2");
    enter("30", "300", "19");
    click("Simpan & Lanjut");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    expect(dialog().queryByRole("textbox", { name: "Isi per Box" })).toBeNull();

    show(countIncoming([counted("a", 9_000), countLot("b", 600)], "PCS", 4));
    await waitFor(() => expect(field("Isi per Box")).toHaveProperty("value", ""));
    expect(dialogText()).toContain("B · Bahan b");
    expect(dialogText()).toContain("Jumlah diterima 600 PCS");
    enter("30", "20", "6");
    click("Simpan Hitung");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(2));
    expect(count.mock.calls[1]?.[1]).toMatchObject({ expected_version: 4, count_items: [{ lot_slug: "b", opened_box_count: 6 }] });
  });

  it.each([{ name: "in the same dialog", reopen: false }, { name: "in a reopened dialog", reopen: true }])("after a lost answer, 'Kirim Ulang' $name goes on to the next lot too", async ({ reopen }) => {
    count.mockRejectedValueOnce(new TypeError("Lost"));
    const { open, show } = openCount(two());
    enter("30", "300", "19");
    click("Simpan & Lanjut");
    expect(await dialog().findByText("Status penyimpanan belum pasti")).toBeDefined();
    if (reopen) {
      fireEvent.click(dialog().getAllByRole("button", { name: "Tutup" })[0]!);
      fireEvent.click(within(await screen.findByRole("dialog", { name: "Tutup tanpa memastikan status?" })).getByRole("button", { name: "Tutup" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      open();
    }
    click("Kirim Ulang");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(2));
    expect(count.mock.calls[1]?.[1]).toEqual(count.mock.calls[0]?.[1]);

    show(countIncoming([counted("a", 9_000), countLot("b", 600)], "PCS", 4));
    await waitFor(() => expect(dialogText()).toContain("Jumlah diterima 600 PCS"));
    expect(field("Isi per Box")).toHaveProperty("value", "");
    expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull();
  });

  it("'Simpan' saves the shown lot and closes", async () => {
    openCount(two());
    enter("30", "300", "19");
    click("Simpan");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(count).toHaveBeenCalledTimes(1);
  });

  it("asks before another lot drops the entries (D5)", async () => {
    openCount(two());
    type("Isi per Box", "30");
    pick(dialog().getByRole("combobox", { name: "Lot 1 dari 2" }), /Bahan b/);
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Buang perubahan?" })).getByRole("button", { name: "Buang" }));
    await waitFor(() => expect(dialogText()).toContain("Jumlah diterima 600 PCS"));
    expect(field("Isi per Box")).toHaveProperty("value", "");
  });

  it("moves to the next lot when another user counted the shown one", async () => {
    const { show } = openCount(two());
    type("Isi per Box", "30");
    show(countIncoming([counted("a", 9_000), countLot("b", 600)], "PCS", 4));
    await waitFor(() => expect(dialogText()).toContain("Lot A sudah dihitung oleh pengguna lain."));
    expect(dialogText()).toContain("Jumlah diterima 600 PCS");
    expect(field("Isi per Box")).toHaveProperty("value", "");
  });

  it("says that every lot is counted, with 'Tutup' only", () => {
    openCount(countIncoming([counted("a", 9_000)]));
    expect(dialogText()).toContain("Semua lot sudah dihitung.");
    fireEvent.click(dialog().getAllByRole("button", { name: "Tutup" })[0]!);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("the last message gives the focus back to the button that opened the count, or to the page title", async () => {
    const { open, show } = openCount(countIncoming([countLot("a", 9_000)]));
    const closeMessage = () => {
      expect(dialogText()).toContain("Semua lot sudah dihitung.");
      click("Tutup");
    };
    const opener = screen.getByRole("button", { name: "Buka", hidden: true });
    click("Batal");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    // Another user counts the only lot while the dialog is open, so the message replaces the form.
    opener.focus();
    open();
    show(countIncoming([counted("a", 9_000)], "PCS", 4));
    closeMessage();
    await waitFor(() => expect(document.activeElement).toBe(opener));

    open();
    closeMessage();
    await waitFor(() => expect(document.activeElement).toBe(opener));

    opener.blur();
    open();
    closeMessage();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 })));
  });
});

describe("Hitung Kuantitas: refusals and unknown results", () => {
  const start = () => {
    const view = openCount(countIncoming([countLot("a", 9_000)]));
    enter("30", "300", "19");
    click("Simpan Hitung");
    return view;
  };

  it("a 409 keeps the entries, names the change, and reads the Incoming again", async () => {
    count.mockRejectedValueOnce(new ApiClientError(409, "Versi lama", { code: "STALE_VERSION" }));
    const { reload } = start();
    expect(await dialog().findByText("Data Incoming berubah. Periksa lagi isian Anda.")).toBeDefined();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(field("Jumlah Box Fisik")).toHaveProperty("value", "300");
  });

  it("a 403 closes the dialog, and the page reads its state", async () => {
    count.mockRejectedValueOnce(new ApiClientError(403, "Akses ditolak", { code: "FORBIDDEN" }));
    const { reload } = start();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("a lost answer locks the fields, survives a close, and 'Kirim Ulang' sends the same body (DS-M07)", async () => {
    count.mockRejectedValueOnce(new TypeError("Lost"));
    const { open } = start();
    expect(await dialog().findByText("Status penyimpanan belum pasti")).toBeDefined();
    expect(field("Isi per Box").closest("fieldset")?.disabled).toBe(true);

    fireEvent.click(dialog().getAllByRole("button", { name: "Tutup" })[0]!);
    const leave = await screen.findByRole("dialog", { name: "Tutup tanpa memastikan status?" });
    fireEvent.click(within(leave).getByRole("button", { name: "Tutup" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("Status penyimpanan belum pasti")).toBeDefined();

    open();
    expect(field("Jumlah Box Fisik")).toHaveProperty("value", "300");
    click("Kirim Ulang");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(count).toHaveBeenCalledTimes(2);
    expect(count.mock.calls[1]?.[1]).toEqual(count.mock.calls[0]?.[1]);
    expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull();
  });
});

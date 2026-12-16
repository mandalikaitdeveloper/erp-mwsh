/** @vitest-environment jsdom */
import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({ useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }) }));
vi.mock("@/features/qc/incoming/incoming-count.service", () => ({ count: vi.fn(), correctCount: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming.service", () => ({ detail: vi.fn() }));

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
const STRONG = "Kurang lebih dari 2 kali toleransi. Timbang ulang box ini.";
const weightFields = () => dialog().queryAllByRole("textbox", { name: /^Berat Bersih Box/ });

/** 20 box @ 25 KG, with one weight per opened box. */
const weigh = (weights: string[], received = 500, uom = "KG") => {
  openCount(countIncoming([countLot("a", received)], uom));
  type("Isi per Box", "25");
  type("Jumlah Box Fisik", "20");
  type("Jumlah Box Dibuka", String(weights.length));
  weights.forEach((weight, index) => type(`Berat Bersih Box ${index + 1}`, weight));
};
const sixWith = (weight: string) => [weight, "25", "25", "25", "25", "25"];

beforeEach(() => {
  vi.resetAllMocks();
  count.mockResolvedValue(countIncoming([countLot("a", 500, { counted_at: "2026-10-17T11:00:00.000Z" })], "KG"));
});

describe("Hitung Kuantitas in KG: the weight of each opened box", () => {
  it("shows one required field per opened box instead of the findings (AC17)", async () => {
    openCount(countIncoming([countLot("a", 500)], "KG"));
    expect(dialogText()).toContain("Isi jumlah box dibuka untuk memasukkan berat.");
    expect(dialog().queryByRole("button", { name: "Tambah Temuan" })).toBeNull();
    type("Isi per Box", "25");
    type("Jumlah Box Fisik", "20");
    type("Jumlah Box Dibuka", "6");
    expect(weightFields()).toHaveLength(6);
    expect(dialogText()).toContain("Box isi 25 KG, toleransi ±0,25 KG");

    click("Simpan Hitung");
    await waitFor(() => expect(weightFields().map((input) => input.getAttribute("aria-invalid"))).toEqual(Array(6).fill("true")));
    expect(document.activeElement).toBe(weightFields()[0]);
    expect(count).not.toHaveBeenCalled();
  });

  it.each(["PCS", "ML"])("a lot in %s shows the findings and no weight (AC17)", (uom) => {
    openCount(countIncoming([countLot("a", 500)], uom));
    type("Isi per Box", "25");
    type("Jumlah Box Fisik", "20");
    type("Jumlah Box Dibuka", "6");
    expect(weightFields()).toHaveLength(0);
    expect(dialog().getByRole("button", { name: "Tambah Temuan" })).toBeDefined();
  });

  it("keeps the typed weights when the number of opened boxes changes", () => {
    weigh(["24,9", "25", "25", "25", "25", "25"]);
    type("Jumlah Box Dibuka", "");
    expect(weightFields()).toHaveLength(0);
    type("Jumlah Box Dibuka", "7");
    expect(weightFields()).toHaveLength(7);
    expect(field("Berat Bersih Box 1")).toHaveProperty("value", "24,9");
  });

  it.each([
    { rule: "within T counts as 'Isi per Box' (AC19)", weight: "24,75", result: "Hasil hitung 500 KG · Selisih 0 KG" },
    { rule: "below T counts as weighed (AC20)", weight: "24,70", result: "Hasil hitung 499,7 KG · Selisih −0,3 KG" },
    { rule: "above T counts as weighed (AC20)", weight: "25,40", result: "Hasil hitung 500,4 KG · Selisih +0,4 KG" },
  ])("a weight $rule", ({ weight, result }) => {
    weigh(sixWith(weight));
    expect(dialogText()).toContain(result);
  });

  it("shows a box outside T in 'Rincian hitungan', and a box within T as a normal box", () => {
    weigh(["24,70", "24,75", "25", "25", "25", "25"]);
    expect(breakdown()).toEqual([["Box normal", "19", "25", "475 KG"], ["Temuan", "1", "24,7", "24,7 KG"]]);
  });

  it("one box that holds only the remainder compares its weight with the box sisa (AC57)", async () => {
    openCount(countIncoming([countLot("a", 10)], "KG"));
    type("Isi per Box", "25");
    type("Jumlah Box Fisik", "1");
    type("Jumlah Box Dibuka", "1");
    expect(weightFields()).toHaveLength(1);
    expect(dialog().queryByRole("combobox", { name: "Jenis box" })).toBeNull();
    expect(dialogText()).toContain("Box sisa 10 KG, toleransi ±0,15 KG");

    type("Berat Bersih Box 1", "9,9");
    expect(dialogText()).toContain("Hasil hitung 10 KG · Selisih 0 KG");
    click("Simpan Hitung");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    expect(count.mock.calls[0]?.[1].count_items[0]).toMatchObject({
      box_lines: [{ box_content_qty: 25, box_count: 1, has_remainder_box: true }], opened_box_count: 1,
      weights: [{ line_position: 1, weight_qty: 9.9, is_remainder_box: true }],
    });
  });

  it("a shortage above 2 × T shows the strong warning at its field only (AC21)", () => {
    weigh(sixWith("24,40"));
    expect(dialogText()).toContain("Hasil hitung 499,4 KG");
    expect(text(within(dialog().getByRole("group", { name: "Box dibuka 1" })).getByRole("status"))).toBe(STRONG);
    expect(dialog().getAllByText(STRONG)).toHaveLength(1);
    const described = (field("Berat Bersih Box 1").getAttribute("aria-describedby") ?? "").split(" ").map((id) => text(document.getElementById(id)));
    expect(described).toContain(STRONG);

    type("Berat Bersih Box 1", "24,50");
    expect(dialog().queryByText(STRONG)).toBeNull();
  });

  it("a low average shows a warning and does not change the counted quantity (AC22)", () => {
    weigh(["24,80", "24,80", "24,90", "25,00", "25,00", "24,80"]);
    expect(dialogText()).toContain("Rata-rata berat 24,88 KG, di bawah isi per box 25 KG.");
    expect(dialogText()).toContain("Hasil hitung 500 KG · Selisih 0 KG");
  });

  it("sends the weights of the opened boxes", async () => {
    weigh(sixWith("24,70"));
    click("Simpan Hitung");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    const item = count.mock.calls[0]?.[1].count_items[0];
    expect(item).toMatchObject({ opened_box_count: 6, weights: sixWith("24,70").map((weight) => ({ line_position: 1, weight_qty: Number(weight.replace(",", ".")) })) });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("'Jenis box' (A11)", () => {
  const kind = (place: number) => within(dialog().getByRole("group", { name: `Box dibuka ${place}` })).queryByRole("combobox", { name: "Jenis box" });

  it("stays hidden while every box is of one kind", () => {
    weigh(sixWith("25"));
    expect(kind(1)).toBeNull();
  });

  it("starts as a full box; the box sisa compares with its own contents after the choice", async () => {
    weigh([], 490);
    type("Jumlah Box Dibuka", "6");
    for (let place = 1; place <= 6; place++) type(`Berat Bersih Box ${place}`, place === 6 ? "15" : "25");
    expect(text(kind(6))).toBe("Box isi 25 KG");
    expect(dialog().getAllByText(STRONG)).toHaveLength(1);

    pick(kind(6)!, "Box sisa 15 KG");
    expect(dialog().queryByText(STRONG)).toBeNull();
    expect(dialogText()).toContain("Hasil hitung 490 KG · Selisih 0 KG");
    click("Simpan Hitung");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    expect(count.mock.calls[0]?.[1].count_items[0]?.weights?.at(-1)).toEqual({ line_position: 1, weight_qty: 15, is_remainder_box: true });
  });

  it("a second box sisa shows its error at the choice and takes the focus; another choice clears it", async () => {
    weigh([], 490);
    type("Jumlah Box Dibuka", "6");
    for (let place = 1; place <= 6; place++) type(`Berat Bersih Box ${place}`, place >= 5 ? "15" : "25");
    pick(kind(5)!, "Box sisa 15 KG");
    pick(kind(6)!, "Box sisa 15 KG");
    field("Berat Bersih Box 1").focus();
    click("Simpan Hitung");

    await waitFor(() => expect(kind(6)?.getAttribute("aria-invalid")).toBe("true"));
    await waitFor(() => expect(document.activeElement).toBe(kind(6)));
    expect(text(document.getElementById(kind(6)?.getAttribute("aria-describedby") ?? ""))).toBe("Box sisa hanya satu per baris isi");
    expect(count).not.toHaveBeenCalled();

    pick(kind(5)!, "Box isi 25 KG");
    expect(kind(6)?.getAttribute("aria-invalid")).toBeNull();
  });

  it("asks again for a weight whose baris isi was removed, and blocks the save until then", async () => {
    weigh(["25", "20"], 600);
    click("Tambah Isi Lain");
    type("Isi per Box baris 2", "20");
    type("Jumlah Box Fisik baris 2", "5");
    pick(kind(2)!, "Box isi 20 KG");
    click("Tambah Isi Lain");
    type("Isi per Box baris 3", "10");
    type("Jumlah Box Fisik baris 3", "1");
    click("Hapus baris isi 2");
    click("Simpan Hitung");
    await waitFor(() => expect(kind(2)?.getAttribute("aria-invalid")).toBe("true"));
    expect(count).not.toHaveBeenCalled();

    pick(kind(2)!, "Box isi 10 KG");
    type("Berat Bersih Box 2", "10");
    type("Jumlah Box Dibuka", "6");
    for (let place = 3; place <= 6; place++) type(`Berat Bersih Box ${place}`, "25");
    expect(dialogText()).toContain("Hasil hitung 510 KG · Selisih −90 KG");
    click("Simpan Hitung");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    expect(count.mock.calls[0]?.[1].count_items[0]?.box_lines).toEqual([
      { box_content_qty: 25, box_count: 20, has_remainder_box: false }, { box_content_qty: 10, box_count: 1, has_remainder_box: false },
    ]);
  });
});

/** @vitest-environment jsdom */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({ useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }) }));
vi.mock("@/features/qc/incoming/incoming-count.service", () => ({ count: vi.fn(), correctCount: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming.service", () => ({ detail: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming-hold-action.service", () => ({ updateCountTexts: vi.fn(), updateDecisionTexts: vi.fn() }));

import { ApiClientError } from "@/lib/api";
import * as incomingCountService from "@/features/qc/incoming/incoming-count.service";
import * as holdActionService from "@/features/qc/incoming/incoming-hold-action.service";
import { draftRead } from "../draft-read";
import { leaveUnknown } from "../qc.render";
import { wireCount } from "./decision.fixtures";
import { choose, click, column, countIncoming, countLot, dialog, dialogText, field, goodRows, openCount, openedBoxCount, pick, text, type } from "./render-count-dialog";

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

/** One baris isi. */
const enter = (content: string, boxes: string) => {
  type("Isi per Box", content);
  type("Jumlah Box Fisik", boxes);
};
/** Types one row of the column "Issue", or of the boxes with too many pcs. The first issue row is already there. */
const addFinding = (place: number, boxes: string, pcs: string, kind: "Issue" | "Isi lebih" = "Issue") => {
  if (kind === "Isi lebih") click("Box isi lebih");
  else if (place > 1) click("Tambah Issue");
  const row = within(dialog().getByRole("group", { name: `${kind} ${place}` }));
  fireEvent.change(row.getByRole("textbox", { name: /^Jumlah Box/ }), { target: { value: boxes } });
  fireEvent.change(row.getByRole("textbox", { name: /per Box$/ }), { target: { value: pcs } });
  return row;
};
const sentItem = () => count.mock.calls.at(-1)?.[1].count_items[0];

beforeEach(() => {
  vi.resetAllMocks();
  count.mockResolvedValue(countIncoming([counted("a", 9_000)]));
});

describe("Cek Kuantitas: the boxes of one lot", () => {
  it("counts 300 box @ 30 as received, shows no SJ quantity, and sends the boxes only (AC1, BR11)", async () => {
    await openCount(countIncoming([countLot("a", 9_000)]));
    expect(dialogText()).toContain("Jumlah diterima 9.000 PCS");
    expect(dialogText()).not.toContain("777");
    expect(dialogText()).toContain("Good — · Issue —");

    enter("30", "300");
    expect(dialogText()).toContain("= 9.000 PCS");
    expect(dialogText()).toContain("√300 + 1 = 19 box, dibulatkan ke atas");
    expect(dialogText()).toContain("Good 9.000 PCS · Issue 0 PCS");
    click("Simpan");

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

  it("puts a finding on the second baris isi: 3.998 and −2 (AC2)", async () => {
    await openCount(countIncoming([countLot("a", 4_000)]));
    enter("30", "100");
    click("Tambah Isi Lain");
    type("Isi per Box baris 2", "50");
    type("Jumlah Box Fisik baris 2", "20");
    const row = addFinding(1, "1", "48");
    pick(row.getByRole("combobox"), /Baris 2 \(@ 50 PCS\)/);

    expect(text(row.getByText(/^Selisih/))).toBe("Selisih −2 PCS");
    expect(dialogText()).toContain("Good 3.998 PCS · Issue 2 PCS");
  });

  it("shows the opened boxes and the pcs of Good and Issue: 1 and 10 of 11 boxes, 69.980 and 20 pcs (final-decision BR2, BR31)", async () => {
    await openCount(countIncoming([countLot("a", 70_000, { packing_lines: [{ box_content_qty: 700, box_count: 100 }] })]));
    expect([column("Good"), column("Issue")]).toEqual([["11 box", "70.000 PCS"], ["0 box", "0 PCS", "0 PCS"]]);
    addFinding(1, "10", "698");
    expect([column("Good"), column("Issue")]).toEqual([["1 box", "69.980 PCS"], ["10 box", "6.980 PCS", "−20 PCS"]]);
  });

  it("shows the normal boxes and both findings: 298 and 8.999 (AC4, AC8)", async () => {
    await openCount(countIncoming([countLot("a", 9_000)]));
    enter("30", "300");
    addFinding(1, "1", "28");
    addFinding(1, "1", "31", "Isi lebih");

    expect(goodRows()).toEqual(["298 box @ 30 PCS = 8.940 PCS", "1 box @ 28 PCS = 28 PCS", "1 box @ 31 PCS = 31 PCS"]);
    expect(column("Issue")).toEqual(["1 box", "28 PCS", "−1 PCS"]);
    expect(dialogText()).toContain("Good 8.999 PCS · Issue 1 PCS");
  });

  it("adds the box sisa, and counts without it after the check is removed (AC6, AC7)", async () => {
    await openCount(countIncoming([countLot("a", 1_000)]));
    enter("30", "34");
    const remainder = dialog().getByRole("checkbox", { name: /1 box sisa berisi 10 PCS/ });
    expect(remainder.getAttribute("aria-checked")).toBe("true");
    expect(goodRows()).toEqual(["33 box @ 30 PCS = 990 PCS", "1 box @ 10 PCS = 10 PCS"]);
    expect(dialogText()).toContain("Good 1.000 PCS · Issue 0 PCS");

    type("Jumlah Box Fisik", "33");
    expect(dialogText()).toContain("Good 970 PCS · Issue 30 PCS");
    fireEvent.click(dialog().getByRole("checkbox", { name: /1 box sisa/ }));
    expect(dialogText()).toContain("Good 990 PCS · Issue 10 PCS");
  });

  it("counts a lot of one box that holds only the remainder (BR5)", async () => {
    await openCount(countIncoming([countLot("a", 10)]));
    enter("30", "1");
    expect(dialogText()).toContain("Good 10 PCS · Issue 0 PCS");
  });

  it.each([["1", "1", "Semua box dibuka: 1 box"], ["2", "2", "Semua box dibuka: 2 box"], ["36", "7", "√36 + 1 = 7 box"], ["240", "17", "√240 + 1 = 17 box, dibulatkan ke atas"]])("for %s boxes the form fills %s and shows how (AC10, final-decision BR1)", async (boxes, minimum, formula) => {
    await openCount(countIncoming([countLot("a", 9_000)]));
    enter("30", boxes);
    expect(dialogText()).toContain(formula);
    expect(openedBoxCount()).toBe(`${minimum} box`);
    expect(dialog().queryByRole("textbox", { name: /Jumlah Box Dibuka/i })).toBeNull();
  });

  it("a removed baris isi takes its findings with it and leaves no empty row", async () => {
    await openCount(countIncoming([countLot("a", 4_000)]));
    enter("30", "100");
    click("Tambah Isi Lain");
    type("Isi per Box baris 2", "50");
    type("Jumlah Box Fisik baris 2", "20");
    addFinding(1, "1", "28");
    pick(addFinding(2, "1", "48").getByRole("combobox"), /Baris 2/);
    click("Hapus baris isi 1");
    expect(dialogText()).toContain("Good 998 PCS");
    choose("Release");
    click("Simpan");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    expect(sentItem()).toMatchObject({
      box_lines: [{ box_content_qty: 50, box_count: 20, has_remainder_box: false }], findings: [{ line_position: 1, box_count: 1, content_qty: 48 }],
    });
  });

  it("removes a baris isi and a temuan by name, and gives the focus to the add button", async () => {
    await openCount(countIncoming([countLot("a", 4_000)]));
    enter("30", "100");
    click("Tambah Isi Lain");
    addFinding(1, "1", "28");
    click("Hapus issue 1");
    expect(document.activeElement).toBe(dialog().getByRole("button", { name: "Tambah Issue" }));
    expect(field("Isi Aktual per Box")).toHaveProperty("value", "");
    click("Hapus baris isi 2");
    expect(document.activeElement).toBe(dialog().getByRole("button", { name: "Tambah Isi Lain" }));
    expect(dialog().queryByRole("button", { name: /Hapus baris isi/ })).toBeNull();
  });
});

describe("Cek Kuantitas: what stops a save", () => {
  it("AC30: more issue boxes than the formula raise the opened boxes, and the request follows", async () => {
    await openCount(countIncoming([countLot("a", 2_100)]));
    expect(openedBoxCount()).toBe("—");
    enter("100", "21");
    expect(openedBoxCount()).toBe("6 box");
    addFinding(1, "8", "90");
    expect(openedBoxCount()).toBe("8 box");
    expect(dialogText()).toContain("Naik dari 6 box karena 8 box tidak sesuai");
    choose("Release");
    click("Simpan");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    expect(sentItem()).toMatchObject({ opened_box_count: 8 });
    expect(sentItem()).not.toHaveProperty("opened_box_reason");
  });

  it("an issue with the contents of Isi per Box shows its error at the line (AC5, BR72)", async () => {
    await openCount(countIncoming([countLot("a", 9_000)]));
    enter("30", "300");
    const row = addFinding(1, "1", "30");
    click("Simpan");

    await waitFor(() => expect(row.getByRole("alert")).toBeDefined());
    expect(count).not.toHaveBeenCalled();
  });

  it("a surplus above the PO remainder needs a typed reason (AC23, AC24, AC58)", async () => {
    await openCount(countIncoming([countLot("a", 1_800, { surplus_remainder_qty: 0 })]));
    enter("30", "62");
    expect(dialogText()).toContain("Good 1.860 PCS · Lebih 60 PCS");
    choose("Release");
    click("Simpan");
    await waitFor(() => expect(field(REASON_SURPLUS).getAttribute("aria-invalid")).toBe("true"));
    expect(count).not.toHaveBeenCalled();

    type(REASON_SURPLUS, "Bonus supplier");
    choose("Release");
    click("Simpan");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    expect(sentItem()).toMatchObject({ over_receipt_reason: "Bonus supplier" });
  });

  it("a surplus within the PO remainder needs no reason (AC25)", async () => {
    await openCount(countIncoming([countLot("a", 1_800, { surplus_remainder_qty: 7_200 })]));
    enter("30", "62");
    expect(dialog().queryByRole("textbox", { name: REASON_SURPLUS })).toBeNull();
    choose("Release");
    click("Simpan");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    expect(sentItem()).not.toHaveProperty("over_receipt_reason");
  });

  it("shows the reason field when the server asks for it, and keeps the entries", async () => {
    count.mockRejectedValueOnce(new ApiClientError(422, "Periksa isian", {
      code: "VALIDATION_ERROR", details: [{ path: "count_items.0.over_receipt_reason", message: "Alasan wajib diisi" }],
    }));
    await openCount(countIncoming([countLot("a", 1_800, { surplus_remainder_qty: 7_200 })]));
    enter("30", "62");
    choose("Release");
    click("Simpan");

    expect(await dialog().findByText("Alasan wajib diisi")).toBeDefined();
    expect(field(REASON_SURPLUS).getAttribute("aria-invalid")).toBe("true");
    expect(dialogText()).toContain("Good 1.860 PCS");

    type(REASON_SURPLUS, "Bonus supplier");
    choose("Release");
    click("Simpan");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(2));
    const [first, second] = count.mock.calls.map(([, sent]) => sent);
    expect(second?.count_items).toEqual([{ ...first?.count_items[0], over_receipt_reason: "Bonus supplier" }]);
    expect(second?.idempotency_key).not.toBe(first?.idempotency_key);
  });
});

describe("Cek Kuantitas: a count that differs (final-decision BR3 to BR7)", () => {
  /** 40 box @ 25, and one opened box holds 23. */
  const short = async (fields = {}, incoming = countIncoming([countLot("a", 1_000, fields)])) => {
    const view = await openCount(incoming);
    enter("25", "40");
    addFinding(1, "1", "23");
    return view;
  };
  const file = { slug: "ba-1", owner_type: "COUNT", document_type: "BERITA_ACARA", title: "BA", original_name: "ba-1.pdf", mime_type: "application/pdf", size_bytes: 1024,
    owner_version: 3, uploaded_by: "qc@example.com", created_at: "2026-12-16T03:00:00.000Z", deleted_at: null };
  const held = (files: object[] = []) => ({ version: 3, counts: [wireCount("c-1", { outcome: "HOLD", ba_number: "BAK-202612-00001", ba_files: files })] });

  it("25 that holds 23 is a issue of 2 pcs only, and Kelanjutan lot asks the outcome as in Cek Kualitas (DS-O02)", async () => {
    await short();
    expect(dialogText()).toContain("Good 998 PCS · Issue 2 PCS");
    const outcome = within(dialog().getByRole("radiogroup", { name: "Kelanjutan lot" }));
    // full-inspection BR1: 32 of the 40 boxes stay closed, so "Hitung 100%" is a choice too.
    expect(outcome.getAllByRole("radio").map((radio) => text(radio.parentElement))).toEqual(["Cek ulang", "Hitung 100%", "Hold", "Release"]);
    expect(outcome.getByRole("radio", { name: "Cek ulang" })).toBeDefined();
    expect(dialog().queryByRole("button", { name: "Hold" })).toBeNull();
    expect(dialogText()).toContain("Ada selisih. Pilih kelanjutan lot ini.");
    click("Simpan");
    expect(await dialog().findByText("Pilih cek ulang, hold, atau release")).toBeDefined();
    await waitFor(() => expect(document.activeElement).toBe(outcome.getByRole("radio", { name: "Cek ulang" })));
    expect(count).not.toHaveBeenCalled();

    choose("Release");
    expect(dialogText()).toContain("Laporan Kuantitas mencatat barang yang kurang.");
    click("Simpan");
    await waitFor(() => expect(sentItem()).toMatchObject({ outcome: "RELEASED", opened_box_count: 8, findings: [{ box_count: 1, content_qty: 23 }] }));
  });

  it("a count that matches shows no choice, and the first entry in Issue brings it", async () => {
    await openCount(countIncoming([countLot("a", 1_000)]));
    enter("25", "40");
    expect(dialog().queryByRole("radiogroup", { name: "Kelanjutan lot" })).toBeNull();
    const row = within(dialog().getByRole("group", { name: "Issue 1" }));
    fireEvent.change(row.getByRole("textbox", { name: "Jumlah Box" }), { target: { value: "1" } });
    choose("Release");
    click("Simpan");
    expect(await row.findByText("Isi aktual per box wajib diisi")).toBeDefined();
    expect(count).not.toHaveBeenCalled();
    fireEvent.change(row.getByRole("textbox", { name: "Isi Aktual per Box" }), { target: { value: "26" } });
    click("Simpan");
    expect(await row.findByText("Isi harus kurang dari 25. Isi lebih dicatat di Box isi lebih.")).toBeDefined();
    expect(count).not.toHaveBeenCalled();
  });

  it("AC43 a Hold ends the check: the dialog closes, also when another lot follows", async () => {
    await short({}, countIncoming([countLot("a", 1_000), countLot("b", 600)]));
    choose("Hold");
    click("Simpan");
    await waitFor(() => expect(sentItem()).toMatchObject({ outcome: "HOLD" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("a Cek ulang stays on the lot, also when another lot follows", async () => {
    const next = { version: 3, counts: [wireCount("c-1", { outcome: "RECHECK" })] };
    const { show } = await short({}, countIncoming([countLot("a", 1_000), countLot("b", 600)]));
    choose("Cek ulang");
    click("Simpan");
    await waitFor(() => expect(sentItem()).toMatchObject({ outcome: "RECHECK" }));
    show(countIncoming([countLot("a", 1_000, next), countLot("b", 600)], "PCS", 4));
    await waitFor(() => expect(dialogText()).toContain("Cek ke-2 · Jumlah diterima 1.000 PCS"));
    // BR32: the next check starts with the boxes and the issue of the saved one.
    await waitFor(() => expect(field("Isi per Box")).toHaveProperty("value", "25"));
    expect(field("Isi Aktual per Box")).toHaveProperty("value", "23");
    expect(dialogText()).toContain("Issue diisi dari Cek 1. Periksa lagi.");
  });

  it("after 3 Cek ulang only Release and Hold are left", async () => {
    await short({ counts: ["c-1", "c-2", "c-3"].map((slug) => wireCount(slug, { outcome: "RECHECK" })) });
    expect(dialog().getByRole("radio", { name: "Cek ulang" })).toHaveProperty("disabled", true);
    expect(dialog().getByRole("radio", { name: "Hold" })).toHaveProperty("disabled", false);
  });

  it("AC43 the follow-up of a held lot releases the boxes of the Hold with a reason and no signed BA (BR35)", async () => {
    await openCount(countIncoming([countLot("a", 1_000, held())]));
    expect(dialog().getByRole("heading", { name: "Tindak Lanjut Hold" })).toBeDefined();
    expect(dialog().getAllByRole("tab").map(text)).toEqual(["Cek 1 · Hold", "Tindak Lanjut"]);
    expect(dialogText()).toContain("BA bertanda tangan belum ada. Lot tetap bisa dilanjutkan.");
    expect(dialogText()).toContain("Kuantitas lot ditahan.");
    expect(dialogText()).toContain("Good 998 PCS · Issue 2 PCS");
    expect(dialog().getByRole("button", { name: "Unggah BA" })).toBeDefined();
    click("Release");
    expect(await dialog().findByText("Alasan release wajib diisi")).toBeDefined();
    expect(count).not.toHaveBeenCalled();
    fireEvent.change(field("Alasan release"), { target: { value: "Kurang 2 diterima" } });
    click("Release");
    await waitFor(() => expect(sentItem()).toMatchObject({
      outcome: "RELEASED", release_reason: "Kurang 2 diterima", opened_box_count: 8, box_lines: [{ box_content_qty: 25, box_count: 40 }], findings: [{ box_count: 1, content_qty: 23 }],
    }));
  });

  it("BR36 without the release key the follow-up of a Hold has no Release, and Cek 2 with the same result neither", async () => {
    await openCount(countIncoming([countLot("a", 1_000, held())]), { kind: "COUNT" }, ["qc:incoming:read", "qc:incoming:count", "qc:category:local:read", "purchase:po:local:receive"]);
    expect(dialog().getByText("Menunggu keputusan rilis.")).toBeTruthy();
    expect(dialog().queryByRole("button", { name: "Release" })).toBeNull();
    click("Mulai Cek 2");
    expect(dialog().getByRole("radio", { name: "Release" })).toHaveProperty("disabled", true);
    expect(dialog().getByRole("radio", { name: "Hold" })).toHaveProperty("disabled", false);
    expect(dialog().getByText(/Release hanya bisa dipilih Kepala QC/)).toBeTruthy();
  });

  it("AC44 Cek lagi opens Cek 2 with the entries of the Hold and the three choices (BR34)", async () => {
    await openCount(countIncoming([countLot("a", 1_000, held()), countLot("b", 600)]), { kind: "COUNT", lotSlug: "a" });
    click("Mulai Cek 2");
    expect(dialog().getByRole("heading", { name: "Cek Kuantitas" })).toBeDefined();
    expect(field("Isi Aktual per Box")).toHaveProperty("value", "23");
    fireEvent.change(field("Isi Aktual per Box"), { target: { value: "24" } });
    choose("Hold");
    click("Simpan");
    await waitFor(() => expect(sentItem()).toMatchObject({ outcome: "HOLD", findings: [{ box_count: 1, content_qty: 24 }] }));
  });

  const CHANGE = ["qc:incoming:read", "qc:incoming:count", "qc:category:local:read", "purchase:po:local:receive"];
  const LOCK = "Isi Berita Acara terkunci karena BA bertanda tangan sudah diunggah. Hapus semua file itu dulu untuk mengubahnya.";
  const heldWith = (hold_action: object | null, files: object[] = []) =>
    countIncoming([countLot("a", 1_000, { version: 3, counts: [wireCount("c-1", { outcome: "HOLD", ba_number: "BAK-202612-00001", ba_files: files, hold_action })] })]);

  it.each([["a reader with PO category receive", CHANGE.filter((key) => key !== "qc:incoming:count"), false], ["QC staff", CHANGE, true], ["Kepala QC", [...CHANGE, "qc:incoming:release"], true],
    ["a QC reader", ["qc:incoming:read", "qc:category:local:read"], false], ["qc:incoming:count without PO category receive", CHANGE.slice(0, 3), false]],
  )("form-templates FS01 %s reads the texts of a quantity Hold, and only the keys of Simpan change them", async (_who, grants, allowed) => {
    const { show } = await openCount(heldWith({ root_cause: "Segel rusak", corrective_action: null, preventive_action: null, conclusion: null }), { kind: "COUNT" }, grants);
    expect(dialogText()).toContain("Akar PermasalahanSegel rusakTindakan PerbaikanBelum diisi");
    expect(dialog().getByRole("button", { name: "Unduh BA" })).toBeDefined();
    expect(Boolean(dialog().queryByRole("button", { name: "Isi Berita Acara" }))).toBe(allowed);
    show(heldWith(null, [file]));
    expect(dialog().queryByRole("button", { name: "Isi Berita Acara" })).toBeNull();
    expect(Boolean(dialog().queryByText(LOCK))).toBe(allowed);
  });

  it("form-templates DS-M07 while a text save is unknown Release, Cek lagi, Unggah BA, and the delete wait, also with Enter", async () => {
    const send = vi.mocked(holdActionService.updateCountTexts).mockRejectedValueOnce(new TypeError("Lost"));
    const { show } = await openCount(heldWith(null), { kind: "COUNT" }, [...CHANGE, "qc:incoming:release"]);
    fireEvent.change(field("Alasan release"), { target: { value: "Kurang 2 diterima" } });
    click("Isi Berita Acara");
    const texts = () => within(screen.getByRole("dialog", { name: "Isi Berita Acara BAK-202612-00001" }));
    fireEvent.change(texts().getByLabelText("Kesimpulan"), { target: { value: "Diterima" } });
    fireEvent.click(texts().getByRole("button", { name: "Simpan" }));
    await texts().findByText("Status penyimpanan belum pasti");
    fireEvent.click(texts().getByRole("button", { name: "Tutup" }));
    await leaveUnknown();

    expect(dialog().getByRole("button", { name: "Release" })).toHaveProperty("disabled", true);
    expect(dialog().getByRole("button", { name: "Mulai Cek 2" })).toHaveProperty("disabled", true);
    expect(dialog().queryByRole("button", { name: "Unggah BA" })).toBeNull();
    fireEvent.submit(screen.getByRole("dialog").querySelector("form")!);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(count).not.toHaveBeenCalled();
    show(heldWith(null, [file]));
    expect(dialog().getByRole("button", { name: "Hapus ba-1.pdf" })).toHaveProperty("disabled", true);

    click("Lihat Isi Berita Acara");
    expect(texts().getByLabelText("Kesimpulan")).toHaveProperty("value", "Diterima");
    send.mockResolvedValueOnce(heldWith(null));
    fireEvent.click(texts().getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(dialog().getByRole("button", { name: "Release" })).toHaveProperty("disabled", false));
    expect(send.mock.calls[1]!.slice(0, 3)).toEqual(send.mock.calls[0]!.slice(0, 3));
  });

  it("form-templates DS-M07 while the Release is unknown the texts offer no change", async () => {
    count.mockRejectedValueOnce(new TypeError("Lost"));
    await openCount(heldWith(null), { kind: "COUNT" }, [...CHANGE, "qc:incoming:release"]);
    fireEvent.change(field("Alasan release"), { target: { value: "Kurang 2 diterima" } });
    click("Release");
    await dialog().findByText("Status penyimpanan belum pasti");
    expect(dialogText()).toContain("KesimpulanBelum diisi");
    expect(dialog().queryByRole("button", { name: "Isi Berita Acara" })).toBeNull();
  });

  it("AC37 each check is a tab: the earlier one is read-only, and the entries of this one stay (BR27)", async () => {
    await openCount(countIncoming([countLot("a", 1_000, held([file]))]));
    click("Mulai Cek 2");
    const tab = (name: string) => dialog().getByRole("tab", { name });
    expect(dialog().getAllByRole("tab").map(text)).toEqual(["Cek 1 · Hold", "Cek 2 · Sekarang"]);
    fireEvent.mouseDown(tab("Cek 1 · Hold"), { button: 0 });

    const shown = dialog().getByRole("tabpanel");
    expect(text(within(shown).getByRole("group", { name: "Good" }))).toContain("998 PCS");
    expect(text(within(shown).getByRole("group", { name: "Issue" }))).toContain("1 box isi 23 PCS, kurang 2 PCS");
    expect(text(shown)).toContain("BAK-202612-00001");
    expect(text(shown)).toContain("ba-1.pdf");
    expect(dialog().queryByRole("textbox")).toBeNull();
    expect(dialog().queryByRole("button", { name: "Simpan" })).toBeNull();

    click("Kembali ke Cek 2");
    expect(field("Isi per Box")).toHaveProperty("value", "25");
    expect(dialog().getByRole("radio", { name: "Release" })).toBeDefined();
  });

  it("AC37 the first check has no tab (BR27)", async () => {
    await short();
    expect(dialog().queryByRole("tab")).toBeNull();
  });
});

describe("Cek Kuantitas: a server error without one field", () => {
  const refuse = (path: string, message: string) => count.mockRejectedValueOnce(new ApiClientError(422, message, { code: "VALIDATION_ERROR", details: [{ path, message }] }));

  it("shows an error of the whole list 'Isi box' at the top, and the next save clears it", async () => {
    refuse("count_items.0.box_lines", "Hasil hitung melebihi 1.000.000.000");
    await openCount(countIncoming([countLot("a", 9_000)]));
    enter("30", "300");
    click("Simpan");

    expect(text(await dialog().findByRole("alert"))).toBe("Hasil hitung melebihi 1.000.000.000");
    count.mockReturnValueOnce(new Promise(() => undefined));
    click("Simpan");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(2));
    expect(dialog().queryByRole("alert")).toBeNull();
  });

  it("shows an error of the weights at the top when this lot has no weights on the screen", async () => {
    refuse("count_items.0.weights", "Berat bersih wajib diisi untuk setiap box yang dibuka");
    await openCount(countIncoming([countLot("a", 9_000)]));
    enter("30", "300");
    click("Simpan");

    expect(text(await dialog().findByRole("alert"))).toBe("Berat bersih wajib diisi untuk setiap box yang dibuka");
  });
});

describe("Cek Kuantitas: the confirmation above 110% (AC26, BR25)", () => {
  const typed = async () => {
    await openCount(countIncoming([countLot("a", 7_200, { surplus_remainder_qty: 100_000 })]));
    enter("30", "2400");
    choose("Release");
    click("Simpan");
  };
  const question = () => screen.findByRole("dialog", { name: "Simpan 72.000 PCS?" });

  it("names both quantities, and 'Batal' saves nothing", async () => {
    await typed();
    const asked = await question();
    expect(text(asked)).toContain("Jumlah diterima7.200 PCS");
    expect(text(asked)).toContain("Hasil hitung72.000 PCS");
    fireEvent.click(within(asked).getByRole("button", { name: "Batal" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Simpan 72.000 PCS?" })).toBeNull());
    expect(count).not.toHaveBeenCalled();
    expect(dialogText()).toContain("Good 72.000 PCS");
  });

  it("'Simpan' sends the confirmation", async () => {
    await typed();
    fireEvent.click(within(await question()).getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    expect(sentItem()).toMatchObject({ confirm_over_tolerance: true });
  });

  it("also asks when only the server sees the excess", async () => {
    count.mockRejectedValueOnce(new ApiClientError(422, "Konfirmasi", { code: "QC_COUNT_CONFIRMATION_REQUIRED", details: { received_qty: 7_200, counted_qty: 72_000 } }));
    await openCount(countIncoming([countLot("a", 72_000)]));
    enter("30", "2400");
    click("Simpan");
    fireEvent.click(within(await question()).getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(count).toHaveBeenCalledTimes(2));
    expect(sentItem()).toMatchObject({ confirm_over_tolerance: true });
  });
});

describe("Cek Kuantitas: several lots (AC16, BR15)", () => {
  const two = () => countIncoming([countLot("a", 9_000), countLot("b", 600)]);

  it("AC16 a lot with another lot after it has only 'Simpan' and 'Batal'", async () => {
    await openCount(two());
    expect(dialogText()).toContain("Lot 1 dari 2");
    expect(dialog().getByRole("button", { name: "Simpan" })).toBeDefined();
    expect(dialog().getByRole("button", { name: "Batal" })).toBeDefined();
    expect(dialog().queryByRole("button", { name: "Simpan & Lanjut" })).toBeNull();
  });

  it.each([{ name: "in the same dialog", reopen: false }, { name: "in a reopened dialog", reopen: true }])("after a lost answer, 'Kirim Ulang' $name saves the lot and closes", async ({ reopen }) => {
    count.mockRejectedValueOnce(new TypeError("Lost"));
    const { open } = await openCount(two());
    enter("30", "300");
    click("Simpan");
    expect(await dialog().findByText("Status penyimpanan belum pasti")).toBeDefined();
    if (reopen) {
      fireEvent.click(dialog().getAllByRole("button", { name: "Tutup" })[0]!);
      fireEvent.click(within(await screen.findByRole("dialog", { name: "Tutup tanpa memastikan status?" })).getByRole("button", { name: "Tutup" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await open();
    }
    click("Kirim Ulang");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(2));
    expect(count.mock.calls[1]?.[1]).toEqual(count.mock.calls[0]?.[1]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull();
  });

  it("'Simpan' saves the shown lot and closes", async () => {
    await openCount(two());
    enter("30", "300");
    click("Simpan");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(count).toHaveBeenCalledTimes(1);
  });

  it("asks before another lot drops the entries (D5)", async () => {
    await openCount(two());
    type("Isi per Box", "30");
    pick(dialog().getByRole("combobox", { name: "Lot 1 dari 2" }), /Bahan b/);
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Buang perubahan?" })).getByRole("button", { name: "Buang" }));
    await waitFor(() => expect(dialogText()).toContain("Jumlah diterima 600 PCS"));
    await draftRead();
    expect(field("Isi per Box")).toHaveProperty("value", "");
  });

  it("moves to the next lot when another user counted the shown one", async () => {
    const { show } = await openCount(two());
    type("Isi per Box", "30");
    show(countIncoming([counted("a", 9_000), countLot("b", 600)], "PCS", 4));
    await waitFor(() => expect(dialogText()).toContain("Lot A sudah dihitung oleh pengguna lain."));
    expect(dialogText()).toContain("Jumlah diterima 600 PCS");
    await draftRead();
    expect(field("Isi per Box")).toHaveProperty("value", "");
  });

  it("says that every lot is counted, with 'Tutup' only", async () => {
    await openCount(countIncoming([counted("a", 9_000)]));
    expect(dialogText()).toContain("Semua lot sudah dihitung.");
    fireEvent.click(dialog().getAllByRole("button", { name: "Tutup" })[0]!);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("the last message gives the focus back to the button that opened the count, or to the page title", async () => {
    const { open, show } = await openCount(countIncoming([countLot("a", 9_000)]));
    const closeMessage = () => {
      expect(dialogText()).toContain("Semua lot sudah dihitung.");
      click("Tutup");
    };
    const opener = screen.getByRole("button", { name: "Buka", hidden: true });
    click("Batal");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    // Another user counts the only lot while the dialog is open, so the message replaces the form.
    opener.focus();
    await open();
    show(countIncoming([counted("a", 9_000)], "PCS", 4));
    closeMessage();
    await waitFor(() => expect(document.activeElement).toBe(opener));

    await open();
    closeMessage();
    await waitFor(() => expect(document.activeElement).toBe(opener));

    opener.blur();
    await open();
    closeMessage();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 })));
  });
});

describe("Cek Kuantitas: refusals and unknown results", () => {
  const start = async () => {
    const view = await openCount(countIncoming([countLot("a", 9_000)]));
    enter("30", "300");
    click("Simpan");
    return view;
  };

  it("a 409 keeps the entries, names the change, and reads the Incoming again", async () => {
    count.mockRejectedValueOnce(new ApiClientError(409, "Versi lama", { code: "STALE_VERSION" }));
    const { reload } = await start();
    expect(await dialog().findByText("Data Incoming berubah. Periksa lagi isian Anda.")).toBeDefined();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(field("Jumlah Box Fisik")).toHaveProperty("value", "300");
  });

  it("a 403 closes the dialog, and the page reads its state", async () => {
    count.mockRejectedValueOnce(new ApiClientError(403, "Akses ditolak", { code: "FORBIDDEN" }));
    const { reload } = await start();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("a lost answer locks the fields, survives a close, and 'Kirim Ulang' sends the same body (DS-M07)", async () => {
    count.mockRejectedValueOnce(new TypeError("Lost"));
    const { open } = await start();
    expect(await dialog().findByText("Status penyimpanan belum pasti")).toBeDefined();
    expect(field("Isi per Box").closest("fieldset")?.disabled).toBe(true);

    fireEvent.click(dialog().getAllByRole("button", { name: "Tutup" })[0]!);
    const leave = await screen.findByRole("dialog", { name: "Tutup tanpa memastikan status?" });
    fireEvent.click(within(leave).getByRole("button", { name: "Tutup" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("Status penyimpanan belum pasti")).toBeDefined();

    await open();
    expect(field("Jumlah Box Fisik")).toHaveProperty("value", "300");
    click("Kirim Ulang");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(count).toHaveBeenCalledTimes(2);
    expect(count.mock.calls[1]?.[1]).toEqual(count.mock.calls[0]?.[1]);
    expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull();
  });
});

describe("Cek Kuantitas starts from the boxes of the Packing List (final-decision BR23)", () => {
  const lines = [{ box_content_qty: 200, box_count: 10 }, { box_content_qty: 100, box_count: 11 }];
  const value = (name: string) => (field(name) as HTMLInputElement).value;

  const boxes = () => within(dialog().getByRole("list", { name: "Box dari Terima Fisik" })).getAllByRole("listitem").map((row) => text(row));
  const differs = () => click("Jumlah box berbeda");

  it("AC28: shows both lines as text and opens 6 of the 21 boxes, and a matching lot needs no typing", async () => {
    await openCount(countIncoming([countLot("a", 3_100, { packing_lines: lines })]));
    expect(boxes()).toEqual(["10 box @ 200 PCS = 2.000 PCS", "11 box @ 100 PCS = 1.100 PCS"]);
    expect(dialog().queryByRole("textbox", { name: /Jumlah Box Fisik|Isi per Box/ })).toBeNull();
    expect(openedBoxCount()).toBe("6 box");
    expect(dialogText()).toContain("√21 + 1 = 6 box, dibulatkan ke atas");
    click("Simpan");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    expect(sentItem()).toMatchObject({ opened_box_count: 6, box_lines: [{ box_count: 10, box_content_qty: 200 }, { box_count: 11, box_content_qty: 100 }] });
  });

  it("AC29: 'Jumlah box berbeda' opens the fields with the focus; a missing box is a shortage, and the Packing List stays as it was", async () => {
    await openCount(countIncoming([countLot("a", 3_100, { packing_lines: lines })]));
    differs();
    await waitFor(() => expect(document.activeElement).toBe(field("Jumlah Box Fisik baris 1")));
    expect([value("Jumlah Box Fisik baris 1"), value("Isi per Box baris 1"), value("Jumlah Box Fisik baris 2"), value("Isi per Box baris 2")]).toEqual(["10", "200", "11", "100"]);
    type("Jumlah Box Fisik baris 1", "9");
    expect(dialogText()).toContain("Good 2.900 PCS · Issue 200 PCS");
    expect(dialogText()).toContain("Packing List: 21 box (10 @ 200, 11 @ 100)");
    type("Jumlah Box Fisik baris 1", "10");
    expect(value("Jumlah Box Fisik baris 1")).toBe("10");
  });

  it("each lot starts from its own boxes, also after the fields of another lot were opened", async () => {
    await openCount(countIncoming([countLot("a", 2_000, { packing_lines: [lines[0]] }), countLot("b", 1_100, { packing_lines: [lines[1]] })]));
    expect(boxes()).toEqual(["10 box @ 200 PCS"]);
    differs();
    pick(dialog().getByRole("combobox", { name: "Lot 1 dari 2" }), /Bahan b/);
    await waitFor(() => expect(boxes()).toEqual(["11 box @ 100 PCS"]));
  });

  it("a lot in KG has its weight fields again after a move to the next lot", async () => {
    const kg = { packing_lines: [{ box_content_qty: 25, box_count: 20 }] };
    await openCount(countIncoming([countLot("a", 500, kg), countLot("b", 500, kg)], "KG"));
    const weights = () => dialog().queryAllByRole("group", { name: /^Box dibuka \d/ });
    await waitFor(() => expect(weights()).toHaveLength(6));
    pick(dialog().getByRole("combobox", { name: "Lot 1 dari 2" }), /Bahan b/);
    await dialog().findByRole("combobox", { name: "Lot 2 dari 2" });
    await waitFor(() => expect(weights()).toHaveLength(6));
  });

  it("a lot without boxes of Terima Fisik asks for them once", async () => {
    await openCount(countIncoming([countLot("a", 2_000)]));
    expect(dialog().queryByRole("button", { name: "Jumlah box berbeda" })).toBeNull();
    expect(value("Jumlah Box Fisik")).toBe("");
    expect(dialogText()).toContain("Terhitung otomatis dari jumlah box: √box + 1.");
  });
});

describe("Cek Kuantitas: the order of the form and the boxes of Good (final-decision BR31)", () => {
  const open = () => openCount(countIncoming([countLot("a", 12_000, { packing_lines: [{ box_content_qty: 1_000, box_count: 12 }] })]));
  const good = () => (field("Jumlah Box Good") as HTMLInputElement).value;
  const issue = (place = 1) => within(dialog().getByRole("group", { name: `Issue ${place}` }));
  const issueBoxes = (place = 1) => (issue(place).getByRole("textbox", { name: "Jumlah Box" }) as HTMLInputElement).value;

  it("shows the total, the opened boxes, Good, and Issue in this order, and never the word reject (BR30)", async () => {
    await open();
    expect(dialog().getAllByRole("heading", { level: 3 }).map((heading) => text(heading))).toEqual(["Total PCS", "Jumlah box dibuka", "Good", "Issue"]);
    expect(dialogText()).toContain("Total PCS12.000 PCS");
    expect(dialogText()).not.toMatch(/reject/i);
  });

  it("AC40: Good and Issue follow each other, and the save sends the boxes of Issue", async () => {
    await open();
    expect(good()).toBe("5");
    type("Jumlah Box Good", "4");
    expect(issueBoxes()).toBe("1");
    addFinding(1, "1", "998");
    expect(dialogText()).toContain("Good 11.998 PCS · Issue 2 PCS");
    addFinding(2, "1", "995");
    fireEvent.blur(field("Jumlah Box Good"));
    expect(good()).toBe("3");
    type("Jumlah Box Good", "5");
    expect(dialogText()).toContain("Good 12.000 PCS · Issue 0 PCS");
    type("Jumlah Box Good", "4");
    addFinding(1, "1", "998");
    choose("Release");
    click("Simpan");
    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    expect(sentItem()).toMatchObject({ findings: [{ line_position: 1, box_count: 1, content_qty: 998 }], outcome: "RELEASED" });
  });

  it("AC40: more good boxes than opened boxes is refused, also after the field lost the focus", async () => {
    await open();
    type("Jumlah Box Good", "6");
    fireEvent.blur(field("Jumlah Box Good"));
    expect(good()).toBe("6");
    expect(dialogText()).toContain("Paling banyak 5 box dibuka");
    click("Simpan");
    await waitFor(() => expect(document.activeElement).toBe(field("Jumlah Box Good")));
    expect(count).not.toHaveBeenCalled();
  });
});

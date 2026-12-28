/** @vitest-environment jsdom */
import { act, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({ useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }) }));
vi.mock("@/features/qc/incoming/incoming-count.service", () => ({ count: vi.fn(), correctCount: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming.service", () => ({ detail: vi.fn() }));

import { ApiClientError } from "@/lib/api";
import * as incomingCountService from "@/features/qc/incoming/incoming-count.service";
import { choose, click, countIncoming, countLot, dialog, dialogText, field, openCount, openedBoxCount, type } from "./render-count-dialog";

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);
Element.prototype.scrollIntoView = vi.fn();

const correctCount = vi.mocked(incomingCountService.correctCount);
const REASON = "Alasan Koreksi";
const STOCK_REFUSAL = "Stok gudang tujuan tidak mencukupi. Jalankan stok opname dulu.";
const finding = (position: number, content_qty: number) => ({
  position, box_count: 1, content_qty, tolerance_qty: null, is_remainder_box: false, counted_content_qty: content_qty, effect_qty: content_qty - 30, is_strong_shortage: false,
});
/** The count of AC4: 300 box @ 30, with 1 box @ 28 and 1 box @ 31. */
const stored = (extra: Record<string, unknown> = {}) => ({
  slug: "count-1", matches_delivery_note: false, expected_qty: 9_000, previous_qty: 9_000, actual_qty: 8_999, delta_qty: -1, reason: null,
  occurred_on: "2026-10-17", created_by: "qc@example.com", created_at: "2026-10-17T11:00:00.000Z", reversed: false,
  opened_box_count: null, minimum_opened_box_count: null, opened_box_reason: null, over_receipt_reason: null, note: null, box_lines: [], outcome: "RELEASED", ba_number: null, ba_files: [], ...extra,
});
const withLines = stored({
  opened_box_count: 19, minimum_opened_box_count: 19, opened_box_reason: null, over_receipt_reason: null, note: "1 box (@ 28, −2), 1 box (@ 31, +1)",
  box_lines: [{
    position: 1, box_content_qty: 30, box_count: 300, remainder_qty: null, normal_box_count: 298, average_weight_qty: null, is_average_below: false,
    findings: [finding(1, 28), finding(2, 31)],
  }],
});
const incoming = (count: ReturnType<typeof stored>, { version = 3, lotVersion = 4 } = {}) =>
  countIncoming([countLot("a", 9_000, { version: lotVersion, counted_at: "2026-10-17T11:00:00.000Z", counts: [count] })], "PCS", version);
const openCorrection = (count = withLines) => openCount(incoming(count), { kind: "CORRECTION", sourceSlug: "count-1", lotSlug: "a" });

beforeEach(() => {
  vi.resetAllMocks();
  correctCount.mockResolvedValue(incoming(withLines));
});

describe("Koreksi Hitung", () => {
  it("starts with the last count and asks for a new reason (AC15, D4)", async () => {
    await openCorrection();
    expect(screen.getByRole("dialog", { name: "Koreksi Hitung" })).toBeDefined();
    expect(field("Isi per Box")).toHaveProperty("value", "30");
    expect(field("Jumlah Box Fisik")).toHaveProperty("value", "300");
    expect(openedBoxCount()).toBe("19 box");
    expect(dialog().getAllByRole("textbox", { name: "Isi Aktual per Box" })).toMatchObject([{ value: "31" }, { value: "28" }]);
    expect(dialogText()).toContain("Good 8.999 PCS · Issue 1 PCS");
    expect(field(REASON)).toHaveProperty("value", "");
  });

  it("starts empty for a count from before the release (BR43)", async () => {
    await openCorrection(stored());
    expect(field("Isi per Box")).toHaveProperty("value", "");
    expect(field("Isi Aktual per Box")).toHaveProperty("value", "");
  });

  it("needs the reason, then sends the new boxes with the source count (AC15)", async () => {
    await openCorrection();
    click("Hapus isi lebih 1");
    click("Hapus issue 1");
    click("Simpan Koreksi");
    await waitFor(() => expect(field(REASON).getAttribute("aria-invalid")).toBe("true"));
    expect(correctCount).not.toHaveBeenCalled();

    type(REASON, " Salah baca ");
    click("Simpan Koreksi");
    await waitFor(() => expect(correctCount).toHaveBeenCalledTimes(1));
    expect(correctCount.mock.calls[0]?.slice(0, 2)).toEqual(["inc-1", {
      expected_version: 3, expected_po_version: 5, idempotency_key: expect.any(String),
      correction_kind: "COUNT", source_event_slug: "count-1", reason: "Salah baca",
      count_items: [{
        lot_slug: "a", expected_lot_version: 4, opened_box_count: 19, findings: [],
        box_lines: [{ box_content_qty: 30, box_count: 300, has_remainder_box: false }],
      }],
    }]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it.each([
    { cause: "a stock that is already gone (AB8)", error: new ApiClientError(400, STOCK_REFUSAL, { code: "STOCK_INSUFFICIENT" }), reads: 0 },
    { cause: "a lot with a Penyerahan (lot-release AC21)", error: new ApiClientError(400, "Lot sudah diserahkan dengan QCH-202612-00001. Batalkan penyerahan itu dulu.", { code: "QC_DOWNSTREAM_EXISTS" }), reads: 0 },
    { cause: "a running stock opname", error: new ApiClientError(409, "Gudang RM sedang stock opname SO-1.", { code: "STOCK_WAREHOUSE_FROZEN" }), reads: 1 },
  ])("shows the server text for $cause, and keeps the entries", async ({ error, reads }) => {
    correctCount.mockRejectedValueOnce(error);
    const { reload } = await openCorrection();
    type(REASON, "Salah baca");
    choose("Release");
    click("Simpan Koreksi");
    expect(await dialog().findByText(error.message)).toBeDefined();
    expect(field(REASON)).toHaveProperty("value", "Salah baca");
    expect(reload).toHaveBeenCalledTimes(reads);
  });

  it("a lost answer reopens as the same correction, read-only (DS-M07)", async () => {
    correctCount.mockRejectedValueOnce(new TypeError("Lost"));
    await openCorrection();
    type(REASON, "Salah baca");
    choose("Release");
    click("Simpan Koreksi");
    expect(await dialog().findByText("Status penyimpanan belum pasti")).toBeDefined();
    expect(field(REASON).closest("fieldset")?.disabled).toBe(true);
    click("Kirim Ulang");
    await waitFor(() => expect(correctCount).toHaveBeenCalledTimes(2));
    expect(correctCount.mock.calls[1]?.[1]).toEqual(correctCount.mock.calls[0]?.[1]);
  });

  it("after a 409 the next save uses the versions of the fresh Incoming", async () => {
    correctCount.mockRejectedValueOnce(new ApiClientError(409, "Versi lama", { code: "STALE_VERSION" }));
    const { show, reload } = await openCorrection();
    type(REASON, "Salah baca");
    choose("Release");
    click("Simpan Koreksi");
    expect(await dialog().findByText("Data Incoming berubah. Periksa lagi isian Anda.")).toBeDefined();
    expect(reload).toHaveBeenCalledTimes(1);

    show(incoming(withLines, { version: 9, lotVersion: 7 }));
    choose("Release");
    click("Simpan Koreksi");
    await waitFor(() => expect(correctCount).toHaveBeenCalledTimes(2));
    expect(correctCount.mock.calls[1]?.[1]).toMatchObject({ expected_version: 9, reason: "Salah baca", count_items: [{ expected_lot_version: 7 }] });
  });

  it("keeps its form while its own save reverses the source count", async () => {
    const reversed = incoming({ ...withLines, reversed: true });
    const seen: string[] = [];
    const { show } = await openCorrection();
    correctCount.mockImplementationOnce(async () => {
      await act(async () => show(reversed));
      seen.push(dialogText());
      return reversed;
    });
    type(REASON, "Salah baca");
    choose("Release");
    click("Simpan Koreksi");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(seen).toHaveLength(1);
    expect(seen[0]).not.toContain("sudah dikoreksi");
  });

  it("says when another user corrected the count first", async () => {
    const { show } = await openCorrection();
    show(incoming({ ...withLines, reversed: true }));
    expect(dialogText()).toContain("Hitung ini tidak tersedia atau sudah dikoreksi.");
    expect(dialog().queryByRole("button", { name: "Simpan Koreksi" })).toBeNull();
  });

  it("FE-r4 F3 a refused correction whose count another user corrected says what to do, not to check the entries", async () => {
    correctCount.mockRejectedValueOnce(new ApiClientError(409, "Versi lama", { code: "STALE_VERSION" }));
    const { show } = await openCorrection();
    type(REASON, "Salah baca");
    choose("Release");
    click("Simpan Koreksi");
    await dialog().findByText("Data Incoming berubah. Periksa lagi isian Anda.");
    show(incoming({ ...withLines, reversed: true }));
    await waitFor(() => expect(dialogText()).toContain("Hitung ini tidak tersedia atau sudah dikoreksi."));
    expect(dialog().getByRole("alert").textContent).toBe("Data Incoming berubah, jadi koreksi Anda belum tersimpan. Tutup dialog, lalu periksa Riwayat.");
    expect(dialogText()).not.toContain("Periksa lagi isian Anda.");
  });
});

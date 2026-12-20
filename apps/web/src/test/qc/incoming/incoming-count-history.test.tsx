/** @vitest-environment jsdom */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { IncomingCountHistory } from "@/features/qc/incoming/components/incoming-count-history";
import { countIncoming, countLot, text } from "./render-count-dialog";

const finding = (position: number, content_qty: number, effect_qty: number, extra: Record<string, unknown> = {}) => ({
  position, box_count: 1, content_qty, tolerance_qty: null, is_remainder_box: false, effect_qty, is_strong_shortage: false, ...extra,
});
const line = (box_content_qty: number, box_count: number, extra: Record<string, unknown> = {}) => ({
  position: 1, box_content_qty, box_count, remainder_qty: null, normal_box_count: box_count, average_weight_qty: null, is_average_below: false, findings: [], ...extra,
});
const stored = (extra: Record<string, unknown>) => ({
  slug: "count-1", matches_delivery_note: false, expected_qty: 9_000, previous_qty: 9_000, actual_qty: 9_000, delta_qty: 0, reason: null,
  occurred_on: "2026-10-17", created_by: "qc@example.com", created_at: "2026-10-17T11:00:00.000Z", reversed: false,
  opened_box_count: 19, minimum_opened_box_count: 19, opened_box_reason: null, over_receipt_reason: null, note: null, box_lines: [line(30, 300)], outcome: "RELEASED", ba_number: null, ba_files: [], ...extra,
});
/** The last row: the receipt comes first, then each count. */
const historyOf = (count: ReturnType<typeof stored>, uom = "PCS") => {
  const incoming = countIncoming([countLot("a", 9_000, { counted_at: "2026-10-17T11:00:00.000Z", counts: [count] })], uom);
  const lot = incoming.items?.[0]?.lots[0];
  if (!lot) throw new Error("the fixture has no lot");
  render(<ul><IncomingCountHistory lot={lot} uom={uom} correctable={() => false} correctionPermissions={() => []} onCorrect={() => undefined} /></ul>);
  return text(screen.getAllByRole("listitem").at(-1) ?? null);
};

describe("Riwayat, count line", () => {
  it("shows the boxes, the opened boxes, and both findings of AC4 (AC14)", () => {
    const row = historyOf(stored({
      actual_qty: 8_999, delta_qty: -1, note: "1 box (@ 28, −2); 1 box (@ 31, +1)",
      box_lines: [line(30, 300, { normal_box_count: 298, findings: [finding(1, 28, -2), finding(2, 31, 1)] })],
    }));
    expect(row).toContain("8.999 PCS, selisih −1 PCS · Release · qc@example.com");
    expect(row).toContain("300 box fisik (300 @ 30) · 19 box dibuka dari minimal 19");
    expect(row).toContain("Catatan: 1 box (@ 28, −2); 1 box (@ 31, +1)");
  });

  it("shows a count without a difference and without a note (AC1)", () => {
    const row = historyOf(stored({}));
    expect(row).toContain("9.000 PCS, selisih 0 PCS");
    expect(row).not.toContain("Catatan");
    expect(row).not.toContain("Alasan");
  });

  it("shows the box sisa as one of the physical boxes (AC6)", () => {
    expect(historyOf(stored({ expected_qty: 1_000, actual_qty: 1_000, box_lines: [line(30, 34, { remainder_qty: 10, normal_box_count: 33 })] })))
      .toContain("34 box fisik (34 @ 30, box sisa 10)");
  });

  it.each([["RECHECK", null, "· Cek ulang · qc@"], ["HOLD", "BAK-202612-00001", "· Hold · BAK-202612-00001 · qc@"]])("names the outcome %s of a check (final-decision BR4)", (outcome, ba_number, expected) => {
    expect(historyOf(stored({ actual_qty: 8_998, delta_qty: 0, outcome, ba_number }))).toContain(expected);
  });

  it("shows both typed reasons, and 16 opened boxes of 17 (AC11, BR23)", () => {
    const row = historyOf(stored({ opened_box_count: 16, minimum_opened_box_count: 17, opened_box_reason: "Forklift rusak", over_receipt_reason: "Bonus supplier" }));
    expect(row).toContain("16 box dibuka dari minimal 17");
    expect(row).toContain("Alasan box dibuka kurang dari minimal: Forklift rusak");
    expect(row).toContain("Alasan jumlah melebihi sisa PO: Bonus supplier");
  });

  it("shows the strong warning of a light box (AC21)", () => {
    const light = (is_strong_shortage: boolean) => stored({
      expected_qty: 500, actual_qty: 499.4, opened_box_count: 6, minimum_opened_box_count: 6,
      box_lines: [line(25, 20, { normal_box_count: 19, findings: [finding(1, 24.4, -0.6, { tolerance_qty: 0.25, is_strong_shortage })] })],
    });
    expect(historyOf(light(true), "KG")).toContain("1 box kurang lebih dari 2 kali toleransi");
    expect(historyOf(light(false), "KG")).not.toContain("toleransi");
  });

  it("shows the average warning while the counted quantity stays (AC22)", () => {
    const row = historyOf(stored({ expected_qty: 500, actual_qty: 500, box_lines: [line(25, 20, { average_weight_qty: 24.88, is_average_below: true })] }), "KG");
    expect(row).toContain("500 KG, selisih 0 KG");
    expect(row).toContain("Rata-rata berat 24,88 KG, di bawah isi per box 25 KG");
  });

  it("a count from before the boxes shows its quantity and its stored reason only (AC48, BR43)", () => {
    const row = historyOf(stored({
      matches_delivery_note: true, expected_qty: 777, actual_qty: 8_990, reason: "Kurang satu karung", note: "Kurang satu karung",
      opened_box_count: null, minimum_opened_box_count: null, box_lines: [],
    }));
    expect(row).toContain("8.990 PCS · qc@example.com");
    expect(row).toContain("Catatan: Kurang satu karung");
    expect(row).not.toMatch(/selisih|box fisik|box dibuka|777/);
  });
});

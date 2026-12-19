/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { IncomingLotStatus } from "@/features/qc/incoming/components/incoming-lot-status";
import { IncomingLotWork, type LotActions } from "@/features/qc/incoming/components/incoming-lot-work";
import { lotOf, wireCount, wireDecision } from "./decision.fixtures";

const shown = (fields: Record<string, unknown>) => {
  const { container } = render(<IncomingLotStatus lot={lotOf(fields)} uom="Pcs" />);
  return [...container.children].map((node) => node.textContent);
};

describe("the result of a lot (lot-inspection BR50, lot-release BR6)", () => {
  it.each([
    ["S3 AC6 sorted", { quality_status: "RELEASE", hold_qty: 0, good_qty: 900, reject_qty: 100 }, ["RELEASE"]],
    ["S3 AC6 all rejected", { quality_status: "REJECT", hold_qty: 0, reject_qty: 1000 }, ["ISSUE"]],
    ["AC67 ISSUE 9 corrected", { quality_status: null, hold_qty: 9, reject_qty: 991 }, ["Belum diputuskan 9 Pcs"]],
    ["a loan without a result", { quality_status: null, hold_qty: 0, outstanding_loan_qty: 10 }, ["Menunggu pinjaman"]],
    ["nothing left", { quality_status: null, hold_qty: 0 }, ["Selesai diperiksa"]],
    ["RELEASE with a rest and a loan", { quality_status: "RELEASE", hold_qty: 400, good_qty: 590, outstanding_loan_qty: 10 }, ["RELEASE", "Belum diputuskan 400 Pcs", "Menunggu pinjaman"]],
  ])("%s", (_case, fields, texts) => {
    expect(shown(fields)).toEqual(texts);
  });
});

describe("the work of a lot (final-decision BR28, AC38)", () => {
  const released = wireDecision("qcd-1", { result: "RELEASED", good_qty: 0, reject_qty: 0 });
  const heldCount = wireCount("c-1", { outcome: "HOLD", ba_number: "BAK-202612-00001" });
  const work = (fields: Record<string, unknown>, over: Partial<LotActions> = {}) => {
    const start = vi.fn();
    const action = { start, disabled: false };
    render(<IncomingLotWork lot={lotOf(fields)} uom="Pcs" actions={{ count: action, quality: action, final: action, ...over }} />);
    return { start, steps: screen.queryAllByRole("listitem").map((row) => row.textContent), buttons: screen.queryAllByRole("button").map((button) => button.textContent?.trim()) };
  };

  it.each([
    ["nothing checked", { counted_at: null }, ["Belum dicek", "Belum dicek", "Menunggu kedua cek"], ["Cek Kuantitas", "Cek Kualitas"]],
    ["the count is held", { counted_at: null, counts: [heldCount] }, ["Hold", "Belum dicek", "Menunggu kedua cek"], ["Tindak Lanjut Hold", "Cek Kualitas"]],
    ["the quality check ended first", { counted_at: null, decisions: [released] }, ["Belum dicek", "Selesai", "Menunggu kedua cek"], ["Cek Kuantitas"]],
    ["the count ended first", {}, ["Selesai", "Belum dicek", "Menunggu kedua cek"], ["Cek Kualitas"]],
    ["a recheck", { decisions: [{ ...released, result: "RECHECK" }] }, ["Selesai", "Menunggu cek ke-2", "Menunggu kedua cek"], ["Cek Kualitas"]],
    ["both ended", { decisions: [released] }, ["Selesai", "Selesai", "Menunggu keputusan rilis"], ["Keputusan Akhir"]],
  ])("AC38 %s", (_case, fields, badges, buttons) => {
    const view = work(fields);
    badges.forEach((badge, index) => expect(view.steps[index]).toContain(badge));
    expect(view.buttons).toEqual(buttons);
  });

  it("starts the step on its own lot, and shows no button without the permission", () => {
    const { start } = work({ counted_at: null }, { quality: undefined });
    expect(screen.queryByRole("button", { name: "Cek Kualitas" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cek Kuantitas" }));
    expect(start.mock.calls).toEqual([[lotOf({}).slug]]);
  });

  it("AC53 the step Keputusan Akhir of a ready lot without a batch says so, and its button still opens the dialog (ui.md:60)", () => {
    const { start, steps } = work({ decisions: [released], supplier_batch: null });
    expect(steps[2]).toContain("Batch supplier belum diisi");
    fireEvent.click(screen.getByRole("button", { name: "Keputusan Akhir" }));
    expect(start.mock.calls).toEqual([[lotOf({}).slug]]);
  });

  it("AC53 the step Keputusan Akhir of a ready lot without a batch says Batch supplier belum diisi in place of Menunggu keputusan rilis, and keeps its button (ui.md:47)", () => {
    const { steps, buttons } = work({ decisions: [released], supplier_batch: null });
    expect(steps[2]).not.toContain("Menunggu keputusan rilis");
    expect(steps[2]).toContain("Batch supplier belum diisi");
    expect(buttons).toEqual(["Keputusan Akhir"]);
  });

  it.each([
    ["a ready lot with its batch", { decisions: [released], supplier_batch: "B-2412" }],
    ["a lot without a batch that waits for its checks", { supplier_batch: null }],
  ])("AC53 %s shows no batch notice", (_case, fields) => {
    expect(work(fields).steps.join(" ")).not.toContain("Batch supplier belum diisi");
  });

  it("a decided lot shows only its result", () => {
    const view = work({ quality_status: "RELEASE", hold_qty: 0, good_qty: 1000 });
    expect(view.steps).toEqual([]);
    expect(screen.getByText("RELEASE")).toBeTruthy();
  });
});

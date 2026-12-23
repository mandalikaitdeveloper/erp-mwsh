/** @vitest-environment jsdom */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { Provider } from "jotai";
import { describe, expect, it, vi } from "vitest";
import { IncomingLotQuantities } from "@/features/qc/incoming/components/incoming-lot-quantities";
import { IncomingLotStatus } from "@/features/qc/incoming/components/incoming-lot-status";
import { IncomingLotWork, type LotActions } from "@/features/qc/incoming/components/incoming-lot-work";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { setupQueryClient } from "../qc.render";
import { WithBaUpload } from "./ba-upload.render";
import { incomingWith, lotOf, planFields, wireCount, wireDecision, wireDefect, wireHold, wireLot } from "./decision.fixtures";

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

// full-inspection ui.md → Work step of a lot. The lot of README → Acceptance criteria: 1.000 Pcs, a sample of 80 with 9 issues.
describe("a lot that waits for its full inspection (full-inspection BR5)", () => {
  type Wire = Record<string, unknown>;
  const order = { at_check: true, reason: null, created_by: "qc@example.com", created_at: "2026-12-16T03:00:00.000Z" };
  const orderedSort: Wire = { ...wireHold(), full_inspection: order };
  const orderedCount = wireCount("c-1", { outcome: "HOLD", ba_number: "KTS-202612-00001", full_inspection: order });
  const sorted = (fields: Wire = {}) => wireDecision("qcd-2", {
    result: "RELEASED", checked_qty: 991, sample_decision_slug: "qcd-hold", sampling_plan: planFields, defects: [wireDefect(1, 91, "Tutup bocor", "SORTING")], ...fields,
  });
  const counted = (fields: Wire = {}) => wireCount("c-2", { actual_qty: 995, delta_qty: -5, opened_box_count: 40, full_count: true, ...fields });

  /** The lot in the table of the Incoming page, with the real "Unduh BA". */
  function showLot(fields: Wire, without: keyof LotActions | null = null) {
    const incoming = incomingWith([wireLot("lot-0012", fields)]);
    const starts = { count: vi.fn(), quality: vi.fn(), final: vi.fn() };
    const actions: LotActions = Object.fromEntries(Object.entries(starts).filter(([step]) => step !== without).map(([step, start]) => [step, { start, disabled: false }]));
    render(
      <Provider store={signInWith(["qc:incoming:read", "qc:category:local:read"])}>
        <WithBaUpload><IncomingLotQuantities incoming={incoming} item={incoming.items![0]!} locked={false} actions={actions} /></WithBaUpload>
      </Provider>, { wrapper: setupQueryClient().wrapper });
    const steps = within(screen.getByRole("list", { name: "Pekerjaan LOT-0012" })).getAllByRole("listitem");
    return { starts, steps, buttons: (step: number) => within(steps[step]!).queryAllByRole("button").map((button) => button.textContent?.trim()) };
  }

  it.each([
    ["AC6 the sort", { quality_status: "HOLD", decisions: [orderedSort] }, 1, "Menunggu sortir", "BAH-202612-00001", "quality"],
    ["AC6 the full count", { counted_at: null, counts: [orderedCount] }, 0, "Menunggu hitung 100%", "KTS-202612-00001", "count"],
    ["AC27 the sort after the correction of its result alone", { quality_status: "HOLD", decisions: [orderedSort, sorted({ reversed: true })] }, 1, "Menunggu sortir", "BAH-202612-00001", "quality"],
    ["the full count after the correction of its result alone", { counted_at: null, counts: [orderedCount, counted({ reversed: true })] }, 0, "Menunggu hitung 100%", "KTS-202612-00001", "count"],
  ] as const)("%s waits, with Isi Hasil and Unduh BA", (_case, fields, step, badge, ba, action) => {
    const { starts, steps, buttons } = showLot(fields);
    expect(within(steps[step]!).getByText(badge)).toBeTruthy();
    expect(within(steps[step]!).queryByText("Hold")).toBeNull();
    expect(buttons(step)).toEqual(["Isi Hasil", "Unduh BA"]);
    expect(within(steps[step]!).getByRole("button", { name: `Unduh BA ${ba}` })).toBeTruthy();
    expect(within(steps[2]!).getByText("Menunggu kedua cek")).toBeTruthy();
    fireEvent.click(within(steps[step]!).getByRole("button", { name: "Isi Hasil" }));
    expect(starts[action].mock.calls).toEqual([["lot-0012"]]);
  });

  it("both checks wait at once, each with its own text", () => {
    const { steps, buttons } = showLot({ counted_at: null, quality_status: "HOLD", counts: [orderedCount], decisions: [orderedSort] });
    expect(within(steps[0]!).getByText("Menunggu hitung 100%")).toBeTruthy();
    expect(within(steps[1]!).getByText("Menunggu sortir")).toBeTruthy();
    expect([buttons(0), buttons(1)]).toEqual([["Isi Hasil", "Unduh BA"], ["Isi Hasil", "Unduh BA"]]);
  });

  it("a reader without the key of the check sees the wait and the BA, and no Isi Hasil", () => {
    const { steps, buttons } = showLot({ quality_status: "HOLD", decisions: [orderedSort] }, "quality");
    expect(within(steps[1]!).getByText("Menunggu sortir")).toBeTruthy();
    expect(buttons(1)).toEqual(["Unduh BA"]);
  });

  it("AC14 after the result and a finished count, Keputusan Akhir waits for the release", () => {
    const { steps, buttons } = showLot({ decisions: [orderedSort, sorted()] });
    expect(within(steps[1]!).getByText("Selesai")).toBeTruthy();
    expect(within(steps[2]!).getByText("Menunggu keputusan rilis")).toBeTruthy();
    expect([buttons(1), buttons(2)]).toEqual([[], ["Keputusan Akhir"]]);
  });

  it("AC33 after the correction of the newer HOLD with an order, the lot is on the plain Hold again", () => {
    const newer = { ...orderedSort, slug: "qcd-hold-2", ba_number: "BAH-202612-00002", reversed: true };
    const { steps, buttons } = showLot({ quality_status: "HOLD", decisions: [wireHold(), newer] });
    expect(within(steps[1]!).getByText("Hold")).toBeTruthy();
    expect(within(steps[1]!).queryByText("Menunggu sortir")).toBeNull();
    expect(buttons(1)).toEqual(["Tindak Lanjut Hold", "Unduh BA"]);
    expect(within(steps[1]!).getByRole("button", { name: "Unduh BA BAH-202612-00001" })).toBeTruthy();
  });

  it("special-test BR25 the count names no units out for a special test, also when the answer still carries them (H06)", () => {
    showLot({ special_sample_qty: 13 });
    expect(screen.queryByText(/uji khusus/i)).toBeNull();
  });
});

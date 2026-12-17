/** @vitest-environment jsdom */
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { IncomingLotStatus } from "@/features/qc/incoming/components/incoming-lot-status";
import { lotOf, wireCount, wireDecision } from "./decision.fixtures";

const shown = (fields: Record<string, unknown>) => {
  const { container } = render(<IncomingLotStatus lot={lotOf(fields)} uom="Pcs" />);
  return [...container.children].map((node) => node.textContent);
};

describe("the status of a lot (lot-inspection BR50, lot-release BR6, final-decision BR14)", () => {
  it.each([
    ["AC60 counted, no decision", {}, ["Belum diputuskan 1.000 Pcs"]],
    ["AC60 not counted", { counted_at: null, hold_qty: 0 }, ["Belum dihitung"]],
    ["a HOLD of the count", { counted_at: null, hold_qty: 0, counts: [wireCount("c-1", { outcome: "HOLD", ba_number: "BAK-202612-00001" })] }, ["HOLD kuantitas"]],
    ["a released quality check", { decisions: [wireDecision("qcd-1", { result: "RELEASED", good_qty: 0, reject_qty: 0 })] }, ["Menunggu keputusan akhir", "Belum diputuskan 1.000 Pcs"]],
    ["AC45 an open HOLD", { quality_status: "HOLD" }, ["HOLD", "Belum diputuskan 1.000 Pcs"]],
    ["S3 AC6 sorted", { quality_status: "RELEASE", hold_qty: 0, good_qty: 900, reject_qty: 100 }, ["RELEASE"]],
    ["S3 AC6 all rejected", { quality_status: "REJECT", hold_qty: 0, reject_qty: 1000 }, ["REJECT"]],
    ["AC67 REJECT 9 corrected", { quality_status: null, hold_qty: 9, reject_qty: 991 }, ["Belum diputuskan 9 Pcs"]],
    ["AC67 REJECT 991 corrected too", { quality_status: "HOLD", hold_qty: 1000 }, ["HOLD", "Belum diputuskan 1.000 Pcs"]],
    ["RELEASE with a rest and a loan", { quality_status: "RELEASE", hold_qty: 400, good_qty: 590, outstanding_loan_qty: 10 }, ["RELEASE", "Belum diputuskan 400 Pcs", "Menunggu pinjaman"]],
  ])("%s", (_case, fields, texts) => {
    expect(shown(fields)).toEqual(texts);
  });
});

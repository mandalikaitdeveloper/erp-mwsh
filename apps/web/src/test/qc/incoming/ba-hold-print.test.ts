import { describe, expect, test } from "vitest";
import { buildBaHoldDocument, renderBaHoldPrint } from "@/features/qc/incoming/prints/ba-hold-print";
import { incomingWith, planFields, wireDecision, wireDefect, wireHold, wireLot } from "./decision.fixtures";

function printOf(lotFields: Record<string, unknown>, fields = {}) {
  const incoming = incomingWith([wireLot("lot-0012", { supplier_batch: "B-77", sampling_plan: planFields, ...lotFields })], fields);
  const item = incoming.items![0]!;
  const lot = item.lots[0]!;
  return { incoming, item, lot, hold: lot.decisions.find((decision) => decision.result === "HOLD")! };
}
const values = (data: ReturnType<typeof printOf>) => Object.fromEntries(buildBaHoldDocument(data).fields.map(({ label, value }) => [label, value]));

describe("BA HOLD print (BR51)", () => {
  test("AC61 shows the number, the item, 1.000, 9 of 80, Ac 7 / Re 8, each baris cacat, and three signatures", () => {
    const data = printOf({ decisions: [{ ...wireHold(), defects: [wireDefect(1, 6, "Tutup bocor"), wireDefect(2, 3, "Cetakan miring")] }] });
    const document = buildBaHoldDocument(data);
    expect(document).toMatchObject({ documentNumber: "BAH-202612-00001", status: "HOLD", watermark: null });
    expect(values(data)).toEqual({
      Tanggal: "16 Des 2026", "Nomor PO": "PO-2026-0001", Supplier: "PT Pemasok", "Surat Jalan": "SJ-001 (16 Okt 2026)", Item: "RM01 Box Parfum 50 ml", Lot: "LOT-0012",
      "Batch supplier": "B-77", "Jumlah ditahan": "1.000 Pcs", "Unit diperiksa (n)": "80", "Ac / Re": "7 / 8", "Jumlah cacat": "9 dari 80 unit", "Alasan menahan": null,
    });
    expect(document.rows).toEqual([
      { no: 1, reason: "Tutup bocor", defect_qty: "6", photos: 1 },
      { no: 2, reason: "Cetakan miring", defect_qty: "3", photos: 1 },
    ]);
    expect(document.signatures.map(({ role }) => role)).toEqual(["QC", "Kepala QC", "Purchasing"]);
  });

  test("AC65 a corrected HOLD keeps 1.000 after a new count of 990 and has the watermark", () => {
    const data = printOf({ accepted_qty: 990, hold_qty: 990, decisions: [{ ...wireHold(), reversed: true }] });
    expect(values(data)["Jumlah ditahan"]).toBe("1.000 Pcs");
    expect(renderBaHoldPrint(data)).toContain("DIBATALKAN");
  });

  test("AC66 the held rest shows 400, the sample of the first decision, and the typed reason", () => {
    const first = wireDecision("qcd-1", { good_qty: 600, reject_qty: 3, sample_defect_qty: 3, recommendation: "ACCEPT", sampling_plan: planFields, defects: [wireDefect(1, 3, "Tutup bocor")] });
    const hold = { ...wireHold(), sample_defect_qty: null, sample_decision_slug: "qcd-1", defects: [], held_qty: 400, deviation_reason: "Cetakan pudar" };
    const data = printOf({ good_qty: 600, hold_qty: 400, decisions: [first, hold] });
    expect(values(data)).toMatchObject({ "Jumlah ditahan": "400 Pcs", "Jumlah cacat": "3 dari 80 unit", "Alasan menahan": "Cetakan pudar" });
    expect(buildBaHoldDocument(data).rows).toHaveLength(1);
  });

  test("the held rest with sorted lines of its own still shows the 3 rejects of the first sample", () => {
    const first = wireDecision("qcd-1", { good_qty: 600, reject_qty: 3, sample_defect_qty: 3, recommendation: "ACCEPT", sampling_plan: planFields, defects: [wireDefect(1, 3, "Tutup bocor")] });
    const sorted = { ...wireDefect(1, 2, "Penyok"), source: "SORTING" };
    const hold = { ...wireHold(), sample_defect_qty: null, sample_decision_slug: "qcd-1", defects: [sorted], held_qty: 397 };
    const document = buildBaHoldDocument(printOf({ good_qty: 600, hold_qty: 397, decisions: [first, hold] }));
    expect(document.rows).toMatchObject([{ reason: "Tutup bocor", defect_qty: "3" }]);
  });

  test("a KG lot without a plan has units on its numbers, and no n unit or Ac / Re", () => {
    const hold = { ...wireHold(), sampling_plan: undefined, recommendation: null, sample_defect_qty: 5.5, held_qty: 100, defects: [wireDefect(1, 5.5, "Bau")] };
    const data = printOf({ sampling_plan: undefined, decisions: [hold] }, { uom: "KG" });
    expect(values(data)).toMatchObject({ "Jumlah ditahan": "100 KG", "Unit diperiksa (n)": null, "Ac / Re": null, "Jumlah cacat": "5,5 KG" });
    expect(buildBaHoldDocument(data).rows[0]).toMatchObject({ defect_qty: "5,5 KG" });
  });

  test("a HOLD without a baris cacat says so", () => {
    const data = printOf({ decisions: [{ ...wireHold(), defects: [], sample_defect_qty: 0 }] });
    expect(buildBaHoldDocument(data).rows).toEqual([{ reason: "Tidak ada cacat" }]);
  });

  test("FS03 escapes typed text", () => {
    const html = renderBaHoldPrint(printOf({ decisions: [{ ...wireHold(), deviation_reason: "<script>alert(1)</script>", defects: [wireDefect(1, 9, "<img src=x>")] }] }));
    expect(html).not.toContain("<script>alert(1)");
    expect(html).not.toContain("<img src=x>");
    expect(html).toContain("&lt;img src=x&gt;");
  });
});

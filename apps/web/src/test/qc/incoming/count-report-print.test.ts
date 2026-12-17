import { describe, expect, test } from "vitest";
import { buildCountDocument, renderCountPrint } from "@/features/qc/incoming/prints/count-report-print";
import { incomingWith, wireCount, wireLot } from "./decision.fixtures";

function printOf(fields: Record<string, unknown> = {}) {
  const incoming = incomingWith([wireLot("lot-0012", { accepted_qty: 998, counts: [wireCount("c-1", fields)] })]);
  const item = incoming.items![0]!;
  const lot = item.lots[0]!;
  return { incoming, item, lot, count: lot.counts[0]! };
}
const values = (data: ReturnType<typeof printOf>) => Object.fromEntries(buildCountDocument(data).fields.map(({ label, value }) => [label, value]));

describe("the documents of Cek Kuantitas (final-decision BR6, BR7)", () => {
  test("the Laporan Kuantitas names the missing goods of the box", () => {
    const data = printOf();
    const document = buildCountDocument(data);
    expect(document).toMatchObject({ title: "Laporan Kuantitas", documentNumber: "LOT-0012", status: "RELEASE", watermark: null });
    expect(values(data)).toMatchObject({ "Jumlah diterima": "1.000 Pcs", "Box fisik": "40 box fisik (40 @ 25)", "Box dibuka": "8 dari minimal 8", Good: "998 Pcs", "Reject (barang kurang)": "2 Pcs" });
    expect(values(data)).not.toHaveProperty("Barang lebih");
    expect(document.rows).toEqual([{ no: 1, kind: "Box isi", boxes: "1", content: "25 Pcs", good: "23 Pcs", reject: "2 Pcs", more: null }]);
    expect(document.signatures.map(({ role }) => role)).toEqual(["QC", "Kepala QC"]);
  });

  test("a surplus is Barang lebih, not a reject", () => {
    const data = printOf({ actual_qty: 1005, over_receipt_reason: "Bonus pemasok" });
    expect(values(data)).toMatchObject({ Good: "1.005 Pcs", "Reject (barang kurang)": "0 Pcs", "Barang lebih": "5 Pcs", "Alasan jumlah melebihi sisa PO": "Bonus pemasok" });
  });

  test("a Hold prints the Berita Acara with its number and the signature of Purchasing; a corrected one has the watermark", () => {
    const document = buildCountDocument(printOf({ outcome: "HOLD", ba_number: "BAK-202612-00001" }));
    expect(document).toMatchObject({ title: "Berita Acara Kuantitas", documentNumber: "BAK-202612-00001", status: "HOLD" });
    expect(document.signatures.map(({ role }) => role)).toEqual(["QC", "Kepala QC", "Purchasing"]);
    expect(renderCountPrint(printOf({ outcome: "HOLD", ba_number: "BAK-202612-00001", reversed: true }))).toContain("DIBATALKAN");
  });

  test("a count from before the count by boxes prints without boxes", () => {
    const data = printOf({ box_lines: [], opened_box_count: null, minimum_opened_box_count: null });
    expect(values(data)).toMatchObject({ "Box fisik": null, "Box dibuka": null });
    expect(buildCountDocument(data).rows).toEqual([{ kind: "Tidak ada" }]);
  });

  test("FS03 escapes typed text", () => {
    expect(renderCountPrint(printOf({ note: "<img src=x>" }))).not.toContain("<img src=x>");
  });
});

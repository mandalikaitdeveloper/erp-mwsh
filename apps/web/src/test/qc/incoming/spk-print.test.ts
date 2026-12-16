import { describe, expect, test } from "vitest";
import { buildSpkDocument, renderSpkPrint } from "@/features/qc/incoming/prints/spk-print";
import { incomingWith, livePlan, noPlan, wireLot } from "./decision.fixtures";

function sourceOf(lots: Record<string, unknown>[], fields = {}, index = 0) {
  const incoming = incomingWith(lots, fields);
  const item = incoming.items![0]!;
  return { incoming, item, lot: item.lots[index]! };
}
const values = (source: ReturnType<typeof sourceOf>) => Object.fromEntries(buildSpkDocument(source).fields.map(({ label, value }) => [label, value]));
const waiting = { counted_at: null, hold_qty: 0, sampling_plan: { ...livePlan, is_provisional: true } };

describe("SPK print (BR7, BR8)", () => {
  test("AC7 shows its own lot with 1.000, n unit 80, and Ac 7 / Re 8, and two empty tables", () => {
    const source = sourceOf([wireLot("lot-0012", waiting), wireLot("lot-0099", waiting)]);
    const document = buildSpkDocument(source);
    expect(values(source)).toEqual({
      "Nomor PO": "PO-2026-0001", Supplier: "PT Pemasok", "Surat Jalan": "SJ-001 (16 Okt 2026)", Item: "RM01 Box Parfum 50 ml", Lot: "LOT-0012", "Batch supplier": null,
      "Jumlah diterima": "1.000 Pcs", "Unit diperiksa (n)": "80", "Ac / Re": "7 / 8",
    });
    expect(document.status).toBe("Belum dihitung");
    expect(document.columns.map(({ label }) => label)).toEqual(["No", "Box", "Isi sebenarnya (Pcs)"]);
    expect(document.sections?.[0]?.columns.map(({ label }) => label)).toEqual(["No", "Jumlah", "Alasan"]);
    for (const row of [...document.rows, ...document.sections![0]!.rows]) expect(Object.entries(row).filter(([key]) => key !== "no").every(([, value]) => String(value).trim() === "")).toBe(true);
    expect(document.signatures.map(({ role }) => role)).toEqual(["Petugas QC", "Kepala QC"]);
    expect(renderSpkPrint(source)).not.toContain("LOT-0099");
  });

  test("AC8 after a count of 990 it shows 990", () => {
    const shown = values(sourceOf([wireLot("lot-0012", { accepted_qty: 990, hold_qty: 990 })]));
    expect(shown).toMatchObject({ "Hasil hitung": "990 Pcs" });
    expect(shown).not.toHaveProperty("Jumlah diterima");
  });

  test("a KG lot asks for the weight and has no sample", () => {
    const source = sourceOf([wireLot("lot-0012", { sampling_plan: noPlan })], { uom: "KG" });
    expect(buildSpkDocument(source).columns.at(-1)?.label).toBe("Berat (KG)");
    expect(values(source)).toMatchObject({ "Unit diperiksa (n)": null, "Ac / Re": null });
  });

  test("AB9 a script in a name prints as text", () => {
    const html = renderSpkPrint(sourceOf([wireLot("lot-0012", { supplier_batch: "<script>alert(1)</script>" })], { supplier: { slug: "s", code: "S", name: "<img src=x>" } }));
    expect(html).not.toContain("<script>alert(1)");
    expect(html).not.toContain("<img src=x>");
    expect(html).toContain("&lt;img src=x&gt;");
  });
});

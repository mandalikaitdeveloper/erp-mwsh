/** @vitest-environment jsdom */
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { InternalBatchText } from "@/features/qc/incoming/components/internal-batch-number";
import { buildArrivalDocument, renderArrivalPrint } from "@/features/qc/incoming/prints/arrival-print";
import { lotSourceFields } from "@/features/qc/incoming/prints/lot-document";
import { buildQualityReportDocument, renderQualityReportPrint } from "@/features/qc/incoming/prints/quality-report-print";
import { buildPenyerahanDocument, renderPenyerahanPrint } from "@/features/qc/penyerahan/penyerahan-print";
import { incomingWith, wireLot } from "./decision.fixtures";
import { documentOf, wireLine } from "../penyerahan/penyerahan.fixtures";

// CODE review branch r1 F3 and r2 F3 (BR60, I17): inner whitespace of a batch is significant. Two batches that differ only by
// a run of spaces, a tab, or a line break stay apart on screen and on every print that shows a batch. The print keeps the text
// as it is in a pre-wrap cell or metadata value, so it stays escaped and can still wrap.
const ONE = "IMP 01";
const TWO = "IMP  01";
const TAB = "B\t 1";
const BREAK = "B\n 1";

afterEach(cleanup);

const sourceOf = (batch: string, internal: boolean) => {
  const incoming = incomingWith([wireLot("lot-0012", { supplier_batch: batch, supplier_batch_internal: internal })]);
  const item = incoming.items![0]!;
  return { incoming, item, lot: item.lots[0]! };
};
const batchField = (batch: string, internal: boolean) => lotSourceFields(sourceOf(batch, internal)).find(({ label }) => label === "Batch supplier");
const noteColumn = (columns: readonly { key: string; keepSpaces?: boolean }[]) => columns.find(({ key }) => key === "note");

describe("CR branch r1 F3 and r2 F3: a batch keeps its inner whitespace", () => {
  it("the internal number on screen keeps a run of spaces and still wraps", () => {
    const { container } = render(<><InternalBatchText number={ONE} /><InternalBatchText number={TWO} /></>);
    const shown = [...container.querySelectorAll("strong")];
    expect(shown.map((element) => element.textContent)).toEqual([ONE, TWO]);
    for (const element of shown) expect(element.className).toMatch(/whitespace-pre-wrap/);
    for (const element of shown) expect(element.className).toMatch(/break-all/);
  });

  it("the Batch supplier field of a lot print keeps the batch as it is, with the mark of an internal number, in a pre-wrap value", () => {
    expect(batchField(TWO, false)).toEqual({ label: "Batch supplier", value: TWO, keepSpaces: true });
    expect(batchField(TAB, true)?.value).toBe(`${TAB} (Tanpa batch supplier)`);
    const html = (batch: string) => renderQualityReportPrint(sourceOf(batch, false));
    for (const batch of [TWO, TAB, BREAK]) expect(html(batch)).toContain(`<span class="meta-value keep-spaces">${batch}</span>`);
    expect(buildQualityReportDocument(sourceOf(TAB, false)).fields.filter(({ keepSpaces }) => keepSpaces).map(({ label }) => label)).toEqual(["Batch supplier"]);
  });

  it("the arrival print keeps batches that differ only by whitespace apart in a pre-wrap note, escaped", () => {
    const incoming = incomingWith([
      wireLot("lot-0012", { supplier_batch: ONE }), wireLot("lot-0013", { supplier_batch: TWO }),
      wireLot("lot-0014", { supplier_batch: TAB }), wireLot("lot-0015", { supplier_batch: "B\t1" }), wireLot("lot-0016", { supplier_batch: `<b>x</b>${BREAK}` }),
    ]);
    const document = buildArrivalDocument(incoming);
    expect(document.rows[0]).toMatchObject({ note: `Batch ${ONE}, ${TWO}, ${TAB}, B\t1, <b>x</b>${BREAK}` });
    expect(noteColumn(document.columns)?.keepSpaces).toBe(true);
    const html = renderArrivalPrint(incoming);
    expect(html).toContain(`<td class="keep-spaces">Batch ${ONE}, ${TWO}, ${TAB}, B\t1, &lt;b&gt;x&lt;/b&gt;${BREAK}</td>`);
    expect(html).not.toContain("<b>x</b>");
  });

  it("the Penyerahan print keeps a tab and a line break of an internal number in a pre-wrap note", () => {
    const line = (batch: string) => wireLine({ lot: { slug: "lot-0012", lot_code: "LOT-0012", supplier_batch: batch, supplier_batch_internal: true } });
    const notes = [TAB, BREAK].map((batch) => buildPenyerahanDocument(documentOf({ items: [line(batch)] })).rows[0]?.note);
    expect(notes).toEqual([
      `Lot LOT-0012 · Batch ${TAB} (Tanpa batch supplier) · PO PO-0012`,
      `Lot LOT-0012 · Batch ${BREAK} (Tanpa batch supplier) · PO PO-0012`,
    ]);
    expect(noteColumn(buildPenyerahanDocument(documentOf({ items: [line(TAB)] })).columns)?.keepSpaces).toBe(true);
    expect(renderPenyerahanPrint(documentOf({ items: [line(BREAK)] }))).toContain(`<td class="keep-spaces">Lot LOT-0012 · Batch ${BREAK} (Tanpa batch supplier) · PO PO-0012</td>`);
  });
});

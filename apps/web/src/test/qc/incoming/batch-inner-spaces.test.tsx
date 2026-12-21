/** @vitest-environment jsdom */
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { InternalBatchText } from "@/features/qc/incoming/components/internal-batch-number";
import { buildArrivalDocument, renderArrivalPrint } from "@/features/qc/incoming/prints/arrival-print";
import { lotSourceFields } from "@/features/qc/incoming/prints/lot-document";
import { buildPenyerahanDocument, renderPenyerahanPrint } from "@/features/qc/penyerahan/penyerahan-print";
import { incomingWith, wireLot } from "./decision.fixtures";
import { documentOf, wireLine } from "../penyerahan/penyerahan.fixtures";

// CODE review branch r1 F3 (BR60, I17): inner spaces of a batch are significant. Two numbers that differ only by a run of
// spaces stay apart on screen and on every print that shows a batch; the print text stays escaped and can still wrap.
const ONE = "IMP 01";
const TWO = "IMP  01";
const NBSP = "\u00a0";

afterEach(cleanup);

const sourceOf = (batch: string, internal: boolean) => {
  const incoming = incomingWith([wireLot("lot-0012", { supplier_batch: batch, supplier_batch_internal: internal })]);
  const item = incoming.items![0]!;
  return { incoming, item, lot: item.lots[0]! };
};
const batchField = (batch: string, internal: boolean) => lotSourceFields(sourceOf(batch, internal)).find(({ label }) => label === "Batch supplier")?.value;

describe("CR branch r1 F3: a batch keeps its inner spaces", () => {
  it("the internal number on screen keeps a run of spaces and still wraps", () => {
    const { container } = render(<><InternalBatchText number={ONE} /><InternalBatchText number={TWO} /></>);
    const shown = [...container.querySelectorAll("strong")];
    expect(shown.map((element) => element.textContent)).toEqual([ONE, TWO]);
    for (const element of shown) expect(element.className).toMatch(/whitespace-pre-wrap/);
    for (const element of shown) expect(element.className).toMatch(/break-all/);
  });

  it("the Batch supplier field of a lot print keeps the run as a no-break space, with the mark of an internal number", () => {
    expect(batchField(ONE, false)).toBe(ONE);
    expect(batchField(TWO, false)).toBe(`IMP${NBSP} 01`);
    expect(batchField(TWO, true)).toBe(`IMP${NBSP} 01 (Tanpa batch supplier)`);
  });

  it("the arrival print keeps two batches that differ only by spaces apart, escaped", () => {
    const incoming = incomingWith([wireLot("lot-0012", { supplier_batch: ONE }), wireLot("lot-0013", { supplier_batch: TWO }), wireLot("lot-0014", { supplier_batch: "<b>x</b>  y" })]);
    expect(buildArrivalDocument(incoming).rows[0]).toMatchObject({ note: `Batch ${ONE}, IMP${NBSP} 01, <b>x</b>${NBSP} y` });
    const html = renderArrivalPrint(incoming);
    expect(html).toContain(`IMP${NBSP} 01`);
    expect(html).toContain(`&lt;b&gt;x&lt;/b&gt;${NBSP} y`);
    expect(html).not.toContain("<b>x</b>");
  });

  it("the Penyerahan print keeps the run of an internal number", () => {
    const line = (batch: string) => wireLine({ lot: { slug: "lot-0012", lot_code: "LOT-0012", supplier_batch: batch, supplier_batch_internal: true } });
    const notes = [ONE, TWO].map((batch) => buildPenyerahanDocument(documentOf({ items: [line(batch)] })).rows[0]?.note);
    expect(notes).toEqual([
      `Lot LOT-0012 · Batch ${ONE} (Tanpa batch supplier) · PO PO-0012`,
      `Lot LOT-0012 · Batch IMP${NBSP} 01 (Tanpa batch supplier) · PO PO-0012`,
    ]);
    expect(renderPenyerahanPrint(documentOf({ items: [line(TWO)] }))).toContain(`IMP${NBSP} 01`);
  });
});

import { expect, test } from "vitest";
import { lotLabel, renderLotLabelPrint } from "@/features/qc/incoming/prints/lot-label-print";
import { incomingWith, wireDecision, wireLot } from "./decision.fixtures";

const label = { status: "RELEASE" as const, date: "16/12/2026", item_name: "Box Parfum 50 ml", lot_code: "LOT-0012" };

test("BR10 the label has the date of the last active decision with GOOD", () => {
  const decisions = [
    wireDecision("a", { good_qty: 900, occurred_on: "2026-12-14" }), wireDecision("b", { good_qty: 50, occurred_on: "2026-12-16" }),
    wireDecision("c", { reject_qty: 50, occurred_on: "2026-12-17" }), wireDecision("d", { good_qty: 10, occurred_on: "2026-12-18", reversed: true }),
  ];
  const item = incomingWith([wireLot("lot-0012", { decisions })]).items![0]!;
  expect(lotLabel({ item, lot: item.lots[0]! })).toEqual(label);
});

test("AC10 39 labels are 39 pages of 2,5 × 2,5 cm with the four texts in order", () => {
  const html = renderLotLabelPrint(label, 39);
  expect(html.match(/<section class="label">/g)).toHaveLength(39);
  expect(html).toContain("@page { size: 25mm 25mm;");
  expect(html).toContain("<b>RELEASE</b><span>16/12/2026</span><p>Box Parfum 50 ml</p><span class=\"lot\">LOT-0012</span>");
});

test("AB9 an item name with HTML prints as text", () => {
  const html = renderLotLabelPrint({ ...label, item_name: "<script>alert(1)</script>" }, 1);
  expect(html).not.toContain("<script>alert(1)");
  expect(html).toContain("&lt;script&gt;alert(1)");
});

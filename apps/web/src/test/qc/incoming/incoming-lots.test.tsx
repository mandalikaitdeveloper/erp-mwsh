/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { IncomingLots } from "@/features/qc/incoming/components/incoming-lots";

type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];

// reason: a fixture of the fields this section reads; lots stay empty because the PO coverage does not depend on them.
const item = (overrides: Record<string, unknown> = {}) => ({
    slug: "qi-1",
    po_item_slug: "po-item-1",
    rm: { slug: "rm-a", code: "RM-A", name: "Bahan A", uom: "KG" },
    sj_qty: 100,
    allocated_qty: 100,
    received_qty: 100,
    accepted_qty: 100,
    difference_qty: 0,
    lots: [],
    ...overrides,
}) as unknown as Item;

const render1 = (value: Item) => render(<IncomingLots items={[value]} correctable={() => false} onCorrect={() => undefined} />);

describe("IncomingLots PO coverage (AC20, BR15)", () => {
    it("shows Dikirim, Dalam QC, Diterima and Open of the PO item", () => {
        render1(item({ po_coverage: { shipped_qty: 300, in_qc_qty: 40, received_qty: 250, open_qty: 150 } }));
        const coverage = within(screen.getByRole("group", { name: "Kuantitas PO Bahan A" }));
        expect(coverage.getByText("Dikirim").nextElementSibling?.textContent).toBe("300 KG");
        expect(coverage.getByText("Dalam QC").nextElementSibling?.textContent).toBe("40 KG");
        expect(coverage.getByText("Diterima").nextElementSibling?.textContent).toBe("250 KG");
        expect(coverage.getByText("Open").nextElementSibling?.textContent).toBe("150 KG");
    });

    it("shows nothing when the response has no po_coverage", () => {
        render1(item());
        expect(screen.queryByRole("group", { name: /Kuantitas PO/ })).toBeNull();
    });
});

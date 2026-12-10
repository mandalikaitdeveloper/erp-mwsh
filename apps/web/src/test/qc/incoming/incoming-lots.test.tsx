/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { IncomingLotHistory, IncomingLots } from "@/features/qc/incoming/components/incoming-lots";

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

const history = (value: Item) => render(<IncomingLotHistory items={[value]} correctable={() => false} correctionPermissions={() => []} onCorrect={() => undefined} />);

describe("IncomingLots count history", () => {
    it("labels a no-difference count as sesuai diterima", () => {
        const lot = {
            slug: "lot-1", lot_code: "LOT-1", version: 2, supplier_batch: null, receipt_item_slug: "receipt-1",
            received_qty: 30, accepted_qty: 30, counted_at: new Date("2026-11-23T03:00:00.000Z"),
            good_qty: 0, hold_qty: 0, reject_qty: 0, allocated_good_qty: 0, free_good_qty: 0,
            permanent_issue_qty: 0, outstanding_loan_qty: 0, handed_over_qty: 0,
            counts: [{
                slug: "count-1", matches_sj: false, expected_qty: 30, previous_qty: 30, actual_qty: 30,
                delta_qty: 0, reason: null, occurred_on: "2026-11-23", created_by: "qc@example.com",
                created_at: new Date("2026-11-23T03:00:00.000Z"), reversed: false,
            }],
            decisions: [], corrections: [],
        };

        history(item({ lots: [lot] }));

        const countHistory = screen.getAllByRole("listitem").find((row) => row.textContent?.includes("aktual 30 KG"));
        if (!countHistory) throw new Error("count history row not found");
        expect(countHistory.textContent).toContain("aktual 30 KG · delta 0 KG");
        expect(countHistory.textContent).toContain("sesuai diterima");
        expect(countHistory.textContent).not.toContain("selisih");
    });

    it("labels every correction kind in Indonesian", () => {
        const corrections = (["RECEIVE", "COUNT", "DECISION"] as const).map((kind) => ({
            slug: `correction-${kind}`,
            kind,
            source_event_slug: `source-${kind}`,
            reason: "Perbaikan data",
            occurred_on: "2026-11-23",
            created_by: "qc@example.com",
            created_at: new Date("2026-11-23T03:00:00.000Z"),
        }));
        const correctedLot = {
            slug: "lot-corrected", lot_code: "LOT-CORRECTED", version: 2, supplier_batch: null, receipt_item_slug: "receipt-1",
            received_qty: 30, accepted_qty: 30, counted_at: null,
            good_qty: 0, hold_qty: 0, reject_qty: 0, allocated_good_qty: 0, free_good_qty: 0,
            permanent_issue_qty: 0, outstanding_loan_qty: 0, handed_over_qty: 0,
            counts: [], decisions: [], corrections,
        };

        history(item({ lots: [correctedLot] }));

        const events = screen.getAllByRole("listitem").map((entry) => entry.textContent).join(" ");
        expect(events).toContain("Koreksi penerimaan");
        expect(events).toContain("Koreksi hitung");
        expect(events).toContain("Koreksi keputusan");
        expect(events).not.toContain("Koreksi RECEIVE");
        expect(events).not.toContain("Koreksi COUNT");
        expect(events).not.toContain("Koreksi DECISION");
    });
});

const showBalances = (value: Item) => {
    render(<IncomingLots items={[value]} />);
    fireEvent.click(screen.getByRole("button", { name: /Saldo dan transaksi/ }));
};

it("T23.4 shows a dash in the plan column for a lot counted as zero without a plan", () => {
    render(<IncomingLots items={[item({ lots: [{
        slug: "lot-zero", lot_code: "LOT-ZERO", counted_at: new Date(), received_qty: 1, accepted_qty: 0,
        hold_qty: 0, counts: [], corrections: [], decisions: [],
    }] })]} />);
    const table = within(screen.getByRole("table"));
    const headers = table.getAllByRole("columnheader").map(head => head.textContent);
    expect(headers.slice(3)).toEqual(["Selisih", "Rencana Sampling", "Pekerjaan lot"]);
    const cell = within(table.getByRole("row", { name: /LOT-ZERO/ })).getAllByRole("cell")[4]!;
    expect(within(cell).getByText("—")).toBeDefined();
    expect(within(cell).queryByRole("button")).toBeNull();
});

describe("IncomingLots PO coverage (AC20, BR15)", () => {
    it("shows Dikirim, Dalam QC, Diterima and Open of the PO item", () => {
        showBalances(item({ po_coverage: { shipped_qty: 300, in_qc_qty: 40, received_qty: 250, open_qty: 150 } }));
        const coverage = within(screen.getByRole("group", { name: "Kuantitas PO Bahan A" }));
        expect(coverage.getByText("Dikirim").nextElementSibling?.textContent).toBe("300 KG");
        expect(coverage.getByText("Dalam QC").nextElementSibling?.textContent).toBe("40 KG");
        expect(coverage.getByText("Diterima").nextElementSibling?.textContent).toBe("250 KG");
        expect(coverage.getByText("Open").nextElementSibling?.textContent).toBe("150 KG");
    });

    it("shows nothing when the response has no po_coverage", () => {
        showBalances(item());
        expect(screen.queryByRole("group", { name: /Kuantitas PO/ })).toBeNull();
    });
});

describe("IncomingLots destination per lot (AC32)", () => {
    const destinationLot = (destination: { slug: string; name: string; kind: "RM" | "FG" } | null) => ({
        slug: "lot-d", lot_code: "LOT-D", version: 1, supplier_batch: null, receipt_item_slug: "receipt-d",
        received_qty: 30, accepted_qty: 30, counted_at: null,
        good_qty: 0, hold_qty: 0, reject_qty: 0, allocated_good_qty: 0, free_good_qty: 0,
        permanent_issue_qty: 0, outstanding_loan_qty: 0, handed_over_qty: 0,
        counts: [], decisions: [], corrections: [], sampling_plan: null,
        destination_warehouse: destination,
    });

    it("AC32: a lot shows its destination warehouse name and the kind badge RM or FG", () => {
        render(<IncomingLots items={[item({ lots: [destinationLot({ slug: "gudang-fg-a", name: "Gudang FG A", kind: "FG" })] })]} />);

        const row = screen.getByText("Gudang FG A").closest("td");
        if (!row) throw new Error("destination cell not rendered");
        expect(within(row).getByText("FG")).toBeTruthy();
    });

    it("AC32: a lot without a destination shows no destination text", () => {
        render(<IncomingLots items={[item({ lots: [destinationLot(null)] })]} />);

        expect(screen.queryByText(/Tujuan /)).toBeNull();
    });
});

describe("QA-B: DIRECT wording of the lot hold", () => {
    const heldLot = {
        slug: "lot-held", lot_code: "LOT-HELD", counted_at: new Date(), received_qty: 10, accepted_qty: 10,
        hold_qty: 10, good_qty: 0, reject_qty: 0, counts: [], corrections: [], decisions: [],
    };

    it("QA-B: a DIRECT lot shows its hold as Menunggu keputusan QC and never as HOLD", () => {
        render(<IncomingLots items={[item({ lots: [heldLot] })]} direct />);
        expect(screen.getByText(/Menunggu keputusan QC/)).toBeTruthy();
        expect(screen.queryByText(/HOLD/)).toBeNull();
    });

    it("QA-B: a COUNT lot keeps the HOLD wording", () => {
        render(<IncomingLots items={[item({ lots: [heldLot] })]} />);
        expect(screen.getByText(/HOLD/)).toBeTruthy();
        expect(screen.queryByText(/Menunggu keputusan QC/)).toBeNull();
    });

    it("QA-B: the balances of a DIRECT lot label its hold as Menunggu keputusan QC", () => {
        render(<IncomingLots items={[item({ lots: [heldLot] })]} direct />);
        fireEvent.click(screen.getByRole("button", { name: /Saldo dan transaksi/ }));
        expect(screen.getByText("Menunggu keputusan QC", { selector: "dt" })).toBeTruthy();
        expect(screen.queryByText("HOLD", { selector: "dt" })).toBeNull();
    });
});

/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { Provider } from "jotai";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { WithBaUpload } from "./ba-upload.render";
import { IncomingLotHistory, IncomingLots } from "@/features/qc/incoming/components/incoming-lots";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { wireIncoming, wireItemFields } from "../qc.fixtures";
import { setupQueryClient } from "../qc.render";
import { incomingWith, wireCount, wireHold, wireLot } from "./decision.fixtures";

type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];

// reason: a fixture of the fields this section reads; lots stay empty because the PO coverage does not depend on them.
const item = (overrides: Record<string, unknown> = {}) => ({
    slug: "qi-1",
    po_item_slug: "po-item-1",
    ...wireItemFields({ sku: "RM-A", name: "Bahan A", unit: "KG" }),
    item_unit_qty: 100,
    delivery_note_qty: 100,
    allocated_qty: 100,
    received_qty: 100,
    accepted_qty: 100,
    difference_qty: 0,
    lots: [],
    ...overrides,
}) as unknown as Item;

// reason: the same partial items, inside the Incoming that the documents and the history need.
const withItems = (...items: Item[]) => ({ ...wireIncoming, items }) as unknown as ResponseQCIncomingDTO;
const show = (incoming: ResponseQCIncomingDTO, { grants = [], locked }: { grants?: string[]; locked?: boolean } = {}) =>
    render(<Provider store={signInWith(grants)}><WithBaUpload><IncomingLots incoming={incoming} locked={locked} /></WithBaUpload></Provider>, { wrapper: setupQueryClient().wrapper });
const history = (value: Item) => render(<IncomingLotHistory incoming={withItems(value)} correctable={() => false} correctionPermissions={() => []} onCorrect={() => undefined} />);

describe("IncomingLots correction history", () => {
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
            permanent_issue_qty: 0, outstanding_loan_qty: 0,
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

describe("IncomingLots boxes (final-decision BR1)", () => {
    const boxes = [{ box_content_qty: 300, box_count: 100 }];
    it("AC36 shows the boxes of the Packing List and the number to open before the count", () => {
        show(incomingWith([wireLot("lot-0012", { counted_at: null, received_qty: 30_000, packing_lines: boxes })]));
        const row = screen.getByRole("row", { name: /^LOT-0012/ }).textContent;
        expect(row).toContain("100 box @ 300");
        expect(row).toContain("11 dari 100 box");
        expect(row).toContain("√100 + 1");
    });

    it("AC36 shows the number of the count after it, and no number without boxes", () => {
        show(incomingWith([wireLot("lot-0012", { packing_lines: boxes, total_box_count: 99, counts: [wireCount("c-1", { opened_box_count: 12 })] }), wireLot("lot-0013", { counted_at: null })]));
        expect(screen.getByRole("row", { name: /^LOT-0012/ }).textContent).toContain("12 dari 99 box");
        expect(screen.getByRole("row", { name: /^LOT-0013/ }).textContent).not.toContain(" box");
    });
});

describe("IncomingLots lot table", () => {
    const lot = (overrides: Record<string, unknown>) => ({
        slug: "lot-1", lot_code: "LOT-1", counted_at: new Date(), received_qty: 9000, accepted_qty: 8999,
        hold_qty: 8999, counts: [], corrections: [], decisions: [], ...overrides,
    });
    const count = (actual_qty: number, reversed = false) => ({ slug: `count-${actual_qty}`, expected_qty: 777, actual_qty, reversed });
    const cells = (value: Record<string, unknown>) => {
        show(withItems(item({ delivery_note_qty: 777, ...wireItemFields({ sku: "RM-A", name: "Bahan A", unit: "PCS" }), lots: [lot(value)] })));
        const table = within(screen.getByRole("table"));
        const row = within(table.getByRole("row", { name: /^LOT-1/ })).getAllByRole("cell").slice(1, 4);
        return row.map((cell) => [...cell.childNodes].slice(1).map((node) => node.textContent).join(""));
    };

    it("names the received quantity, the counted quantity, and the difference", () => {
        show(withItems(item({ lots: [lot({})] })));
        expect(screen.getAllByRole("columnheader").map((head) => head.textContent)).toEqual(
            ["Lot / batch", "Jumlah diterima", "Hasil hitung", "Selisih", "Box dibuka", "Rencana Sampling"]);
    });

    it("compares the last active count with the received quantity, never with the SJ", () => {
        expect(cells({ counts: [count(8000, true), count(8999)] })).toEqual(["9.000 PCS", "8.999 PCS", "−1 PCS"]);
    });

    it("shows a surplus with its sign", () => {
        expect(cells({ accepted_qty: 9060, counts: [count(9060)] })).toEqual(["9.000 PCS", "9.060 PCS", "+60 PCS"]);
    });

    it("shows a dash for a lot without a count", () => {
        expect(cells({ counted_at: null, accepted_qty: 9000, hold_qty: 0, counts: [count(8999, true)] })).toEqual(["9.000 PCS", "—", "—"]);
    });
});

const showBalances = (value: Item) => {
    show(withItems(value));
    fireEvent.click(screen.getByRole("button", { name: /Saldo dan transaksi/ }));
};

it("T23.4 shows a dash in the plan column for a lot counted as zero without a plan", () => {
    show(withItems(item({ lots: [{
        slug: "lot-zero", lot_code: "LOT-ZERO", counted_at: new Date(), received_qty: 1, accepted_qty: 0,
        hold_qty: 0, counts: [], corrections: [], decisions: [],
    }] })));
    const table = within(screen.getByRole("table"));
    const headers = table.getAllByRole("columnheader").map(head => head.textContent);
    expect(headers.slice(3)).toEqual(["Selisih", "Box dibuka", "Rencana Sampling"]);
    const cell = within(table.getByRole("row", { name: /^LOT-ZERO/ })).getAllByRole("cell")[5]!;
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
        permanent_issue_qty: 0, outstanding_loan_qty: 0,
        counts: [], decisions: [], corrections: [], sampling_plan: null,
        destination_warehouse: destination,
    });

    it("AC32: a lot shows its destination warehouse name and the kind badge RM or FG", () => {
        show(withItems(item({ lots: [destinationLot({ slug: "gudang-fg-a", name: "Gudang FG A", kind: "FG" })] })));

        const row = screen.getByText("Gudang FG A").closest("td");
        if (!row) throw new Error("destination cell not rendered");
        expect(within(row).getByText("FG")).toBeTruthy();
    });

    it("AC32: a lot without a destination shows no destination text", () => {
        show(withItems(item({ lots: [destinationLot(null)] })));

        expect(screen.queryByText(/Tujuan /)).toBeNull();
    });
});

const balances = () => {
    fireEvent.click(screen.getByRole("button", { name: /Saldo dan transaksi/ }));
    return Object.fromEntries(screen.getAllByRole("term").map((term) => [term.textContent, term.nextElementSibling?.textContent]));
};
const DESTINATION = { slug: "gudang-rm", name: "Kandangan", kind: "RM" };
const lotCell = () => within(screen.getByRole("row", { name: /^LOT-0012/ })).getAllByRole("cell")[0]!.textContent;

describe("Gudang QC on a lot (lot-release)", () => {
    const inQc = { stock_place: "QC_WAREHOUSE", destination_warehouse: DESTINATION };

    it("AC1 AC23 a received or moved lot is in Gudang QC, with its destination", () => {
        show(incomingWith([wireLot("lot-0012", { ...inQc, counted_at: null })]));
        expect(lotCell()).toContain(`Stok di ${wireIncoming.qc_warehouse.name}`);
        expect(lotCell()).toContain("Tujuan Kandangan");
        expect(balances()).toMatchObject({ "Belum diputuskan": "1.000 Pcs", GOOD: "0 Pcs" });
    });

    it("AC2 AC60 a count of 990 leaves 990 undecided, and the page does not say HOLD", () => {
        show(incomingWith([wireLot("lot-0012", { ...inQc, accepted_qty: 990, hold_qty: 990 })]));
        expect(screen.getByText("Belum diputuskan 990 Pcs")).toBeTruthy();
        expect(balances()).toMatchObject({ "Belum diputuskan": "990 Pcs" });
        expect(document.body.textContent).not.toContain("HOLD");
    });

    it("AC3 AC11 a decided lot shows Gudang Issue QC, Dapat diserahkan 982, and Sudah diserahkan", () => {
        show(incomingWith([wireLot("lot-0012", { ...inQc, quality_status: "RELEASE", hold_qty: 0, good_qty: 982, free_good_qty: 982, reject_qty: 3, permanent_issue_qty: 15, available_qty: 982, handed_over_qty: 0 })]));
        expect(balances()).toMatchObject({ GOOD: "982 Pcs", "ISSUE di Gudang Issue QC": "3 Pcs", "Dapat diserahkan": "982 Pcs", "Sudah diserahkan": "0 Pcs" });
    });

    it("a lot that left Gudang QC names no place of its stock", () => {
        show(incomingWith([wireLot("lot-0012", { ...inQc, quality_status: "RELEASE", hold_qty: 0, available_qty: 0, handed_over_qty: 1000 })]));
        expect(lotCell()).not.toContain("Stok di");
        expect(balances()).toMatchObject({ "Sudah diserahkan": "1.000 Pcs" });
    });

    it("AC5 AC24 a lot of the direct flow shows that its stock is at the destination, without a Penyerahan", () => {
        show(incomingWith([wireLot("lot-0012", { stock_place: "DESTINATION", destination_warehouse: DESTINATION, quality_status: "RELEASE", hold_qty: 0, good_qty: 490, free_good_qty: 490, reject_qty: 10, available_qty: 0, handed_over_qty: 0 })]));
        expect(lotCell()).toContain("Stok di Kandangan");
        expect(lotCell()).not.toContain("Tujuan");
        const shown = balances();
        expect(shown).toMatchObject({ GOOD: "490 Pcs", ISSUE: "10 Pcs" });
        expect(shown).not.toHaveProperty("Dapat diserahkan");
        expect(shown).not.toHaveProperty("Sudah diserahkan");
    });

    it("BR50 only a lot with an open HOLD names its balance HOLD", () => {
        show(incomingWith([wireLot("lot-0012", { ...inQc, quality_status: "HOLD", decisions: [wireHold()] })]));
        const shown = balances();
        expect(shown).toMatchObject({ HOLD: "1.000 Pcs" });
        expect(shown).not.toHaveProperty("Belum diputuskan");
    });
});

describe("Dokumen of a lot (D14)", () => {
    const grants = ["qc:incoming:read", "qc:incoming:decide", "qc:category:local:read"];
    const held = () => incomingWith([wireLot("lot-0012", { quality_status: "HOLD", decisions: [wireHold()] })]);
    const open = () => {
        fireEvent.keyDown(screen.getByRole("button", { name: "Dokumen LOT-0012" }), { key: "Enter" });
        return screen.getAllByRole("menuitem").map((entry) => entry.textContent?.trim());
    };

    it("is in the row of the lot work", () => {
        show(held(), { grants });
        const work = screen.getByRole("row", { name: /^(?!LOT-0012).*LOT-0012/ });
        expect(within(work).getByRole("list", { name: "Pekerjaan LOT-0012" })).toBeTruthy();
        expect(within(work).getByRole("button", { name: "Dokumen LOT-0012" })).toBeTruthy();
        expect(open()).toEqual(["Unduh BA BAH-202612-00001", "Isi BAH-202612-00001", "Unggah BA", "Unduh Laporan Kualitas"]);
    });

    it("offers no upload while a save of the Incoming is uncertain", () => {
        show(held(), { grants, locked: true });
        expect(open()).toEqual(["Unduh BA BAH-202612-00001", "Unduh Laporan Kualitas"]);
    });
});

it("AC47 the history of a lot opens the photos of its cacat", () => {
    render(
        <Provider store={signInWith(["qc:incoming:read", "qc:category:local:read"])}>
            <IncomingLotHistory incoming={incomingWith([wireLot("lot-0012", { decisions: [wireHold()] })])} correctable={() => false} correctionPermissions={() => []} onCorrect={() => undefined} />
        </Provider>, { wrapper: setupQueryClient().wrapper });
    expect(screen.getByRole("button", { name: "Lihat Foto 1: Tutup bocor" })).toBeTruthy();
});

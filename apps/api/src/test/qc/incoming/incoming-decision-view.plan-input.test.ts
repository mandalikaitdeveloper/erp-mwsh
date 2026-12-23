import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { planInput } from "../../../modules/application/qc/incoming/internal/incoming-decision-view.shared.js";
import type { QcItemLine } from "../../../modules/application/qc/internal/qc.shared.js";

// T6c (design → Revision R2, BR16): the plan input of a lot reads the unit and the quantity from the PO line, in one rule that the detail,
// the plans of a chosen version, and the decision save share. The quantity of `planQuantity` is in the line unit; the plan reads the item
// unit when only that one is `PCS`.
const line = (unit: string, itemUnit: string, ratio = 1): QcItemLine => ({
    unit: { id: 1, name: unit },
    item_unit_ratio_n: new Prisma.Decimal(ratio),
    item_unit_ratio_d: new Prisma.Decimal(1),
    item: { id: "i", sku: "S", name: "N", type: "RM", unit: { id: 2, name: itemUnit } },
});
const lot = (received: string, accepted: string, hold: string, counted: boolean) => ({
    counted_at: counted ? new Date() : null,
    received_qty: new Prisma.Decimal(received),
    accepted_qty: new Prisma.Decimal(accepted),
    hold_qty: new Prisma.Decimal(hold),
});

describe("planInput (BR16)", () => {
    test("a PCS line unit keeps the line quantity: the received quantity before the count, marked provisional", () => {
        expect(planInput(line("PCS", "KG"), lot("1000", "998", "998", false), [], 0)).toEqual({ unit: "PCS", quantity: "1000.00", is_counted: false });
    });

    test("an item unit of PCS with a ROLL line converts the counted quantity: 3 ROLL of 500 PCS plan on 1500 PCS", () => {
        expect(planInput(line("ROLL", "PCS", 500), lot("3", "3", "3", true), [], 0)).toEqual({ unit: "PCS", quantity: "1500", is_counted: true });
    });

    test("neither unit PCS keeps the line unit and the line quantity (the plan answers Tidak berlaku)", () => {
        expect(planInput(line("BOX", "KG", 12), lot("3", "3", "3", true), [], 0)).toEqual({ unit: "BOX", quantity: "3.00", is_counted: true });
    });

    test("a later decision samples the undecided quantity of a lot from before the release (A15)", () => {
        const earlier = [{ defect_qty: null, sample_decision_id: null }];
        expect(planInput(line("PCS", "KG"), lot("1000", "998", "400", true), earlier, 0)).toMatchObject({ unit: "PCS", quantity: "400.00", is_counted: true });
    });
});

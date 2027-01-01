import { describe, expect, test } from "bun:test";
import { PurchaseOrderArrivalSegmentsSchema } from "@erp/shared/purchase/po/po.schema";
import { arrivalSegmentsOf, type ArrivalSegmentsInput } from "../../../modules/application/purchase/internal/po-arrival-segments.shared.js";

// po-eta-lead-time T7 (N2, flow.md → Chain): the segment chain as a pure function, one case per AC. No database.
const day = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
const wib = (value: string): Date => new Date(`${value}+07:00`);

/** A Draft PO created 2027-01-05 with no other data. */
const input = (overrides: Partial<ArrivalSegmentsInput> = {}): ArrivalSegmentsInput => ({
    created_at: wib("2027-01-05T10:00:00"),
    ordered_at: null,
    first_due_date: null,
    production: null,
    shipments: [],
    production_history_days: null,
    shipping_history_days: null,
    ...overrides,
});
const produced = (actual_start: string | null, actual_finish: string | null = null, production_days: number | null = null) => ({
    actual_start_date: actual_start === null ? null : day(actual_start),
    actual_finish_date: actual_finish === null ? null : day(actual_finish),
    production_days,
});
const shipment = (shipped: string | null, eta: string | null, arrived: string | null = null) => ({
    shipped_on: shipped === null ? null : day(shipped),
    eta_date: eta === null ? null : day(eta),
    arrived_on: arrived === null ? null : day(arrived),
});
/** The result, checked against the wire schema that the web parses. */
const chain = (overrides: Partial<ArrivalSegmentsInput> = {}) => PurchaseOrderArrivalSegmentsSchema.parse(arrivalSegmentsOf(input(overrides)));

const ORDERED = wib("2027-01-08T14:00:00");
/** The production of AC11: 2027-01-12 to 2027-02-05. */
const AC11 = produced("2027-01-12", "2027-02-05");

describe("approval (BR3)", () => {
    test("AC2: created 5 Jan 10:00 WIB and ordered 8 Jan 14:00 WIB is 3 days ACTUAL", () => {
        expect(chain({ ordered_at: ORDERED }).approval).toEqual({ days: 3, source: "ACTUAL" });
    });

    test("AC3: a Draft PO is 7 days ORDER_DEADLINE", () => {
        expect(chain().approval).toEqual({ days: 7, source: "ORDER_DEADLINE" });
    });

    test("AC4: an imported PO ordered before its creation is 0 days", () => {
        expect(chain({ created_at: wib("2026-12-10T09:00:00"), ordered_at: wib("2026-11-01T09:00:00") }).approval).toEqual({ days: 0, source: "ACTUAL" });
    });

    test("the days are Asia/Jakarta days: 17:30 UTC on 5 Jan is 6 Jan", () => {
        expect(chain({ created_at: new Date("2027-01-05T17:30:00.000Z"), ordered_at: ORDERED }).approval.days).toBe(2);
    });
});

describe("payment wait (BR4)", () => {
    test("AC5: ordered 8 Jan, first term due 15 Jan, no payment is 7 days TERM_DUE", () => {
        expect(chain({ ordered_at: ORDERED, first_due_date: day("2027-01-15") }).payment_wait).toEqual({ days: 7, source: "TERM_DUE" });
    });

    test("AC6: production started on 12 Jan is 4 days ACTUAL", () => {
        const result = chain({ ordered_at: ORDERED, first_due_date: day("2027-01-15"), production: produced("2027-01-12") });

        expect(result.payment_wait).toEqual({ days: 4, source: "ACTUAL" });
    });

    test("AC7: a PO without terms is 0 days NO_TERM", () => {
        expect(chain({ ordered_at: ORDERED }).payment_wait).toEqual({ days: 0, source: "NO_TERM" });
    });

    test("a due date before the Ordered day waits 0 days TERM_DUE", () => {
        expect(chain({ ordered_at: ORDERED, first_due_date: day("2027-01-06") }).payment_wait).toEqual({ days: 0, source: "TERM_DUE" });
    });
});

describe("production (BR5)", () => {
    test("AC10: a started row with 30 production days is 30 days PURCHASE_INPUT, over the history", () => {
        const result = chain({ ordered_at: ORDERED, production: produced("2027-01-12", null, 30), production_history_days: 23 });

        expect(result.production).toEqual({ days: 30, source: "PURCHASE_INPUT" });
    });

    test("AC11: actual start 12 Jan and finish 5 Feb is 24 days ACTUAL, over the input and the history", () => {
        const result = chain({ ordered_at: ORDERED, production: produced("2027-01-12", "2027-02-05", 30), production_history_days: 23 });

        expect(result.production).toEqual({ days: 24, source: "ACTUAL" });
    });

    test("no source leaves production, shipping, total, and date empty, also with a shipping history and an ETA", () => {
        for (const shipments of [[], [shipment("2027-01-20", "2027-02-01")]]) {
            const result = chain({ ordered_at: ORDERED, shipping_history_days: 16, shipments });

            expect(result.production).toEqual({ days: null, source: null });
            expect(result.shipping).toEqual({ days: null, source: null });
            expect(result.total_days).toBeNull();
            expect(result.estimated_arrival_date).toBeNull();
        }
    });
});

describe("shipping and the total (BR6, BR7, BR8)", () => {
    test("AC13: shipped 6 Feb with ETA 27 Feb is 22 days PURCHASE_INPUT and the date 27 Feb", () => {
        const result = chain({ ordered_at: ORDERED, production: AC11, shipments: [shipment("2027-02-06", "2027-02-27")], shipping_history_days: 16 });

        expect(result.shipping).toEqual({ days: 22, source: "PURCHASE_INPUT" });
        expect(result.estimated_arrival_date).toEqual(day("2027-02-27"));
    });

    test("AC14: an arrival on 20 Feb is 15 days ACTUAL and the date 20 Feb", () => {
        const result = chain({ ordered_at: ORDERED, production: AC11, shipments: [shipment("2027-02-06", "2027-02-27", "2027-02-20")] });

        expect(result.shipping).toEqual({ days: 15, source: "ACTUAL" });
        expect(result.estimated_arrival_date).toEqual(day("2027-02-20"));
        expect(result.total_days).toBe(46);
    });

    test("AC15: a Draft PO with a due date and both histories is 7 + 3 + 23 + 16 = 49 days, date 23 Feb", () => {
        const result = chain({ first_due_date: day("2027-01-15"), production_history_days: 23, shipping_history_days: 16 });

        expect(result).toEqual({
            approval: { days: 7, source: "ORDER_DEADLINE" },
            payment_wait: { days: 3, source: "TERM_DUE" },
            production: { days: 23, source: "HISTORY" },
            shipping: { days: 16, source: "HISTORY" },
            total_days: 49,
            estimated_arrival_date: day("2027-02-23"),
        });
    });

    test("AC17: the latest date over two shipments wins, here the ETA of 1 Mar", () => {
        const result = chain({
            ordered_at: ORDERED,
            production: AC11,
            shipments: [shipment("2027-02-06", "2027-03-01"), shipment("2027-02-06", "2027-02-25", "2027-02-20")],
        });

        expect(result.estimated_arrival_date).toEqual(day("2027-03-01"));
        expect(result.shipping).toEqual({ days: 24, source: "PURCHASE_INPUT" });
    });

    test("BR8: the latest date wins in any order, here an ATA in the second shipment", () => {
        const result = chain({
            ordered_at: ORDERED,
            production: AC11,
            shipments: [shipment("2027-02-06", "2027-02-20"), shipment("2027-02-06", "2027-02-25", "2027-03-01")],
        });

        expect(result.estimated_arrival_date).toEqual(day("2027-03-01"));
        expect(result.shipping).toEqual({ days: 24, source: "ACTUAL" });
    });

    test("BR8: on an equal date a pending ETA wins over an ATA", () => {
        const result = chain({
            ordered_at: ORDERED,
            production: AC11,
            shipments: [shipment("2027-02-06", "2027-02-27", "2027-03-01"), shipment("2027-02-06", "2027-03-01")],
        });

        expect(result.estimated_arrival_date).toEqual(day("2027-03-01"));
        expect(result.shipping).toEqual({ days: 24, source: "PURCHASE_INPUT" });
    });

    test("a shipment without an ETA or an ATA adds no date: the history applies", () => {
        const result = chain({ ordered_at: ORDERED, production: AC11, shipments: [shipment(null, null)], shipping_history_days: 16 });

        expect(result.shipping).toEqual({ days: 16, source: "HISTORY" });
    });

    test("no shipment date and no shipping history leaves shipping, total, and date empty", () => {
        const result = chain({ ordered_at: ORDERED, production: AC11 });

        expect(result.shipping).toEqual({ days: null, source: null });
        expect(result.total_days).toBeNull();
        expect(result.estimated_arrival_date).toBeNull();
    });

    test("BR7 exception: an ATA without a production finish gives the date and the total, not the two segments", () => {
        const result = chain({ ordered_at: ORDERED, shipments: [shipment("2027-02-06", "2027-02-27", "2027-02-20")] });

        expect(result.production).toEqual({ days: null, source: null });
        expect(result.shipping).toEqual({ days: null, source: null });
        expect(result.estimated_arrival_date).toEqual(day("2027-02-20"));
        expect(result.total_days).toBe(46);
    });
});

describe("negative spans (BR10)", () => {
    test("a segment below 0 shows 0 and the total stays D4 − D0", () => {
        // Start before the Ordered day, and the arrival before the production finish.
        const result = chain({
            ordered_at: ORDERED,
            production: produced("2027-01-06", "2027-02-05"),
            shipments: [shipment("2027-01-20", "2027-02-01", "2027-02-01")],
        });

        expect(result.payment_wait.days).toBe(0);
        expect(result.shipping).toEqual({ days: 0, source: "ACTUAL" });
        expect(result.total_days).toBe(27);
    });

    test("an arrival before the PO day gives total 0", () => {
        expect(chain({ shipments: [shipment(null, null, "2027-01-01")] }).total_days).toBe(0);
    });
});

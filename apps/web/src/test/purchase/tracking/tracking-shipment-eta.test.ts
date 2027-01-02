import { describe, test, expect } from "vitest";
import { shipmentEtaSlots } from "@/features/purchase/tracking/tracking-shipment-eta";

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
const shipment = (no: number, eta: string | null, arrived: string | null = null) => ({
    no,
    eta_date: eta === null ? null : day(eta),
    arrived_on: arrived === null ? null : day(arrived),
});
const EMPTY = { kind: "EMPTY" };

describe("shipmentEtaSlots (shipment-eta-list BR1 to BR4)", () => {
    test("AC1: two shipments fill ETA 1 and ETA 2 with their ETA and arrival; ETA 3 is empty", () => {
        const result = shipmentEtaSlots({ shipment_etas: [shipment(1, "2026-03-14", "2026-04-20"), shipment(2, "2026-07-16")], shipment_count: 2, unshipped_eta: null });
        expect(result).toEqual({
            slots: [
                { kind: "SHIPMENT", eta: day("2026-03-14"), arrivedOn: day("2026-04-20") },
                { kind: "SHIPMENT", eta: day("2026-07-16"), arrivedOn: null },
                EMPTY,
            ],
            unshippedExtra: null,
            moreCount: 0,
        });
    });

    test("AC3: the quantity not shipped goes to the first slot without a shipment", () => {
        const result = shipmentEtaSlots({ shipment_etas: [shipment(1, "2026-03-14")], shipment_count: 1, unshipped_eta: { eta_date: day("2026-07-20") } });
        expect(result.slots).toEqual([{ kind: "SHIPMENT", eta: day("2026-03-14"), arrivedOn: null }, { kind: "UNSHIPPED", eta: day("2026-07-20") }, EMPTY]);
        expect(result.unshippedExtra).toBeNull();
    });

    test("AC4: a PO without a shipment shows the PO ETA in ETA 1", () => {
        const result = shipmentEtaSlots({ shipment_etas: [], shipment_count: 0, unshipped_eta: { eta_date: day("2026-07-20") } });
        expect(result.slots).toEqual([{ kind: "UNSHIPPED", eta: day("2026-07-20") }, EMPTY, EMPTY]);
        expect(result.unshippedExtra).toBeNull();
    });

    test("BR3: a PO ETA that is not set keeps the unshipped slot with an empty ETA", () => {
        const result = shipmentEtaSlots({ shipment_etas: [], shipment_count: 0, unshipped_eta: { eta_date: null } });
        expect(result.slots[0]).toEqual({ kind: "UNSHIPPED", eta: null });
    });

    test("AC5: nothing left to ship gives no unshipped slot and no extra line", () => {
        const result = shipmentEtaSlots({ shipment_etas: [shipment(1, "2026-03-14")], shipment_count: 1, unshipped_eta: null });
        expect(result.slots.map((slot) => slot.kind)).toEqual(["SHIPMENT", "EMPTY", "EMPTY"]);
        expect(result.unshippedExtra).toBeNull();
    });

    test("AC6: with 3 shipments the PO ETA is an extra line of ETA 3", () => {
        const result = shipmentEtaSlots({
            shipment_etas: [shipment(1, "2026-03-14"), shipment(2, "2026-04-14"), shipment(3, "2026-05-14")],
            shipment_count: 3,
            unshipped_eta: { eta_date: day("2026-07-30") },
        });
        expect(result.slots[2]).toEqual({ kind: "SHIPMENT", eta: day("2026-05-14"), arrivedOn: null });
        expect(result.unshippedExtra).toEqual({ eta: day("2026-07-30") });
        expect(result.moreCount).toBe(0);
    });

    test("AC8: a shipment without an ETA stays a shipment slot", () => {
        const result = shipmentEtaSlots({ shipment_etas: [shipment(1, null)], shipment_count: 1, unshipped_eta: null });
        expect(result.slots[0]).toEqual({ kind: "SHIPMENT", eta: null, arrivedOn: null });
    });

    test("AC9: 8 shipments show the first three and count 5 more", () => {
        const result = shipmentEtaSlots({
            shipment_etas: [shipment(1, "2026-03-14"), shipment(2, "2026-04-14"), shipment(3, "2026-05-14")],
            shipment_count: 8,
            unshipped_eta: null,
        });
        expect(result.slots.map((slot) => slot.kind)).toEqual(["SHIPMENT", "SHIPMENT", "SHIPMENT"]);
        expect(result.moreCount).toBe(5);
    });

    test("BR2: the entry order of the server stays, even when shipment 2 has the earlier ETA", () => {
        const result = shipmentEtaSlots({ shipment_etas: [shipment(1, "2027-01-05"), shipment(2, "2026-12-21")], shipment_count: 2, unshipped_eta: null });
        expect(result.slots.slice(0, 2)).toEqual([
            { kind: "SHIPMENT", eta: day("2027-01-05"), arrivedOn: null },
            { kind: "SHIPMENT", eta: day("2026-12-21"), arrivedOn: null },
        ]);
    });

    test("a row of an old response (no new field) has three empty slots", () => {
        expect(shipmentEtaSlots({})).toEqual({ slots: [EMPTY, EMPTY, EMPTY], unshippedExtra: null, moreCount: 0 });
    });
});

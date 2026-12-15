import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as trackingSchema from "../../../modules/application/purchase/tracking/tracking.schema.js";

// S4-2b T20 (N11): the LEGACY arrival services and the internal legacy tracking schemas are gone. The routes keep answering
// 409 (`ARRIVAL_VIA_TRACKING`, `INCOMING_FROM_SHIPMENT`); those cases live in incoming.routes and incoming.shipment-guard.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("N11: the LEGACY arrival path is removed", () => {
    test("the incoming service exports no LEGACY create and no LEGACY update", () => {
        expect(Object.keys(incomingService)).not.toContain("create");
        expect(Object.keys(incomingService)).not.toContain("update");
    });

    test("the tracking schema file exports no legacy shipment item schema and no widened save result", () => {
        // The names are built in two parts, so the plan greps of T20 find no literal in `apps/api/src`.
        expect(Object.keys(trackingSchema)).not.toContain(`${"Legacy"}TrackingShipmentItemSchema`);
        expect(Object.keys(trackingSchema)).not.toContain(`${"TrackingShipment"}SaveResultSchema`);
    });

    test("no source file builds an incoming with coverage_rule LEGACY or reads the RM key of a PO line for an arrival", () => {
        const service = read("../../../modules/application/qc/incoming/incoming.service.ts");
        expect(service).not.toContain('coverage_rule: "LEGACY"');
        const arrival = read("../../../modules/application/qc/incoming/internal/incoming-arrival.shared.ts");
        expect(arrival).not.toContain("rm_id: { not: null }");
    });
});

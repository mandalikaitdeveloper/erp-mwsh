import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { QueryQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { cleanupTracking, seedTrackingPo } from "../../purchase/tracking/tracking.fixture.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { seedOrderedPo } from "../../purchase/receipt/receipt.fixtures.js";
import { seedOldRowIncoming } from "../qc-old-row.fixture.js";
import { cleanupDirectScenario, receiveLinked, seedLinkedIncoming } from "./incoming.direct.fixture.js";
import { jakartaDate, seedQcWarehouse, SYSTEM_ACTOR } from "./incoming.fixture.js";

// bun test --serial src/test/qc/incoming/incoming.arrival.test.ts
// AB5 (the old create path is refused) and the QC list row of a shipment incoming (shipment-arrival BR19, AC24), on item rows
// (S4-2b T11). The old-row incoming of the last case proves BR3 (hidden from the list); it replaces the case that created a
// shipment-less incoming through the LEGACY create (L234).
// The QC cancel no longer reopens a shipment: it refuses a linked incoming (incoming.shipment-guard.test.ts).
const BASE = "/api/app/qc/incoming";
const LOCAL_PURCHASE = [PERMISSIONS.qc.categoryLocalRead, PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localReceive, PERMISSIONS.purchase.localReverse];
let creatorToken = "";

beforeAll(async () => {
    creatorToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: [PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCreate, ...LOCAL_PURCHASE], is_system: false, email: "staff@test.local",
    });
});

const cleanup = cleanupDirectScenario;
beforeEach(cleanup);
afterEach(cleanup);

describe("AB5: the old create path is refused", () => {
    test("POST /qc/incoming answers 409 ARRIVAL_VIA_TRACKING and creates no incoming", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const warehouse = (await seedQcWarehouse()).slug;

        const response = await app.request(BASE, {
            method: "POST",
            headers: { Authorization: `Bearer ${creatorToken}`, "content-type": "application/json" },
            body: JSON.stringify({
                po_slug: po.po_slug,
                expected_po_version: po.version,
                idempotency_key: crypto.randomUUID(),
                delivery_note_number: "SJ-OLD-001",
                delivery_note_date: jakartaDate(),
                qc_warehouse_slug: warehouse,
                items: [{ po_item_slug: po.po_item_slugs[0], delivery_note_qty: 10 }],
            }),
        });

        expect(response.status).toBe(409);
        expect(((await response.json()) as { code?: string }).code).toBe("ARRIVAL_VIA_TRACKING");
        expect(await prisma.qCIncoming.count({ where: { po_id: po.po_id } })).toBe(0);
    });

    test("401 without a token and 403 without qc:incoming:create stay before the refusal", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const noCreate = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [PERMISSIONS.qc.incomingRead], is_system: false, email: "staff@test.local" });

        expect((await app.request(BASE, { method: "POST", body: "{}" })).status).toBe(401);
        const forbidden = await app.request(BASE, {
            method: "POST", headers: { Authorization: `Bearer ${noCreate}`, "content-type": "application/json" }, body: JSON.stringify({ po_slug: po.po_slug }),
        });
        expect(forbidden.status).toBe(403);
    });
});

describe("AC24 BR19: the QC list row of a shipment incoming", () => {
    const rowOf = async (slug: string) => {
        const { items } = await incomingService.list(QueryQCIncomingSchema.parse({ take: "50" }), SYSTEM_ACTOR);
        return items.find((item) => item.slug === slug)!;
    };

    test("shows the ETA and the overdue days while the incoming waits for Terima Fisik", async () => {
        const linked = await seedLinkedIncoming({ eta_date: new Date(`${jakartaDate(-3)}T00:00:00.000Z`), delivery_note_date: jakartaDate(-5) });

        const row = await rowOf(linked.incoming.slug);

        expect(row.status).toBe("AWAITING_RECEIPT");
        expect(row.shipment).toMatchObject({ slug: linked.shipment.slug, overdue_days: 3 });
        expect(row.shipment?.eta_date?.toISOString().slice(0, 10)).toBe(jakartaDate(-3));
    });

    test("overdue_days is null when the ETA is not passed, and eta_date is null without an ETA", async () => {
        const future = await seedLinkedIncoming({ eta_date: new Date(`${jakartaDate(2)}T00:00:00.000Z`) });
        const none = await seedLinkedIncoming();

        const futureRow = await rowOf(future.incoming.slug);
        expect(futureRow.shipment?.eta_date?.toISOString().slice(0, 10)).toBe(jakartaDate(2));
        expect(futureRow.shipment?.overdue_days).toBeNull();
        expect((await rowOf(none.incoming.slug)).shipment).toMatchObject({ eta_date: null, overdue_days: null });
    });

    test("overdue_days is null after Terima Fisik, and the ETA stays", async () => {
        const linked = await seedLinkedIncoming({ eta_date: new Date(`${jakartaDate(-3)}T00:00:00.000Z`), delivery_note_date: jakartaDate(-5) });
        await incomingService.receive(linked.incoming.slug, receiveLinked(linked, jakartaDate(-1)), SYSTEM_ACTOR);

        const row = await rowOf(linked.incoming.slug);

        expect(row.shipment?.eta_date?.toISOString().slice(0, 10)).toBe(jakartaDate(-3));
        expect(row.shipment?.overdue_days).toBeNull();
    });

    test("BR3: an old-row incoming (no item, no shipment) is absent from the list", async () => {
        const oldPo = await seedOrderedPo({ version: 1, ordered_quantities: [10] });
        const old = await seedOldRowIncoming(oldPo);
        const linked = await seedLinkedIncoming();

        const { items } = await incomingService.list(QueryQCIncomingSchema.parse({ take: "50" }), SYSTEM_ACTOR);

        expect(items.some((item) => item.slug === old.incoming_slug)).toBe(false);
        expect(items.some((item) => item.slug === linked.incoming.slug)).toBe(true);
    });
});

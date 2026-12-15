import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { fakeS3Storage, pdfFile } from "../../qc/incoming/incoming.fixture.js";
import { cleanupTracking } from "./tracking.fixture.js";
import { seedFinishedPo } from "./tracking.shipping.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.legacy-relations.test.ts
// N3 and N13 of plan S4-2b (T41): a shipment save of an old-row PO still reads its incoming items through the RM-key
// relation (`po_item_rm`). The item-key relation `po_item` reads null for an old row, so the edit sees no stored items.
const P = PERMISSIONS.purchase;
const WAREHOUSE_PREFIX = "trk-legrel-wh-";
const FULL = [P.trackingRead, P.trackingWrite, P.localRead, P.localReceive, PERMISSIONS.qc.incomingCreate];

fakeS3Storage();

let token = "";
beforeAll(async () => {
    token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: FULL, is_system: false, email: "staff@test.local" });
});

const cleanup = async () => {
    await cleanupTracking();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WAREHOUSE_PREFIX } } });
};
beforeEach(async () => {
    await cleanup();
    await ensureQcWarehouse();
});
afterEach(cleanup);

const save = (method: "POST" | "PATCH", path: string, payload: Record<string, unknown>) => {
    const body = new FormData();
    body.set("payload", JSON.stringify(payload));
    body.append("sj_files", pdfFile("sj.pdf", "legrel"));
    return app.request(`/api/app/purchase/tracking${path}`, { method, headers: { Authorization: `Bearer ${token}` }, body });
};

describe("an old-row shipment reads its incoming items through the RM relation (N3)", () => {
    test("a quantity edit without a destination keeps the stored destination and moves the stored incoming item of the old row", async () => {
        const po = await seedFinishedPo({ quantities: [100] });
        const tag = crypto.randomUUID().slice(0, 8);
        const warehouse = await prisma.warehouse.create({
            data: { slug: `${WAREHOUSE_PREFIX}${tag}`, name: `Legacy relation ${tag}`, type: ["RAW_MATERIAL"], stock_role: "STANDARD", updated_by: "legrel@test.local" },
            select: { slug: true },
        });
        const created = await save("POST", `/${po.po_slug}/shipments`, {
            idempotency_key: crypto.randomUUID(), transport_method: "SEA", destination_warehouse_slug: warehouse.slug,
            items: [{ po_item_slug: po.po_item_slugs[0], quantity: 60 }],
        });
        expect(created.status).toBe(201);
        const shipment = (await created.json() as { data: { slug: string; revision: number } }).data;

        const updated = await save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, {
            idempotency_key: crypto.randomUUID(), expected_revision: shipment.revision,
            items: [{ po_item_slug: po.po_item_slugs[0], quantity: 50 }],
        });

        expect(updated.status).toBe(200);
        const items = await prisma.qCIncomingItem.findMany({ where: { po_id: po.po_id }, select: { sj_qty: true, allocated_qty: true } });
        expect(items.map((item) => [Number(item.sj_qty), Number(item.allocated_qty)])).toEqual([[50, 50]]);
    });
});

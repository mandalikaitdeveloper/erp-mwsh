import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../../config/prisma.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../../fixtures/system-warehouse.js";
import { rawTransfers, transfers } from "../../../fixtures/transfer-api.js";
import { MAKER, OTHER, TRF_PREFIX, actorOf, cleanupTransferFixtures, seedItemStock, seedTransferFixture, type TransferFixture } from "../../../fixtures/transfer.js";
import { cleanupOpnames } from "../../stock-opname/fixtures.js";
import { assignIntegrationClient, newOutlet, type OutletFixture } from "./outlet.fixture.js";

// AC23 (BR16): an item transfer between a Warehouse and an outlet that an integration client manages stays allowed. The send, the
// receipt at the outlet, and the posting do not use the managed-outlet guard (flow.md → Managed-outlet guard on ERP writers).

const OUTLET_PREFIX = "omt-";
const OUTLET_ACTOR = actorOf("bbbbbbbb-0000-0000-0000-0000000012b1", "s11-outlet@test.local", [PERMISSIONS.outlet.itemStockTransfer]);

let fx: TransferFixture;
let tp: OutletFixture;

async function clean() {
    const owned = { outlet: { slug: { startsWith: OUTLET_PREFIX } } };
    await prisma.itemStockMovement.deleteMany({ where: owned });
    await prisma.itemStockBalance.deleteMany({ where: owned });
    await prisma.outletWarehouse.deleteMany({ where: owned });
    await cleanupOpnames(TRF_PREFIX);
    await cleanupTransferFixtures();
    await prisma.integrationStockLocation.deleteMany({ where: owned });
    await prisma.integrationClient.deleteMany({ where: { name: { startsWith: OUTLET_PREFIX } } });
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: OUTLET_PREFIX } } });
    await resetTransferPolicy();
}

beforeEach(async () => {
    await clean();
    await ensureSystemWarehouse();
    fx = await seedTransferFixture();
    tp = await newOutlet(OUTLET_PREFIX, "tp");
    await prisma.outletWarehouse.create({ data: { outlet_id: tp.id, warehouse_id: fx.source.id, priority: 1 } });
    await seedItemStock(fx.itemFg, "FG", fx.source.id, 20);
});
afterEach(clean);

const key = () => crypto.randomUUID();
const act = () => ({ idempotency_key: key() });

describe("AC23: a transfer to an outlet that an integration client manages", () => {
    test("the Warehouse sends and the outlet receives: the transfer posts and the outlet holds the stock", async () => {
        await assignIntegrationClient(OUTLET_PREFIX, tp.id);
        const draft = await transfers.create({
            entity_type: "FG", source_warehouse_slug: fx.source.slug, destination_outlet_slug: tp.slug,
            items: [{ item_id: fx.itemFg.id, qty: 10 }], idempotency_key: key(),
        }, MAKER);
        const packing = await transfers.submit(draft.slug, act(), MAKER);
        const prepared = await transfers.prepare(packing.slug, { items: [{ line_id: packing.items![0]!.id, prepared_qty: 10 }], idempotency_key: key() }, MAKER);
        const pending = await transfers.requestSend(prepared.slug, act(), MAKER);
        const approved = await transfers.approveSend(pending.slug, act(), OTHER);

        const dispatched = await transfers.send(approved.slug, act(), MAKER);
        const received = await rawTransfers.outletReceipt(
            dispatched.slug,
            { expected_version: dispatched.version, lines: [{ item_id: fx.itemFg.id, received_qty: 10 }], idempotency_key: key() },
            OUTLET_ACTOR,
        );

        expect(received.status).toBe("COMPLETED");
        const balance = await prisma.itemStockBalance.findFirst({ where: { item_id: fx.itemFg.id, outlet_id: tp.id, stock_condition: "GOOD" } });
        expect(Number(balance?.qty ?? 0)).toBe(10);
    });
});

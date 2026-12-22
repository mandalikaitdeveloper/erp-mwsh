import type { StockCondition } from "@prisma/client";
import { RequestIntegrationStockDocumentSchema, type RequestIntegrationStockDocumentDTO } from "@erp/shared/integration/stock-document/stock-document.schema";
import prisma from "../../../config/prisma.js";
import { newItem } from "../../warehouse/stock/stock.fixture.js";
import { postOutletStock } from "../../warehouse/stock/outlet/outlet.fixture.js";
import { createIntegrationClientWithKey } from "../integration.fixture.js";

// Shared by the service, race, and route tests of POST /stock-documents. Every code starts with ISD.
// S11: the lines name item SKUs and post to the item stock ledger at the outlet. Stock enters through the ledger (seedStock), never by hand.
// The header keeps occurred_at in the window of plan 2: tests pin "now" with setSystemTime (bun:test).
export const FIXED_NOW = new Date("2026-11-03T00:00:00+07:00");

export const ISD = {
    // Outlets are keyed by their code in the integration contract (user decision 2026-10-26).
    outletCode: "ISD-OUT",
    otherOutletCode: "ISD-OUT-2",
    trashedOutletCode: "ISD-OUT-T",
    fg: ["ISD-FG-1", "ISD-FG-2", "ISD-FG-3", "ISD-FG-4"] as const,
    trashedFg: "ISD-FG-T",
    rm: "ISD-RM-1",
    clientCode: "isd_pos",
    otherClientCode: "isd_pos2",
};

// The start stock of seedStock: GOOD of each live FG at each outlet.
export const SEED_QTY = 20;

export type IsdFixture = {
    outletId: string;
    otherOutletId: string;
    // Item ids by SKU (FG items, the trashed FG item, and the RM item).
    fgIds: Map<string, string>;
    client: { id: string; code: string; authHeader: { Authorization: string } };
    otherClient: { id: string; code: string; authHeader: { Authorization: string } };
};

// Movements and balances of the fixture items and outlets (children first), then the documents. The seeded stock goes too.
export async function cleanupStockDocumentRows(): Promise<void> {
    await prisma.integrationStockDocument.deleteMany({ where: { client: { code: { startsWith: "it_isd" } } } });
    // S12f: a history row restricts its item and outlet (AC55 test rows).
    await prisma.itemStockHistoryMovement.deleteMany({ where: { OR: [{ item: { sku: { startsWith: "ISD-" } } }, { outlet: { slug: { startsWith: "isd-" } } }] } });
    await prisma.itemStockMovement.deleteMany({ where: { OR: [{ item: { sku: { startsWith: "ISD-" } } }, { outlet: { slug: { startsWith: "isd-" } } }] } });
    await prisma.itemStockBalance.deleteMany({ where: { OR: [{ item: { sku: { startsWith: "ISD-" } } }, { outlet: { slug: { startsWith: "isd-" } } }] } });
}

export async function cleanupStockDocumentFixture(): Promise<void> {
    await cleanupStockDocumentRows();
    await prisma.integrationStockLocation.deleteMany({ where: { client: { code: { startsWith: "it_isd" } } } });
    await prisma.integrationApiKey.deleteMany({ where: { client: { code: { startsWith: "it_isd" } } } });
    await prisma.integrationClient.deleteMany({ where: { code: { startsWith: "it_isd" } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: "ISD-" } } });
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: "isd-" } } });
}

export async function createStockDocumentFixture(): Promise<IsdFixture> {
    await cleanupStockDocumentFixture();
    const outlet = await prisma.outlet.create({ data: { slug: "isd-outlet", code: ISD.outletCode, name: "ISD Outlet" } });
    const otherOutlet = await prisma.outlet.create({ data: { slug: "isd-outlet-2", code: ISD.otherOutletCode, name: "ISD Outlet 2" } });
    await prisma.outlet.create({ data: { slug: "isd-outlet-trash", code: ISD.trashedOutletCode, name: "ISD Trash", deleted_at: new Date() } });
    const fgIds = new Map<string, string>();
    for (const sku of [...ISD.fg, ISD.trashedFg]) fgIds.set(sku, await newItem("FG", sku, sku));
    await prisma.item.update({ where: { id: fgIds.get(ISD.trashedFg)! }, data: { deleted_at: new Date() } });
    fgIds.set(ISD.rm, await newItem("RM", ISD.rm, ISD.rm));
    const scopes = ["integration:stock:write"];
    const client = await createIntegrationClientWithKey({ code: ISD.clientCode, scopes });
    const other = await createIntegrationClientWithKey({ code: ISD.otherClientCode, scopes });
    // Plan 2: a client posts only at its own outlets (BR4).
    await prisma.integrationStockLocation.createMany({ data: [
        { client_id: client.clientId, outlet_id: outlet.id, created_by: "fixture@test.local" },
        { client_id: other.clientId, outlet_id: otherOutlet.id, created_by: "fixture@test.local" },
    ] });
    return {
        outletId: outlet.id,
        otherOutletId: otherOutlet.id,
        fgIds,
        client: { id: client.clientId, code: `it_${ISD.clientCode}`, authHeader: client.authHeader },
        otherClient: { id: other.clientId, code: `it_${ISD.otherClientCode}`, authHeader: other.authHeader },
    };
}

/** GOOD `SEED_QTY` of each live FG at both outlets, through the item ledger. Call it after cleanupStockDocumentRows. */
export async function seedStock(fx: IsdFixture, qty: number = SEED_QTY): Promise<void> {
    const lines = ISD.fg.map((sku) => ({ itemId: fx.fgIds.get(sku)!, delta: qty }));
    await postOutletStock(fx.outletId, lines);
    await postOutletStock(fx.otherOutletId, lines);
}

export const stockLine = (fg_code: string, qty: number, movement_id: string = crypto.randomUUID()) => ({ movement_id, fg_code, qty });

// The raw wire body; parse it with the shared schema to get what validate("json") hands the controller.
export const rawStockDocument = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
    document_id: crypto.randomUUID(),
    kind: "sale",
    location: { type: "outlet", code: ISD.outletCode },
    occurred_at: "2026-11-02T10:00:00+07:00",
    lines: [stockLine(ISD.fg[0], -1)],
    ...overrides,
});

export const stockDocument = (overrides: Record<string, unknown> = {}): RequestIntegrationStockDocumentDTO =>
    RequestIntegrationStockDocumentSchema.parse(rawStockDocument(overrides));

/** The live balance qty of one condition of an item at an outlet; null without a row. */
export async function balanceQty(itemId: string, outletId: string, condition: StockCondition = "GOOD"): Promise<number | null> {
    const row = await prisma.itemStockBalance.findFirst({ where: { item_id: itemId, outlet_id: outletId, stock_condition: condition } });
    return row ? Number(row.qty) : null;
}

/** The item movements of a client document (the line ids are the idempotency keys), in id order. */
export async function itemMovementsOf(clientId: string, movementIds: string[]) {
    return prisma.itemStockMovement.findMany({
        where: { idempotency_scope: `integration:${clientId}`, idempotency_key: { in: movementIds.map((id) => id.toLowerCase()) } },
        orderBy: { id: "asc" },
    });
}

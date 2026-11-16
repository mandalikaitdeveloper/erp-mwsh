import { RequestIntegrationStockDocumentSchema, type RequestIntegrationStockDocumentDTO } from "@erp/shared/integration/stock-document/stock-document.schema";
import prisma from "../../../config/prisma.js";
import { deleteItemLeftovers, deleteItems, seedItem } from "../../inventory/fg/fg-item.fixture.js";
import { createIntegrationClientWithKey } from "../integration.fixture.js";

// Shared by the service, race, and route tests of POST /stock-documents. Every code starts with ISD.
// Plan 2 rejects documents more than 24 hours ahead: tests pin "now" with setSystemTime (bun:test).
export const FIXED_NOW = new Date("2026-11-03T00:00:00+07:00");

export const ISD = {
    // Outlets are keyed by their code in the integration contract (user decision 2026-10-26).
    outletCode: "ISD-OUT",
    otherOutletCode: "ISD-OUT-2",
    trashedOutletCode: "ISD-OUT-T",
    fg: ["ISD-FG-1", "ISD-FG-2", "ISD-FG-3", "ISD-FG-4"] as const,
    trashedFg: "ISD-FG-T",
    clientCode: "isd_pos",
    otherClientCode: "isd_pos2",
};

export type IsdFixture = {
    outletId: string;
    otherOutletId: string;
    fgIds: Map<string, string>;
    client: { id: string; code: string; authHeader: { Authorization: string } };
    otherClient: { id: string; code: string; authHeader: { Authorization: string } };
};

export async function cleanupStockDocumentRows(): Promise<void> {
    await prisma.integrationStockDocument.deleteMany({ where: { client: { code: { startsWith: "it_isd" } } } });
    await prisma.stockMovement.deleteMany({ where: { created_by: { startsWith: "integration:it_isd" } } });
    await prisma.itemStock.deleteMany({ where: { item: { sku: { startsWith: "ISD-" } } } });
}

export async function cleanupStockDocumentFixture(): Promise<void> {
    await cleanupStockDocumentRows();
    await prisma.integrationStockLocation.deleteMany({ where: { client: { code: { startsWith: "it_isd" } } } });
    await prisma.integrationApiKey.deleteMany({ where: { client: { code: { startsWith: "it_isd" } } } });
    await prisma.integrationClient.deleteMany({ where: { code: { startsWith: "it_isd" } } });
    await deleteItems({ sku: { startsWith: "ISD-" } });
    await deleteItemLeftovers("ISD-");
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: "isd-" } } });
}

export async function createStockDocumentFixture(): Promise<IsdFixture> {
    await cleanupStockDocumentFixture();
    const outlet = await prisma.outlet.create({ data: { slug: "isd-outlet", code: ISD.outletCode, name: "ISD Outlet" } });
    const otherOutlet = await prisma.outlet.create({ data: { slug: "isd-outlet-2", code: ISD.otherOutletCode, name: "ISD Outlet 2" } });
    await prisma.outlet.create({ data: { slug: "isd-outlet-trash", code: ISD.trashedOutletCode, name: "ISD Trash", deleted_at: new Date() } });
    const fgIds = new Map<string, string>();
    for (const code of [...ISD.fg, ISD.trashedFg]) {
        const fg = await seedItem({ sku: code, slug: code.toLowerCase(), roles: ["FG"], deleted_at: code === ISD.trashedFg ? new Date() : null });
        fgIds.set(code, fg.id);
    }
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

export const month = (value: string) => new Date(`${value}-01T00:00:00.000Z`);

export async function goodQty(fgId: string, locationId: string, period: string): Promise<number | null> {
    const row = await prisma.itemStock.findUnique({
        where: { item_stock_period_unique: { item_id: fgId, location_id: locationId, stock_condition: "GOOD", period_month: month(period) } },
    });
    return row ? Number(row.qty) : null;
}

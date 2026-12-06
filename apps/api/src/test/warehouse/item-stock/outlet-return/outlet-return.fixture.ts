import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { ResponseItemStockOutletReturnDocumentDTO } from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return.schema";
import prisma from "../../../../config/prisma.js";
import { hashRequest } from "../../../../lib/idempotency.js";
import { postItemStockEntries } from "../../../../lib/item-stock-ledger.js";
import { nextStockDocumentNumber } from "../../../../lib/stock-document-number.js";
import { readOutletReturnDocument } from "../../../../modules/application/warehouse/item-stock/outlet-return/outlet-return-read.shared.js";
import { jakartaMonthKey } from "../../../../modules/application/warehouse/item-stock/shared/document-date.shared.js";
import { beginItemStockRead } from "../../../../modules/application/warehouse/item-stock/stock/stock-read.shared.js";
import { ensureSystemWarehouse } from "../../../fixtures/system-warehouse.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { cleanupItemStock, newItem, newWarehouse, postStock, tokenWith } from "../stock.fixture.js";
import { cleanupOpnames } from "../../stock-opname/fixtures.js";

// Fixtures of the outlet return receipt (docs/modules/warehouse/item-stock/api.md → S7e delta; README BR69, AC132, AC133).
// Real Postgres. Every row has the prefix `ior-`, so `cleanupOutletReturns` removes only this file's rows.

export const IOR_PREFIX = "ior-";
export const GFG_SLUG = `${IOR_PREFIX}gfg-sby`;
export const OTHER_SLUG = `${IOR_PREFIX}gfg-jkt`;
export const BDG_SLUG = `${IOR_PREFIX}out-bdg`;
export const JKT_SLUG = `${IOR_PREFIX}out-jkt`;
export const TRASH_OUTLET_SLUG = `${IOR_PREFIX}out-trash`;
export const OUTLET_KEY = "warehouse:item-stock:fg:outlet-return";
export const READ_KEY = "warehouse:item-stock:fg:read";
export const REVERSE_KEY = "warehouse:item-stock:fg:reverse-reject";
export const RETURN_KEY = "warehouse:item-stock:fg:return";
export const TEST_ACTOR = { id: TEST_STAFF_ID, email: "outlet-return@test.local" };

export type OutletReturnFixture = {
    fgId: string;
    fgTwoId: string;
    rmId: string;
    gfgId: string;
    otherId: string;
    bdgId: string;
    jktId: string;
};

export type OutletReturnBody = {
    location_slug: string;
    outlet_slug: string;
    occurred_on: string;
    reason: string;
    notes?: string;
    lines: Array<{ item_id: string; qty: number }>;
    idempotency_key: string;
};

// Removes the receipts and their rows first (lines and attachments point to the header), then the outlets and the item stock.
export async function cleanupOutletReturns(): Promise<void> {
    // A RETURN to REJECT move of a test (condition document) references the item too, so its rows go first.
    await prisma.itemStockDocumentAttachment.deleteMany({
        where: { OR: [{ outlet_return: { slug: { startsWith: IOR_PREFIX } } }, { document: { item: { sku: { startsWith: IOR_PREFIX } } } }] },
    });
    await prisma.itemStockMovement.deleteMany({
        where: {
            OR: [
                { outlet_return_id: { not: null }, warehouse: { slug: { startsWith: IOR_PREFIX } } },
                { condition_document_id: { not: null }, item: { sku: { startsWith: IOR_PREFIX } } },
            ],
        },
    });
    await prisma.itemStockConditionDocument.deleteMany({ where: { item: { sku: { startsWith: IOR_PREFIX } } } });
    await prisma.itemStockOutletReturnLine.deleteMany({ where: { outlet_return: { slug: { startsWith: IOR_PREFIX } } } });
    await prisma.itemStockOutletReturn.deleteMany({ where: { slug: { startsWith: IOR_PREFIX } } });
    await prisma.stockDocumentSequence.deleteMany({ where: { document_type: { in: ["IRO", "IRJ", "IRR", "IRT"] } } });
    await prisma.outletWarehouse.deleteMany({ where: { outlet: { code: { startsWith: IOR_PREFIX } } } });
    await prisma.outlet.deleteMany({ where: { code: { startsWith: IOR_PREFIX } } });
    await cleanupOpnames(IOR_PREFIX);
    await cleanupItemStock(IOR_PREFIX);
}

// A clean start for one test. The live STANDARD Warehouse `GFG_SLUG` supplies `BDG_SLUG` only. It holds GOOD 10 of two FG items.
export async function newOutletReturnFixture(): Promise<OutletReturnFixture> {
    await cleanupOutletReturns();
    const gfgId = await newWarehouse({ slug: GFG_SLUG, name: "IOR Gudang FG", types: ["FINISH_GOODS"] });
    const otherId = await newWarehouse({ slug: OTHER_SLUG, name: "IOR Gudang FG Jakarta", types: ["FINISH_GOODS"] });
    await ensureSystemWarehouse();
    const bdg = await prisma.outlet.create({ data: { slug: BDG_SLUG, code: "ior-out-bdg", name: "IOR Outlet Bandung" } });
    const jkt = await prisma.outlet.create({ data: { slug: JKT_SLUG, code: "ior-out-jkt", name: "IOR Outlet Jakarta" } });
    await prisma.outlet.create({ data: { slug: TRASH_OUTLET_SLUG, code: "ior-out-trash", name: "IOR Outlet Sampah", deleted_at: new Date() } });
    await prisma.outletWarehouse.create({ data: { outlet_id: bdg.id, warehouse_id: gfgId, priority: 1 } });
    const fgId = await newItem("FG", `${IOR_PREFIX}fg-a`, "IOR FG A");
    const fgTwoId = await newItem("FG", `${IOR_PREFIX}fg-b`, "IOR FG B");
    const rmId = await newItem("RM", `${IOR_PREFIX}rm-a`, "IOR RM A");
    await postStock(gfgId, [
        { itemId: fgId, itemType: "FG", delta: 10 },
        { itemId: fgTwoId, itemType: "FG", delta: 10 },
    ]);
    return { fgId, fgTwoId, rmId, gfgId, otherId, bdgId: bdg.id, jktId: jkt.id };
}

// A valid receipt body: `GOR` of AC132 (2 of FG A and 1 of FG B) from the supplied outlet. Each test overrides one field.
export function outletReturnBody(fixture: OutletReturnFixture, over: Partial<OutletReturnBody> = {}): OutletReturnBody {
    return {
        location_slug: GFG_SLUG,
        outlet_slug: BDG_SLUG,
        occurred_on: "2026-12-01",
        reason: "Retur dari outlet",
        lines: [
            { item_id: fixture.fgId, qty: 2 },
            { item_id: fixture.fgTwoId, qty: 1 },
        ],
        idempotency_key: randomUUID(),
        ...over,
    };
}

// Seeds a posted S7e receipt as staging holds one from before S7f (BR83 refuses a new one through the service).
// It writes the header, the lines, and the RETURN entries of the retired create path, so the reversal, read, attachment,
// and freeze tests keep an old document to work on (AC158).
export async function seedOutletReturn(
    fixture: OutletReturnFixture,
    over: Partial<OutletReturnBody> = {},
    actor: { id: string; email: string } = TEST_ACTOR,
): Promise<{ document: ResponseItemStockOutletReturnDocumentDTO }> {
    const body = outletReturnBody(fixture, over);
    const warehouse = await prisma.warehouse.findUniqueOrThrow({ where: { slug: body.location_slug }, select: { id: true } });
    const outlet = await prisma.outlet.findUniqueOrThrow({ where: { slug: body.outlet_slug }, select: { id: true } });
    const documentId = randomUUID();
    const documentNumber = await nextStockDocumentNumber("IRO", prisma, jakartaMonthKey(new Date()));
    await prisma.$transaction(async (tx) => {
        await tx.itemStockOutletReturn.create({
            data: {
                id: documentId,
                slug: `ior-${randomUUID()}`,
                document_number: documentNumber,
                warehouse_id: warehouse.id,
                outlet_id: outlet.id,
                occurred_on: new Date(`${body.occurred_on}T00:00:00.000Z`),
                reason: body.reason,
                notes: body.notes || null,
                posting_group_id: documentId,
                idempotency_scope: `ITEM_STOCK_OUTLET_RETURN:${actor.id}`,
                idempotency_key: body.idempotency_key.toLowerCase(),
                request_hash: hashRequest(["item-stock-outlet-return-seed", documentId]),
                created_by: actor.email,
            },
            select: { id: true },
        });
        await tx.itemStockOutletReturnLine.createMany({
            data: body.lines.map((line) => ({ outlet_return_id: documentId, item_id: line.item_id, item_type: "FG" as const, qty: line.qty })),
        });
        await postItemStockEntries(tx, body.lines.map((line) => ({
            item_id: line.item_id,
            item_type: "FG" as const,
            warehouse_id: warehouse.id,
            stock_condition: "RETURN" as const,
            delta: line.qty,
        })), {
            posting_group_id: documentId,
            actor: actor.email,
            reason: `Terima retur outlet ${documentNumber}`,
            outlet_return_id: documentId,
        });
    });
    const document = await prisma.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        return readOutletReturnDocument(tx, documentId);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    return { document };
}

// The live balance of one key. A key without a row has no balance: 0.
export async function balanceQty(itemId: string, slug: string, condition: "GOOD" | "RETURN" | "REJECT" = "GOOD"): Promise<number> {
    const row = await prisma.itemStockBalance.findFirst({
        where: { item_id: itemId, stock_condition: condition, warehouse: { slug } },
    });
    return row ? Number(row.qty) : 0;
}

export const receiptsOf = (warehouseSlug: string) =>
    prisma.itemStockOutletReturn.findMany({ where: { warehouse: { slug: warehouseSlug } }, orderBy: { created_at: "asc" } });

// The activity log rows that start with one text and name one value (BR23, AC141).
export const logRows = (prefix: string, needle: string) =>
    prisma.loggingActivity.count({ where: { description: { startsWith: prefix, contains: needle } } });

// A Bearer token with exactly these keys (is_system false), so a 403 is real.
export const tokenFor = (perms: string[]) => tokenWith(perms);

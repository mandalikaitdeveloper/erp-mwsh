import { afterAll, afterEach, beforeAll, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { postStockDocument } from "../../../modules/integration/stock-document/stock-document.service.js";
import { seedItem } from "../../inventory/fg/fg-item.fixture.js";
import {
    FIXED_NOW, type IsdFixture, cleanupStockDocumentFixture, cleanupStockDocumentRows, createStockDocumentFixture,
    goodQty, stockDocument, stockLine,
} from "./stock-document.fixture.js";

// T19, IM23 and AC16: a stock document resolves fg_code to the item whose sku equals it, through
// item_sku_registry. It accepts an item that still exists and ever had the FG role.
let fx: IsdFixture;
const DUAL = "ISD-FG-DUAL";
const REMOVED = "ISD-FG-REMOVED";
const RM_ONLY = "ISD-RM-ONLY";
const CLEANED = "ISD-FG-CLEANED";
const ids = new Map<string, string>();

beforeAll(async () => {
    setSystemTime(FIXED_NOW);
    fx = await createStockDocumentFixture();
    ids.set(DUAL, (await seedItem({ sku: DUAL, slug: "isd-fg-dual", roles: ["FG", "RM"] })).id);
    const removed = await seedItem({ sku: REMOVED, slug: "isd-fg-removed", roles: ["FG", "RM"] });
    await prisma.finishGoodDetail.update({ where: { item_id: removed.id }, data: { removed_at: new Date("2026-10-30T00:00:00.000Z") } });
    ids.set(REMOVED, removed.id);
    ids.set(RM_ONLY, (await seedItem({ sku: RM_ONLY, slug: "isd-rm-only", roles: ["RM"] })).id);
    // An FG cleaned from Trash: the SKU stays in the registry, no item row is left (IM1, AC16).
    await prisma.itemSkuRegistry.create({ data: { sku: CLEANED, item_id: crypto.randomUUID() } });
});
afterEach(cleanupStockDocumentRows);
afterAll(async () => {
    setSystemTime();
    await cleanupStockDocumentFixture();
});

const post = (lines: ReturnType<typeof stockLine>[], kind = "receipt") => postStockDocument(fx.client, stockDocument({ kind, lines }));

describe("postStockDocument — item resolution (IM23, AC16)", () => {
    test("an item with an active FG role and the RM role posts to its item_stocks row (AC16)", async () => {
        await post([stockLine(DUAL, 3)]);

        expect(await goodQty(ids.get(DUAL)!, fx.outletId, "2026-11")).toBe(3);
    });

    test("an item whose FG role was removed still accepts a document", async () => {
        await post([stockLine(REMOVED, 2)]);

        expect(await goodQty(ids.get(REMOVED)!, fx.outletId, "2026-11")).toBe(2);
    });

    test("an RM-only item never had the FG role: 422 FG code tidak dikenal, and nothing is written", async () => {
        const body = stockDocument({ kind: "receipt", lines: [stockLine(ISD_FG(), 1), stockLine(RM_ONLY, 1)] });

        await expect(postStockDocument(fx.client, body)).rejects.toMatchObject({
            statusCode: 422,
            details: [{ path: ["lines", 1, "fg_code"], message: `FG code tidak dikenal: ${RM_ONLY}` }],
        });
        expect(await prisma.integrationStockDocument.count({ where: { document_id: body.document_id } })).toBe(0);
        expect(await goodQty(ids.get(RM_ONLY)!, fx.outletId, "2026-11")).toBeNull();
    });

    test("a SKU of an FG cleaned from Trash answers 422, as today", async () => {
        await expect(post([stockLine(CLEANED, 1)])).rejects.toMatchObject({
            statusCode: 422,
            details: [{ path: ["lines", 0, "fg_code"], message: `FG code tidak dikenal: ${CLEANED}` }],
        });
    });

    test("a document waits for the item row lock of a role change in flight (N3)", async () => {
        const itemId = ids.get(DUAL)!;
        let release: () => void = () => undefined;
        const held = new Promise<void>((resolve) => { release = resolve; });
        let locked: () => void = () => undefined;
        const lockTaken = new Promise<void>((resolve) => { locked = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${itemId} FOR UPDATE`;
            locked();
            await held;
        });
        await lockTaken;

        let settled = false;
        const posting = post([stockLine(DUAL, 1)]).then(() => { settled = true; });
        await Bun.sleep(300);
        const waitedWhileLocked = !settled;
        release();
        await holder;
        await posting;

        expect(waitedWhileLocked).toBe(true);
        expect(await goodQty(itemId, fx.outletId, "2026-11")).toBe(1);
    });
});

const ISD_FG = () => "ISD-FG-1";

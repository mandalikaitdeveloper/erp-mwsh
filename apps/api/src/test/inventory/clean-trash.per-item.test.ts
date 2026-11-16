import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import * as fgService from "../../modules/application/inventory/fg/fg.service.js";
import * as rmService from "../../modules/application/inventory/rm/rm.service.js";
import * as generalService from "../../modules/application/purchase/general-item/general-item.service.js";
import { deleteItemLeftovers, deleteItems, itemActor, seedItem } from "./fg/fg-item.fixture.js";

// data.md "Delete strategy": clean Trash runs one bounded transaction per item, so a failure on one item
// (a non-FK database error here) does not roll back the items that were already purged.

const ACTOR = itemActor("clean-per-item@test.local");
const PREFIX = "CLNPI-";
const TRIGGER = "clnpi_block_delete";

const trash = (suffix: string, roles: Array<"FG" | "RM">) =>
    seedItem({ sku: `${PREFIX}${suffix}`, slug: `${PREFIX}${suffix}`.toLowerCase(), roles, deleted_at: new Date() });
const exists = async (id: string) => (await prisma.item.count({ where: { id } })) === 1;

async function cleanup() {
    await prisma.$executeRawUnsafe(`ALTER TABLE items DISABLE TRIGGER ${TRIGGER}`);
    await deleteItems({ sku: { startsWith: PREFIX } });
    await deleteItemLeftovers(PREFIX);
    await prisma.$executeRawUnsafe(`ALTER TABLE items ENABLE TRIGGER ${TRIGGER}`);
}

beforeAll(async () => {
    await prisma.$executeRawUnsafe(`
        CREATE OR REPLACE FUNCTION ${TRIGGER}() RETURNS trigger AS $$
        BEGIN
            IF OLD.sku LIKE '${PREFIX}BAD%' THEN RAISE EXCEPTION 'blocked by test trigger'; END IF;
            RETURN OLD;
        END $$ LANGUAGE plpgsql`);
    await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${TRIGGER} ON items`);
    await prisma.$executeRawUnsafe(`CREATE TRIGGER ${TRIGGER} BEFORE DELETE ON items FOR EACH ROW EXECUTE FUNCTION ${TRIGGER}()`);
});
beforeEach(cleanup);
afterAll(async () => {
    await cleanup();
    await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${TRIGGER} ON items`);
    await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${TRIGGER}()`);
});

describe("clean Trash per item", () => {
    test("FG: a failure on one item keeps the other purges and is counted as skipped", async () => {
        const good = [await trash("FGA", ["FG"]), await trash("FGB", ["FG"])];
        const bad = await trash("BADFG", ["FG"]);

        const result = await fgService.clean(ACTOR);

        expect(result).toEqual({ count: 2, skipped_count: 1 });
        for (const item of good) expect(await exists(item.id)).toBe(false);
        expect(await exists(bad.id)).toBe(true);
    });

    test("RM: a failure on one item keeps the other purges and is counted as skipped", async () => {
        const good = [await trash("RMA", ["RM"]), await trash("RMB", ["RM"])];
        const bad = await trash("BADRM", ["RM"]);

        const result = await rmService.clean(ACTOR);

        expect(result).toEqual({ deleted: 2, skipped_count: 1 });
        for (const item of good) expect(await exists(item.id)).toBe(false);
        expect(await exists(bad.id)).toBe(true);
    });

    test("general: a failure on one item keeps the other purges and is counted as skipped", async () => {
        const good = [await trash("GNA", []), await trash("GNB", [])];
        const bad = await trash("BADGN", []);

        const result = await generalService.clean();

        expect(result).toEqual({ deleted: 2, skipped_count: 1 });
        for (const item of good) expect(await exists(item.id)).toBe(false);
        expect(await exists(bad.id)).toBe(true);
    });
});

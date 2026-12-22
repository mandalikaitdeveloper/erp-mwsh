import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { ITEM_CSV_COLUMNS } from "@erp/shared/item/import/import.schema";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import * as importService from "../../../modules/application/item/import/import.service.js";
import { unrestrictedSupplierAccess } from "../../../modules/application/item/item-supplier.service.js";
import { itemImportQueue } from "../../../modules/application/item/import/queue/item-import.queue.js";
import { processItemImportJob } from "../../../modules/application/item/import/queue/item-import.worker.js";

// WB21: an FG import row with a size that does not exist creates the size once (BR8 for size).

const PREFIX = "IMS-";
const UNIT = `${PREFIX}UNIT`;
const NEW_SIZE = 9951;
const ACTOR = "item-import-size@test.local";

const fgRow = (sku: string): string =>
    // The header has 20 FG columns; the 12 cells after OTHERS (PLAN PURCHASE, SPECIAL TEST REQUIRED, the supplier cells, and the S8 forecast cells) are blank.
    [sku, `${PREFIX}Item`, `${PREFIX}Cat`, UNIT, "ACTIVE", String(NEW_SIZE), "WOMEN", "FALSE", "", "", "", "", "", "", "", "", "", "", "", ""].join(",");

async function cleanup(): Promise<void> {
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before its item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: NEW_SIZE } });
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
    const keys = await redisClient.keys("item-import:*");
    if (keys.length > 0) await redisClient.del(...keys);
    for (const job of await itemImportQueue.getJobs(["waiting", "active", "completed", "failed", "delayed"])) await job.remove();
}

beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

test("WB21: two FG rows with the same new size create one finish_good_sizes row and both items reference it", async () => {
    expect(await prisma.finishGoodSize.count({ where: { size: NEW_SIZE } })).toBe(0);
    const content = [ITEM_CSV_COLUMNS.FG.join(","), fgRow(`${PREFIX}A`), fgRow(`${PREFIX}B`)].join("\n");

    const preview = await importService.preview("FG", Buffer.from(content), ACTOR, unrestrictedSupplierAccess);
    await importService.execute("FG", preview.import_id, ACTOR, "update", unrestrictedSupplierAccess);
    await processItemImportJob((await itemImportQueue.getJob(preview.import_id))!);
    const status = await importService.getStatus("FG", preview.import_id, ACTOR);

    expect(status).toMatchObject({ state: "completed", created: 2, failed: 0 });
    const sizes = await prisma.finishGoodSize.findMany({ where: { size: NEW_SIZE } });
    expect(sizes).toHaveLength(1);
    const items = await prisma.item.findMany({ where: { sku: { startsWith: PREFIX } }, orderBy: { sku: "asc" } });
    expect(items.map((item) => item.sku)).toEqual([`${PREFIX}A`, `${PREFIX}B`]);
    expect(items.map((item) => item.size_id)).toEqual([sizes[0]!.id, sizes[0]!.id]);
});

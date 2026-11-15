import prisma from "../../../../config/prisma.js";
import { redisClient } from "../../../../config/redis.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import { FG_RECIPE_IMPORT_REQUIRED_HEADERS } from "@erp/shared/forecast/recipe/import/import.schema";
import { deleteItemLeftovers, deleteItems } from "../../../inventory/fg/fg-item.fixture.js";
import { fgItem, fixtureUnit, rmItem } from "../recipe-item.fixture.js";

// Plan T12: the import fixtures on the item master. `code` of an FG and `barcode` of an RM are the item SKU
// (the recipe wire keeps those names; IM1b).
const PREFIX = "RCP-IMP-";
const importIds = new Set<string>();
const itemIds = new Set<string>();

export const trackImportId = (importId: string): void => {
  importIds.add(importId);
};

export const createImportFG = async (suffix: string, isOthers = false) => {
  const item = await fgItem(`${PREFIX}${suffix}`, { name: `Recipe Import FG ${suffix}`, is_others: isOthers });
  itemIds.add(item.id);
  return { ...item, code: item.sku };
};

/** An RM item whose SKU is `barcode` (any text, not necessarily prefixed; the fixture tracks the id). */
export const createImportRM = async (suffix: string, barcode: string, isOthers = false) => {
  const unit = await fixtureUnit("rcp-imp-unit", "RCP-IMP-Unit");
  const item = await rmItem(barcode, { name: `Recipe Import RM ${suffix}`, unit_id: unit, is_others: isOthers });
  itemIds.add(item.id);
  return { ...item, barcode: item.sku };
};

const escape = (value: string): string => /[",\r\n]/.test(value)
  ? `"${value.replaceAll('"', '""')}"`
  : value;

export const makeRecipeCsv = (rows: ReadonlyArray<readonly [string, string, string, string, string]>): Buffer => {
  const headers = [...FG_RECIPE_IMPORT_REQUIRED_HEADERS];
  return Buffer.from([headers.map(escape).join(","), ...rows.map((row) => row.map(escape).join(","))].join("\r\n"), "utf8");
};

export const cleanupImportFixtures = async (): Promise<void> => {
  const ids = [...importIds];
  if (ids.length > 0) {
    await Promise.all(ids.map((id) => ImportCacheService.remove("recipe:import", id)));
    await Promise.all(ids.map((id) => ImportCacheService.remove("recipe:import:result", id)));
    await Promise.all(ids.map((id) => ImportCacheService.remove("recipe:import:groups", id)));
    await redisClient.del(...ids.flatMap((id) => [`recipe:import:request:${id}`, `recipe:import:lock:${id}`]));
  }
  importIds.clear();
  const tracked = [...itemIds];
  itemIds.clear();
  // Items by tracked id and by prefix: a test can fail before it tracks the item it created.
  const where = { OR: [{ id: { in: tracked } }, { sku: { startsWith: PREFIX } }] };
  const found = (await prisma.item.findMany({ where, select: { id: true } })).map((row) => row.id);
  if (found.length > 0) {
    await prisma.fGRecipeItem.deleteMany({ where: { OR: [{ fg_id: { in: found } }, { rm_id: { in: found } }] } });
    await prisma.fGRecipe.deleteMany({ where: { fg_id: { in: found } } });
    await deleteItems({ id: { in: found } });
    // A test can change a SKU: drop the registry rows of the items by item id as well (IM1 test data only).
    await prisma.itemSkuRegistry.deleteMany({ where: { item_id: { in: found } } });
  }
  await deleteItemLeftovers(PREFIX);
  await prisma.unit.deleteMany({ where: { slug: "rcp-imp-unit" } });
};

export const previewSnapshot = async (buffer: Buffer, actorEmail: string) => {
  const { preview } = await import("../../../../modules/application/forecast/recipe/import/import.service.js");
  const { getRecipeImportSnapshot } = await import("../../../../modules/application/forecast/recipe/import/import-cache.shared.js");
  const result = await preview(buffer, actorEmail);
  const snapshot = await getRecipeImportSnapshot(result.import_id, actorEmail);
  if (!snapshot) throw new Error("Missing worker snapshot");
  return snapshot;
};

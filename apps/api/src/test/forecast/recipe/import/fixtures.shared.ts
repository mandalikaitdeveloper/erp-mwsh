import prisma from "../../../../config/prisma.js";
import { redisClient } from "../../../../config/redis.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import { FG_RECIPE_IMPORT_REQUIRED_HEADERS } from "@erp/shared/forecast/recipe/import/import.schema";

const PREFIX = "RCP-IMP-";
const ACTOR = "recipe.import.fixture@test.local";
const importIds = new Set<string>();

export const trackImportId = (importId: string): void => {
  importIds.add(importId);
};

export const createImportFG = async (suffix: string, isOthers = false) => prisma.finishGood.create({
  data: {
    code: `${PREFIX}${suffix}`,
    slug: `${PREFIX}${suffix}`.toLowerCase(),
    name: `Recipe Import FG ${suffix}`,
    is_others: isOthers,
    updated_by: ACTOR,
  },
});

export const createImportRM = async (suffix: string, barcode: string, isOthers = false) => {
  const unit = await prisma.unit.upsert({
    where: { slug: "rcp-imp-unit" },
    create: { name: "RCP-IMP-Unit", slug: "rcp-imp-unit" },
    update: {},
  });
  const category = await prisma.rawMatCategories.upsert({
    where: { slug: "rcp-imp-category" },
    create: { name: "RCP-IMP-Category", slug: "rcp-imp-category" },
    update: {},
  });
  return prisma.rawMaterial.create({
    data: {
      name: `Recipe Import RM ${suffix}`,
      slug: `${PREFIX}RM-${suffix}`.toLowerCase(),
      barcode,
      unit_id: unit.id,
      raw_mat_categories_id: category.id,
      is_others: isOthers,
      updated_by: ACTOR,
    },
  });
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
  await prisma.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: `${PREFIX}rm-`.toLowerCase() } } });
  await prisma.rawMatCategories.deleteMany({ where: { slug: "rcp-imp-category" } });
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

import { Prisma } from "@prisma/client";
import prisma from "../../../../../../config/prisma.js";
import {
  RecipeImportIssueSchema,
  type RecipeImportIssueDTO,
  type RecipeImportModeDTO,
} from "@erp/shared/forecast/recipe/import/import.schema";

import type { RecipeImportSnapshotGroupDTO } from "../import.schema.js";
import { RecipeImportGroupResultSchema, type RecipeImportGroupResultDTO } from "@erp/shared/forecast/recipe/import/import.schema";
import { getImportGroups, saveImportGroups } from "../import-result.service.js";
import { PRODEV_OPEN_FG_MESSAGE, findOpenProdevMemberFgIds } from "../../../internal/prodev-member.shared.js";
import { FGRecipeImportJobPayloadSchema } from "../import.schema.js";
import { lockItems } from "../../../../../../lib/item-lock.js";
import { OWN_FG_COMPONENT_MESSAGE } from "../import-messages.shared.js";

type RecipeImportChunk = ReadonlyArray<RecipeImportSnapshotGroupDTO>;
type LockedFinishGood = { id: string; code: string };
type LockedMaterial = { id: string; barcode: string | null };
type ExistingRecipeState = { fg_id: string; description: string | null; item_count: number };
type SequenceRow = { ordinal: number; id: number };
type ImportItem = { fg_id: string; rm_id: string; quantity: number; use_size_calc: boolean; row_number: number };

export const chunkRecipeGroups = (groups: RecipeImportSnapshotGroupDTO[], targetRows = 500): RecipeImportSnapshotGroupDTO[][] => {
  if (!Number.isInteger(targetRows) || targetRows < 1) throw new RangeError("targetRows harus berupa bilangan bulat positif");
  const chunks: RecipeImportSnapshotGroupDTO[][] = [];
  let current: RecipeImportSnapshotGroupDTO[] = [];
  let currentRows = 0;
  for (const group of groups) {
    const rowCount = group.row_numbers.length;
    if (current.length > 0 && currentRows + rowCount > targetRows) {
      chunks.push(current);
      current = [];
      currentRows = 0;
    }
    current.push(group);
    currentRows += rowCount;
    if (rowCount >= targetRows) {
      chunks.push(current);
      current = [];
      currentRows = 0;
    }
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
};

const issue = (rowNumber: number, message: string): RecipeImportIssueDTO =>
  RecipeImportIssueSchema.parse({ row_number: rowNumber, message });

const applyPendingRecipeGroups = async (
  tx: Prisma.TransactionClient,
  importId: string,
  pending: readonly RecipeImportSnapshotGroupDTO[],
  mode: RecipeImportModeDTO,
  actorEmail: string,
): Promise<RecipeImportGroupResultDTO[]> => {
  const candidateIds = [...new Set(pending.flatMap((group) => group.fg_id ? [group.fg_id] : []))];
  const materialIds = [...new Set(pending.flatMap((group) => group.items.map((item) => item.rm_id)))];
  // D14, IM4 (flow.md#locks step 3): every FG and component of the chunk, ids ascending, in one statement,
  // before the roles are read. A recipe save or a role change on the same items waits here.
  const locked = await lockItems(tx, [...candidateIds, ...materialIds]);
  const skuRows = locked.size === 0
    ? []
    : await tx.item.findMany({ where: { id: { in: [...locked.keys()] } }, select: { id: true, sku: true } });
  const skuById = new Map(skuRows.map((row) => [row.id, row.sku]));
  const finishGoods: LockedFinishGood[] = candidateIds.flatMap((id) => {
    const item = locked.get(id);
    const sku = skuById.get(id);
    return item && sku !== undefined && item.deleted_at === null && item.fg_role ? [{ id, code: sku }] : [];
  });
  const fgById = new Map(finishGoods.map((fg) => [fg.id, fg]));
  // The FG rows are locked: read the membership of an OPEN Projection now (BR12, BR19).
  const openMemberIds = await findOpenProdevMemberFgIds(tx, finishGoods.map((fg) => fg.id));

  const materials: LockedMaterial[] = materialIds.flatMap((id) => {
    const item = locked.get(id);
    const sku = skuById.get(id);
    return item && sku !== undefined && item.deleted_at === null && item.rm_role && !item.is_others ? [{ id, barcode: sku }] : [];
  });
  const materialById = new Map(materials.map((material) => [material.id, material]));

  const valid: RecipeImportSnapshotGroupDTO[] = [];
  const skipped: Array<{ fg_code: string; row_count: number; reasons: RecipeImportIssueDTO[] }> = [];
  for (const group of pending) {
    const reasons = [...group.errors];
    const fg = group.fg_id ? fgById.get(group.fg_id) : undefined;
    if (!fg || fg.code !== group.fg_code) {
      reasons.push(...group.row_numbers.map((rowNumber) => issue(rowNumber, `FG '${group.fg_code}' tidak lagi tersedia`)));
    }
    if (group.fg_id && openMemberIds.has(group.fg_id)) {
      reasons.push(...group.row_numbers.map((rowNumber) => issue(rowNumber, PRODEV_OPEN_FG_MESSAGE)));
    }
    for (const item of group.items) {
      const material = materialById.get(item.rm_id);
      if (!material || material.barcode !== item.rm_barcode) {
        reasons.push(issue(item.row_number, `RM dengan SKU '${item.rm_barcode}' tidak lagi tersedia`));
      } else if (item.rm_id === group.fg_id) {
        // IM14: a recipe item is never the recipe's own FG item.
        reasons.push(issue(item.row_number, OWN_FG_COMPONENT_MESSAGE));
      }
    }
    if (reasons.length > 0 || !fg || group.items.length === 0) {
      skipped.push({
        fg_code: group.fg_code,
        row_count: Math.max(1, group.row_numbers.length),
        reasons: reasons.length > 0 ? reasons : group.row_numbers.map((rowNumber) => issue(rowNumber, "Grup tidak memiliki baris bahan yang valid")),
      });
      continue;
    }
    valid.push(group);
  }

  const validFgIds = valid.flatMap((group) => group.fg_id ? [group.fg_id] : []);
  const existingStates = validFgIds.length === 0
    ? []
    : await tx.$queryRaw<ExistingRecipeState[]>(Prisma.sql`
        SELECT fg.id AS fg_id, recipe.description, COUNT(item.id)::int AS item_count
        FROM "items" fg
        LEFT JOIN "fg_recipes" recipe ON recipe.fg_id = fg.id
        LEFT JOIN "fg_recipe_items" item ON item.fg_id = fg.id
        WHERE fg.id IN (${Prisma.join(validFgIds)})
        GROUP BY fg.id, recipe.description
      `);
  const stateByFg = new Map(existingStates.map((state) => [state.fg_id, state]));

  if (valid.length > 0) {
    const headerValues = valid.map((group) => {
      const fgId = group.fg_id;
      if (!fgId) throw new Error("FG valid tidak memiliki ID");
      const previous = stateByFg.get(fgId);
      const description = mode === "append" && previous && previous.item_count > 0
        ? previous.description
        : group.description;
      return Prisma.sql`(${fgId},${description},${actorEmail},NOW() AT TIME ZONE 'UTC',NOW() AT TIME ZONE 'UTC')`;
    });
    for (let offset = 0; offset < headerValues.length; offset += 500) {
      await tx.$executeRaw(Prisma.sql`
        INSERT INTO "fg_recipes" (fg_id,description,updated_by,created_at,updated_at)
        VALUES ${Prisma.join(headerValues.slice(offset, offset + 500))}
        ON CONFLICT (fg_id) DO UPDATE SET
          description = EXCLUDED.description,
          updated_by = EXCLUDED.updated_by,
          updated_at = NOW() AT TIME ZONE 'UTC'
      `);
    }

    if (mode === "replace") {
      await tx.fGRecipeItem.deleteMany({ where: { fg_id: { in: validFgIds } } });
    }

    const items: ImportItem[] = valid.flatMap((group) => group.items.map((item) => ({
      fg_id: group.fg_id ?? "",
      rm_id: item.rm_id,
      quantity: item.quantity,
      use_size_calc: item.use_size_calc,
      row_number: item.row_number,
    }))).sort((left, right) => left.row_number - right.row_number);
    const allocated = await tx.$queryRaw<SequenceRow[]>(Prisma.sql`
      SELECT ordinal::int AS ordinal,
        nextval(pg_get_serial_sequence('fg_recipe_items','id'))::int AS id
      FROM generate_series(1,${items.length}) AS ordinal
      ORDER BY ordinal
    `);
    const itemTuples = items.map((item, index) => {
      const id = allocated[index]?.id;
      if (id === undefined) throw new Error("Alokasi urutan bahan gagal");
      return Prisma.sql`(${id},${item.fg_id},${item.rm_id},${item.quantity}::numeric,${item.use_size_calc},NOW() AT TIME ZONE 'UTC',NOW() AT TIME ZONE 'UTC')`;
    });
    for (let offset = 0; offset < itemTuples.length; offset += 500) {
      await tx.$executeRaw(Prisma.sql`
        INSERT INTO "fg_recipe_items" (id,fg_id,rm_id,quantity,use_size_calc,created_at,updated_at)
        VALUES ${Prisma.join(itemTuples.slice(offset, offset + 500))}
      `);
    }
  }

  const completed = [
    ...valid.map((group) => ({
      import_id: importId,
      fg_code: group.fg_code,
      outcome: (stateByFg.get(group.fg_id ?? "")?.item_count ?? 0) === 0
        ? "created"
        : mode === "replace" ? "replaced" : "appended",
      row_count: group.row_numbers.length,
      reasons: [],
    })),
    ...skipped.map((group) => ({
      import_id: importId,
      fg_code: group.fg_code,
      outcome: "skipped",
      row_count: group.row_count,
      reasons: group.reasons,
    })),
  ];
  return completed.map((group) => RecipeImportGroupResultSchema.parse(group));
};

export const applyRecipeImportChunk = async (
  importId: string,
  groups: RecipeImportChunk,
  mode: RecipeImportModeDTO,
  actorEmail: string,
): Promise<RecipeImportGroupResultDTO[]> => {
  if (groups.length === 0) return [];
  const payload = FGRecipeImportJobPayloadSchema.parse({
    import_id: importId,
    actor_email: actorEmail,
    mode,
    payload_hash: "0".repeat(64),
    total_fg: groups.length,
    total_rows: groups.reduce((total, group) => total + group.row_numbers.length, 0),
    orphan_rows: 0,
    orphan_errors: [],
  });
  let results: RecipeImportGroupResultDTO[] = [];
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw<Array<{ locked: string }>>(Prisma.sql`
      SELECT pg_advisory_xact_lock(hashtextextended(${importId},0))::text AS locked
    `);
    const completed = await getImportGroups(payload);
    const completedCodes = new Set(completed.map((group) => group.fg_code));
    const pending = groups.filter((group) => !completedCodes.has(group.fg_code));
    if (pending.length === 0) return;
    results = await applyPendingRecipeGroups(tx, importId, pending, mode, actorEmail);
    await saveImportGroups(payload, [...completed, ...results]);
  }, { maxWait: 10_000, timeout: 120_000 });
  return results;
};

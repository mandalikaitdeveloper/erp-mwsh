import { Prisma } from "@prisma/client";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { generateUniqueFGSlugs } from "../../../../../../lib/fg-slug.js";
import { PRODEV_OPEN_FG_MESSAGE, findOpenProdevMemberFgIds } from "../../../shared/prodev-member.shared.js";
import type { ItemActor, ItemRoleFlags } from "../../../shared/item-access.shared.js";
import { findFractionalObligationItems } from "../../../shared/item-role.shared.js";
import {
    IMPORT_ROW_MESSAGE,
    decideImportRow,
    lockImportTargets,
    matchImportRows,
    readFragranceLinkedItems,
    type ImportTarget,
} from "../../../shared/item-import.shared.js";

export function chunkArray<T>(arr: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < arr.length; i += size) {
        chunks.push(arr.slice(i, i + size));
    }
    return chunks;
}

export type BulkFGRow = {
    slug: string | null;
    sku: string;
    name: string;
    gender: "UNISEX" | "MEN" | "WOMEN";
    category_id: number | null;
    size_id: number;
    unit_id: number | null;
    safety_percentage: number;
    distribution_percentage: number;
    is_others: boolean | undefined;
    z_value: number | null;
    lead_time: number | null;
    updated_by: string;
};

/** A saved row with the roles before and after it, for the sheet jobs (IM20). */
export type SavedFGRow = {
    id: string;
    sku: string;
    slug: string;
    op: "insert" | "update";
    revived: boolean;
    role_added: boolean;
    before: ItemRoleFlags;
    after: ItemRoleFlags;
};
export type SkippedFGRow = { sku: string; reason: string };
export type BulkUpsertFGResult = { saved: SavedFGRow[]; skipped: SkippedFGRow[] };

const FRAGRANCE_FORBIDDEN = "Tidak memiliki akses untuk mengubah material ini.";
const NO_ROLE: ItemRoleFlags = { fg_role: false, rm_role: false };

type PlannedUpdate = { row: BulkFGRow; target: ImportTarget; addRole: boolean; revive: boolean; after: ItemRoleFlags };

/**
 * FG import of one chunk on the item master (plan T6). Order: match the rows, lock every matched item
 * in one sorted statement and read its roles (IM4), decide each row (decideImportRow: AB6, AB10, AB18),
 * run the guards that need data (BR12 Prodev, IM19 fragrance, IM9 fractional obligation), reserve the
 * SKU of each new item (IM1), then write `items`, `finish_good_details`, and the forecast parameters.
 * A refused row is skipped with its reason; the other rows of the chunk save. No old table is written (IM16).
 */
export async function bulkUpsertFG(
    tx: Prisma.TransactionClient,
    input: BulkFGRow[],
    mode: "skip" | "update",
    actor: ItemActor,
): Promise<BulkUpsertFGResult> {
    const skipped: SkippedFGRow[] = [];
    if (input.length === 0) return { saved: [], skipped };

    const idOf = await matchImportRows(tx, input, "FG");
    const targets = await lockImportTargets(tx, input.flatMap((row) => idOf(row) ?? []));

    const creates: BulkFGRow[] = [];
    const updates: PlannedUpdate[] = [];
    for (const row of input) {
        const id = idOf(row);
        const target = id ? targets.get(id) : undefined;
        if (row.slug && !target) {
            skipped.push({ sku: row.sku, reason: "SLUG tidak dikenal" });
            continue;
        }
        // A slug match is authoritative: the SKU of the item stays (IM1a; the preview already refuses such a row).
        const decision = decideImportRow("FG", target, mode, actor, row);
        if (decision.kind === "create") creates.push(row);
        else if (decision.kind === "update") updates.push({ row, ...decision });
        else skipped.push({ sku: row.sku, reason: decision.reason });
    }

    const allowed = await guardUpdates(tx, updates, actor, skipped);
    const created = await insertNewItems(tx, creates, skipped);
    const updated = await updateItems(tx, allowed);
    const saved = [...created, ...updated];
    if (saved.length === 0) return { saved, skipped };

    const createBySku = new Map(creates.map((row) => [row.sku, row]));
    const rowById = new Map<string, BulkFGRow>([
        ...created.map((item) => [item.id, createBySku.get(item.sku)!] as const),
        ...allowed.map((plan) => [plan.target.id, plan.row] as const),
    ]);
    const withRows = saved.map((item) => ({ id: item.id, row: rowById.get(item.id)! }));
    await upsertFGDetails(tx, withRows);
    await upsertFGForecastParams(tx, withRows);
    return { saved, skipped };
}

/** BR12, IM19, IM9: the guards that read data, after the item lock. One read each (D09). */
const guardUpdates = async (
    tx: Prisma.TransactionClient,
    updates: PlannedUpdate[],
    actor: ItemActor,
    skipped: SkippedFGRow[],
): Promise<PlannedUpdate[]> => {
    if (updates.length === 0) return [];
    const ids = updates.map((plan) => plan.target.id);
    const openProdev = await findOpenProdevMemberFgIds(tx, ids);
    const fragrance = actor.can(PERMISSIONS.supplier.fragranceRead) ? new Set<string>() : await readFragranceLinkedItems(tx, ids);
    // Only rows that add the FG role need the fractional check; one batched read for all of them.
    const fractional = await findFractionalObligationItems(tx, updates.filter((plan) => plan.addRole).map((plan) => plan.target.id));
    const allowed: PlannedUpdate[] = [];
    for (const plan of updates) {
        const reason = openProdev.has(plan.target.id)
            ? PRODEV_OPEN_FG_MESSAGE
            : fragrance.has(plan.target.id)
                ? FRAGRANCE_FORBIDDEN
                : plan.addRole && fractional.has(plan.target.id)
                    ? IMPORT_ROW_MESSAGE.fractional
                    : null;
        if (reason) skipped.push({ sku: plan.row.sku, reason });
        else allowed.push(plan);
    }
    return allowed;
};

/** IM1: the registry PK reserves each new SKU; a SKU already reserved (Trash, cleaned item, a parallel import) is skipped. */
const insertNewItems = async (
    tx: Prisma.TransactionClient,
    rows: BulkFGRow[],
    skipped: SkippedFGRow[],
): Promise<SavedFGRow[]> => {
    if (rows.length === 0) return [];
    const ids = rows.map(() => crypto.randomUUID());
    const reserved = await tx.$queryRaw<Array<{ sku: string }>>`
        INSERT INTO item_sku_registry (sku, item_id)
        SELECT * FROM unnest(${rows.map((row) => row.sku)}::text[], ${ids}::text[])
        ON CONFLICT (sku) DO NOTHING
        RETURNING sku
    `;
    const reservedSkus = new Set(reserved.map((row) => row.sku));
    const accepted = rows.flatMap((row, index) => {
        if (reservedSkus.has(row.sku)) {
            reservedSkus.delete(row.sku);
            return [{ row, id: ids[index]! }];
        }
        skipped.push({ sku: row.sku, reason: IMPORT_ROW_MESSAGE.skuTaken });
        return [];
    });
    if (accepted.length === 0) return [];

    // IM21: a new slug skips every item slug and every legacy slug.
    const slugs = await generateUniqueFGSlugs(tx, accepted.map(({ row }) => row.name));
    const values = accepted.map(({ row, id }, index) => Prisma.sql`(
        ${id}, ${row.sku}, ${slugs[index]!}, ${row.name}, ${row.category_id}::int, ${row.unit_id}::int,
        ${row.is_others ?? false}, ${row.updated_by}, (NOW() AT TIME ZONE 'UTC'), (NOW() AT TIME ZONE 'UTC')
    )`);
    await tx.$executeRaw`
        INSERT INTO items (id, sku, slug, name, category_id, unit_id, is_others, updated_by, created_at, updated_at)
        VALUES ${Prisma.join(values)}
    `;
    return accepted.map(({ row, id }, index) => ({
        id,
        sku: row.sku,
        slug: slugs[index]!,
        op: "insert" as const,
        revived: false,
        role_added: false,
        before: NO_ROLE,
        after: { fg_role: true, rm_role: false },
    }));
};

/** Shared fields of matched items; a revived item leaves Trash (deleted_at = NULL). */
const updateItems = async (tx: Prisma.TransactionClient, plans: PlannedUpdate[]): Promise<SavedFGRow[]> => {
    if (plans.length === 0) return [];
    const values = plans.map(({ row, target }) => Prisma.sql`(
        ${target.id}, ${row.name}, ${row.category_id}::int, ${row.unit_id}::int, ${row.is_others ?? null}::boolean, ${row.updated_by}
    )`);
    await tx.$executeRaw`
        UPDATE items SET
            name        = v.name,
            category_id = v.category_id,
            unit_id     = v.unit_id,
            is_others   = COALESCE(v.is_others, items.is_others),
            updated_by  = v.updated_by,
            updated_at  = (NOW() AT TIME ZONE 'UTC'),
            deleted_at  = NULL
        FROM (VALUES ${Prisma.join(values)}) AS v(id, name, category_id, unit_id, is_others, updated_by)
        WHERE items.id = v.id
    `;
    return plans.map(({ target, addRole, revive, after }) => ({
        id: target.id,
        sku: target.sku,
        slug: target.slug,
        op: "update" as const,
        revived: revive,
        role_added: addRole,
        before: { fg_role: target.fg_role, rm_role: target.rm_role },
        after,
    }));
};

/** The FG role row: created, re-activated (removed_at = NULL, IM6), or updated. */
const upsertFGDetails = async (tx: Prisma.TransactionClient, rows: Array<{ id: string; row: BulkFGRow }>): Promise<void> => {
    const values = rows.map(({ id, row }) => Prisma.sql`(${id}, CAST(${row.gender} AS "GENDER"), ${row.size_id}::int, (NOW() AT TIME ZONE 'UTC'), (NOW() AT TIME ZONE 'UTC'))`);
    await tx.$executeRaw`
        INSERT INTO finish_good_details (item_id, gender, size_id, created_at, updated_at)
        VALUES ${Prisma.join(values)}
        ON CONFLICT (item_id) DO UPDATE SET
            gender     = EXCLUDED.gender,
            size_id    = EXCLUDED.size_id,
            removed_at = NULL,
            updated_at = (NOW() AT TIME ZONE 'UTC')
    `;
};

const upsertFGForecastParams = async (tx: Prisma.TransactionClient, rows: Array<{ id: string; row: BulkFGRow }>): Promise<void> => {
    const values = rows.map(({ id, row }) => Prisma.sql`(
        ${id}, ${row.safety_percentage}, ${row.distribution_percentage}, ${row.z_value}, ${row.lead_time}::int, (NOW() AT TIME ZONE 'UTC'), (NOW() AT TIME ZONE 'UTC')
    )`);
    await tx.$executeRaw`
        INSERT INTO finish_good_forecast_params
            (fg_id, safety_percentage, distribution_percentage, z_value, lead_time, created_at, updated_at)
        VALUES ${Prisma.join(values)}
        ON CONFLICT (fg_id) DO UPDATE SET
            safety_percentage       = EXCLUDED.safety_percentage,
            distribution_percentage = EXCLUDED.distribution_percentage,
            z_value   = COALESCE(EXCLUDED.z_value,   finish_good_forecast_params.z_value),
            lead_time = COALESCE(EXCLUDED.lead_time, finish_good_forecast_params.lead_time),
            updated_at = (NOW() AT TIME ZONE 'UTC')
    `;
};

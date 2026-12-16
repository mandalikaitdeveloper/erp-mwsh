import { Prisma } from "@prisma/client";
import {
    ProductionRecipeImportGroupResultSchema,
    type ProductionRecipeImportGroupResultDTO,
    type ProductionRecipeImportIssueDTO,
} from "@erp/shared/production/recipe/import/import.schema";
import prisma from "../../../../../../config/prisma.js";
import { ValidationError } from "../../../../../../lib/errors.js";
import { PRODUCTION_RECIPE_GRAPH, takeDomainLock } from "../../../../../../lib/locks.js";
import {
    componentRefusals,
    conversionIdsOf,
    findOpenProdevMembers,
    lockConversionsInOrder,
    lockItemsInOrder,
    normalizeLineUnits,
    prodevManagedReason,
    readConversionTrees,
    readReachableLoopEdges,
    type ConversionTrees,
    type LockedItem,
    type LoopEdge,
    type OpenProdevMembership,
    type RecipeLineReason,
    type UnitRefusal,
} from "../../../../../../lib/recipe-write.js";
import { appendLineLimitMessage, cycleThrough, isOverAppendLimit, isOverLineLimit, lineLimitMessage } from "../import-classify.shared.js";
import { markedGroupIds } from "../../../../../../lib/recipe-import-marker.js";
import type { ProductionRecipeImportJobPayloadDTO, ProductionRecipeImportSnapshotGroupDTO } from "../import.schema.js";

// Writes of one import chunk (docs/modules/production/recipe/flow.md → Import, step 3). One transaction per chunk:
// the advisory lock, the item rows in id order, the re-check of every group, the loop walk, and batched writes.
// The statement count depends on the chunk shape, never on the number of rows (D09).

type Tx = Prisma.TransactionClient;
type ImportGroup = ProductionRecipeImportSnapshotGroupDTO;
type ImportGroupResult = ProductionRecipeImportGroupResultDTO;
type Issue = ProductionRecipeImportIssueDTO;
// A group that can write: no row error, at least one line, and an FG item (BR17).
export type WritableGroup = ImportGroup & { fg_item_id: string };

const TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 120_000 };
const STATEMENT_BATCH = 500;

const COMPONENT_MESSAGE: Record<RecipeLineReason, (sku: string) => string> = {
    UNKNOWN: (sku) => `Bahan baku '${sku}' tidak ditemukan atau tidak valid`,
    SELF: (sku) => `Bahan baku '${sku}' tidak boleh sama dengan FG`,
    TRASHED: (sku) => `Bahan baku '${sku}' ada di Sampah`,
    OTHERS: (sku) => `Bahan baku '${sku}' tidak valid`,
    NOT_BOUGHT: (sku) => `Item '${sku}' belum boleh menjadi bahan baku: Rencanakan Pembelian tidak aktif`,
};

const issueAt = (rowNumber: number, message: string): Issue => ({ row_number: rowNumber, message });

// BR45, AC102: the preview checked the unit of each line against the conversion it read. The worker checks it again under the locks.
const unitMessage = (sku: string): string => `Satuan tidak ada di konversi ${sku}`;

const unique = <T>(values: readonly T[]): T[] => [...new Set(values)];

const inBatches = <T>(rows: readonly T[]): T[][] => {
    const batches: T[][] = [];
    for (let offset = 0; offset < rows.length; offset += STATEMENT_BATCH) {
        batches.push(rows.slice(offset, offset + STATEMENT_BATCH));
    }
    return batches;
};

export const isWritableGroup = (group: ImportGroup): group is WritableGroup =>
    group.errors.length === 0 && group.items.length > 0 && group.fg_item_id !== null;

/** Groups of about `targetRows` rows, in file order. A group larger than the target stands alone. */
export const chunkRecipeGroups = (groups: WritableGroup[], targetRows = 500): WritableGroup[][] => {
    if (!Number.isInteger(targetRows) || targetRows < 1) throw new RangeError("targetRows harus berupa bilangan bulat positif");
    const chunks: WritableGroup[][] = [];
    let current: WritableGroup[] = [];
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

const resultOf = (group: ImportGroup, outcome: ImportGroupResult["outcome"], reasons: Issue[]): ImportGroupResult =>
    ProductionRecipeImportGroupResultSchema.parse({
        fg_sku: group.fg_sku,
        outcome,
        row_count: group.row_numbers.length,
        reasons,
        warnings: group.warnings,
    });

/** A group that never reaches the database: row errors of the preview, or a pair-only file (BR29, AC47). */
export const settledWithoutWrite = (group: ImportGroup): ImportGroupResult => {
    const pairOnly = group.errors.length === 0 && group.items.length === 0 && group.warnings.length > 0;
    const reasons = group.errors.length > 0
        ? group.errors
        : pairOnly
            ? []
            : group.row_numbers.map((row) => issueAt(row, "Grup tidak memiliki baris bahan yang valid"));
    return resultOf(group, "skipped", reasons);
};

// The re-check under the lock (flow.md → Import, step 3.2): the FG item, the own-item line, the components.
const refusalsOf = (group: WritableGroup, locked: Map<string, LockedItem>, managed: ReadonlyMap<string, OpenProdevMembership>): Issue[] => {
    // S9a BR14: an FG item that joined an OPEN Projection after the preview is a row error with the Prodev reason.
    const membership = managed.get(group.fg_item_id);
    if (membership) return group.row_numbers.map((row) => issueAt(row, prodevManagedReason(membership)));
    const fg = locked.get(group.fg_item_id);
    if (!fg || fg.type !== "FG" || fg.deleted_at !== null || fg.status === "NEW_LAUNCHING") {
        return group.row_numbers.map((row) => issueAt(row, `FG '${group.fg_sku}' tidak lagi tersedia`));
    }
    // F2: a snapshot made before the line limit still refuses the group at execute.
    if (isOverLineLimit(group)) return group.row_numbers.map((row) => issueAt(row, lineLimitMessage));
    if (group.warnings.length > 0 && !fg.plan_purchase) {
        return group.warnings.map((warning) =>
            issueAt(warning.row_number, `Baris pasangan '${group.fg_sku}' tidak boleh dipakai: Rencanakan Pembelian tidak aktif`));
    }
    return componentRefusals(group.fg_item_id, group.items, locked).flatMap((refusal) => {
        const line = group.items[refusal.index];
        return line ? [issueAt(line.row_number, COMPONENT_MESSAGE[refusal.reason](line.rm_sku))] : [];
    });
};

type UnitCheck = { refusals: Issue[]; group: WritableGroup };

// BR38 under the locks (AC102): each line unit must still be a unit of its component. Reuses the save check; a unit equal to
// the item unit, which can change after the preview, is stored as null. The group that returns is the one to write.
const checkUnits = (group: WritableGroup, locked: Map<string, LockedItem>, trees: ConversionTrees): UnitCheck => {
    try {
        const lines = normalizeLineUnits(
            group.items.map((line) => ({ component_item_id: line.component_item_id, quantity: line.quantity, unit_id: line.unit_id ?? null })),
            locked,
            trees,
        );
        return { refusals: [], group: { ...group, items: group.items.map((line, index) => ({ ...line, unit_id: lines[index]?.unit_id ?? null })) } };
    } catch (error) {
        if (!(error instanceof ValidationError) || error.code !== "INVALID_RECIPE_UNIT") throw error;
        const lines = (error.details as { lines: UnitRefusal[] }).lines;
        return {
            refusals: lines.flatMap(({ index }) => {
                const line = group.items[index];
                return line ? [issueAt(line.row_number, unitMessage(line.rm_sku))] : [];
            }),
            group,
        };
    }
};

// BR19 under the lock: an Append group whose stored lines and file lines exceed the limit is a row error (the file group
// alone is checked in refusalsOf, F2). Replace drops the stored lines, so it has no total to check.
const appendLimitOf = (
    mode: ProductionRecipeImportJobPayloadDTO["mode"],
    group: WritableGroup,
    lineCounts: ReadonlyMap<string, number>,
): Issue[] => {
    if (mode !== "append" || isOverLineLimit(group)) return [];
    return isOverAppendLimit(lineCounts.get(group.fg_item_id) ?? 0, group)
        ? group.row_numbers.map((row) => issueAt(row, appendLineLimitMessage))
        : [];
};

const outcomeOf = (mode: ProductionRecipeImportJobPayloadDTO["mode"], existingLines: number): ImportGroupResult["outcome"] => {
    if (existingLines === 0) return "created";
    return mode === "replace" ? "replaced" : "appended";
};

// The stored graph as adjacency lists. A graph edge of an FG item is its stored lines (flow.md → Loop check).
const graphOf = (stored: readonly LoopEdge[]): Map<string, string[]> => {
    const graph = new Map<string, string[]>();
    for (const edge of stored) graph.set(edge.from_id, [...(graph.get(edge.from_id) ?? []), edge.to_id]);
    return graph;
};

const skuNamesOf = (stored: readonly LoopEdge[], groups: readonly WritableGroup[]): Map<string, string> => {
    const names = new Map<string, string>();
    for (const edge of stored) {
        names.set(edge.from_id, edge.from_sku);
        names.set(edge.to_id, edge.to_sku);
    }
    for (const group of groups) {
        names.set(group.fg_item_id, group.fg_sku);
        for (const line of group.items) names.set(line.component_item_id, line.rm_sku);
    }
    return names;
};

const countLinesOf = async (tx: Tx, fgIds: string[]): Promise<Map<string, number>> => {
    const rows = await tx.$queryRaw<Array<{ recipe_item_id: string; lines: number }>>`
        SELECT recipe_item_id, COUNT(*)::int AS lines
        FROM production_recipe_lines
        WHERE recipe_item_id = ANY(${fgIds}::text[])
        GROUP BY recipe_item_id`;
    return new Map(rows.map((row) => [row.recipe_item_id, row.lines]));
};

type Decision = { results: ImportGroupResult[]; accepted: WritableGroup[] };

// Walks the groups in file order. A group that closes a loop with the stored graph and the groups accepted before it is skipped (BR34).
const decideGroups = (
    payload: ProductionRecipeImportJobPayloadDTO,
    groups: readonly WritableGroup[],
    locked: Map<string, LockedItem>,
    stored: readonly LoopEdge[],
    lineCounts: ReadonlyMap<string, number>,
    trees: ConversionTrees,
    managed: ReadonlyMap<string, OpenProdevMembership>,
): Decision => {
    const graph = graphOf(stored);
    const names = skuNamesOf(stored, groups);
    const results: ImportGroupResult[] = [];
    const accepted: WritableGroup[] = [];
    for (const group of groups) {
        const refusals = [...refusalsOf(group, locked, managed), ...appendLimitOf(payload.mode, group, lineCounts)];
        // The unit check follows the component check: a refused component has no unit options to read.
        const unitCheck = refusals.length === 0 ? checkUnits(group, locked, trees) : { refusals: [], group };
        refusals.push(...unitCheck.refusals);
        if (refusals.length > 0) {
            results.push(resultOf(group, "skipped", refusals));
            continue;
        }
        const written = unitCheck.group;
        const fgId = written.fg_item_id;
        const previous = graph.get(fgId);
        const incoming = written.items.map((line) => line.component_item_id);
        // Replace drops the stored lines of the FG item; Append keeps them (BR19).
        graph.set(fgId, payload.mode === "replace" ? incoming : [...(previous ?? []), ...incoming]);
        const chain = cycleThrough(fgId, graph);
        if (chain) {
            if (previous === undefined) graph.delete(fgId);
            else graph.set(fgId, [...previous]);
            const message = `Resep berputar: ${chain.map((id) => names.get(id) ?? id).join(" → ")}`;
            results.push(resultOf(group, "skipped", group.row_numbers.map((row) => issueAt(row, message))));
            continue;
        }
        accepted.push(written);
        results.push(resultOf(written, outcomeOf(payload.mode, lineCounts.get(fgId) ?? 0), []));
    }
    return { results, accepted };
};

// Header upsert: a new recipe gets no description; an existing one keeps its description (BR19).
const upsertHeaders = async (tx: Tx, actorEmail: string, accepted: readonly WritableGroup[]): Promise<void> => {
    const tuples = accepted.map((group) => Prisma.sql`(${group.fg_item_id}, 'FG', NULL, ${actorEmail}, ${actorEmail}, NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC')`);
    for (const batch of inBatches(tuples)) {
        await tx.$executeRaw(Prisma.sql`
            INSERT INTO "production_recipes" (item_id, item_type, description, created_by, updated_by, created_at, updated_at)
            VALUES ${Prisma.join(batch)}
            ON CONFLICT (item_id) DO UPDATE SET
                updated_by = EXCLUDED.updated_by,
                updated_at = EXCLUDED.updated_at`);
    }
};

// Lines in file order: the ids come from the sequence in row order, so the saved order is the file order.
const insertLines = async (tx: Tx, accepted: readonly WritableGroup[]): Promise<void> => {
    const lines = accepted
        .flatMap((group) => group.items.map((item) => ({
            fgId: group.fg_item_id,
            componentId: item.component_item_id,
            quantity: item.quantity,
            unitId: item.unit_id ?? null,
            flag: item.use_size_calc,
            row: item.row_number,
        })))
        .sort((left, right) => left.row - right.row);
    if (lines.length === 0) return;
    const allocated = await tx.$queryRaw<Array<{ ordinal: number; id: number }>>`
        SELECT ordinal::int AS ordinal, nextval(pg_get_serial_sequence('production_recipe_lines', 'id'))::int AS id
        FROM generate_series(1, ${lines.length}::int) AS ordinal
        ORDER BY ordinal`;
    const tuples = lines.map((line, index) => {
        const id = allocated[index]?.id;
        if (id === undefined) throw new Error("Alokasi urutan bahan gagal");
        return Prisma.sql`(${id}, ${line.fgId}, ${line.componentId}, ${line.quantity}::numeric, ${line.unitId}::int, ${line.flag}, NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC')`;
    });
    for (const batch of inBatches(tuples)) {
        await tx.$executeRaw(Prisma.sql`
            INSERT INTO "production_recipe_lines" (id, recipe_item_id, component_item_id, quantity, unit_id, use_size_calc, created_at, updated_at)
            VALUES ${Prisma.join(batch)}`);
    }
};

// Writes the accepted groups: Replace deletes their old lines, then the headers, the lines, and one version bump (BR33, no check).
const writeAccepted = async (tx: Tx, payload: ProductionRecipeImportJobPayloadDTO, accepted: readonly WritableGroup[]): Promise<void> => {
    const fgIds = accepted.map((group) => group.fg_item_id);
    await upsertHeaders(tx, payload.actor_email, accepted);
    if (payload.mode === "replace") {
        await tx.productionRecipeLine.deleteMany({ where: { recipe_item_id: { in: fgIds } } });
    }
    await insertLines(tx, accepted);
    // F1: one marker per written group. A retry after a failed Redis write skips these groups (applyProductionRecipeChunk).
    await tx.productionRecipeImportGroup.createMany({
        data: accepted.map((group) => ({ import_id: payload.import_id, fg_item_id: group.fg_item_id })),
    });
    await tx.item.updateMany({
        where: { id: { in: fgIds } },
        data: { version: { increment: 1 }, updated_by: payload.actor_email },
    });
};

/**
 * Applies one chunk of writable groups in one transaction. Returns one result per group, in file order.
 * The caller stores the results after the commit, so a rolled-back chunk never counts as done.
 */
export const applyProductionRecipeChunk = async (
    payload: ProductionRecipeImportJobPayloadDTO,
    groups: readonly WritableGroup[],
): Promise<ImportGroupResult[]> => {
    if (groups.length === 0) return [];
    let results: ImportGroupResult[] = [];
    await prisma.$transaction(async (tx) => {
        // flow.md → Lock order: the advisory lock first, then the item rows in id order.
        await takeDomainLock(tx, PRODUCTION_RECIPE_GRAPH);
        const fgIds = unique(groups.map((group) => group.fg_item_id));
        const componentIds = unique(groups.flatMap((group) => group.items.map((line) => line.component_item_id)));
        const locked = await lockItemsInOrder(tx, unique([...fgIds, ...componentIds]));
        // F1 (flow.md → F1 delta → Import): the conversions of the locked items, `FOR SHARE` in id order after the item rows, then one levels read.
        const conversionIds = conversionIdsOf(locked.values());
        await lockConversionsInOrder(tx, conversionIds);
        const trees = await readConversionTrees(tx, conversionIds);
        const stored = await readReachableLoopEdges(tx, unique([...fgIds, ...componentIds]));
        const lineCounts = await countLinesOf(tx, fgIds);
        // F1: a group with a marker is already written by an earlier run. It is not decided and not written again.
        const done = await markedGroupIds(tx, payload.import_id, fgIds);
        // S9a BR14: after the item row locks, in its own statement: a member of an OPEN Projection is refused.
        const managed = await findOpenProdevMembers(tx, fgIds);
        const decision = decideGroups(payload, groups.filter((group) => !done.has(group.fg_item_id)), locked, stored, lineCounts, trees, managed);
        results = mergeInFileOrder(payload.mode, groups, done, decision.results);
        if (decision.accepted.length > 0) await writeAccepted(tx, payload, decision.accepted);
    }, TRANSACTION_OPTIONS);
    return results;
};

// The results in file order. A done group reports its write; the outcome is the mode, because the first run's split
// of created and appended is not stored (the marker holds no outcome). Decided results come in the order of the input.
const mergeInFileOrder = (
    mode: ProductionRecipeImportJobPayloadDTO["mode"],
    groups: readonly WritableGroup[],
    done: ReadonlySet<string>,
    decided: readonly ImportGroupResult[],
): ImportGroupResult[] => {
    let next = 0;
    return groups.map((group) => {
        if (done.has(group.fg_item_id)) return resultOf(group, mode === "replace" ? "replaced" : "appended", []);
        const result = decided[next];
        next += 1;
        if (!result) throw new Error("Hasil keputusan grup tidak lengkap");
        return result;
    });
};

import type { UnitOption } from "@erp/shared/lib/unit-ratio";
import { prodevManagedReason, type OpenProdevMembership } from "../../../../../lib/recipe-write.js";
import {
    ProductionRecipeImportRowSchema,
    type ProductionRecipeImportIssueDTO,
    type ProductionRecipeImportPreviewRowDTO,
} from "@erp/shared/production/recipe/import/import.schema";
import { PRODUCTION_RECIPE_MAX_LINES } from "@erp/shared/production/recipe/recipe.schema";
import type { ParsedProductionRecipeCsvRow } from "./import-parse.shared.js";
import type { ProductionRecipeImportSnapshotGroupDTO } from "./import.schema.js";

// README S22 and the save schema: a recipe holds at most PRODUCTION_RECIPE_MAX_LINES lines (F2).
export const lineLimitMessage = `Resep maksimal ${PRODUCTION_RECIPE_MAX_LINES} bahan`;
export const isOverLineLimit = (group: { items: readonly unknown[] }): boolean => group.items.length > PRODUCTION_RECIPE_MAX_LINES;

// BR19: Append keeps the stored lines, so the recipe after the import holds both. The worker checks this under the lock,
// because only the execute knows the mode (the preview does not).
export const appendLineLimitMessage = `Resep maksimal ${PRODUCTION_RECIPE_MAX_LINES} bahan termasuk bahan yang sudah ada`;
export const isOverAppendLimit = (existingLines: number, group: { items: readonly unknown[] }): boolean =>
    existingLines + group.items.length > PRODUCTION_RECIPE_MAX_LINES;

// Pure rules of the recipe import preview (README BR17, BR18, BR29, BR34). This file reads no database:
// the service reads the items and the stored graph, then calls these functions (flow.md → Import).

const FG_SKU_MAX_LENGTH = 255;
const FLAG_MESSAGE = "Kolom USE SIZE CALC harus TRUE atau FALSE";

export type ImportItem = {
    id: string;
    sku: string;
    type: "FG" | "RM";
    status: "ACTIVE" | "DISCONTINUE" | "NEW_LAUNCHING";
    deleted_at: Date | null;
    is_others: boolean;
    plan_purchase: boolean;
    // F1: the item unit and its conversion decide the units of a UNIT cell (BR38, BR45).
    unit_id: number;
    unit_conversion_id: number | null;
    unit: { name: string };
};

export type ImportLine = {
    component_item_id: string;
    rm_sku: string;
    quantity: number;
    // BR45: the resolved line unit; null is the item unit.
    unit_id: number | null;
    use_size_calc: boolean;
    row_number: number;
};

export type ImportGroup = {
    fg_sku: string;
    fg_item_id: string | null;
    row_numbers: number[];
    items: ImportLine[];
    rows: ProductionRecipeImportPreviewRowDTO[];
};

export type ImportClassification = {
    rows: ProductionRecipeImportPreviewRowDTO[];
    groups: ImportGroup[];
    orphan_errors: ProductionRecipeImportIssueDTO[];
};

/** One stored recipe line, read by the service for the loop check (flow.md → Import, step 1). */
export type StoredRecipeEdge = { from_id: string; from_sku: string; to_id: string; to_sku: string };

type RowEntry = {
    row: ProductionRecipeImportPreviewRowDTO;
    fgSku: string;
    rmSku: string;
    quantity: number | null;
    flag: boolean | null;
    unitText: string;
    fieldMessages: string[];
};

type RowDecision = { messages: string[]; warning: string | null; line: ImportLine | null };

const QuantityAndFlagSchema = ProductionRecipeImportRowSchema.pick({ QUANTITY: true, "USE SIZE CALC": true });

const issueAt = (rowNumber: number, message: string): ProductionRecipeImportIssueDTO => ({ row_number: rowNumber, message });

// BR18: the quantity and the flag use the shared row schema, so the preview and the worker read one rule.
const readQuantityAndFlag = (quantityText: string, flagText: string): Pick<RowEntry, "quantity" | "flag" | "fieldMessages"> => {
    const parsed = QuantityAndFlagSchema.safeParse({ QUANTITY: quantityText, "USE SIZE CALC": flagText });
    if (parsed.success) {
        return { quantity: parsed.data.QUANTITY, flag: parsed.data["USE SIZE CALC"], fieldMessages: [] };
    }
    const messages = new Set<string>();
    for (const issue of parsed.error.issues) {
        if (issue.path[0] === "USE SIZE CALC") messages.add(FLAG_MESSAGE);
        else if (issue.path[0] === "QUANTITY") messages.add(issue.message);
    }
    return { quantity: null, flag: null, fieldMessages: [...messages] };
};

type UnitResolution = { unit_id: number | null; message: null } | { unit_id: null; message: string };

// F3 (H03, S22): a row message echoes at most 60 characters of a UNIT cell, so a long cell cannot grow the message.
const ECHOED_CELL_LIMIT = 60;
const echoedCell = (cell: string): string =>
    cell.length > ECHOED_CELL_LIMIT ? `${cell.slice(0, ECHOED_CELL_LIMIT)}…` : cell;

// BR45: an empty cell is the item unit. A cell matches an option name, trimmed and case-insensitive. The item unit is stored as null.
const resolveUnit = (cell: string, component: ImportItem, options: readonly UnitOption[]): UnitResolution => {
    if (cell.length === 0) return { unit_id: null, message: null };
    const wanted = cell.toLowerCase();
    const option = options.find((entry) => entry.name.trim().toLowerCase() === wanted);
    if (!option) return { unit_id: null, message: `Satuan '${echoedCell(cell)}' tidak ada di konversi ${component.sku}` };
    return { unit_id: option.unit_id === component.unit_id ? null : option.unit_id, message: null };
};

// BR17, BR18: the FG item must be a live FG item that is not NEW_LAUNCHING (BR5).
// S9a BR14: a member of an OPEN Projection answers with the Prodev reason, not the NEW_LAUNCHING one (it is both).
const fgProblem = (sku: string, fg: ImportItem | undefined, managed: ReadonlyMap<string, OpenProdevMembership>): string | null => {
    if (!fg) return `FG dengan SKU '${sku}' tidak ditemukan`;
    if (fg.type !== "FG") return `SKU '${sku}' bukan item FG`;
    if (fg.deleted_at !== null) return `FG '${sku}' ada di Sampah`;
    const membership = managed.get(fg.id);
    if (membership) return prodevManagedReason(membership);
    if (fg.status === "NEW_LAUNCHING") return `FG '${sku}' berstatus NEW_LAUNCHING, belum dapat diberi resep`;
    return null;
};

// BR6: a component is a live item with Others off; a bought FG item needs "Rencanakan Pembelian" on.
const componentProblem = (sku: string, component: ImportItem | undefined): string | null => {
    if (!component || component.deleted_at !== null || component.is_others) {
        return `Bahan baku '${sku}' tidak ditemukan atau tidak valid`;
    }
    if (component.type === "FG" && !component.plan_purchase) {
        return `Item '${sku}' belum boleh menjadi bahan baku: Rencanakan Pembelian tidak aktif`;
    }
    return null;
};

// BR29: an own-item line is a warning for a bought FG item, and an error for any other FG item.
const decideRow = (
    entry: RowEntry,
    fg: ImportItem | undefined,
    itemsBySku: ReadonlyMap<string, ImportItem>,
    unitOptions: ReadonlyMap<string, readonly UnitOption[]>,
): RowDecision => {
    const messages = [...entry.fieldMessages];
    let warning: string | null = null;
    let component: ImportItem | undefined;
    let unitId: number | null = null;
    if (entry.rmSku.length === 0) {
        messages.push("RM SKU wajib diisi");
    } else if (entry.rmSku === entry.fgSku) {
        if (fg?.type === "FG" && !fg.plan_purchase) {
            messages.push(`Baris pasangan '${entry.rmSku}' tidak boleh dipakai: Rencanakan Pembelian tidak aktif`);
        } else if (fg?.type === "FG" && fg.deleted_at === null) {
            warning = `Baris pasangan '${entry.rmSku}' dilewati karena FG ini Rencanakan Pembelian aktif`;
        }
    } else {
        component = itemsBySku.get(entry.rmSku);
        const problem = componentProblem(entry.rmSku, component);
        if (problem) {
            messages.push(problem);
        } else if (component) {
            const unit = resolveUnit(entry.unitText, component, unitOptions.get(component.id) ?? []);
            if (unit.message) messages.push(unit.message);
            else unitId = unit.unit_id;
        }
    }
    const line = messages.length === 0 && warning === null && component && entry.quantity !== null && entry.flag !== null
        ? {
            component_item_id: component.id,
            rm_sku: entry.rmSku,
            quantity: entry.quantity,
            unit_id: unitId,
            use_size_calc: entry.flag,
            row_number: entry.row.row_number,
        }
        : null;
    return { messages, warning, line };
};

/**
 * Splits the rows into groups by FG SKU and checks every row (BR17, BR18, BR29, BR45). Loops come later.
 * `unitOptions` holds the unit options of each component item id (BR43); the service reads them in one query.
 */
export const classifyImportRows = (
    csvRows: readonly ParsedProductionRecipeCsvRow[],
    itemsBySku: ReadonlyMap<string, ImportItem>,
    unitOptions: ReadonlyMap<string, readonly UnitOption[]>,
    managed: ReadonlyMap<string, OpenProdevMembership> = new Map(),
): ImportClassification => {
    const rows: ProductionRecipeImportPreviewRowDTO[] = [];
    const orphanErrors: ProductionRecipeImportIssueDTO[] = [];
    const groupsBySku = new Map<string, { group: ImportGroup; entries: RowEntry[] }>();

    for (const source of csvRows) {
        const fgSku = (source.values["FG SKU"] ?? "").trim();
        const row: ProductionRecipeImportPreviewRowDTO = {
            row_number: source.row_number,
            fg_sku: fgSku,
            rm_sku: (source.values["RM SKU"] ?? "").trim(),
            quantity_text: source.values.QUANTITY ?? "",
            unit_text: (source.values.UNIT ?? "").trim(),
            use_size_calc_text: source.values["USE SIZE CALC"] ?? "",
            status: "valid",
            errors: [],
            warnings: [],
        };
        rows.push(row);
        if (fgSku.length === 0 || fgSku.length > FG_SKU_MAX_LENGTH) {
            const orphan = issueAt(row.row_number, fgSku.length === 0 ? "FG SKU wajib diisi" : "FG SKU melebihi batas 255 karakter");
            row.errors.push(orphan);
            row.status = "skipped";
            orphanErrors.push(orphan);
            continue;
        }
        const entry: RowEntry = {
            row,
            fgSku,
            rmSku: row.rm_sku,
            unitText: row.unit_text ?? "",
            ...readQuantityAndFlag(row.quantity_text, row.use_size_calc_text),
        };
        const bucket = groupsBySku.get(fgSku) ?? {
            group: { fg_sku: fgSku, fg_item_id: null, row_numbers: [], items: [], rows: [] },
            entries: [],
        };
        bucket.entries.push(entry);
        bucket.group.row_numbers.push(row.row_number);
        groupsBySku.set(fgSku, bucket);
    }

    const groups: ImportGroup[] = [];
    for (const { group, entries } of groupsBySku.values()) {
        const fg = itemsBySku.get(group.fg_sku);
        const fgIssue = fgProblem(group.fg_sku, fg, managed);
        group.fg_item_id = fg?.type === "FG" ? fg.id : null;
        for (const entry of entries) {
            const decision = decideRow(entry, fg, itemsBySku, unitOptions);
            const messages = fgIssue ? [fgIssue, ...decision.messages] : decision.messages;
            entry.row.errors.push(...messages.map((message) => issueAt(entry.row.row_number, message)));
            if (decision.warning) entry.row.warnings.push(issueAt(entry.row.row_number, decision.warning));
            if (decision.line) group.items.push(decision.line);
            group.rows.push(entry.row);
        }
        // F2: a group over the line limit is a row error on each of its rows, so the group is skipped as a whole (BR17).
        if (isOverLineLimit(group)) {
            for (const row of group.rows) row.errors.push(issueAt(row.row_number, lineLimitMessage));
        }
        groups.push(group);
    }

    const classification = { rows, groups, orphan_errors: orphanErrors };
    settleRows(classification);
    return classification;
};

// A group with any error skips all its rows (BR17). Otherwise a row with a warning shows "warning".
const settleRows = (classification: ImportClassification): void => {
    for (const group of classification.groups) {
        const invalid = group.rows.some((row) => row.errors.length > 0);
        for (const row of group.rows) {
            row.status = invalid ? "skipped" : row.warnings.length > 0 ? "warning" : "valid";
        }
    }
};

// Candidate groups are the groups that write when the file runs: an FG item, and no row error yet.
const isCandidate = (group: ImportGroup): group is ImportGroup & { fg_item_id: string } =>
    group.fg_item_id !== null && group.rows.every((row) => row.errors.length === 0);

/** The component ids of the candidate groups. The stored-graph read starts here (BR34). */
export const candidateComponentIds = (classification: ImportClassification): string[] =>
    [...new Set(classification.groups.filter(isCandidate).flatMap((group) => group.items.map((line) => line.component_item_id)))];

/** The FG item ids of the candidate groups. Their stored lines count as replaced (the Replace reading, flow.md). */
export const candidateFgIds = (classification: ImportClassification): string[] =>
    classification.groups.filter(isCandidate).map((group) => group.fg_item_id);

// Tarjan's strongly connected components: the nodes that sit on a cycle of two or more steps (BR34).
const cyclicNodes = (adjacency: ReadonlyMap<string, string[]>): Set<string> => {
    let counter = 0;
    const order = new Map<string, number>();
    const low = new Map<string, number>();
    const onStack = new Set<string>();
    const stack: string[] = [];
    const cyclic = new Set<string>();

    const visit = (node: string): void => {
        order.set(node, counter);
        low.set(node, counter);
        counter += 1;
        stack.push(node);
        onStack.add(node);
        for (const next of adjacency.get(node) ?? []) {
            if (!order.has(next)) {
                visit(next);
                low.set(node, Math.min(low.get(node) ?? 0, low.get(next) ?? 0));
            } else if (onStack.has(next)) {
                low.set(node, Math.min(low.get(node) ?? 0, order.get(next) ?? 0));
            }
        }
        if (low.get(node) !== order.get(node)) return;
        const component: string[] = [];
        let member: string | undefined;
        do {
            member = stack.pop();
            if (member === undefined) break;
            onStack.delete(member);
            component.push(member);
        } while (member !== node);
        if (component.length > 1) for (const item of component) cyclic.add(item);
    };

    for (const node of adjacency.keys()) {
        if (!order.has(node)) visit(node);
    }
    return cyclic;
};

// The shortest chain from `start` back to `start`, as node ids: [start, ..., start] (BR34 message).
export const cycleThrough = (start: string, adjacency: ReadonlyMap<string, readonly string[]>): string[] | null => {
    const parent = new Map<string, string | null>([[start, null]]);
    const queue = [start];
    for (let head = 0; head < queue.length; head += 1) {
        const node = queue[head] ?? start;
        for (const next of adjacency.get(node) ?? []) {
            if (next === start) {
                const path = [node];
                let cursor = node;
                let previous = parent.get(cursor) ?? null;
                while (previous !== null) {
                    path.unshift(previous);
                    cursor = previous;
                    previous = parent.get(cursor) ?? null;
                }
                return [...path, start];
            }
            if (!parent.has(next)) {
                parent.set(next, node);
                queue.push(next);
            }
        }
    }
    return null;
};

/**
 * BR34: every candidate group that closes a loop becomes a row error with the chain (`Resep berputar: A → B → A`).
 * The graph is the candidate lines plus the stored lines of the other FG items. One pass; execute checks again.
 */
export const applyRecipeLoops = (classification: ImportClassification, stored: readonly StoredRecipeEdge[]): void => {
    const candidates = classification.groups.filter(isCandidate);
    const replaced = new Set(candidates.map((group) => group.fg_item_id));
    const adjacency = new Map<string, string[]>();
    const skuById = new Map<string, string>();
    const link = (fromId: string, fromSku: string, toId: string, toSku: string): void => {
        adjacency.set(fromId, [...(adjacency.get(fromId) ?? []), toId]);
        skuById.set(fromId, fromSku);
        skuById.set(toId, toSku);
    };
    for (const group of candidates) {
        for (const line of group.items) link(group.fg_item_id, group.fg_sku, line.component_item_id, line.rm_sku);
    }
    for (const edge of stored) {
        if (!replaced.has(edge.from_id)) link(edge.from_id, edge.from_sku, edge.to_id, edge.to_sku);
    }

    const cyclic = cyclicNodes(adjacency);
    for (const group of candidates) {
        if (!cyclic.has(group.fg_item_id)) continue;
        const cycle = cycleThrough(group.fg_item_id, adjacency);
        if (!cycle) continue;
        const message = `Resep berputar: ${cycle.map((id) => skuById.get(id) ?? id).join(" → ")}`;
        for (const row of group.rows) row.errors.push(issueAt(row.row_number, message));
    }
    settleRows(classification);
};

/** The snapshot groups: the public fields plus the item ids. Errors and warnings come from the rows. */
export const toSnapshotGroups = (classification: ImportClassification): ProductionRecipeImportSnapshotGroupDTO[] =>
    classification.groups.map((group) => ({
        fg_sku: group.fg_sku,
        fg_item_id: group.fg_item_id,
        row_numbers: group.row_numbers,
        items: group.items,
        errors: group.rows.flatMap((row) => row.errors),
        warnings: group.rows.flatMap((row) => row.warnings),
    }));

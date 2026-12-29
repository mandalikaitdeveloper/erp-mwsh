import { Prisma, type PurchaseOrderChangeType } from "@prisma/client";
import type { ResponsePurchaseOrderHistoryRowDTO } from "@erp/shared/purchase/po/po-draft.schema";

// Draft history rows (README BR13; data.md → History row shape). Pure helpers: the diff of two draft states, which keeps only
// the changed keys of the closed lists, and the read of a stored row into `changes[]`. The service reads the draft state
// inside its transaction and writes the row; nothing here touches the database.

/** Header keys of the closed list (data.md). `charges` and `payment_terms` hold arrays. */
export const HISTORY_HEADER_KEYS = [
    "supplier", "po_date", "currency", "exchange_rate", "exchange_rate_date", "expected_delivery_date", "notes",
    "no_additional_charges", "vat_exempt", "charges", "payment_terms",
] as const;
/** Line keys of the closed list (data.md). A line is keyed by its slug. */
export const HISTORY_LINE_KEYS = [
    "item", "unit", "ordered_qty", "unit_price", "manual_priority", "manual_reason", "override_reason", "notes", "expected_delivery_date",
] as const;

type Values = Record<string, unknown>;
/** The draft state at one moment: header values and line values by slug. Decimals are already strings (see `decimalString`). */
export type DraftSnapshot = { header: Values; lines: Record<string, Values> };
/** One side of a stored row: only the changed values. A line that exists on the other side only is `null`. */
export type DraftHistorySide = { header?: Values; lines?: Record<string, Values | null> };
export type DraftSnapshotDiff = { before: DraftHistorySide; after: DraftHistorySide };

/** A decimal as a string with the column scale, so the row keeps the exact stored value (D07). */
export const decimalString = (value: Prisma.Decimal | number | string, scale: number): string => new Prisma.Decimal(value).toFixed(scale);

/** JSON text with object keys sorted, so two values with the same content and another key order give the same text (F2). */
const stableText = (value: unknown): string => {
    if (Array.isArray(value)) return `[${value.map(stableText).join(",")}]`;
    if (typeof value === "object" && value !== null) {
        return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableText((value as Values)[key])}`).join(",")}}`;
    }
    return JSON.stringify(value ?? null);
};
const sameValue = (left: unknown, right: unknown): boolean => stableText(left) === stableText(right);
/** No value: null, undefined, empty text, or an empty array. A create stores no key for it (data.md: every non-empty value). */
const isEmpty = (value: unknown): boolean => value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0);

/** A line value by its own key only: a slug such as `constructor` never reads an inherited value (F1). */
const ownLine = (lines: Record<string, Values>, slug: string): Values | undefined => (Object.hasOwn(lines, slug) ? lines[slug] : undefined);
/** Sets an own property, also for a key such as `__proto__` that an assignment would treat as the prototype (F1). */
const setOwn = <T>(target: Record<string, T>, key: string, value: T): void => {
    Object.defineProperty(target, key, { value, enumerable: true, configurable: true, writable: true });
};

/** The closed-list keys of `before` and `after` whose values differ, split into the two sides. */
function changedValues(before: Values, after: Values, keys: readonly string[]): { before: Values; after: Values } | null {
    const result = { before: {} as Values, after: {} as Values };
    let changed = false;
    for (const key of keys) {
        if ((isEmpty(before[key]) && isEmpty(after[key])) || sameValue(before[key], after[key])) continue;
        result.before[key] = before[key] ?? null;
        result.after[key] = after[key] ?? null;
        changed = true;
    }
    return changed ? result : null;
}

const onlyClosed = (values: Values, keys: readonly string[]): Values =>
    Object.fromEntries(keys.filter((key) => key in values && !isEmpty(values[key])).map((key) => [key, values[key]]));

/**
 * The diff of two draft states. `null` when no closed-list value changed: a save with no change writes no row (flow.md).
 * An added line is `null` before and complete after; a removed line is the reverse. A key outside the closed lists is ignored.
 */
export function diffDraftSnapshots(before: DraftSnapshot, after: DraftSnapshot): DraftSnapshotDiff | null {
    const out: DraftSnapshotDiff = { before: {}, after: {} };
    const header = changedValues(before.header, after.header, HISTORY_HEADER_KEYS);
    if (header) {
        out.before.header = header.before;
        out.after.header = header.after;
    }
    const beforeLines: Record<string, Values | null> = {};
    const afterLines: Record<string, Values | null> = {};
    for (const slug of new Set([...Object.keys(before.lines), ...Object.keys(after.lines)])) {
        const was = ownLine(before.lines, slug);
        const now = ownLine(after.lines, slug);
        if (was === undefined && now !== undefined) {
            setOwn(beforeLines, slug, null);
            setOwn(afterLines, slug, onlyClosed(now, HISTORY_LINE_KEYS));
        } else if (was !== undefined && now === undefined) {
            setOwn(beforeLines, slug, onlyClosed(was, HISTORY_LINE_KEYS));
            setOwn(afterLines, slug, null);
        } else if (was !== undefined && now !== undefined) {
            const line = changedValues(was, now, HISTORY_LINE_KEYS);
            if (line) {
                setOwn(beforeLines, slug, line.before);
                setOwn(afterLines, slug, line.after);
            }
        }
    }
    if (Object.keys(afterLines).length > 0) {
        out.before.lines = beforeLines;
        out.after.lines = afterLines;
    }
    return out.before.header === undefined && out.before.lines === undefined ? null : out;
}

type Change = ResponsePurchaseOrderHistoryRowDTO["changes"][number];
const DRAFT_TYPES: ReadonlySet<PurchaseOrderChangeType> = new Set(["DRAFT_CREATED", "DRAFT_GENERATED", "DRAFT_UPDATED"]);

/** The three PU2 types (BR15). Their rows add top-level keys and the line key `origin_slug` (data.md → History row shape). */
const ACTION_TYPES: ReadonlySet<PurchaseOrderChangeType> = new Set(["SUPPLIER_CHANGED", "DRAFT_MERGED", "DRAFT_SPLIT"]);
const ACTION_TOP_KEYS = ["moved_lines", "moved_to", "moved_from", "merged_from", "split_to", "split_from"] as const;
const ACTION_LINE_KEYS = [...HISTORY_LINE_KEYS, "origin_slug"] as const;

const isValues = (value: unknown): value is Values => typeof value === "object" && value !== null && !Array.isArray(value);

/** A wire value is a string, a number, a boolean, or null; an array or an object becomes its JSON text. */
const wireValue = (value: unknown): Change["before"] => {
    if (value === undefined || value === null) return null;
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
    return JSON.stringify(value);
};

/** One side of a stored row, or null when its shape is broken. */
function readSide(raw: unknown): { header: Values; lines: Record<string, Values | null> } | null {
    if (!isValues(raw)) return null;
    const header = raw.header ?? {};
    const lines = raw.lines ?? {};
    if (!isValues(header) || !isValues(lines)) return null;
    if (!Object.values(lines).every((line) => line === null || isValues(line))) return null;
    return { header, lines: lines as Record<string, Values | null> };
}

// PU3 (data.md → History row shape): the keys that each new type, and each old type that gained keys, puts in `changes[]`.
const REVISION_KEYS = ["revision_no", "revision_slug", "signed_document_slug", "signed_document_slug_b"] as const;
const REVISION_CLOSE_KEYS = ["revision_slug", "type"] as const;
const PU3_TOP_KEYS: Partial<Record<PurchaseOrderChangeType, readonly string[]>> = {
    REVISION_REQUESTED: ["revision_slug", "type", "fields"],
    REVISION_RETURNED: REVISION_CLOSE_KEYS,
    REVISION_WITHDRAWN: REVISION_CLOSE_KEYS,
    SPLIT_APPLIED: ["po_number", "split_to", "revision_no", "signed_document_slug", "signed_document_slug_b", "terms"],
    SPLIT_CREATED: ["split_from", "signed_document_slug", "terms_b_mode", "terms"],
    WORK_ORDERS_RETURNED: ["work_orders", "removed_lines"],
    DRAFT_ADJUSTED: ["removed_lines", "source"],
    AMENDED: REVISION_KEYS,
    REMAINDER_CANCELLED: ["revision_no", "revision_slug"],
    APPROVED: ["signed_document_slug"],
};
/** The types that also carry per-line and per-charge values. The three old types add top-level keys only. */
const PU3_ROW_TYPES: ReadonlySet<PurchaseOrderChangeType> = new Set(["SPLIT_APPLIED", "SPLIT_CREATED", "WORK_ORDERS_RETURNED", "DRAFT_ADJUSTED"]);
const PU3_LINE_KEYS = ["ordered_qty", "work_order_priority"] as const;
const PU3_CHARGE_KEYS = [["amount", "charge_amount"], ["split_mode", "split_mode"]] as const;

/** An optional map of id to values (or null) in a stored side. `undefined` when it is absent, `null` when its shape is broken. */
type RecordMap = Record<string, Values | null>;
function readRecordMap(side: Values, key: string): RecordMap | null | undefined {
    const raw = side[key];
    if (raw === undefined || raw === null) return undefined;
    if (!isValues(raw) || !Object.values(raw).every((value) => value === null || isValues(value))) return null;
    return raw as RecordMap;
}

/** The `changes[]` of a PU3 row, or `[]` when a side is not an object or a map is broken (BR27). */
function parsePu3Changes(type: PurchaseOrderChangeType, before: unknown, after: unknown): Change[] {
    const topKeys = PU3_TOP_KEYS[type];
    if (!topKeys || !isValues(before) || !isValues(after)) return [];
    const changes: Change[] = [];
    for (const key of topKeys) {
        if (!(key in before) && !(key in after)) continue;
        changes.push({ field: key, line_slug: null, before: wireValue(before[key]), after: wireValue(after[key]) });
    }
    if (!PU3_ROW_TYPES.has(type)) return changes;
    const lineBefore = readRecordMap(before, "lines");
    const lineAfter = readRecordMap(after, "lines");
    const chargeBefore = readRecordMap(before, "charges");
    const chargeAfter = readRecordMap(after, "charges");
    if (lineBefore === null || lineAfter === null || chargeBefore === null || chargeAfter === null) return [];
    const eachId = (left: RecordMap | undefined, right: RecordMap | undefined): string[] => [...new Set([...Object.keys(left ?? {}), ...Object.keys(right ?? {})])];
    // Own keys only: an id such as `constructor` never reads an inherited value (F1).
    const ownValues = (map: RecordMap | undefined, id: string): Values => (map && Object.hasOwn(map, id) ? map[id] : null) ?? {};
    for (const id of eachId(lineBefore, lineAfter)) {
        const was = ownValues(lineBefore, id);
        const now = ownValues(lineAfter, id);
        for (const key of PU3_LINE_KEYS) {
            if (!(key in was) && !(key in now)) continue;
            changes.push({ field: key, line_slug: id, before: wireValue(was[key]), after: wireValue(now[key]) });
        }
    }
    for (const id of eachId(chargeBefore, chargeAfter)) {
        const was = ownValues(chargeBefore, id);
        const now = ownValues(chargeAfter, id);
        for (const [key, field] of PU3_CHARGE_KEYS) {
            if (!(key in was) && !(key in now)) continue;
            changes.push({ field, line_slug: id, before: wireValue(was[key]), after: wireValue(now[key]) });
        }
    }
    return changes;
}

/**
 * The `changes[]` of a stored history row (api.md → History read). A row of an old type, or a row that does not parse,
 * gives `[]`: the read never fails on old data. Values of one row come in the order of the closed lists.
 */
export function parseHistoryChanges(type: PurchaseOrderChangeType, before: unknown, after: unknown): Change[] {
    if (type in PU3_TOP_KEYS) return parsePu3Changes(type, before, after);
    const isAction = ACTION_TYPES.has(type);
    if (!DRAFT_TYPES.has(type) && !isAction) return [];
    const beforeSide = readSide(before);
    const afterSide = readSide(after);
    if (!beforeSide || !afterSide) return [];
    const changes: Change[] = [];
    for (const key of HISTORY_HEADER_KEYS) {
        if (!(key in beforeSide.header) && !(key in afterSide.header)) continue;
        changes.push({ field: key, line_slug: null, before: wireValue(beforeSide.header[key]), after: wireValue(afterSide.header[key]) });
    }
    // PU2 (api.md → History rows): the top-level keys of a supplier change, a merge, and a split come after the header values.
    if (isAction) {
        const beforeTop = before as Values;
        const afterTop = after as Values;
        for (const key of ACTION_TOP_KEYS) {
            if (!(key in beforeTop) && !(key in afterTop)) continue;
            changes.push({ field: key, line_slug: null, before: wireValue(beforeTop[key]), after: wireValue(afterTop[key]) });
        }
    }
    const lineKeys = isAction ? ACTION_LINE_KEYS : HISTORY_LINE_KEYS;
    for (const slug of new Set([...Object.keys(beforeSide.lines), ...Object.keys(afterSide.lines)])) {
        // Own keys only: a slug such as `constructor` on one side never reads an inherited value from the other (F1).
        const was = (Object.hasOwn(beforeSide.lines, slug) ? beforeSide.lines[slug] : null) ?? {};
        const now = (Object.hasOwn(afterSide.lines, slug) ? afterSide.lines[slug] : null) ?? {};
        for (const key of lineKeys) {
            if (!(key in was) && !(key in now)) continue;
            changes.push({ field: key, line_slug: slug, before: wireValue(was[key]), after: wireValue(now[key]) });
        }
    }
    return changes;
}

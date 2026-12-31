import { Prisma, type RecommendationUnitEventType } from "@prisma/client";
import type { PurchaseOrderCategoryDTO } from "@erp/shared/enums";
import { UNIT_PRICE_DECIMALS } from "@erp/shared/lib/unit-price";
import { ValidationError } from "../../../../../lib/errors.js";
import { decimalString } from "../../internal/purchase-order-history.shared.js";

// The writers of the history rows and the unit events of the three PU2 draft actions (plan N5; README BR15, BR16;
// docs/modules/purchase/draft-flexibility/data.md → History row shape, Unit event rows). The caller runs each writer inside its
// action transaction, after the draft writes, so the rows commit or roll back with the action (S02, S17: append only).
// A row of these types has no `po_item_id` (the CHECK `purchase_order_changes_draft_row_check`), the actor email in `created_by`,
// decimals as strings with the column scale (D07), and only the keys of data.md.

const REASON_MAX = 500;
/** Bounds of one row (L458, data.md → History row shape). */
const MERGED_FROM_MAX = 9;
const SPLIT_TO_MAX = 10;
const LINES_MAX = 100;
const QTY_SCALE = 2;
const MONEY_SCALE = 2;

type JsonObject = Prisma.InputJsonObject;
type Version = { before: number; after: number };

const refuse = (message: string): ValidationError => new ValidationError(message);

/** An object with own keys only: a line slug such as `__proto__` stays a plain key (F1). */
const recordOf = <T>(entries: ReadonlyArray<readonly [string, T]>): Record<string, T> => Object.fromEntries(entries);

const qty = (value: Prisma.Decimal): string => decimalString(value, QTY_SCALE);
const price = (value: Prisma.Decimal): string => decimalString(value, UNIT_PRICE_DECIMALS);
const money = (value: Prisma.Decimal): string => decimalString(value, MONEY_SCALE);

const assertBound = (count: number, max: number, what: string): void => {
    if (count > max) throw refuse(`${what} melebihi batas ${max}`);
};

/** The optional reason of a merge or a split: trimmed, empty is null, and at most 500 characters. */
const optionalReason = (reason: string | null): string | null => {
    const text = reason?.trim() ?? "";
    if (text.length > REASON_MAX) throw new ValidationError("Alasan terlalu panjang", undefined, 400);
    return text === "" ? null : text;
};

/* ------------------------------ SUPPLIER_CHANGED ------------------------------ */

export type HistorySupplier = { id: number; slug: string; name: string; category: PurchaseOrderCategoryDTO };
export type HistoryTotals = { subtotal_amount: Prisma.Decimal; total_amount: Prisma.Decimal; supplier_payable_amount: Prisma.Decimal };
export type MovedLine = { line_slug: string; item_name: string; ordered_qty: Prisma.Decimal };

export type SupplierChangedHistoryInput = {
    poId: string;
    actorEmail: string;
    /** Required (BR21): the CHECK `purchase_order_changes_supplier_note_check` also refuses an empty note. */
    reason: string;
    version: Version;
    supplier: { before: HistorySupplier; after: HistorySupplier };
    currency: { before: string; after: string };
    /** A line whose price changed, left the draft (`unit_price_after` null), or came in (`unit_price_before` null). */
    lines: ReadonlyArray<{ slug: string; unit_price_before: Prisma.Decimal | null; unit_price_after: Prisma.Decimal | null }>;
    totals: { before: HistoryTotals; after: HistoryTotals };
    /** A line move (BR2): `to` on the origin draft, `from` on the target draft; the other side is null. */
    moved?: { lines: readonly MovedLine[]; to: string | null; from: string | null };
};

const TOTAL_KEYS = ["subtotal_amount", "total_amount", "supplier_payable_amount"] as const;

/** BR15, BR21: the `SUPPLIER_CHANGED` row of one draft. Only the changed values go into `before` and `after`. */
export const writeSupplierChangedHistory = async (tx: Prisma.TransactionClient, input: SupplierChangedHistoryInput): Promise<void> => {
    const reason = input.reason.trim();
    if (reason === "" || reason.length > REASON_MAX) throw new ValidationError("Catatan perubahan supplier wajib diisi (1–500 karakter)", undefined, 400);
    assertBound(input.lines.length, LINES_MAX, "Jumlah baris riwayat");

    const header = (side: "before" | "after"): JsonObject => ({
        supplier: input.supplier[side],
        ...(input.currency.before === input.currency.after ? {} : { currency: input.currency[side] }),
    });
    // A line move keeps every moved line, even at an equal price: the row shows what moved (LQ1).
    const changedLines = input.moved
        ? input.lines
        : input.lines.filter((line) => !(line.unit_price_before !== null && line.unit_price_after !== null && line.unit_price_before.equals(line.unit_price_after)));
    const changedTotals = TOTAL_KEYS.filter((key) => !input.totals.before[key].equals(input.totals.after[key]));
    const sideOf = (side: "before" | "after"): JsonObject => {
        const priceKey = side === "before" ? "unit_price_before" : "unit_price_after";
        const lines = recordOf(changedLines.map((line) => [line.slug, line[priceKey] === null ? null : { unit_price: price(line[priceKey]) }] as const));
        const totals = recordOf(changedTotals.map((key) => [key, money(input.totals[side][key])] as const));
        return {
            version: side === "before" ? input.version.before : input.version.after,
            header: header(side),
            ...(changedLines.length > 0 ? { lines: lines as JsonObject } : {}),
            ...(changedTotals.length > 0 ? { totals } : {}),
        };
    };
    const after: Record<string, Prisma.InputJsonValue | null | undefined> = { ...sideOf("after") };
    if (input.moved) {
        assertBound(input.moved.lines.length, LINES_MAX, "Jumlah baris dipindah");
        after.moved_lines = input.moved.lines.map((line) => ({ line_slug: line.line_slug, item_name: line.item_name, ordered_qty: qty(line.ordered_qty) }));
        if (input.moved.to !== null) after.moved_to = input.moved.to;
        if (input.moved.from !== null) after.moved_from = input.moved.from;
    }
    await tx.purchaseOrderChange.create({
        data: { po_id: input.poId, type: "SUPPLIER_CHANGED", reason, before: sideOf("before"), after: after as JsonObject, created_by: input.actorEmail },
    });
};

/* ------------------------------- DRAFT_MERGED ------------------------------- */

export type DraftMergedHistoryInput = {
    poId: string;
    actorEmail: string;
    reason: string | null;
    version: Version;
    mergedFrom: ReadonlyArray<{ po_id: string; slug: string; po_label: string }>;
    /** A received or joined line: `ordered_qty_before` is null for a line that is new on the main draft. */
    lines: ReadonlyArray<{ slug: string; ordered_qty_before: Prisma.Decimal | null; ordered_qty_after: Prisma.Decimal; origin_slug: string }>;
    /** The header values that changed (charges, term amounts), already in their wire form. */
    header?: Partial<Record<"charges" | "payment_terms", { before: Prisma.InputJsonValue; after: Prisma.InputJsonValue }>>;
};

/** BR15: the `DRAFT_MERGED` row of the main draft. A removed draft gets no row here: its delete audit holds its rows. */
export const writeDraftMergedHistory = async (tx: Prisma.TransactionClient, input: DraftMergedHistoryInput): Promise<void> => {
    assertBound(input.mergedFrom.length, MERGED_FROM_MAX, "Jumlah draft yang digabung");
    assertBound(input.lines.length, LINES_MAX, "Jumlah baris riwayat");
    const reason = optionalReason(input.reason);
    const headerEntries = Object.entries(input.header ?? {}) as Array<[string, { before: Prisma.InputJsonValue; after: Prisma.InputJsonValue }]>;
    const before: JsonObject = {
        version: input.version.before,
        lines: recordOf(input.lines.map((line) => [line.slug, line.ordered_qty_before === null ? null : { ordered_qty: qty(line.ordered_qty_before) }] as const)) as JsonObject,
        ...(headerEntries.length > 0 ? { header: recordOf(headerEntries.map(([key, value]) => [key, value.before] as const)) as JsonObject } : {}),
    };
    const after: JsonObject = {
        version: input.version.after,
        merged_from: input.mergedFrom.map((draft) => ({ po_id: draft.po_id, slug: draft.slug, po_label: draft.po_label })),
        lines: recordOf(input.lines.map((line) => [line.slug, { ordered_qty: qty(line.ordered_qty_after), origin_slug: line.origin_slug }] as const)) as JsonObject,
        ...(headerEntries.length > 0 ? { header: recordOf(headerEntries.map(([key, value]) => [key, value.after] as const)) as JsonObject } : {}),
    };
    await tx.purchaseOrderChange.create({ data: { po_id: input.poId, type: "DRAFT_MERGED", reason, before, after, created_by: input.actorEmail } });
};

/* ------------------------------- DRAFT_SPLIT ------------------------------- */

export type DraftSplitHistoryInput = {
    actorEmail: string;
    reason: string | null;
    origin: {
        poId: string;
        version: Version;
        lines: ReadonlyArray<{ slug: string; ordered_qty_before: Prisma.Decimal; ordered_qty_after: Prisma.Decimal }>;
        splitTo: ReadonlyArray<{ slug: string }>;
    };
    created: ReadonlyArray<{
        poId: string;
        /** The version after the create, normally 1. */
        version: number;
        splitFrom: { slug: string; po_label: string };
        lines: ReadonlyArray<{ slug: string; ordered_qty: Prisma.Decimal; unit_price: Prisma.Decimal; origin_slug: string }>;
    }>;
};

/** BR15: the `DRAFT_SPLIT` rows, one on the origin and one on each new draft, in one statement. */
export const writeDraftSplitHistory = async (tx: Prisma.TransactionClient, input: DraftSplitHistoryInput): Promise<void> => {
    assertBound(input.origin.splitTo.length, SPLIT_TO_MAX, "Jumlah draft baru");
    assertBound(input.created.length, SPLIT_TO_MAX, "Jumlah draft baru");
    assertBound(input.origin.lines.length, LINES_MAX, "Jumlah baris riwayat");
    for (const draft of input.created) assertBound(draft.lines.length, LINES_MAX, "Jumlah baris riwayat");
    const reason = optionalReason(input.reason);
    const { origin } = input;
    const rows = [
        {
            po_id: origin.poId, type: "DRAFT_SPLIT" as const, reason, created_by: input.actorEmail,
            before: { version: origin.version.before, lines: recordOf(origin.lines.map((line) => [line.slug, { ordered_qty: qty(line.ordered_qty_before) }] as const)) } as JsonObject,
            after: {
                version: origin.version.after,
                lines: recordOf(origin.lines.map((line) => [line.slug, { ordered_qty: qty(line.ordered_qty_after) }] as const)),
                split_to: origin.splitTo.map((draft) => ({ slug: draft.slug })),
            } as JsonObject,
        },
        ...input.created.map((draft) => ({
            po_id: draft.poId, type: "DRAFT_SPLIT" as const, reason, created_by: input.actorEmail,
            before: { version: 0 } as JsonObject,
            after: {
                version: draft.version,
                split_from: { slug: draft.splitFrom.slug, po_label: draft.splitFrom.po_label },
                lines: recordOf(draft.lines.map((line) => [line.slug, { ordered_qty: qty(line.ordered_qty), unit_price: price(line.unit_price), origin_slug: line.origin_slug }] as const)),
            } as JsonObject,
        })),
    ];
    await tx.purchaseOrderChange.createMany({ data: rows });
};

export type DraftMovedHistoryInput = {
    actorEmail: string;
    reason: string | null;
    origin: Omit<DraftSplitHistoryInput["origin"], "splitTo"> & { slug: string };
    destination: {
        poId: string;
        slug: string;
        version: Version;
        /** `ordered_qty_before` is null for a line that comes in. `ordered_qty_after` is the total of the destination line, not the moved part. */
        lines: ReadonlyArray<{ slug: string; ordered_qty_before: Prisma.Decimal | null; ordered_qty_after: Prisma.Decimal; unit_price: Prisma.Decimal; origin_slug: string }>;
    };
};

/** draft-move-panel flow.md → History rows: the `DRAFT_SPLIT` rows of a move into a draft that exists, one on each draft, in one statement. */
export const writeDraftMovedHistory = async (tx: Prisma.TransactionClient, input: DraftMovedHistoryInput): Promise<void> => {
    const { origin, destination } = input;
    assertBound(origin.lines.length, LINES_MAX, "Jumlah baris riwayat");
    assertBound(destination.lines.length, LINES_MAX, "Jumlah baris riwayat");
    const row = { type: "DRAFT_SPLIT" as const, reason: optionalReason(input.reason), created_by: input.actorEmail };
    await tx.purchaseOrderChange.createMany({
        data: [
            {
                ...row, po_id: origin.poId,
                before: { version: origin.version.before, lines: recordOf(origin.lines.map((line) => [line.slug, { ordered_qty: qty(line.ordered_qty_before) }] as const)) } as JsonObject,
                after: {
                    version: origin.version.after, moved_to: destination.slug,
                    lines: recordOf(origin.lines.map((line) => [line.slug, { ordered_qty: qty(line.ordered_qty_after) }] as const)),
                } as JsonObject,
            },
            {
                ...row, po_id: destination.poId,
                before: {
                    version: destination.version.before,
                    lines: recordOf(destination.lines.map((line) => [line.slug, line.ordered_qty_before === null ? null : { ordered_qty: qty(line.ordered_qty_before) }] as const)),
                } as JsonObject,
                after: {
                    version: destination.version.after, moved_from: origin.slug,
                    lines: recordOf(destination.lines.map((line) => [line.slug, { ordered_qty: qty(line.ordered_qty_after), unit_price: price(line.unit_price), origin_slug: line.origin_slug }] as const)),
                } as JsonObject,
            },
        ],
    });
};

/* -------------------------------- unit events -------------------------------- */

export type DraftActionEventType = Extract<RecommendationUnitEventType, "DRAFT_PO_SUPPLIER_CHANGED" | "DRAFT_PO_MERGED" | "DRAFT_PO_SPLIT" | "DRAFT_PO_CREATED" | "DRAFT_PO_WO_RETURNED" | "DRAFT_PO_ADJUSTED">;

export type UnitEventInput = {
    eventType: DraftActionEventType;
    /** The APPROVER sign-off rows of the affected units. An empty list (a manual draft) writes no event (BR16). */
    signOffIds: readonly string[];
    poSlug: string;
    poNumber: string | null;
    supplierName: string;
    note: string | null;
};

/** data.md → Unit event rows: the note texts. */
export const supplierChangedNote = (oldSupplierName: string): string => `Dari ${oldSupplierName.slice(0, 100)}`;
export const draftMergedNote = (mainSlug: string): string => `Digabung ke ${mainSlug.slice(0, 255)}`;
export const draftMovedNote = (targetSlug: string): string => `Dipindah ke ${targetSlug.slice(0, 255)}`;
export const draftSplitNote = (partCount: number): string => `Dipisah ke ${partCount} draft`;

/** The distinct sign-off ids of the allocations of each draft, in one query (D09). A manual draft has no entry. */
export const signOffIdsByPo = async (tx: Prisma.TransactionClient, poIds: readonly string[]): Promise<Map<string, string[]>> => {
    const result = new Map<string, string[]>();
    if (poIds.length === 0) return result;
    const rows = await tx.pOWorkOrderAllocation.findMany({
        where: { po_item: { po_id: { in: [...poIds] } }, recommendation_sign_off_id: { not: null } },
        select: { recommendation_sign_off_id: true, po_item: { select: { po_id: true } } },
    });
    for (const row of rows) {
        if (row.recommendation_sign_off_id === null) continue;
        const ids = result.get(row.po_item.po_id) ?? [];
        if (!ids.includes(row.recommendation_sign_off_id)) ids.push(row.recommendation_sign_off_id);
        result.set(row.po_item.po_id, ids);
    }
    return result;
};

/**
 * BR16: one event row per event and affected unit, with the unit identity of its sign-off, the actor email, and the PO copy
 * (slug, number, supplier name) of the moment. No Work Order is set. Earlier events never change (append only).
 */
export const writeUnitEvents = async (tx: Prisma.TransactionClient, actorEmail: string, events: readonly UnitEventInput[]): Promise<void> => {
    const wanted = [...new Set(events.flatMap((event) => event.signOffIds))];
    if (wanted.length === 0) return;
    const signOffs = new Map((await tx.recommendationSignOff.findMany({
        where: { id: { in: wanted } },
        select: { id: true, scope: true, planning_group: true, prodev_projection_id: true, month: true, year: true },
    })).map((row) => [row.id, row] as const));
    const data = events.flatMap((event) => [...new Set(event.signOffIds)].map((signOffId) => {
        const signOff = signOffs.get(signOffId);
        if (!signOff) throw new Error(`Sign-off ${signOffId} of a unit event does not exist`);
        return {
            scope: signOff.scope, planning_group: signOff.planning_group, prodev_projection_id: signOff.prodev_projection_id, month: signOff.month, year: signOff.year,
            event_type: event.eventType, actor_email: actorEmail, sign_off_id: signOff.id,
            po_slug: event.poSlug.slice(0, 255), po_number: event.poNumber, supplier_name: event.supplierName.slice(0, 100), note: event.note?.slice(0, 500) ?? null,
        };
    }));
    if (data.length > 0) await tx.recommendationUnitEvent.createMany({ data });
};

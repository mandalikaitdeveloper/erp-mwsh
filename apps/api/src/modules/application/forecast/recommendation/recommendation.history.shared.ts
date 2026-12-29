import { Prisma } from "@prisma/client";
import type {
    RecommendationHistoryEventDTO,
    ResponseRecommendationDraftPoDTO,
    ResponseRecommendationDraftPoListDTO,
    ResponseRecommendationHistoryListDTO,
    ResponseRecommendationHistoryRowDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { SignOffUnit } from "../internal/sign-off/sign-off-content.shared.js";

/**
 * The reads behind `GET unit/draft-pos` and `GET unit/history` (api.md → Endpoints, History events). Both run one fixed set of
 * statements for a page, whatever the number of rows (D09, R18). The caller passes a read-only transaction and, for the
 * history, the ids of the WOs that the unit holds now (computed with the snapshot wrapper of be-basis).
 */

type Db = Prisma.TransactionClient;
type PurchaseOrderCategory = ResponseRecommendationDraftPoDTO["po_category"];

// --- Draft POs per WO ---

/** The category of a PO from its supplier. The same rule as the Purchase module; `forecast/` may not import its code (A08). */
const categoryOf = (supplier: { is_fragrance: boolean; source: "LOCAL" | "IMPORT" }): PurchaseOrderCategory =>
    supplier.is_fragrance ? "FRAGRANCE" : supplier.source === "IMPORT" ? "IMPORT" : "LOCAL";

/** Every sign-off row of the unit, whatever the role and the end. */
const signOffWhere = (unit: SignOffUnit): Prisma.RecommendationSignOffWhereInput => ({
    scope: unit.scope,
    month: unit.month,
    year: unit.year,
    ...(unit.scope === "RM_GROUP" ? { planning_group: unit.group } : {}),
    ...(unit.scope === "PRODEV" ? { prodev_projection_id: unit.projectionId } : {}),
});

/**
 * One row per allocation of EVERY APPROVER row of the unit identity, whatever the approval cycle (BR11, BR16, BR22; C2-R1-F2).
 * An allocation stays on its PO after a revise (BR16), so the PO of the first approval still shows after a second approval that
 * made a new PO, or none. Each row keeps the Priority that its allocation stored. A unit with no APPROVER row has no row.
 */
export const loadDraftPos = async (db: Db, unit: SignOffUnit, page: number, take: number): Promise<ResponseRecommendationDraftPoListDTO> => {
    const where: Prisma.POWorkOrderAllocationWhereInput = {
        recommendation_sign_off: { ...signOffWhere(unit), role: "APPROVER" },
        work_order: { item_id: { not: null } },
    };
    const total = await db.pOWorkOrderAllocation.count({ where });
    const rows = await db.pOWorkOrderAllocation.findMany({
        where,
        orderBy: [{ work_order_id: "asc" }, { created_at: "asc" }, { id: "asc" }],
        skip: (page - 1) * take,
        take,
        select: {
            allocated_qty: true,
            work_order_priority: true,
            work_order: { select: { id: true, quantity: true, item: { select: { id: true, sku: true, name: true } } } },
            po_item: { select: { po: { select: { slug: true, po_number: true, status: true, supplier: { select: { name: true, is_fragrance: true, source: true } } } } } },
        },
    });
    const items = rows.flatMap((row): ResponseRecommendationDraftPoDTO[] => {
        const { work_order: order, po_item: line } = row;
        if (!order.item) return [];
        return [{
            work_order_id: order.id,
            item_id: order.item.id,
            sku: order.item.sku,
            name: order.item.name,
            quantity: order.quantity.toNumber(),
            work_order_priority: row.work_order_priority ?? "NON_PRIORITY",
            allocated_qty: row.allocated_qty.toNumber(),
            po_slug: line.po.slug,
            po_number: line.po.po_number,
            po_category: categoryOf(line.po.supplier),
            supplier_name: line.po.supplier.name,
            po_status: line.po.status,
        }];
    });
    return { items, total, page, take };
};

// --- History ---

type HistoryRow = {
    id: string;
    event: RecommendationHistoryEventDTO;
    occurred_at: Date;
    actor_email: string;
    actor_name: string | null;
    sign_off_id: string | null;
    work_order_id: number | null;
    item_id: string | null;
    before: Prisma.JsonValue | null;
    after: Prisma.JsonValue | null;
    po_slug: string | null;
    po_number: string | null;
    supplier_name: string | null;
    note: string | null;
    unit_known: boolean;
};

/** The columns that hold the unit shape in one table; the change table prefixes them with `unit_`. */
const unitMatch = (unit: SignOffUnit, table: "s" | "e" | "c"): Prisma.Sql => {
    const prefix = table === "c" ? "unit_" : "";
    const column = (name: string): Prisma.Sql => Prisma.raw(`${table}.${prefix}${name}`);
    const period = Prisma.sql`${column("scope")} = ${unit.scope}::"RecommendationSignOffScope" AND ${Prisma.raw(`${table}.month`)} = ${unit.month} AND ${Prisma.raw(`${table}.year`)} = ${unit.year}`;
    if (unit.scope === "RM_GROUP") return Prisma.sql`${period} AND ${column("planning_group")} = ${unit.group}::"RmPlanningGroup"`;
    if (unit.scope === "PRODEV") return Prisma.sql`${period} AND ${column("prodev_projection_id")} = ${unit.projectionId}`;
    return period;
};

/**
 * The three append-only sources in one relation, with one id column that cannot tie: the source, then the row id. The change
 * rows keep the five WO events only; the correction rows and the `PO_ALLOCATED` rows stay out (a `PO_ALLOCATED` event comes
 * from the unit event only, so a PO that has both rows gives one history row, api.md → History events). A change row with no
 * unit identity (stored before the deploy) shows under the unit that holds its WO now (A29).
 */
const historyRelation = (unit: SignOffUnit, workOrderIds: readonly number[]): Prisma.Sql => Prisma.sql`
    SELECT 'sign_off:' || s.id || ':signed' AS id,
           CASE WHEN s.role = 'MAKER' THEN 'SUBMITTED' WHEN s.is_empty_confirmation THEN 'EMPTY_CONFIRMED' ELSE 'APPROVED' END AS event,
           s.signed_at AS occurred_at, s.signer_email AS actor_email, s.signer_name AS actor_name, s.id AS sign_off_id,
           NULL::int AS work_order_id, NULL::text AS item_id, NULL::jsonb AS before, NULL::jsonb AS after,
           NULL::text AS po_slug, NULL::text AS po_number, NULL::text AS supplier_name, NULL::text AS note, TRUE AS unit_known
    FROM recommendation_sign_offs s
    WHERE ${unitMatch(unit, "s")}
    UNION ALL
    SELECT 'sign_off:' || s.id || ':ended',
           CASE WHEN s.end_reason = 'REVOKED' THEN s.role::text || '_REVOKED' ELSE s.end_reason::text END,
           s.ended_at, s.ended_by, NULL, s.id,
           NULL, NULL, NULL, NULL, NULL, NULL, NULL, s.end_note, TRUE
    FROM recommendation_sign_offs s
    WHERE ${unitMatch(unit, "s")} AND s.ended_at IS NOT NULL
      AND (s.end_reason IN ('REJECTED', 'EMPTY_ENDED')
           OR (s.end_reason = 'REVISED' AND s.role = 'MAKER')
           OR (s.end_reason = 'REVOKED' AND s.scope = 'RM_GROUP'))
    UNION ALL
    SELECT 'change:' || c.id,
           CASE c.type::text WHEN 'CREATED' THEN 'WO_CREATED' WHEN 'QUANTITY_UPDATED' THEN 'WO_QUANTITY_UPDATED'
                             WHEN 'PRIORITY_UPDATED' THEN 'WO_PRIORITY_UPDATED' WHEN 'APPROVED' THEN 'WO_APPROVED' ELSE 'WO_RESET' END,
           c.created_at, c.created_by, NULL, NULL,
           c.work_order_id, c.item_id, c.before, c.after, NULL, NULL, NULL, NULL, c.unit_scope IS NOT NULL
    FROM rm_work_order_changes c
    WHERE c.type::text IN ('CREATED', 'QUANTITY_UPDATED', 'PRIORITY_UPDATED', 'APPROVED', 'RESET')
      AND ((${unitMatch(unit, "c")}) OR (c.unit_scope IS NULL AND c.work_order_id = ANY(${[...workOrderIds]}::int[])))
    UNION ALL
    SELECT 'event:' || e.id, e.event_type::text, e.occurred_at, e.actor_email, NULL, e.sign_off_id,
           e.work_order_id, NULL, NULL, NULL, e.po_slug, e.po_number, e.supplier_name, e.note, TRUE
    FROM recommendation_unit_events e
    WHERE ${unitMatch(unit, "e")}
`;

const PRIORITIES = ["PRIORITY", "NON_PRIORITY"] as const;

/** The quantity and the Priority of a change JSON; every other key stays out of the wire. */
const valuesOf = (json: Prisma.JsonValue | null): ResponseRecommendationHistoryRowDTO["before"] => {
    if (json === null || typeof json !== "object" || Array.isArray(json)) return null;
    const values: NonNullable<ResponseRecommendationHistoryRowDTO["before"]> = {};
    const quantity = json.quantity;
    if (quantity === null) values.quantity = null;
    else if (typeof quantity === "number") values.quantity = quantity;
    else if (typeof quantity === "string" && quantity.trim() !== "" && Number.isFinite(Number(quantity))) values.quantity = Number(quantity);
    const priority = PRIORITIES.find((value) => value === json.priority);
    if (priority) values.priority = priority;
    return values;
};

const fullName = (user: { first_name: string; last_name: string | null } | null): string | null =>
    user ? `${user.first_name} ${user.last_name ?? ""}`.trim() : null;

/**
 * One page of the history of a unit, newest first (`occurred_at desc, id desc`), and the total. A page runs one count, one page
 * read, and one read each for the item of a WO, the item facts, and the account names of the actors without a stored name.
 */
export const loadHistoryPage = async (
    db: Db,
    unit: SignOffUnit,
    workOrderIds: readonly number[],
    page: number,
    take: number,
): Promise<ResponseRecommendationHistoryListDTO> => {
    const relation = historyRelation(unit, workOrderIds);
    const counted = await db.$queryRaw<Array<{ total: number }>>(Prisma.sql`SELECT COUNT(*)::int AS total FROM (${relation}) history`);
    const total = counted[0]?.total ?? 0;
    const rows = await db.$queryRaw<HistoryRow[]>(Prisma.sql`
        SELECT * FROM (${relation}) history
        ORDER BY occurred_at DESC, id COLLATE "C" DESC
        LIMIT ${take} OFFSET ${(page - 1) * take}
    `);

    const moved = await db.rMWorkOrder.findMany({
        where: { id: { in: rows.flatMap((row) => (row.work_order_id !== null && row.item_id === null ? [row.work_order_id] : [])) } },
        select: { id: true, item_id: true },
    });
    const itemOfOrder = new Map(moved.map((order) => [order.id, order.item_id]));
    const itemIdOf = (row: HistoryRow): string | null => row.item_id ?? (row.work_order_id !== null ? itemOfOrder.get(row.work_order_id) ?? null : null);
    const itemRows = await db.item.findMany({
        where: { id: { in: [...new Set(rows.flatMap((row) => { const id = itemIdOf(row); return id ? [id] : []; }))] } },
        select: { id: true, sku: true, name: true },
    });
    const items = new Map(itemRows.map((item) => [item.id, item]));
    const accounts = await db.account.findMany({
        where: { email: { in: [...new Set(rows.filter((row) => row.actor_name === null).map((row) => row.actor_email))] } },
        select: { email: true, user: { select: { first_name: true, last_name: true } } },
    });
    const names = new Map(accounts.map((account) => [account.email, fullName(account.user)]));

    return {
        items: rows.map((row): ResponseRecommendationHistoryRowDTO => {
            const itemId = itemIdOf(row);
            const item = itemId ? items.get(itemId) : undefined;
            return {
                id: row.id,
                event: row.event,
                occurred_at: row.occurred_at,
                actor_email: row.actor_email,
                actor_name: row.actor_name ?? names.get(row.actor_email) ?? null,
                sign_off_id: row.sign_off_id,
                work_order_id: row.work_order_id,
                item: item ? { item_id: item.id, sku: item.sku, name: item.name } : null,
                before: valuesOf(row.before),
                after: valuesOf(row.after),
                po_slug: row.po_slug,
                po_number: row.po_number,
                supplier_name: row.supplier_name,
                note: row.note,
                unit_known: row.unit_known,
            };
        }),
        total,
        page,
        take,
    };
};

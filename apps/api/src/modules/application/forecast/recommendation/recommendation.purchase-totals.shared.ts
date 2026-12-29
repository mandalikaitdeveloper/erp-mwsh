import { Prisma } from "@prisma/client";
import type { ResponseRecommendationPurchaseTotalsDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { findLinkedPoNumbers } from "../rm/internal/rm-work-order.shared.js";

/**
 * The read behind `GET unit/purchase-totals` (purchase draft-po-management api.md → Purchase totals, BR18, AC33). The caller passes a
 * read-only transaction and the ids of the WOs that the unit holds now (the snapshot state of be-basis). The WO set rule is the one
 * of the Kandidat WO totals (plan N9): an item WO that is APPROVED or holds an allocation of any PO status, also a DRAFT WO of a
 * revision (recommendation BR21, A19). `forecast/` may not import the Purchase code (A02), so the rule is written here.
 * The statements of a page do not grow with the number of rows (D09): the summary, the page, the linked-PO read (BR13), the Draft-PO
 * read, and one account-name read when a row is returned (BR11). The ids travel as ONE array parameter.
 */

type Db = Prisma.TransactionClient;

type TotalsRow = {
    work_order_id: number;
    item_id: string;
    sku: string;
    name: string;
    status: string;
    quantity: Prisma.Decimal;
    allocated_qty: Prisma.Decimal;
    remaining_qty: Prisma.Decimal;
    unit_name: string;
};

type ReturnedFacts = { returned_at: Date | null; returned_reason: string | null; returned_by: string | null; returned_po_label: string | null };
type PageRow = TotalsRow & ReturnedFacts;

type SummaryRow = { wo_count: number; fully_allocated_count: number; open_count: number };

/**
 * The WOs of the unit in scope, with the sum of (allocated − cancelled) over every allocation row, any PO status, in the item unit
 * (A24). A WO whose item is deleted is out of scope, as in the Kandidat read. A returned WO (BR11) is in scope too: it holds no
 * allocation row, and its latest `PO_RETURNED` change row has no `PO_ALLOCATED` row after it (flow.md → Revise and the WO lock).
 * The return facts come from that row; they stay null for a WO with an allocation row or a later `PO_ALLOCATED` row. The change row id
 * is a uuid and has no order, so a `PO_ALLOCATED` row with the same `created_at` counts as later (the conservative reading).
 */
const scopeSql = (workOrderIds: readonly number[]): Prisma.Sql => Prisma.sql`
    SELECT s.work_order_id, s.item_id, s.sku, s.name, s.status, s.quantity, s.allocated_qty, s.remaining_qty, s.unit_name,
           ret.created_at AS returned_at, ret.reason AS returned_reason, ret.created_by AS returned_by, ret.po_label AS returned_po_label
    FROM (
        SELECT wo.id AS work_order_id, item.id AS item_id, item.sku, item.name, wo.status::text AS status, wo.quantity,
               COALESCE(SUM(a.allocated_qty - a.cancelled_qty), 0) AS allocated_qty,
               GREATEST(wo.quantity - COALESCE(SUM(a.allocated_qty - a.cancelled_qty), 0), 0) AS remaining_qty,
               u.name AS unit_name, COUNT(a.id)::int AS allocation_rows
        FROM "rm_work_orders" wo
        JOIN "items" item ON item.id = wo.item_id AND item.deleted_at IS NULL
        JOIN "units" u ON u.id = item.unit_id
        LEFT JOIN "po_work_order_allocations" a ON a.work_order_id = wo.id
        WHERE wo.id = ANY(${[...workOrderIds]}::int[])
        GROUP BY wo.id, item.id, item.sku, item.name, u.name
    ) s
    LEFT JOIN LATERAL (
        SELECT c.created_at, c.reason, c.created_by, c.before ->> 'po_label' AS po_label
        FROM "rm_work_order_changes" c
        WHERE c.work_order_id = s.work_order_id AND c.type = 'PO_RETURNED'
          AND NOT EXISTS (
              SELECT 1 FROM "rm_work_order_changes" n
              WHERE n.work_order_id = s.work_order_id AND n.type = 'PO_ALLOCATED' AND n.created_at >= c.created_at AND n.id <> c.id)
        ORDER BY c.created_at DESC, c.id DESC
        LIMIT 1
    ) ret ON s.allocation_rows = 0
    WHERE s.status = 'APPROVED' OR s.allocation_rows > 0 OR ret.created_at IS NOT NULL`;

/** The WOs among `ids` with a non-zero allocation on a Draft PO (BR16: the approve of the revised unit adjusts them). One read. */
const loadDraftAdjustIds = async (db: Db, ids: readonly number[]): Promise<Set<number>> => {
    const rows = await db.$queryRaw<Array<{ work_order_id: number }>>(Prisma.sql`
        SELECT DISTINCT a.work_order_id
        FROM "po_work_order_allocations" a
        JOIN "purchase_order_items" poi ON poi.id = a.po_item_id
        JOIN "purchase_orders" po ON po.id = poi.po_id
        WHERE a.work_order_id = ANY(${[...ids]}::int[]) AND a.allocated_qty - a.cancelled_qty > 0 AND po.status = 'DRAFT'`);
    return new Set(rows.map((row) => row.work_order_id));
};

/** The display name of each actor email (the user of the account); an email without a name shows as the email. One read. */
const loadActorNames = async (db: Db, emails: readonly string[]): Promise<Map<string, string>> => {
    const accounts = await db.account.findMany({
        where: { email: { in: [...new Set(emails)] } },
        select: { email: true, user: { select: { first_name: true, last_name: true } } },
    });
    return new Map(accounts.map((account) => [account.email, account.user ? `${account.user.first_name} ${account.user.last_name ?? ""}`.trim() : account.email]));
};

export const loadUnitPurchaseTotals = async (
    db: Db,
    workOrderIds: readonly number[],
    page: number,
    take: number,
): Promise<ResponseRecommendationPurchaseTotalsDTO> => {
    if (workOrderIds.length === 0) {
        return { items: [], total: 0, page, take, summary: { wo_count: 0, fully_allocated_count: 0, open_count: 0 } };
    }
    const scope = scopeSql(workOrderIds);
    const [summary] = await db.$queryRaw<SummaryRow[]>(Prisma.sql`
        SELECT COUNT(*)::int AS wo_count,
               (COUNT(*) FILTER (WHERE remaining_qty = 0))::int AS fully_allocated_count,
               (COUNT(*) FILTER (WHERE remaining_qty > 0))::int AS open_count
        FROM (${scope}) scope`);
    const rows = await db.$queryRaw<PageRow[]>(Prisma.sql`
        SELECT * FROM (${scope}) scope
        ORDER BY sku ASC, work_order_id ASC
        LIMIT ${take} OFFSET ${(page - 1) * take}`);
    // BR11, BR14: the state of each WO of the page against the POs. Four reads for a page, whatever the number of rows (D09).
    // LINKED comes first (a WO that a PO locks), then DRAFT_ADJUST (only Draft allocations), then RETURNED.
    const pageIds = rows.map((row) => row.work_order_id);
    const linked = await findLinkedPoNumbers(db, pageIds);
    const draftAdjust = await loadDraftAdjustIds(db, pageIds);
    const returnedBy = rows.flatMap((row) => (row.returned_at !== null && row.returned_by !== null ? [row.returned_by] : []));
    const actorNames = returnedBy.length > 0 ? await loadActorNames(db, returnedBy) : new Map<string, string>();
    return {
        items: rows.map((row) => {
            const linkedNumbers = linked.get(row.work_order_id) ?? [];
            const poState = linkedNumbers.length > 0 ? "LINKED" as const
                : draftAdjust.has(row.work_order_id) ? "DRAFT_ADJUST" as const
                    : row.returned_at !== null ? "RETURNED" as const : null;
            return {
                work_order_id: row.work_order_id,
                item_id: row.item_id,
                sku: row.sku,
                name: row.name,
                status: row.status,
                quantity: new Prisma.Decimal(row.quantity).toNumber(),
                allocated_qty: new Prisma.Decimal(row.allocated_qty).toNumber(),
                remaining_qty: new Prisma.Decimal(row.remaining_qty).toNumber(),
                unit_name: row.unit_name,
                po_state: poState,
                linked_po_numbers: linkedNumbers,
                returned: poState === "RETURNED" && row.returned_at !== null
                    ? {
                        reason: row.returned_reason ?? "",
                        actor_name: actorNames.get(row.returned_by ?? "") ?? row.returned_by ?? "",
                        at: row.returned_at,
                        po_label: row.returned_po_label ?? "",
                    }
                    : null,
            };
        }),
        total: summary!.wo_count,
        page,
        take,
        summary: { wo_count: summary!.wo_count, fully_allocated_count: summary!.fully_allocated_count, open_count: summary!.open_count },
    };
};

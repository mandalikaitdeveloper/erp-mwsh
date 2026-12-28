import { Prisma, type PurchaseOrderStatus, type RecommendationSignOff } from "@prisma/client";
import type {
    RecommendationApproverDTO,
    RecommendationBlockerDTO,
    RecommendationItemRowDTO,
    RecommendationMakerDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { RmPlanningGroupSchema } from "@erp/shared/forecast/rm/rm-planning.schema";
import { floorToItemUnit } from "../../../../lib/item-unit-quantity.js";
import { presignUrl } from "../../../../lib/s3.js";
import { supplierCoverageCtes } from "../../../../lib/purchase-coverage/coverage.js";
import { fetchReservedByWorkOrder } from "../../../../lib/purchase-coverage/work-order-reserved.js";
import { resolveUnitFlows } from "../internal/sign-off/recommendation-legacy-guard.shared.js";
import { unitKeyOf, type RecommendationUnitState } from "../internal/sign-off/recommendation-stage.shared.js";
import type { SignOffUnit } from "../internal/sign-off/sign-off-content.shared.js";
import { findApprovalRateSnapshot, workOrderPeriodKey } from "../rm/internal/rm-work-order.shared.js";
import { blockersOf, isReady, itemRowCauseOf, type UnitPo } from "./recommendation.blockers.shared.js";

/**
 * The reads behind `GET unit` and `GET units` (api.md → Endpoints). One call gives the full read of many units, and every
 * statement runs in chunks of 1000 rows, so the number of statements depends on the row count only, never on the number of
 * units or Work Orders (D09, R18). The caller computes the states with the snapshot wrapper of be-basis (B1-R1-F2) and passes
 * them in. The facts around them (suppliers, periods, rates, POs, names) are advisory text of the strip and need no lock.
 */
const CHUNK = 1000;
const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"] as const;
const GROUP_LABEL = { FFO: "FFO", FP_IMPORT: "FP Import", FP_LOCAL: "FP Local", TESTER: "Kertas Tester" } as const;

export const chunked = <T>(list: readonly T[]): T[][] => {
    const chunks: T[][] = [];
    for (let start = 0; start < list.length; start += CHUNK) chunks.push(list.slice(start, start + CHUNK));
    return chunks;
};

/** The natural key of a unit as the wire carries it: the group code, the Projection id, or the literal DISCONTINUE. */
export const naturalKeyOf = (unit: SignOffUnit): string =>
    unit.scope === "RM_GROUP" ? unit.group : unit.scope === "PRODEV" ? unit.projectionId : "DISCONTINUE";

/** The unit reference of a response (`kind`, `key`, `month`, `year`). */
export const unitRefOf = (unit: SignOffUnit) => ({ kind: unit.scope, key: naturalKeyOf(unit), month: unit.month, year: unit.year });

export type UnitTotals ={ work_order_count: number; priority_count: number; non_priority_count: number };

/** Everything the two reads show about one unit. */
export type UnitRead = {
    unit: SignOffUnit;
    label: string;
    state: RecommendationUnitState;
    empty: boolean;
    totals: UnitTotals;
    maker: RecommendationMakerDTO | null;
    approver: RecommendationApproverDTO | null;
    rejectNote: string | null;
    /** Null for a unit of the new flow. */
    legacyFinished: boolean | null;
    blockers: RecommendationBlockerDTO[];
    draftPoCount: number;
    ready: boolean;
};

type WorkOrderFact = { id: number; item_id: string; month: number; year: number; quantity: Prisma.Decimal; positive: boolean; priority: "PRIORITY" | "NON_PRIORITY" };

const loadWorkOrders = async (db: Prisma.TransactionClient, ids: readonly number[]): Promise<Map<number, WorkOrderFact>> => {
    const facts = new Map<number, WorkOrderFact>();
    for (const part of chunked(ids)) {
        const rows = await db.rMWorkOrder.findMany({
            where: { id: { in: part } },
            select: { id: true, item_id: true, month: true, year: true, quantity: true, priority: true },
        });
        for (const row of rows) {
            if (row.item_id) facts.set(row.id, { id: row.id, item_id: row.item_id, month: row.month, year: row.year, quantity: row.quantity, positive: row.quantity.gt(0), priority: row.priority });
        }
    }
    return facts;
};

type ItemFact = { sku: string; name: string; type: "FG" | "RM"; preferred: number; nonIdr: boolean };

/** The SKU, the name, and the active preferred suppliers of each item (BR5). One item read and one supplier read per chunk. */
const loadItemFacts = async (db: Prisma.TransactionClient, itemIds: readonly string[]): Promise<Map<string, ItemFact>> => {
    const facts = new Map<string, ItemFact>();
    for (const part of chunked(itemIds)) {
        const items = await db.item.findMany({ where: { id: { in: part } }, select: { id: true, sku: true, name: true, type: true } });
        const suppliers = await db.itemSupplier.findMany({
            where: { item_id: { in: part }, is_preferred: true, supplier: { deleted_at: null } },
            select: { item_id: true, currency: true },
        });
        for (const item of items) facts.set(item.id, { sku: item.sku, name: item.name, type: item.type, preferred: 0, nonIdr: false });
        for (const row of suppliers) {
            const fact = facts.get(row.item_id);
            if (!fact) continue;
            fact.preferred += 1;
            if (row.currency !== "IDR") fact.nonIdr = true;
        }
    }
    return facts;
};

/** The finalized forecast periods among the item periods, keyed like `workOrderPeriodKey`. A plain read: it takes no lock. */
const loadFinalizedPeriods = async (
    db: Prisma.TransactionClient,
    periods: ReadonlyArray<{ itemId: string; month: number; year: number }>,
): Promise<Set<string>> => {
    const finalized = new Set<string>();
    for (const part of chunked(periods)) {
        const rows = await db.$queryRaw<Array<{ item_id: string; month: number; year: number }>>(Prisma.sql`
            SELECT f.item_id, f.month, f.year FROM rm_forecasts f
            JOIN unnest(${part.map((period) => period.itemId)}::text[], ${part.map((period) => period.month)}::int[], ${part.map((period) => period.year)}::int[])
              AS p(item_id, month, year) ON f.item_id = p.item_id AND f.month = p.month AND f.year = p.year
            WHERE f.status = 'FINALIZED'
        `);
        for (const row of rows) finalized.add(workOrderPeriodKey(row.item_id, row.month, row.year));
    }
    return finalized;
};

/** The note of the REJECTED row that ended the unit, keyed by the id of that latest row. */
const loadRejectNotes = async (db: Prisma.TransactionClient, latestIds: readonly string[]): Promise<Map<string, string | null>> => {
    const notes = new Map<string, string | null>();
    for (const part of chunked(latestIds)) {
        const rows = await db.recommendationSignOff.findMany({ where: { id: { in: part }, end_reason: "REJECTED" }, select: { id: true, end_note: true } });
        for (const row of rows) notes.set(row.id, row.end_note);
    }
    return notes;
};

const loadSignatureUrls = async (db: Prisma.TransactionClient, rows: readonly RecommendationSignOff[]): Promise<Map<string, string>> => {
    const ids = [...new Set(rows.flatMap((row) => (row.user_signature_id ? [row.user_signature_id] : [])))];
    const urls = new Map<string, string>();
    for (const part of chunked(ids)) {
        const signatures = await db.userSignature.findMany({ where: { id: { in: part } }, select: { id: true, file_key: true } });
        for (const signature of signatures) urls.set(signature.id, presignUrl(signature.file_key));
    }
    return urls;
};

/**
 * The POs that hold an allocation of any WO of each unit and are not CANCELLED, keyed by the unit key (BR15, BR22, BR24;
 * C2-R1-F3). The allocations of every approval cycle count: a PO of the first cycle that still has open quantity after a second
 * approval blocks the revise, and a second approval without a new PO still shows the old one. The caller passes the WO ids of
 * the units from the same snapshot. `open_qty` is the open quantity of the PO lines in the unit of the PO line, from the
 * shared coverage reader (flow.md → Revise).
 */
const loadUnitPos = async (db: Prisma.TransactionClient, workOrderIdsByUnit: ReadonlyMap<string, readonly number[]>): Promise<Map<string, UnitPo[]>> => {
    type Link = { work_order_id: number; po_item_id: string; po_slug: string; po_number: string | null; supplier_name: string; status: PurchaseOrderStatus; open_qty: string; item_sku: string | null; unit_name: string | null };
    const unitOfWorkOrder = new Map([...workOrderIdsByUnit].flatMap(([key, ids]) => ids.map((id) => [id, key] as const)));
    const linksOfUnit = new Map<string, Map<string, Link>>();
    for (const part of chunked([...unitOfWorkOrder.keys()])) {
        const rows = await db.$queryRaw<Link[]>(Prisma.sql`
            WITH links AS (
                SELECT DISTINCT a.work_order_id, a.po_item_id
                FROM po_work_order_allocations a
                WHERE a.work_order_id = ANY(${part}::int[])
            ),
            line_rows AS (
                SELECT poi.id, poi.ordered_qty, poi.cancelled_qty
                FROM purchase_order_items poi
                WHERE poi.id IN (SELECT po_item_id FROM links)
            ),
            ${supplierCoverageCtes(Prisma.sql`line_rows`)}
            SELECT links.work_order_id, links.po_item_id, po.slug AS po_slug, po.po_number, s.name AS supplier_name,
                   po.status::text AS status, coverage.open_qty::text AS open_qty,
                   COALESCE(NULLIF(poi.rm_code_snapshot, ''), item.sku) AS item_sku, COALESCE(NULLIF(poi.rm_uom_snapshot, ''), unit.name) AS unit_name
            FROM links
            JOIN purchase_order_items poi ON poi.id = links.po_item_id
            JOIN purchase_orders po ON po.id = poi.po_id
            JOIN suppliers s ON s.id = po.supplier_id
            LEFT JOIN items item ON item.id = poi.item_id
            LEFT JOIN units unit ON unit.id = poi.unit_id
            JOIN supplier_coverage coverage ON coverage.po_item_id = poi.id
            WHERE po.status <> 'CANCELLED'
        `);
        for (const row of rows) {
            const key = unitOfWorkOrder.get(row.work_order_id) as string;
            const lines = linksOfUnit.get(key) ?? new Map<string, Link>();
            lines.set(row.po_item_id, row);
            linksOfUnit.set(key, lines);
        }
    }
    const pos = new Map<string, UnitPo[]>();
    // C2-R2-F1: one entry per PO LINE with its own `open_qty` in the unit of the line (flow.md → Revise, the shape of
    // `blocking_pos[]`): 10 kg and 3 PCS on one PO are two entries, never 13. Sorted by PO slug, then by line id.
    for (const [key, lines] of linksOfUnit) {
        pos.set(key, [...lines.values()]
            .sort((left, right) => left.po_slug.localeCompare(right.po_slug) || left.po_item_id.localeCompare(right.po_item_id))
            .map((line) => ({ po_slug: line.po_slug, po_number: line.po_number, supplier_name: line.supplier_name, status: line.status, open_qty: Number(line.open_qty), item_sku: line.item_sku, unit_name: line.unit_name })));
    }
    return pos;
};

export const loadProjectionNames = async (db: Prisma.TransactionClient, ids: readonly string[]): Promise<Map<string, string>> => {
    const names = new Map<string, string>();
    for (const part of chunked(ids)) {
        const rows = await db.prodevProjection.findMany({ where: { id: { in: part } }, select: { id: true, forecast_group: { select: { name: true } } } });
        for (const row of rows) names.set(row.id, row.forecast_group.name);
    }
    return names;
};

const periodLabel = (unit: SignOffUnit): string => `${MONTHS[unit.month - 1]} ${unit.year}`;

export const labelOf = (unit: SignOffUnit, projectionNames: ReadonlyMap<string, string>): string => {
    if (unit.scope === "RM_GROUP") return `${GROUP_LABEL[unit.group]} ${periodLabel(unit)}`;
    if (unit.scope === "PRODEV") return `Prodev: ${projectionNames.get(unit.projectionId) ?? "Projection"} ${periodLabel(unit)}`;
    return `Discontinue ${periodLabel(unit)}`;
};

const signerBox = (row: RecommendationSignOff, urls: ReadonlyMap<string, string>): RecommendationMakerDTO => ({
    sign_off_id: row.id,
    signer_name: row.signer_name,
    signer_email: row.signer_email,
    signature_url: row.user_signature_id ? urls.get(row.user_signature_id) ?? null : null,
    signed_at: row.signed_at,
});

/**
 * The units of the months of the Sheet (README C10): per month the four planning groups, Discontinue, and one Prodev unit
 * per Projection that is OPEN in its launch window or that holds a WO, a sign-off row, or a legacy row in the month. Two
 * statements for the Prodev part, whatever the number of months.
 */
export const enumerateUnits = async (
    db: Prisma.TransactionClient,
    months: ReadonlyArray<{ month: number; year: number }>,
): Promise<SignOffUnit[]> => {
    const units: SignOffUnit[] = months.flatMap(({ month, year }): SignOffUnit[] => [
        { scope: "DISCONTINUE", month, year },
        ...RmPlanningGroupSchema.options.map((group): SignOffUnit => ({ scope: "RM_GROUP", group, month, year })),
    ]);
    // C2-R1-F5 (BR1, C10): only a Projection that is OPEN shows in the Sheet, whatever rows it still holds. A FINISHED Projection
    // keeps its WOs, sign-off rows, and legacy rows, and none of them brings it back.
    const withRows = await db.$queryRaw<Array<{ id: string; month: number; year: number }>>(Prisma.sql`
        SELECT DISTINCT u.prodev_projection_id AS id, u.month, u.year FROM (
            SELECT prodev_projection_id, month, year FROM rm_work_orders WHERE source = 'PRODEV' AND item_id IS NOT NULL AND prodev_projection_id IS NOT NULL
            UNION ALL SELECT prodev_projection_id, month, year FROM recommendation_sign_offs WHERE scope = 'PRODEV'
            UNION ALL SELECT prodev_projection_id, month, year FROM recommendation_legacy_units WHERE scope = 'PRODEV'
        ) u
        JOIN prodev_projections pp ON pp.id = u.prodev_projection_id AND pp.status = 'OPEN'
        JOIN unnest(${months.map((entry) => entry.month)}::int[], ${months.map((entry) => entry.year)}::int[]) AS p(month, year)
          ON u.month = p.month AND u.year = p.year
    `);
    const open = await db.prodevProjection.findMany({ where: { status: "OPEN" }, select: { id: true, launch_month: true, launch_year: true, horizon: true } });
    const seen = new Set<string>();
    const addProdev = (projectionId: string, month: number, year: number): void => {
        const unit: SignOffUnit = { scope: "PRODEV", projectionId, month, year };
        if (!seen.has(unitKeyOf(unit))) {
            seen.add(unitKeyOf(unit));
            units.push(unit);
        }
    };
    for (const row of withRows) addProdev(row.id, row.month, row.year);
    for (const projection of open) {
        const first = projection.launch_year * 12 + projection.launch_month - 1;
        for (const { month, year } of months) {
            const index = year * 12 + month - 1;
            if (index >= first && index < first + projection.horizon) addProdev(projection.id, month, year);
        }
    }
    return units;
};

/**
 * The full read of `units`, keyed by `unitKeyOf`. `states` holds the state of every unit (the caller read them in one
 * snapshot). The item facts, the periods, and the rate are read only for the units that can show their causes.
 */
export const loadUnitReads = async (
    db: Prisma.TransactionClient,
    units: readonly SignOffUnit[],
    states: ReadonlyMap<string, RecommendationUnitState>,
): Promise<Map<string, UnitRead>> => {
    const stateOf = (unit: SignOffUnit) => states.get(unitKeyOf(unit)) as RecommendationUnitState;
    const orders = await loadWorkOrders(db, [...new Set(units.flatMap((unit) => stateOf(unit).workOrderIds))]);
    const ordersOf = (unit: SignOffUnit) => stateOf(unit).workOrderIds.flatMap((id) => { const fact = orders.get(id); return fact ? [fact] : []; });

    // Supplier, rate, and period causes: only a new-flow unit that can still be submitted or approved shows them.
    const checked = units.filter((unit) => {
        const state = stateOf(unit);
        return state.flow === "RECOMMENDATION" && (state.approvalStage === "DRAFT" || state.approvalStage === "WAITING_APPROVAL" || state.approvalStage === "REVISION_REQUIRED");
    });
    const itemIds = [...new Set(checked.flatMap((unit) => ordersOf(unit).filter((fact) => fact.positive).map((fact) => fact.item_id)))];
    const itemFacts = await loadItemFacts(db, itemIds);
    const waiting = checked.filter((unit) => stateOf(unit).approvalStage === "WAITING_APPROVAL");
    // C2-R1-F6 (BR8, BR24): the period check covers the period of EVERY WO of the unit, whatever its quantity (flow.md → Classify
    // step); the supplier and rate checks above keep the quantity above 0.
    const finalized = await loadFinalizedPeriods(db, [...new Map(waiting.flatMap((unit) => ordersOf(unit))
        .map((fact) => [workOrderPeriodKey(fact.item_id, fact.month, fact.year), { itemId: fact.item_id, month: fact.month, year: fact.year }] as const)).values()]);
    const waitingItems = new Set(waiting.flatMap((unit) => ordersOf(unit).filter((fact) => fact.positive).map((fact) => fact.item_id)));
    const needsRate = [...waitingItems].some((itemId) => itemFacts.get(itemId)?.nonIdr);
    const hasRate = needsRate ? (await findApprovalRateSnapshot(db)) !== null : true;
    // B1-R1-F2 (BR8, BR16, BR24): the approve needs the rate only for a Draft PO line, and a line exists only for a WO with a positive
    // remainder (quantity minus what the non-CANCELLED POs reserve, `classifyEntries` step 4). The remainder is read here only when
    // there is no rate: with a rate the indicator never shows.
    const rateOrders = hasRate ? [] : waiting.flatMap((unit) => ordersOf(unit).filter((fact) => fact.positive && itemFacts.get(fact.item_id)?.nonIdr));
    const reserved = new Map<number, Prisma.Decimal>();
    for (const part of chunked([...new Set(rateOrders.map((fact) => fact.id))])) {
        for (const [id, total] of await fetchReservedByWorkOrder(db, part)) reserved.set(id, total);
    }
    // BE-R2-F2: the same remainder as the approve and its preview (`floorToItemUnit`): an FG remainder under 1 PCS makes no line.
    const hasRemainder = (fact: WorkOrderFact): boolean => {
        const type = itemFacts.get(fact.item_id)?.type;
        return type !== undefined && floorToItemUnit(fact.quantity.minus(reserved.get(fact.id) ?? 0), type).gt(0);
    };

    const approved = units.filter((unit) => stateOf(unit).flow === "RECOMMENDATION" && stateOf(unit).approvalStage === "APPROVED");
    const posByUnit = await loadUnitPos(db, new Map(approved.map((unit) => [unitKeyOf(unit), stateOf(unit).workOrderIds] as const)));
    const rejectNotes = await loadRejectNotes(db, units.flatMap((unit) => {
        const state = stateOf(unit);
        return state.flow === "RECOMMENDATION" && state.approvalStage === "REVISION_REQUIRED" && state.latest ? [state.latest.id] : [];
    }));
    const flows = await resolveUnitFlows(db, units.filter((unit) => stateOf(unit).flow === "LEGACY"));
    const signatureUrls = await loadSignatureUrls(db, units.flatMap((unit) => { const state = stateOf(unit); return [state.maker, state.approver].filter((row): row is RecommendationSignOff => row !== null); }));
    const projectionNames = await loadProjectionNames(db, units.flatMap((unit) => (unit.scope === "PRODEV" ? [unit.projectionId] : [])));

    return new Map(units.map((unit): [string, UnitRead] => {
        const key = unitKeyOf(unit);
        const state = stateOf(unit);
        const own = ordersOf(unit);
        const legacy = state.flow === "LEGACY";
        // C2-R1-F4 (BR14, AC43c, AC61): `empty` is the content of the unit only. The flow and the stage decide whether the EMPTY tab
        // and the confirm action apply: a legacy unit without a WO is empty and still finishes in the old flow.
        const empty = !state.hasPositiveWorkOrder;
        const rowOf = (fact: WorkOrderFact, cause: RecommendationItemRowDTO["cause"]): RecommendationItemRowDTO => {
            const item = itemFacts.get(fact.item_id);
            return { item_id: fact.item_id, sku: item?.sku ?? "", name: item?.name ?? "", cause };
        };
        const positive = [...new Map(own.filter((fact) => fact.positive).map((fact) => [fact.item_id, fact] as const)).values()];
        const supplierRows = checked.includes(unit) ? positive.flatMap((fact) => {
            const cause = itemRowCauseOf(itemFacts.get(fact.item_id)?.preferred ?? 0);
            return cause ? [rowOf(fact, cause)] : [];
        }) : [];
        const rateRows = state.flow === "RECOMMENDATION" && state.approvalStage === "WAITING_APPROVAL" && !hasRate
            ? [...new Map(own.filter((fact) => fact.positive && itemFacts.get(fact.item_id)?.nonIdr && hasRemainder(fact)).map((fact) => [fact.item_id, fact] as const)).values()]
                .map((fact) => rowOf(fact, "RATE_MISSING"))
            : [];
        const periodFinalized = state.flow === "RECOMMENDATION" && state.approvalStage === "WAITING_APPROVAL"
            && own.some((fact) => finalized.has(workOrderPeriodKey(fact.item_id, fact.month, fact.year)));
        const pos = state.approver && state.flow === "RECOMMENDATION" && state.approvalStage === "APPROVED" ? posByUnit.get(key) ?? [] : [];
        const legacyFinished = legacy ? flows.get(key)?.finished ?? false : null;
        const facts = {
            flow: state.flow, stage: state.approvalStage, empty,
            stale: state.approvalStage === "WAITING_APPROVAL" && state.maker !== null && state.maker.fingerprint !== state.fingerprint,
            legacyFinished, supplierRows, rateRows, periodFinalized, pos,
        };
        const blockers = blockersOf(facts);
        return [key, {
            unit, label: labelOf(unit, projectionNames), state, empty,
            totals: {
                work_order_count: state.workOrderIds.length,
                priority_count: own.filter((fact) => fact.priority === "PRIORITY").length,
                non_priority_count: own.filter((fact) => fact.priority === "NON_PRIORITY").length,
            },
            maker: state.maker ? signerBox(state.maker, signatureUrls) : null,
            approver: state.approver ? { ...signerBox(state.approver, signatureUrls), is_empty_confirmation: state.approver.is_empty_confirmation } : null,
            rejectNote: state.flow === "RECOMMENDATION" && state.approvalStage === "REVISION_REQUIRED" && state.latest ? rejectNotes.get(state.latest.id) ?? null : null,
            legacyFinished, blockers, draftPoCount: new Set(pos.map((po) => po.po_slug)).size, ready: isReady(facts, blockers),
        }];
    }));
};

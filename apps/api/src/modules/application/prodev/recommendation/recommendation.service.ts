import { Prisma } from "@prisma/client";
import type { RatioText } from "@erp/shared/lib/unit-ratio";
import prisma from "../../../../config/prisma.js";
import { NotFoundError } from "../../../../lib/errors.js";
import { bomDecimalToNumber, itemBomProduct } from "../../../../lib/planning/recipe-bom.utils.js";
import { conversionIdsOf, optionsOfComponent, readConversionTrees, unitOptionsByComponent } from "../../../../lib/recipe-write.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { hasKey } from "../../../../lib/utils/has-key.js";
import { WRITER_GATE } from "../../forecast/internal/sign-off/recommendation-gate.shared.js";
import { assertUnitStage, lockUnits, unitKeyOf } from "../../forecast/internal/sign-off/recommendation-stage.shared.js";
import type { SignOffUnit } from "../../forecast/internal/sign-off/sign-off-content.shared.js";
import { PLANNED_COMPONENT_SQL } from "../internal/prodev.component.shared.js";
import { lockOpenProjection, projectionNotFound, staleVersion } from "../internal/prodev.lock.shared.js";
import { periodKey, periodsFrom } from "../internal/prodev.period.utils.js";
import type {
    QueryProdevRecommendationDTO,
    RequestProdevCorrectionsDTO,
    ResponseProdevRecommendationListDTO,
    ResponseProdevCorrectionsDTO,
    ResponseProdevRecommendationDTO,
} from "./recommendation.schema.js";

const TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 };
const ZERO = new Prisma.Decimal(0);
const ITEM_UNIT_RATIO: RatioText = { n: "1", d: "1" };

// ── List (BR9, BR10) ─────────────────────────────────────────────────────────

/** Component items of a Projection: in an item member recipe, or with a correction or a Prodev item Work Order (BR1: item rows only). */
const projectionItemIds = (projectionId: string): Prisma.Sql => Prisma.sql`
    SELECT l.component_item_id FROM "production_recipe_lines" l
        JOIN "prodev_projection_members" m ON m.item_id = l.recipe_item_id WHERE m.projection_id = ${projectionId}
    UNION SELECT item_id FROM "prodev_recommendation_corrections" WHERE projection_id = ${projectionId} AND item_id IS NOT NULL
    UNION SELECT item_id FROM "rm_work_orders" WHERE prodev_projection_id = ${projectionId} AND item_id IS NOT NULL`;

const searchFilter = (search: string | undefined): Prisma.Sql =>
    search
        ? Prisma.sql`AND (position(lower(${search}) in lower(i.name)) > 0 OR position(lower(${search}) in lower(i.sku)) > 0)`
        : Prisma.empty;

/**
 * recommendation-approval (BR2, P2-R4-F2): a row matches when its Prodev WO of the chosen month and year has the Priority. An
 * item with no WO in that period matches neither value. The query schema makes `month` and `year` come with `priority`.
 */
const priorityFilter = (projectionId: string, query: QueryProdevRecommendationDTO): Prisma.Sql =>
    query.priority && query.month !== undefined && query.year !== undefined
        ? Prisma.sql`AND EXISTS (
            SELECT 1 FROM "rm_work_orders" w
            WHERE w.prodev_projection_id = ${projectionId} AND w.item_id = i.id AND w.month = ${query.month} AND w.year = ${query.year}
              AND w.priority = ${query.priority}::"RMWorkOrderPriority")`
        : Prisma.empty;

const roundQuantity =(value: Prisma.Decimal.Value): number => Math.round(Number(value));

const groupBy = <Row, Key extends string>(rows: Row[], keyOf: (row: Row) => Key): Map<Key, Row[]> => {
    const groups = new Map<Key, Row[]>();
    for (const row of rows) {
        const group = groups.get(keyOf(row));
        if (group) group.push(row);
        else groups.set(keyOf(row), [row]);
    }
    return groups;
};

/**
 * Lists the Prodev Recommendation per component item (BR9, BR10). Reads no stock, "Di QC", or Open PO.
 * Statements per page, none per row: the Projection, the page ids, the total, one batched read each for the items, members,
 * recipe lines, forecast rows, corrections, and Work Orders, and one for the unit conversions.
 * An old Projection (no item member, BR1) throws NotFoundError (AC28).
 */
export const list = async (
    projectionId: string,
    query: QueryProdevRecommendationDTO,
): Promise<ResponseProdevRecommendationListDTO> => {
    const projection = await prisma.prodevProjection.findFirst({
        where: { id: projectionId, members: { some: { item_id: { not: null } } } },
        select: { launch_month: true, launch_year: true, horizon: true },
    });
    if (!projection) throw projectionNotFound();
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 20));
    const filter = Prisma.sql`${searchFilter(query.search)} ${priorityFilter(projectionId, query)}`;
    const [pageRows, totals] = await Promise.all([
        prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
            SELECT i.id FROM "items" i
            WHERE i.id IN (${projectionItemIds(projectionId)}) AND ${PLANNED_COMPONENT_SQL} ${filter}
            ORDER BY i.name, i.id LIMIT ${take} OFFSET ${skip}`),
        prisma.$queryRaw<Array<{ total: number }>>(Prisma.sql`
            SELECT COUNT(*)::int AS total FROM "items" i
            WHERE i.id IN (${projectionItemIds(projectionId)}) AND ${PLANNED_COMPONENT_SQL} ${filter}`),
    ]);
    const total = totals[0]?.total ?? 0;
    const itemIds = pageRows.map((row) => row.id);
    if (itemIds.length === 0) return { items: [], total, page, take, query };

    const launch = { year: projection.launch_year, month: projection.launch_month };
    const months = periodsFrom(launch, projection.horizon);
    const [components, members, lines, forecasts, corrections, workOrderRows] = await Promise.all([
        prisma.item.findMany({
            where: { id: { in: itemIds } },
            select: { id: true, sku: true, name: true, type: true, unit_id: true, unit_conversion_id: true, unit: { select: { name: true } } },
        }),
        prisma.prodevProjectionMember.findMany({
            where: { projection_id: projectionId, item_id: { not: null } },
            select: { item_id: true, item: { select: { size: { select: { size: true } } } } },
        }),
        prisma.productionRecipeLine.findMany({
            where: { component_item_id: { in: itemIds }, recipe: { item: { prodev_members: { some: { projection_id: projectionId } } } } },
            orderBy: { id: "asc" },
            select: { recipe_item_id: true, component_item_id: true, quantity: true, use_size_calc: true, unit_id: true },
        }),
        prisma.prodevForecast.findMany({
            where: { projection_id: projectionId, item_id: { not: null }, OR: months.map((period) => ({ year: period.year, month: period.month })) },
            select: { item_id: true, year: true, month: true, final_forecast: true, safety_quantity: true },
        }),
        prisma.prodevRecommendationCorrection.findMany({ where: { projection_id: projectionId, item_id: { in: itemIds } } }),
        prisma.rMWorkOrder.findMany({
            // Item rows only (BR1, BR11): an old `rm_id` Prodev Work Order is never shown.
            where: { prodev_projection_id: projectionId, item_id: { in: itemIds } },
            orderBy: [{ year: "asc" }, { month: "asc" }, { id: "asc" }],
            // R22: `_count` joins in the same statement, so the list runs one WO read whatever its rows (D09).
            select: {
                id: true, item_id: true, version: true, month: true, year: true, status: true, quantity: true, priority: true,
                _count: { select: { po_allocations: true } },
            },
        }),
    ]);
    const workOrders = workOrderRows.filter(hasKey("item_id"));
    const componentById = new Map(components.map((component) => [component.id, component]));
    const trees = await readConversionTrees(prisma, conversionIdsOf(components));
    const optionsByItem = unitOptionsByComponent(components.map((component) => ({ ...component })), trees);
    // The ratio of one recipe line to the component unit: the item unit is 1/1, a conversion unit has its exact ratio (BR9).
    const ratioOf = (line: { component_item_id: string; unit_id: number | null }): RatioText => {
        const options = optionsOfComponent(optionsByItem, line.component_item_id);
        if (line.unit_id === null) return ITEM_UNIT_RATIO;
        const option = options.find((entry) => entry.unit_id === line.unit_id);
        if (!option) throw new Error(`Recipe line unit ${line.unit_id} is not a unit of its component`);
        return option.ratio;
    };

    const sizeByItem = new Map(members.flatMap((member) => (member.item_id === null ? [] : [[member.item_id, member.item?.size?.size ?? null] as const])));
    const forecastByItem = new Map<string, Map<string, { final: number; safety: number }>>();
    for (const row of forecasts) {
        if (row.item_id === null) continue;
        const byMonth = forecastByItem.get(row.item_id) ?? new Map();
        byMonth.set(periodKey(row), { final: roundQuantity(row.final_forecast), safety: roundQuantity(row.safety_quantity) });
        forecastByItem.set(row.item_id, byMonth);
    }
    const linesByItem = groupBy(lines, (line) => line.component_item_id);
    const correctionByItem = new Map(corrections.flatMap((row) => (row.item_id === null ? [] : [[row.item_id, row] as const])));
    const orderByItem = groupBy(workOrders, (order) => order.item_id);

    const items = itemIds.flatMap((itemId): ResponseProdevRecommendationDTO[] => {
        const component = componentById.get(itemId);
        if (!component) return [];
        const monthly = new Map(months.map((period) => [periodKey(period), ZERO]));
        let safety = ZERO;
        for (const line of linesByItem.get(itemId) ?? []) {
            const size = sizeByItem.get(line.recipe_item_id) ?? null;
            const byMonth = forecastByItem.get(line.recipe_item_id);
            const ratio = ratioOf(line);
            const quantity = line.quantity.toFixed();
            for (const period of months) {
                const final = byMonth?.get(periodKey(period))?.final ?? 0;
                monthly.set(periodKey(period), monthly.get(periodKey(period))!.add(itemBomProduct(final, quantity, ratio, line.use_size_calc, size)));
            }
            // The safety value repeats on every month row; the launch month holds it once (BR8, BR10).
            const launchSafety = byMonth?.get(periodKey(launch))?.safety ?? 0;
            safety = safety.add(itemBomProduct(launchSafety, quantity, ratio, line.use_size_calc, size));
        }
        const need = [...monthly.values()].reduce((sum, value) => sum.add(value), ZERO);
        const correction = correctionByItem.get(itemId) ?? null;
        const target = correction?.quantity != null ? correction.quantity : need.add(safety);
        const orders = orderByItem.get(itemId) ?? [];
        const approved = orders.filter((order) => order.status === "APPROVED").reduce((sum, order) => sum.add(order.quantity), ZERO);
        return [{
            item_id: component.id,
            sku: component.sku,
            name: component.name,
            item_type: component.type,
            uom: component.unit.name,
            monthly_need: months.map((period) => ({ year: period.year, month: period.month, quantity: bomDecimalToNumber(monthly.get(periodKey(period))!) })),
            need_quantity: bomDecimalToNumber(need),
            safety_quantity: bomDecimalToNumber(safety),
            target_quantity: target.toNumber(),
            correction: correction
                ? {
                    quantity: correction.quantity === null ? null : correction.quantity.toNumber(),
                    reason: correction.reason,
                    version: correction.version,
                    updated_by: correction.updated_by ?? correction.created_by,
                    updated_at: correction.updated_at,
                }
                : null,
            approved_quantity: approved.toNumber(),
            recommendation_quantity: Prisma.Decimal.max(ZERO, target.sub(approved)).toNumber(),
            work_orders: orders.map((order) => ({
                id: order.id,
                version: order.version,
                month: order.month,
                year: order.year,
                status: order.status,
                quantity: order.quantity.toNumber(),
                work_order_priority: order.priority,
                has_allocation: order._count.po_allocations > 0,
            })),
        }];
    });
    return { items, total, page, take, query };
};

// ── Corrections (BR10, BR22) ─────────────────────────────────────────────────

/**
 * Sets or clears the target of component item rows. Each row carries the version the client read; 0 means no row yet.
 * One stale row refuses the whole batch. Throws NotFoundError (unknown or old Projection, or an item that is not a planned
 * component), ConflictError (FINISHED Projection) or ConflictError STALE_VERSION.
 */
export const setCorrections = async (
    projectionId: string,
    data: RequestProdevCorrectionsDTO,
    actorEmail: string,
): Promise<ResponseProdevCorrectionsDTO> =>
    prisma.$transaction(async (tx) => {
        // A correction has no month: it changes the content of every unit of the Projection (flow.md → Unit content).
        // Unit keys come from a read without a lock; the unit locks come before the Projection lock. DRAFT only (BR22).
        const readUnits = async (): Promise<SignOffUnit[]> => (await tx.rMWorkOrder.findMany({
            where: { prodev_projection_id: projectionId, item_id: { not: null } }, distinct: ["month", "year"], select: { month: true, year: true },
        })).map((period) => ({ scope: "PRODEV", projectionId, month: period.month, year: period.year }));
        const units = await readUnits();
        await lockUnits(tx, units, "SHARED");
        await lockOpenProjection(tx, projectionId);
        // A WO of a new period may have committed after the first read: its unit lock is not held, so the stage cannot be trusted.
        // The Projection lock stops new WOs now. A changed set is a retry for the client (unit locks stay before the Projection lock).
        const lockedKeys = new Set(units.map(unitKeyOf));
        const nowUnits = await readUnits();
        if (nowUnits.length !== lockedKeys.size || nowUnits.some((unit) => !lockedKeys.has(unitKeyOf(unit)))) {
            throw staleVersion("Rekomendasi berubah. Muat ulang lalu coba lagi.");
        }
        await assertUnitStage(tx, units, WRITER_GATE);
        const itemIds = data.rows.map((row) => row.item_id);
        const items = await tx.$queryRaw<Array<{ id: string; type: "FG" | "RM" }>>(Prisma.sql`
            SELECT i.id, i.type FROM "items" i
            WHERE i.id IN (${Prisma.join(itemIds)}) AND i.deleted_at IS NULL AND i.is_others = FALSE AND ${PLANNED_COMPONENT_SQL}`);
        if (items.length !== itemIds.length) throw new NotFoundError("Satu atau lebih material tidak ditemukan");
        const typeById = new Map(items.map((item) => [item.id, item.type]));
        const existing = await tx.prodevRecommendationCorrection.findMany({
            where: { projection_id: projectionId, item_id: { in: itemIds } },
            select: { item_id: true, version: true },
        });
        const versionByItem = new Map(existing.flatMap((row) => (row.item_id === null ? [] : [[row.item_id, row.version] as const])));

        const toCreate: typeof data.rows = [];
        const toUpdate: typeof data.rows = [];
        for (const row of data.rows) {
            const current = versionByItem.get(row.item_id) ?? 0;
            if (current !== row.version) throw staleVersion("Koreksi sudah berubah. Muat ulang lalu coba lagi.");
            (current === 0 ? toCreate : toUpdate).push(row);
        }
        if (toCreate.length > 0) {
            await tx.prodevRecommendationCorrection.createMany({
                data: toCreate.map((row) => ({
                    projection_id: projectionId,
                    item_id: row.item_id,
                    item_type: typeById.get(row.item_id)!,
                    quantity: row.quantity,
                    reason: row.reason ?? null,
                    created_by: actorEmail,
                })),
            });
        }
        if (toUpdate.length > 0) {
            const updated = await tx.$executeRaw(Prisma.sql`
                UPDATE "prodev_recommendation_corrections" AS c
                SET quantity = v.quantity, reason = v.reason, version = c.version + 1, updated_by = ${actorEmail}, updated_at = NOW() AT TIME ZONE 'UTC'
                FROM unnest(
                    ${toUpdate.map((row) => row.item_id)}::text[],
                    ${toUpdate.map((row) => (row.quantity === null ? null : String(row.quantity)))}::numeric[],
                    ${toUpdate.map((row) => row.reason ?? null)}::text[],
                    ${toUpdate.map((row) => row.version)}::int[]
                ) AS v(item_id, quantity, reason, version)
                WHERE c.projection_id = ${projectionId} AND c.item_id = v.item_id AND c.version = v.version`);
            if (updated !== toUpdate.length) throw staleVersion("Koreksi sudah berubah. Muat ulang lalu coba lagi.");
        }
        const saved = await tx.prodevRecommendationCorrection.findMany({
            where: { projection_id: projectionId, item_id: { in: itemIds } },
            select: { item_id: true, quantity: true, reason: true, version: true },
        });
        const savedByItem = new Map(saved.flatMap((row) => (row.item_id === null ? [] : [[row.item_id, row] as const])));
        return {
            items: data.rows.map((row) => {
                const result = savedByItem.get(row.item_id)!;
                return {
                    item_id: row.item_id,
                    quantity: result.quantity === null ? null : result.quantity.toNumber(),
                    reason: result.reason,
                    version: result.version,
                };
            }),
        };
    }, TX_OPTIONS);

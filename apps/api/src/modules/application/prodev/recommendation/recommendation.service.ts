import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { NotFoundError } from "../../../../lib/errors.js";
import { bomDecimalToNumber, decimalProduct } from "../../../../lib/planning/recipe-bom.utils.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { hasKey } from "../../../../lib/utils/has-key.js";
import { WRITER_GATE } from "../../forecast/internal/sign-off/recommendation-gate.shared.js";
import { assertUnitStage, lockUnits, unitKeyOf } from "../../forecast/internal/sign-off/recommendation-stage.shared.js";
import type { SignOffUnit } from "../../forecast/internal/sign-off/sign-off-content.shared.js";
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

// ── List (BR5, BR6, BR7) ─────────────────────────────────────────────────────

/** RM of a Projection: in a member BOM, or with a correction or a Prodev Work Order. */
const projectionRmIds = (projectionId: string): Prisma.Sql => Prisma.sql`
    SELECT i.rm_id FROM "fg_recipe_items" i
        JOIN "prodev_projection_members" m ON m.fg_id = i.fg_id WHERE m.projection_id = ${projectionId}
    UNION SELECT rm_id FROM "prodev_recommendation_corrections" WHERE projection_id = ${projectionId}
    UNION SELECT rm_id FROM "rm_work_orders" WHERE prodev_projection_id = ${projectionId} AND item_id IS NULL`;

const searchFilter = (search: string | undefined): Prisma.Sql =>
    search
        ? Prisma.sql`AND (position(lower(${search}) in lower(r.name)) > 0 OR position(lower(${search}) in lower(coalesce(r.barcode, ''))) > 0)`
        : Prisma.empty;

const roundQuantity = (value: Prisma.Decimal.Value): number => Math.round(Number(value));

const groupByRm = <Row extends { rm_id: string }>(rows: Row[]): Map<string, Row[]> => {
    const groups = new Map<string, Row[]>();
    for (const row of rows) {
        const group = groups.get(row.rm_id);
        if (group) group.push(row);
        else groups.set(row.rm_id, [row]);
    }
    return groups;
};

/**
 * Lists the Prodev Recommendation per RM (BR5, BR7). Reads no stock, "Di QC", or Open PO (BR6).
 * Nine queries per page, none per row: the Projection, the page ids, the total, then one batched
 * read each for RM, members, BOM lines, forecast rows, corrections, and Work Orders.
 * Throws NotFoundError for an unknown Projection.
 */
export const list = async (
    projectionId: string,
    query: QueryProdevRecommendationDTO,
): Promise<ResponseProdevRecommendationListDTO> => {
    const projection = await prisma.prodevProjection.findUnique({
        where: { id: projectionId },
        select: { launch_month: true, launch_year: true, horizon: true },
    });
    if (!projection) throw projectionNotFound();
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 20));
    const filter = searchFilter(query.search);
    const [pageRows, totals] = await Promise.all([
        prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
            SELECT r.id FROM "raw_materials" r
            WHERE r.id IN (${projectionRmIds(projectionId)}) ${filter}
            ORDER BY r.name, r.id LIMIT ${take} OFFSET ${skip}`),
        prisma.$queryRaw<Array<{ total: number }>>(Prisma.sql`
            SELECT COUNT(*)::int AS total FROM "raw_materials" r
            WHERE r.id IN (${projectionRmIds(projectionId)}) ${filter}`),
    ]);
    const total = totals[0]?.total ?? 0;
    const rmIds = pageRows.map((row) => row.id);
    if (rmIds.length === 0) return { items: [], total, page, take, query };

    const launch = { year: projection.launch_year, month: projection.launch_month };
    const months = periodsFrom(launch, projection.horizon);
    const [rms, members, lines, forecasts, corrections, workOrderRows] = await Promise.all([
        prisma.rawMaterial.findMany({
            where: { id: { in: rmIds } },
            select: { id: true, slug: true, name: true, barcode: true, unit: { select: { name: true } } },
        }),
        prisma.prodevProjectionMember.findMany({
            where: { projection_id: projectionId },
            select: { fg_id: true, fg: { select: { size: { select: { size: true } } } } },
        }),
        prisma.fGRecipeItem.findMany({
            where: { rm_id: { in: rmIds }, recipe: { fg: { prodev_member: { projection_id: projectionId } } } },
            orderBy: { id: "asc" },
            select: { fg_id: true, rm_id: true, quantity: true, use_size_calc: true },
        }),
        prisma.prodevForecast.findMany({
            where: { projection_id: projectionId, OR: months.map((period) => ({ year: period.year, month: period.month })) },
            select: { fg_id: true, year: true, month: true, final_forecast: true, safety_quantity: true },
        }),
        prisma.prodevRecommendationCorrection.findMany({ where: { projection_id: projectionId, rm_id: { in: rmIds } } }),
        prisma.rMWorkOrder.findMany({
            // Old rows only (BR21, N4): a Prodev Work Order never has an item key.
            where: { prodev_projection_id: projectionId, rm_id: { in: rmIds }, item_id: null },
            orderBy: [{ year: "asc" }, { month: "asc" }, { id: "asc" }],
            select: { id: true, rm_id: true, version: true, month: true, year: true, status: true, quantity: true },
        }),
    ]);
    const workOrders = workOrderRows.filter(hasKey("rm_id"));

    const sizeByFg = new Map(members.map((member) => [member.fg_id, member.fg.size?.size ?? null]));
    const forecastByFg = new Map<string, Map<string, { final: number; safety: number }>>();
    for (const row of forecasts) {
        const byMonth = forecastByFg.get(row.fg_id) ?? new Map();
        byMonth.set(periodKey(row), { final: roundQuantity(row.final_forecast), safety: roundQuantity(row.safety_quantity) });
        forecastByFg.set(row.fg_id, byMonth);
    }
    const linesByRm = groupByRm(lines);
    const correctionByRm = new Map(corrections.map((row) => [row.rm_id, row]));
    const orderByRm = groupByRm(workOrders);
    const rmById = new Map(rms.map((rm) => [rm.id, rm]));

    const items = rmIds.flatMap((rmId): ResponseProdevRecommendationDTO[] => {
        const rm = rmById.get(rmId);
        if (!rm) return [];
        const monthly = new Map(months.map((period) => [periodKey(period), ZERO]));
        let safety = ZERO;
        for (const line of linesByRm.get(rmId) ?? []) {
            const size = sizeByFg.get(line.fg_id) ?? null;
            const byMonth = forecastByFg.get(line.fg_id);
            for (const period of months) {
                const final = byMonth?.get(periodKey(period))?.final ?? 0;
                monthly.set(periodKey(period), monthly.get(periodKey(period))!.add(
                    decimalProduct(final, line.quantity.toString(), line.use_size_calc, size).floor(),
                ));
            }
            // The safety value repeats on every month row; the launch month holds it once (BR4, BR7).
            const launchSafety = byMonth?.get(periodKey(launch))?.safety ?? 0;
            safety = safety.add(decimalProduct(launchSafety, line.quantity.toString(), line.use_size_calc, size).floor());
        }
        const need = [...monthly.values()].reduce((sum, value) => sum.add(value), ZERO);
        const correction = correctionByRm.get(rmId) ?? null;
        const target = correction?.quantity != null ? correction.quantity : need.add(safety);
        const orders = orderByRm.get(rmId) ?? [];
        const approved = orders.filter((order) => order.status === "APPROVED").reduce((sum, order) => sum.add(order.quantity), ZERO);
        return [{
            rm_slug: rm.slug,
            rm_code: rm.barcode,
            rm_name: rm.name,
            uom: rm.unit?.name ?? null,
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
            })),
        }];
    });
    return { items, total, page, take, query };
};

// ── Corrections (BR7, BR22) ──────────────────────────────────────────────────

/**
 * Sets or clears the target of RM rows. Each row carries the version the client read; 0 means no row yet.
 * One stale row refuses the whole batch. Throws NotFoundError (unknown Projection or RM),
 * ConflictError (FINISHED Projection) or ConflictError STALE_VERSION.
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
            where: { prodev_projection_id: projectionId }, distinct: ["month", "year"], select: { month: true, year: true },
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
        const slugs = data.rows.map((row) => row.rm_slug);
        const rms = await tx.rawMaterial.findMany({
            where: { slug: { in: slugs }, deleted_at: null, is_others: false },
            select: { id: true, slug: true },
        });
        if (rms.length !== slugs.length) throw new NotFoundError("Satu atau lebih bahan baku tidak ditemukan");
        const rmIdBySlug = new Map(rms.map((rm) => [rm.slug, rm.id]));
        const existing = await tx.prodevRecommendationCorrection.findMany({
            where: { projection_id: projectionId, rm_id: { in: rms.map((rm) => rm.id) } },
            select: { rm_id: true, version: true },
        });
        const versionByRm = new Map(existing.map((row) => [row.rm_id, row.version]));

        const toCreate: typeof data.rows = [];
        const toUpdate: typeof data.rows = [];
        for (const row of data.rows) {
            const current = versionByRm.get(rmIdBySlug.get(row.rm_slug)!) ?? 0;
            if (current !== row.version) throw staleVersion("Koreksi sudah berubah. Muat ulang lalu coba lagi.");
            (current === 0 ? toCreate : toUpdate).push(row);
        }
        if (toCreate.length > 0) {
            await tx.prodevRecommendationCorrection.createMany({
                data: toCreate.map((row) => ({
                    projection_id: projectionId,
                    rm_id: rmIdBySlug.get(row.rm_slug)!,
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
                    ${toUpdate.map((row) => rmIdBySlug.get(row.rm_slug)!)}::text[],
                    ${toUpdate.map((row) => (row.quantity === null ? null : String(row.quantity)))}::numeric[],
                    ${toUpdate.map((row) => row.reason ?? null)}::text[],
                    ${toUpdate.map((row) => row.version)}::int[]
                ) AS v(rm_id, quantity, reason, version)
                WHERE c.projection_id = ${projectionId} AND c.rm_id = v.rm_id AND c.version = v.version`);
            if (updated !== toUpdate.length) throw staleVersion("Koreksi sudah berubah. Muat ulang lalu coba lagi.");
        }
        const saved = await tx.prodevRecommendationCorrection.findMany({
            where: { projection_id: projectionId, rm_id: { in: rms.map((rm) => rm.id) } },
            select: { rm_id: true, quantity: true, reason: true, version: true },
        });
        const savedByRm = new Map(saved.map((row) => [row.rm_id, row]));
        return {
            items: data.rows.map((row) => {
                const result = savedByRm.get(rmIdBySlug.get(row.rm_slug)!)!;
                return {
                    rm_slug: row.rm_slug,
                    quantity: result.quantity === null ? null : result.quantity.toNumber(),
                    reason: result.reason,
                    version: result.version,
                };
            }),
        };
    }, TX_OPTIONS);

import { Prisma } from "@prisma/client";
import type {
    RmPlanningGroupDTO,
    RmPlanningVisibilityDTO,
} from "@erp/shared/forecast/rm/rm-planning.schema";
import { resolvePlanningGroup, type PreferredSupplierGroupRow } from "./rm-planning.utils.js";
import { loadRmPlanningSource } from "./rm-planning.source.shared.js";
import { fetchBomSalesMap } from "./rm-forecast.bom.shared.js";
import type { ForecastRmReadDb } from "./rm-forecast.db.shared.js";

type ForecastStatusFilter = "DRAFT" | "FINALIZED" | "ADJUSTED";

export type RmPlanningScopeInput = {
    search?: string;
    group?: RmPlanningGroupDTO;
    visibility: RmPlanningVisibilityDTO;
    status?: ForecastStatusFilter;
    sortBy: "code" | "need_produce" | undefined;
    sortOrder: "asc" | "desc";
    anchor: { month: number; year: number };
    activeMode: boolean;
    skip: number;
    take: number;
};

const PREFERRED_SUPPLIER_CTE = Prisma.sql`
    SELECT sm.raw_material_id,
        CASE WHEN COUNT(*) = 1 THEN
            CASE WHEN BOOL_OR(s.is_fragrance) THEN 'FFO'
                 WHEN MIN(s.source::text) = 'IMPORT' THEN 'FP_IMPORT'
                 ELSE 'FP_LOCAL' END
        ELSE NULL END AS preferred_group
    FROM supplier_materials sm
    JOIN suppliers s ON s.id = sm.supplier_id
    WHERE sm.is_preferred = true AND s.deleted_at IS NULL
    GROUP BY sm.raw_material_id
`;

/**
 * RM barcodes intentionally excluded from the Forecast RM / Rekomendasi list.
 * Kept as an explicit code-level exclusion (no master column exists for a
 * forecast-specific hide) so it is reviewable and single-sourced.
 */
const EXCLUDED_FORECAST_RM_BARCODES: readonly string[] = ["FO-ALK"];

const excludedBarcodeSql = EXCLUDED_FORECAST_RM_BARCODES.length > 0
    ? Prisma.sql`AND rm.barcode NOT IN (${Prisma.join(EXCLUDED_FORECAST_RM_BARCODES)})`
    : Prisma.empty;

const orderSql = (input: RmPlanningScopeInput): Prisma.Sql => {
    const direction = input.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    if (input.sortBy === "code") {
        return Prisma.sql`ORDER BY base.barcode ${direction} NULLS LAST, base.id ASC`;
    }
    if (input.sortBy === "need_produce") {
        return Prisma.sql`ORDER BY base.persisted_need ${direction}, base.id ASC`;
    }
    return Prisma.sql`ORDER BY base.updated_at ${direction} NULLS LAST, base.id ASC`;
};

/** Latest calendar month that has any FG issuance; drives the default RM ordering. */
const fetchLatestFgIssuancePeriod = async (
    db: ForecastRmReadDb,
): Promise<{ year: number; month: number } | null> => {
    const rows = await db.$queryRaw<Array<{ year: number; month: number }>>(
        Prisma.sql`SELECT year, month FROM fg_issuances ORDER BY year DESC, month DESC LIMIT 1`,
    );
    const row = rows[0];
    return row ? { year: Number(row.year), month: Number(row.month) } : null;
};

/**
 * Resolve the regular-RM page scope. Supplier grouping, visibility, search and
 * status filters are applied before ordering/pagination. The supplier
 * classification only assigns a group when exactly one valid preferred supplier
 * exists — otherwise the RM stays in All and out of every group.
 *
 * Database-side pagination is used for every sort mode except active
 * `need_produce`, whose FG-BOM anchor source is not SQL-expressible and is
 * resolved in one batched call before a global sort/slice.
 */
export const fetchRmPlanningScope = async (
    db: ForecastRmReadDb,
    input: RmPlanningScopeInput,
): Promise<{ rmIds: string[]; total: number }> => {
    const { anchor } = input;
    const search = input.search
        ? Prisma.sql`AND (rm.name ILIKE ${`%${input.search}%`} OR rm.barcode ILIKE ${`${input.search}%`})`
        : Prisma.empty;
    const groupFilter = input.group
        ? Prisma.sql`AND base.preferred_group = ${input.group}`
        : Prisma.empty;
    const visibilityFilter =
        input.visibility === "VISIBLE"
            ? Prisma.sql`AND base.hidden = false`
            : input.visibility === "HIDDEN"
              ? Prisma.sql`AND base.hidden = true`
              : Prisma.empty;
    const statusFilter = input.status
        ? Prisma.sql`AND base.rm_status = ${input.status}::"ForecastStatus"`
        : Prisma.empty;

    const baseCte = Prisma.sql`
        WITH preferred AS (${PREFERRED_SUPPLIER_CTE}),
        visibility AS (
            SELECT rm_id, BOOL_OR(hidden_at IS NOT NULL) AS hidden
            FROM rm_work_orders
            WHERE year = ${anchor.year} AND month = ${anchor.month}
            GROUP BY rm_id
        ),
        base AS (
            SELECT rm.id, rm.barcode, rm.updated_at,
                p.preferred_group,
                COALESCE(v.hidden, false) AS hidden,
                rmf.status AS rm_status,
                COALESCE(rmf.need_produce, ss.need_produce, 0) AS persisted_need
            FROM raw_materials rm
            LEFT JOIN preferred p ON p.raw_material_id = rm.id
            LEFT JOIN visibility v ON v.rm_id = rm.id
            LEFT JOIN rm_forecasts rmf
                ON rmf.rm_id = rm.id AND rmf.year = ${anchor.year} AND rmf.month = ${anchor.month}
            LEFT JOIN rm_safety_stocks ss
                ON ss.rm_id = rm.id AND ss.year = ${anchor.year} AND ss.month = ${anchor.month}
            WHERE rm.deleted_at IS NULL AND rm.is_others = false
            ${excludedBarcodeSql}
            ${search}
        )
    `;
    const filters = Prisma.sql`WHERE true ${groupFilter} ${visibilityFilter} ${statusFilter}`;

    // Default ordering: greatest demand from the latest FG-issuance month first.
    // Derived per RM by exploding that month's FG issuance through the recipe;
    // not SQL-expressible, so resolve the whole candidate set then sort/slice
    // (one candidate query, constant per page — keeps batching predictable).
    if (input.sortBy === undefined) {
        const latest = await fetchLatestFgIssuancePeriod(db);
        const candidates = await db.$queryRaw<Array<{ id: string; updated_at: Date | null }>>(Prisma.sql`
            ${baseCte} SELECT base.id, base.updated_at FROM base ${filters}
        `);
        const total = candidates.length;
        if (total === 0) return { rmIds: [], total: 0 };

        let sorted: Array<{ id: string }>;
        if (latest) {
            const demand = await fetchBomSalesMap(db, candidates.map((row) => row.id), [latest]);
            const demandKey = (id: string) => `${id}|${latest.year}|${latest.month}`;
            sorted = [...candidates].sort((left, right) => {
                const delta = (demand.get(demandKey(right.id)) ?? 0) - (demand.get(demandKey(left.id)) ?? 0);
                if (delta !== 0) return delta;
                return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
            });
        } else {
            const direction = input.sortOrder === "asc" ? 1 : -1;
            sorted = [...candidates].sort((left, right) => {
                const leftTime = left.updated_at ? left.updated_at.getTime() : 0;
                const rightTime = right.updated_at ? right.updated_at.getTime() : 0;
                if (leftTime !== rightTime) return (leftTime - rightTime) * direction;
                return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
            });
        }
        return {
            rmIds: sorted.slice(input.skip, input.skip + input.take).map((row) => row.id),
            total,
        };
    }

    if (input.sortBy === "need_produce" && input.activeMode) {
        const candidates = await db.$queryRaw<Array<{ id: string }>>(Prisma.sql`
            ${baseCte} SELECT base.id FROM base ${filters}
        `);
        if (candidates.length === 0) return { rmIds: [], total: 0 };
        const source = await loadRmPlanningSource(
            db,
            candidates.map((row) => row.id),
            { month: anchor.month, year: anchor.year, horizon: 2 },
        );
        const overrides = await db.rMNeedOverride.findMany({
            where: { rm_id: { in: candidates.map((row) => row.id) }, month: anchor.month, year: anchor.year },
            select: { rm_id: true, quantity: true },
        });
        const overrideByRm = new Map(overrides.map((row) => [row.rm_id, row.quantity.toNumber()]));
        const keyByRm = new Map(
            candidates.map((row) => [row.id, overrideByRm.get(row.id) ?? source.get(row.id)?.monthly[0]?.toNumber() ?? 0]),
        );
        const direction = input.sortOrder === "asc" ? 1 : -1;
        const sorted = [...candidates].sort((left, right) => {
            const delta = (keyByRm.get(left.id) ?? 0) - (keyByRm.get(right.id) ?? 0);
            if (delta !== 0) return delta * direction;
            return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
        });
        return {
            rmIds: sorted.slice(input.skip, input.skip + input.take).map((row) => row.id),
            total: sorted.length,
        };
    }

    const countRows = await db.$queryRaw<Array<{ total: number }>>(Prisma.sql`
        ${baseCte} SELECT COUNT(*)::int AS total FROM base ${filters}
    `);
    const total = countRows[0]?.total ?? 0;
    if (total === 0) return { rmIds: [], total: 0 };

    const pageRows = await db.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        ${baseCte} SELECT base.id FROM base ${filters} ${orderSql(input)}
        LIMIT ${input.take} OFFSET ${input.skip}
    `);
    return { rmIds: pageRows.map((row) => row.id), total };
};

export type RmPlanningGroupInfo = {
    group: RmPlanningGroupDTO | null;
    supplierPriorityValid: boolean;
};

/** Preferred-supplier grouping for a page of RMs (All/invalid ⇒ null). */
export const fetchPlanningGroupMap = async (
    db: ForecastRmReadDb,
    rmIds: string[],
): Promise<Map<string, RmPlanningGroupInfo>> => {
    const result = new Map<string, RmPlanningGroupInfo>();
    if (rmIds.length === 0) return result;

    const rows = await db.supplierMaterial.findMany({
        where: {
            raw_material_id: { in: rmIds },
            is_preferred: true,
            supplier: { deleted_at: null },
        },
        select: {
            raw_material_id: true,
            supplier: { select: { is_fragrance: true, source: true } },
        },
        orderBy: { id: "asc" },
    });

    const byRm = new Map<string, PreferredSupplierGroupRow[]>();
    for (const row of rows) {
        const list = byRm.get(row.raw_material_id) ?? [];
        list.push({ is_fragrance: row.supplier.is_fragrance, source: row.supplier.source });
        byRm.set(row.raw_material_id, list);
    }
    for (const rmId of rmIds) {
        const group = resolvePlanningGroup(byRm.get(rmId) ?? []);
        result.set(rmId, { group, supplierPriorityValid: group !== null });
    }
    return result;
};

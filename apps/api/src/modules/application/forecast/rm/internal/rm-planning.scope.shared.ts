import { BadRequestError, ConflictError } from "../../../../../lib/errors.js";
import { escapeLike } from "../../../../../lib/sql-like.js";
import { Prisma } from "@prisma/client";
import type {
    RmPlanningGroupDTO,
    RmPlanningVisibilityDTO,
    RmWorkOrderReviewDTO,
} from "@erp/shared/forecast/rm/rm-planning.schema";
import type { PurchaseOrderCategoryDTO } from "@erp/shared/enums";
import {
    FRAGRANCE_OIL_CATEGORY_SLUG,
    resolveFallbackPlanningGroup,
    resolvePlanningGroup,
    type PreferredSupplierGroupRow,
} from "./rm-planning.utils.js";
import { loadRmPlanningSource } from "./rm-planning.source.shared.js";
import { generalWorkOrderSql } from "./rm-work-order-source.shared.js";
import { loadValidAnchorGroups } from "../anchor-group/anchor-group.read.shared.js";
import { BOM_ELIGIBLE_FG_STATUSES } from "../../recipe/recipe-bom.shared.js";
import type { ForecastRmReadDb } from "./rm-forecast.db.shared.js";
import type { RmForecastBufferContext } from "../buffer/buffer.read.shared.js";
import { monthDate, shiftMonth } from "../../internal/forecast.period.utils.js";
import type { ForecastSafetyContext } from "../../internal/forecast.safety-scope.shared.js";

type ForecastStatusFilter = "DRAFT" | "FINALIZED" | "ADJUSTED";

/**
 * BA10, N4: the buffered `need_produce` of the anchor month in SQL, the same formula as the mapper:
 * GREATEST(0, ROUND(final + base × pct ÷ 100) − operational stock) for an actionable row with a
 * non-zero base. pct is the snapshot of a FINALIZED row, else the active buffer (a parameter).
 * No pct, or a row that does not qualify, keeps `stored`. Operational stock mirrors
 * `loadOperationalRmStock` (GOOD, anchor month, outside QC_INCOMING). With the buffer disabled
 * (FG Forecast active) the result is `stored` and no join is added.
 */
export const bufferedNeedProduceSql = (input: {
    /** SQL alias of the `rm_forecasts` row of the anchor month, for example `Prisma.sql\`rmf\``. */
    forecast: Prisma.Sql;
    /** SQL column of the RM id, for example `Prisma.sql\`rm.id\``. */
    rmId: Prisma.Sql;
    anchor: { month: number; year: number };
    buffer: RmForecastBufferContext | undefined;
    stored: Prisma.Sql;
}): { join: Prisma.Sql; expr: Prisma.Sql } => {
    if (!input.buffer?.enabled) return { join: Prisma.empty, expr: input.stored };
    const f = input.forecast;
    const pct = Prisma.sql`(CASE WHEN ${f}.status = 'FINALIZED' THEN ${f}.buffer_percentage_snapshot ELSE ${input.buffer.active?.percentage ?? null}::numeric END)`;
    const join = Prisma.sql`
        LEFT JOIN LATERAL (
            SELECT SUM(s.qty) AS qty
            FROM rm_stocks s
            WHERE s.rm_id = ${input.rmId}
              AND s.period_month = ${monthDate(input.anchor.year, input.anchor.month)}
              AND s.stock_condition = 'GOOD'
              AND NOT EXISTS (SELECT 1 FROM warehouses w WHERE w.id = s.location_id AND w.stock_role = 'QC_INCOMING')
        ) bstk ON TRUE
    `;
    const expr = Prisma.sql`(CASE WHEN ${f}.is_actionable AND ${f}.base_forecast <> 0 AND ${pct} IS NOT NULL
        THEN GREATEST(0, ROUND(${f}.final_forecast + ${f}.base_forecast * ${pct} / 100) - COALESCE(bstk.qty, 0))
        ELSE ${input.stored} END)`;
    return { join, expr };
};

export type RmPlanningScopeInput = {
    /** Buffer context of the request; with `sortBy=need_produce` the sort uses the buffered need (BA10). */
    buffer?: RmForecastBufferContext;
    search?: string;
    /** rm-category-filter BR1: RM category slugs; undefined keeps every category. */
    categorySlugs?: readonly string[];
    group?: RmPlanningGroupDTO;
    visibility: RmPlanningVisibilityDTO;
    status?: ForecastStatusFilter;
    workOrderReview?: RmWorkOrderReviewDTO;
    sortBy: "code" | "need_produce" | undefined;
    sortOrder: "asc" | "desc";
    anchor: { month: number; year: number };
    activeMode: boolean;
    /** The `is_others=true` list and report (N8): only Others RM, ordered by the reference-month demand. */
    others?: boolean;
    /** The safety context of the request (percentage-settings N5): loaded on the first batch, shared by the rest. */
    safetyContext?: () => Promise<ForecastSafetyContext>;
    /** Recommendation Sementara: the need_produce sort reads Forecast FG Sementara. */
    temporaryView?: boolean;
    skip: number;
    take: number;
    report?: { selected?: readonly string[]; maxRows: number };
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
export const EXCLUDED_FORECAST_RM_BARCODES: readonly string[] = ["FO-ALK"];

/** rm-category-filter BR4: the slugs of `category_slugs`; undefined keeps the filter off (BR1). */
export const splitRmCategorySlugs = (value: string | undefined): string[] | undefined =>
    value ? value.split(",") : undefined;

/**
 * rm-category-filter BR1, BR3, D04: keep RM whose category slug is in the list. The list is one bound
 * array, so an unknown or hostile slug matches nothing. An RM without a category never matches.
 */
export const rmCategorySql = (slugs: readonly string[] | undefined): Prisma.Sql =>
    slugs
        ? Prisma.sql`AND rm.raw_mat_categories_id IN (SELECT id FROM raw_mat_categories WHERE slug = ANY(${[...slugs]}::text[]))`
        : Prisma.empty;

/** SQL filter of the list scope: drops the excluded barcodes. Alias `rm` is the raw material row. Shared with the sign-off content. */
export const excludedBarcodeSql = EXCLUDED_FORECAST_RM_BARCODES.length > 0
    ? Prisma.sql`AND rm.barcode NOT IN (${Prisma.join(EXCLUDED_FORECAST_RM_BARCODES)})`
    : Prisma.empty;

const orderSql = (input: RmPlanningScopeInput): Prisma.Sql => {
    const direction = input.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    // BR15: in the TESTER list every anchor comes first; a user sort applies inside each role block.
    const roleFirst = input.group === "TESTER" ? Prisma.sql`base.group_role ASC, ` : Prisma.empty;
    if (input.sortBy === "code") {
        return Prisma.sql`ORDER BY ${roleFirst}base.barcode ${direction} NULLS LAST, base.id ASC`;
    }
    if (input.sortBy === "need_produce") {
        return Prisma.sql`ORDER BY ${roleFirst}base.persisted_need ${direction}, base.id ASC`;
    }
    if (input.group === "TESTER") {
        return Prisma.sql`ORDER BY base.group_role ASC, LOWER(base.group_name) ASC NULLS LAST, base.barcode ASC NULLS LAST, base.id ASC`;
    }
    if (input.group === "FP_IMPORT" || input.group === "FP_LOCAL") {
        return Prisma.sql`ORDER BY LOWER(base.name) ASC, base.name ASC, base.id ASC`;
    }
    return Prisma.sql`ORDER BY base.updated_at ${direction} NULLS LAST, base.id ASC`;
};

/**
 * BR11: the BOM-eligible recipe line of a non-deleted ACTIVE or FAVOURITE FG. It is the same
 * eligibility as the BOM usage (`fetchBomSalesMap`) and as the Others list predicate.
 */
const BOM_RECIPE_EXISTS_SQL = Prisma.sql`EXISTS (
    SELECT 1 FROM fg_recipe_items ri
    JOIN finish_goods fg ON fg.id = ri.fg_id
    WHERE ri.rm_id = rm.id AND fg.deleted_at IS NULL
        AND fg.status::text IN (${Prisma.join([...BOM_ELIGIBLE_FG_STATUSES])})
)`;

/**
 * Which usage parts the demand order reads. BOM_ONLY: FG Forecast is active. RM_PLUS_BOM: inactive.
 */
type RmDemandSource = "BOM_ONLY" | "RM_PLUS_BOM";

/**
 * N7, BR8, BR9, BR11: the usage of one reference month per RM, one row per `rm_id`. The BOM part
 * equals `fetchBomSalesMap` (ACTIVE and FAVOURITE FG, quantity × size when `use_size_calc`); the RM
 * part equals `fetchDirectIssuanceMap` (every channel). BOM_ONLY reads the BOM part only and no
 * `rm_issuances` row.
 */
const rmDemandSql = (reference: { year: number; month: number }, source: RmDemandSource): Prisma.Sql => {
    const bomPart = Prisma.sql`
        SELECT ri.rm_id,
            SUM(iss.qty * ri.quantity * CASE WHEN ri.use_size_calc THEN COALESCE(sz.size, 1) ELSE 1 END) AS usage_qty
        FROM fg_recipe_items ri
        JOIN finish_goods fg ON fg.id = ri.fg_id AND fg.deleted_at IS NULL
            AND fg.status::text IN (${Prisma.join([...BOM_ELIGIBLE_FG_STATUSES])})
        LEFT JOIN finish_good_sizes sz ON sz.id = fg.size_id
        JOIN (
            SELECT fi.fg_id, SUM(fi.qty)::numeric AS qty
            FROM fg_issuances fi
            WHERE fi.year = ${reference.year} AND fi.month = ${reference.month}
            GROUP BY fi.fg_id
        ) iss ON iss.fg_id = ri.fg_id
        GROUP BY ri.rm_id`;
    const issuancePart = source === "BOM_ONLY"
        ? Prisma.empty
        : Prisma.sql`
        UNION ALL
        SELECT ris.rm_id, SUM(ris.qty) AS usage_qty
        FROM rm_issuances ris
        WHERE ris.year = ${reference.year} AND ris.month = ${reference.month}
        GROUP BY ris.rm_id`;
    return Prisma.sql`SELECT parts.rm_id, SUM(parts.usage_qty) AS demand_qty
        FROM (${bomPart} ${issuancePart}) parts
        GROUP BY parts.rm_id`;
};

/** Default-order join of the reference month (N7): `demand.demand_qty` per RM; no row ⇒ NULL. */
const demandJoinSql = (reference: { year: number; month: number }, source: RmDemandSource): Prisma.Sql =>
    Prisma.sql`LEFT JOIN (${rmDemandSql(reference, source)}) demand ON demand.rm_id = base.id`;

/** Fallback after the demand step of an Others order (flow.md): barcode for `code` or a status filter, else updated_at. */
const othersFallbackOrderSql = (input: RmPlanningScopeInput): Prisma.Sql => {
    const direction = input.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    return input.sortBy === "code" || input.status !== undefined
        ? Prisma.sql`base.barcode ${direction} NULLS LAST, base.id ASC`
        : Prisma.sql`base.updated_at ${direction} NULLS LAST, base.id ASC`;
};

/**
 * Resolve the RM page scope (regular and Others RM). Supplier grouping, visibility, search and
 * status filters are applied before ordering/pagination. The supplier
 * classification assigns a group when exactly one valid preferred supplier
 * exists. An RM with no preferred supplier gets the category default
 * (`resolveFallbackPlanningGroup`); several preferred suppliers keep the RM in All only.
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
    // One batched read of the valid groups (BR6a). The SQL below joins only these items (BR11).
    const validGroups = await loadValidAnchorGroups(db, null);
    const groupItems = validGroups.flatMap((group) => [
        { rm_id: group.anchorRmId, group_id: group.id, group_name: group.name, role: 0, eligible: group.members.some((member) => member.fgActive) },
        ...group.members.map((member) => ({ rm_id: member.rm_id, group_id: group.id, group_name: group.name, role: 1, eligible: member.fgActive })),
    ]);
    const itemRows = groupItems.length > 0
        ? Prisma.sql`SELECT * FROM unnest(${groupItems.map((item) => item.rm_id)}::text[], ${groupItems.map((item) => item.group_name)}::text[], ${groupItems.map((item) => item.role)}::int[], ${groupItems.map((item) => item.eligible)}::boolean[]) AS t(rm_id, group_name, role, eligible)`
        : Prisma.sql`SELECT NULL::text AS rm_id, NULL::text AS group_name, NULL::int AS role, NULL::boolean AS eligible WHERE false`;
    // BE-SEC-01: LIKE wildcards in the term match literally (ESCAPE '\'), as the RM Issuance search does.
    const searchTerm = input.search ? escapeLike(input.search) : "";
    const search = input.search
        ? Prisma.sql`AND (rm.name ILIKE ${`%${searchTerm}%`} ESCAPE '\\' OR rm.barcode ILIKE ${`${searchTerm}%`} ESCAPE '\\' OR gi.group_name ILIKE ${`%${searchTerm}%`} ESCAPE '\\')`
        : Prisma.empty;
    const groupFilter = input.group
        ? Prisma.sql`AND base.planning_group = ${input.group}`
        : Prisma.empty;
    // N8: the Others list applies visibility and the excluded barcodes only while FG Forecast is active.
    const filterSetApplies = !input.others || input.activeMode;
    const visibilityFilter =
        !filterSetApplies ? Prisma.empty
        : input.visibility === "VISIBLE"
            ? Prisma.sql`AND base.hidden = false`
            : input.visibility === "HIDDEN"
              ? Prisma.sql`AND base.hidden = true`
              : Prisma.empty;
    const statusFilter = input.status
        ? Prisma.sql`AND base.rm_status = ${input.status}::"ForecastStatus"`
        : Prisma.empty;
    // Status WO of the anchor period, the same states as the Recommendation Status WO column.
    const reviewSql: Record<RmWorkOrderReviewDTO, Prisma.Sql> = {
        EMPTY: Prisma.sql`AND base.wo_status IS NULL AND NOT base.has_correction`,
        PENDING: Prisma.sql`AND base.wo_status = 'DRAFT' AND NOT base.has_correction`,
        CORRECTION: Prisma.sql`AND base.wo_status IS DISTINCT FROM 'APPROVED' AND base.has_correction`,
        APPROVED: Prisma.sql`AND base.wo_status = 'APPROVED'`,
    };
    const reviewFilter = input.workOrderReview ? reviewSql[input.workOrderReview] : Prisma.empty;

    // Mode predicate, before count, order, pagination, and SELECTED membership (BR11, N8):
    // - Others list: rm.is_others = true; while active, also a BOM-eligible recipe line (no other Others RM).
    // - Regular list: while active, an RM with a BOM-eligible recipe line or a valid anchor group; an Others RM only through its recipe.
    // - Regular list with a group filter while inactive: the pre-existing predicate.
    const modePredicate = input.others
        ? input.activeMode
            ? Prisma.sql`AND rm.is_others = true AND ${BOM_RECIPE_EXISTS_SQL}`
            : Prisma.sql`AND rm.is_others = true`
        : input.activeMode
            ? Prisma.sql`AND (${BOM_RECIPE_EXISTS_SQL} OR (rm.is_others = false AND COALESCE(gi.eligible, false)))`
            : input.group !== undefined
                ? Prisma.sql`AND (rm.is_others OR COALESCE(gi.eligible, false) OR ${BOM_RECIPE_EXISTS_SQL})`
                : Prisma.empty;
    const buffered = bufferedNeedProduceSql({
        forecast: Prisma.sql`rmf`,
        rmId: Prisma.sql`rm.id`,
        anchor,
        buffer: input.sortBy === "need_produce" ? input.buffer : undefined,
        stored: Prisma.sql`COALESCE(rmf.need_produce, ss.need_produce, 0)`,
    });
    const baseCte = Prisma.sql`
        WITH preferred AS (${PREFERRED_SUPPLIER_CTE}),
        visibility AS (
            SELECT rm_id, true AS hidden
            FROM rm_planning_visibilities
            WHERE year = ${anchor.year} AND month = ${anchor.month}
        ),
        group_items AS (${itemRows}),
        base AS (
            SELECT rm.id, rm.name, rm.barcode, rm.updated_at,
                CASE WHEN gi.rm_id IS NOT NULL THEN 'TESTER'
                     WHEN p.raw_material_id IS NOT NULL THEN p.preferred_group
                     WHEN cat.slug = ${FRAGRANCE_OIL_CATEGORY_SLUG} THEN 'FFO'
                     ELSE 'FP_IMPORT' END AS planning_group,
                gi.group_name, COALESCE(gi.role, 2) AS group_role,
                COALESCE(v.hidden, false) AS hidden,
                rmf.status AS rm_status,
                wo.status::text AS wo_status,
                (corr.quantity IS NOT NULL) AS has_correction,
                ${buffered.expr} AS persisted_need
            FROM raw_materials rm
            LEFT JOIN preferred p ON p.raw_material_id = rm.id
            LEFT JOIN raw_mat_categories cat ON cat.id = rm.raw_mat_categories_id
            LEFT JOIN visibility v ON v.rm_id = rm.id
            LEFT JOIN group_items gi ON gi.rm_id = rm.id
            LEFT JOIN rm_forecasts rmf
                ON rmf.rm_id = rm.id AND rmf.year = ${anchor.year} AND rmf.month = ${anchor.month}
            LEFT JOIN rm_safety_stocks ss
                ON ss.rm_id = rm.id AND ss.year = ${anchor.year} AND ss.month = ${anchor.month}
            ${buffered.join}
            LEFT JOIN rm_work_orders wo
                ON wo.rm_id = rm.id AND wo.year = ${anchor.year} AND wo.month = ${anchor.month} AND ${generalWorkOrderSql("wo")}
            LEFT JOIN rm_recommendation_corrections corr
                ON corr.rm_id = rm.id AND corr.year = ${anchor.year} AND corr.month = ${anchor.month}
            WHERE rm.deleted_at IS NULL
            ${modePredicate}
            ${filterSetApplies ? excludedBarcodeSql : Prisma.empty}
            ${search}
            ${rmCategorySql(input.categorySlugs)}
            ${input.report?.selected ? Prisma.sql`AND rm.slug = ANY(${[...input.report.selected]}::text[])` : Prisma.empty}
        )
    `;
    const pagination = input.report ? Prisma.empty : Prisma.sql`LIMIT ${input.take} OFFSET ${input.skip}`;
    const validateCount = (total: number) => {
        if (input.report?.selected && total !== input.report.selected.length) throw new ConflictError("Pilihan data berubah. Refresh dan pilih ulang.");
        if (input.report && total > input.report.maxRows) throw new BadRequestError("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
    };
    const filters = Prisma.sql`WHERE true ${groupFilter} ${visibilityFilter} ${statusFilter} ${reviewFilter}`;

    // Demand order of the reference month (BR9, BR11, N7), computed in SQL so the page stays DB-paginated.
    // The Others list takes it for every sort except need_produce, then its fallback field (flow.md).
    // Demand is NULL for an RM without usage in that month, so it sorts after the others.
    const reference = shiftMonth(anchor.year, anchor.month, -1);
    const demandOrder = input.others
        ? input.sortBy !== "need_produce"
        : input.sortBy === undefined && input.group !== "FP_IMPORT" && input.group !== "FP_LOCAL" && input.group !== "TESTER";
    if (demandOrder) {
        const countRows = await db.$queryRaw<Array<{ total: number }>>(Prisma.sql`
            ${baseCte} SELECT COUNT(*)::int AS total FROM base ${filters}
        `);
        const total = countRows[0]?.total ?? 0;
        validateCount(total);
        if (total === 0) return { rmIds: [], total: 0 };
        const tieBreak = input.others ? othersFallbackOrderSql(input) : Prisma.sql`base.id ASC`;
        const pageRows = await db.$queryRaw<Array<{ id: string }>>(Prisma.sql`
            ${baseCte}
            SELECT base.id FROM base
            ${demandJoinSql(reference, input.activeMode ? "BOM_ONLY" : "RM_PLUS_BOM")}
            ${filters}
            ORDER BY COALESCE(demand.demand_qty, 0) DESC, ${tieBreak}
            ${pagination}
        `);
        return { rmIds: pageRows.map((row) => row.id), total };
    }

    // BR7: grouped RM sort by their FG-path need in both modes; RM outside groups keep the persisted need in RM_ENGINE.
    if (input.sortBy === "need_produce" && (input.activeMode || groupItems.length > 0)) {
        const preflight = await db.$queryRaw<Array<{ total: number }>>`${baseCte} SELECT COUNT(*)::int AS total FROM base ${filters}`;
        validateCount(preflight[0]?.total ?? 0);
        const candidates = await db.$queryRaw<Array<{ id: string; persisted_need: Prisma.Decimal | number | string; group_role: number }>>(Prisma.sql`
            ${baseCte} SELECT base.id, base.persisted_need, base.group_role FROM base ${filters}
        `);
        if (candidates.length === 0) return { rmIds: [], total: 0 };
        const groupedIds = new Set(groupItems.map((item) => item.rm_id));
        const sourced = input.activeMode ? candidates : candidates.filter((row) => groupedIds.has(row.id));
        const source = new Map<string, import("./rm-planning.source.shared.js").RmPlanningSourceEntry>();
        const overrideByRm = new Map<string, number>();
        for (let offset = 0; offset < sourced.length; offset += 1000) {
            const ids = sourced.slice(offset, offset + 1000).map(row => row.id);
            const batchSource = await loadRmPlanningSource(db, ids, { month: anchor.month, year: anchor.year, horizon: 2 }, undefined, { safetyContext: input.safetyContext, temporaryView: input.temporaryView });
            batchSource.forEach((value,key) => source.set(key,value));
            const overrides = await db.rMNeedOverride.findMany({ where: { rm_id: { in: ids }, month: anchor.month, year: anchor.year }, select: { rm_id: true, quantity: true } });
            overrides.forEach(row => overrideByRm.set(row.rm_id, row.quantity.toNumber()));
        }
        const keyByRm = new Map(
            candidates.map((row) => [
                row.id,
                input.activeMode || groupedIds.has(row.id)
                    ? overrideByRm.get(row.id) ?? source.get(row.id)?.monthly[0]?.toNumber() ?? 0
                    : Number(row.persisted_need),
            ]),
        );
        const direction = input.sortOrder === "asc" ? 1 : -1;
        const sorted = [...candidates].sort((left, right) => {
            // BR15: the anchors of the TESTER list stay on top of the user sort.
            if (input.group === "TESTER" && left.group_role !== right.group_role) return left.group_role - right.group_role;
            const delta = (keyByRm.get(left.id) ?? 0) - (keyByRm.get(right.id) ?? 0);
            if (delta !== 0) return delta * direction;
            return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
        });
        return {
            rmIds: (input.report ? sorted : sorted.slice(input.skip, input.skip + input.take)).map((row) => row.id),
            total: sorted.length,
        };
    }

    const countRows = await db.$queryRaw<Array<{ total: number }>>(Prisma.sql`
        ${baseCte} SELECT COUNT(*)::int AS total FROM base ${filters}
    `);
    const total = countRows[0]?.total ?? 0;
    validateCount(total);
    if (total === 0) return { rmIds: [], total: 0 };

    const pageRows = await db.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        ${baseCte} SELECT base.id FROM base ${filters} ${orderSql(input)}
        ${pagination}
    `);
    return { rmIds: pageRows.map((row) => row.id), total };
};

export type RmPlanningGroupInfo = {
    group: RmPlanningGroupDTO | null;
    supplierPriorityValid: boolean;
    /** Bucket of the single preferred supplier, before the TESTER override and the category fallback. */
    purchaseCategory: PurchaseOrderCategoryDTO | null;
};

const PURCHASE_CATEGORY_BY_GROUP: Partial<Record<RmPlanningGroupDTO, PurchaseOrderCategoryDTO>> = {
    FFO: "FRAGRANCE", FP_IMPORT: "IMPORT", FP_LOCAL: "LOCAL",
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

    const categories = await db.rawMaterial.findMany({
        where: { id: { in: rmIds } },
        select: { id: true, raw_mat_category: { select: { slug: true } } },
    });
    const categorySlugByRm = new Map(categories.map((row) => [row.id, row.raw_mat_category?.slug ?? null]));

    const byRm = new Map<string, PreferredSupplierGroupRow[]>();
    for (const row of rows) {
        const list = byRm.get(row.raw_material_id) ?? [];
        list.push({ is_fragrance: row.supplier.is_fragrance, source: row.supplier.source });
        byRm.set(row.raw_material_id, list);
    }
    const testerRmIds = new Set(
        (await loadValidAnchorGroups(db, rmIds)).flatMap((group) => [group.anchorRmId, ...group.members.map((member) => member.rm_id)]),
    );
    for (const rmId of rmIds) {
        const preferred = byRm.get(rmId) ?? [];
        const group = resolvePlanningGroup(preferred);
        const plannedGroup = preferred.length === 0 ? resolveFallbackPlanningGroup(categorySlugByRm.get(rmId)) : group;
        // BR11: TESTER wins over the supplier group; the supplier priority flag stays true to the supplier data.
        result.set(rmId, {
            group: testerRmIds.has(rmId) ? "TESTER" : plannedGroup,
            supplierPriorityValid: group !== null,
            purchaseCategory: group === null ? null : PURCHASE_CATEGORY_BY_GROUP[group] ?? null,
        });
    }
    return result;
};

import { Prisma } from "@prisma/client";
import type {
    RmPlanningGroupDTO,
    RmPlanningVisibilityDTO,
} from "@erp/shared/forecast/rm/rm-planning.schema";
import { resolvePlanningGroup, type PreferredSupplierGroupRow } from "./rm-planning.utils.js";
import { loadRmPlanningSource } from "./rm-planning.source.shared.js";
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
};

type ScopeRow = {
    id: string;
    barcode: string | null;
    updated_at: Date | null;
    preferred_group: string | null;
    hidden: boolean;
    persisted_need: Prisma.Decimal;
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
 * Resolve the regular-RM page scope. Supplier grouping, visibility, search and
 * status filters are applied before ordering/pagination, and the supplier
 * classification only assigns a group when exactly one valid preferred supplier
 * exists — otherwise the RM stays in All and out of every group.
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

    const rows = await db.$queryRaw<ScopeRow[]>(Prisma.sql`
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
            ${search}
        )
        SELECT base.id, base.barcode, base.updated_at, base.preferred_group, base.hidden, base.persisted_need
        FROM base
        WHERE true
        ${groupFilter}
        ${visibilityFilter}
        ${statusFilter}
    `);

    if (rows.length === 0) return { rmIds: [], total: 0 };

    let sortKeyByRm: Map<string, number> | null = null;
    if (input.sortBy === "need_produce" && input.activeMode) {
        const source = await loadRmPlanningSource(
            db,
            rows.map((row) => row.id),
            { month: anchor.month, year: anchor.year, horizon: 2 },
        );
        sortKeyByRm = new Map(
            rows.map((row) => [row.id, source.get(row.id)?.monthly[0]?.toNumber() ?? 0]),
        );
    }

    const direction = input.sortOrder === "asc" ? 1 : -1;
    const compareText = (a: string | null, b: string | null): number => {
        if (a === b) return 0;
        if (a === null) return 1;
        if (b === null) return -1;
        return a < b ? -1 : 1;
    };
    const sorted = [...rows].sort((left, right) => {
        let delta = 0;
        if (input.sortBy === "code") {
            delta = compareText(left.barcode, right.barcode);
        } else if (input.sortBy === "need_produce") {
            const leftNeed = sortKeyByRm
                ? sortKeyByRm.get(left.id) ?? 0
                : Number(left.persisted_need);
            const rightNeed = sortKeyByRm
                ? sortKeyByRm.get(right.id) ?? 0
                : Number(right.persisted_need);
            delta = leftNeed - rightNeed;
        } else {
            const leftTime = left.updated_at?.getTime() ?? 0;
            const rightTime = right.updated_at?.getTime() ?? 0;
            delta = leftTime - rightTime;
        }
        if (delta !== 0) return delta * direction;
        return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
    });

    return { rmIds: sorted.map((row) => row.id), total: sorted.length };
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

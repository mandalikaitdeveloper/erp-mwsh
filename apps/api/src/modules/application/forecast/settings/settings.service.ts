import { Prisma } from "@prisma/client";
import type {
    QueryForecastGroupDTO,
    QueryForecastItemOptionDTO,
    QueryForecastHistoryDTO,
    QueryForecastPercentageDTO,
    RequestForecastBootstrapCandidateDTO,
    RequestForecastBootstrapDTO,
    RequestForecastGroupDTO,
    RequestForecastHistoryClearDTO,
    RequestForecastPercentageDTO,
    RequestForecastHorizonDTO,
    RequestForecastSettingDTO,
    ResponseForecastBootstrapConfirmDTO,
    ResponseForecastBootstrapDTO,
    ResponseForecastItemOptionDTO,
    ResponseForecastGroupDTO,
    ResponseForecastGroupMemberDTO,
    ResponseForecastGroupSummaryDTO,
    ResponseForecastHistoryDTO,
    ResponseForecastPercentageDTO,
    ForecastConfigSnapshotDTO,
    ResponseForecastSettingDTO,
    WarehouseSafetyDTO,
} from "./settings.schema.js";
import type { ResponseForecastCountDTO } from "../forecast.schema.js";
import type { Item } from "@prisma/client";
import { ForecastConfigSnapshotSchema, RequestForecastPercentageSchema, RequestForecastSettingSchema } from "./settings.schema.js";
import prisma from "../../../../config/prisma.js";
import {
    BadRequestError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ValidationError,
} from "../../../../lib/errors.js";
import { findOpenProdevMembers, PRODEV_MANAGED_MESSAGE } from "../../../../lib/recipe-write.js";
import {
    isPrismaNotFoundError,
    isPrismaUniqueError,
} from "../../../../lib/prisma-errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import { diagnoseForecastGroup } from "./settings.diagnostics.engine.js";
import {
    suggestForecastGroups,
    normalizeForecastGroupName,
    type ForecastBootstrapSuggestion,
} from "../../../../lib/planning/settings.bootstrap.engine.js";

type ForecastSettingsPermissions = {
    canManageStructure: boolean;
    canManageAcuan: boolean;
    canManageEdar: boolean;
};
type GroupMemberInput = {
    item_id: string;
    sku?: string;
    name?: string;
    role: "MAIN_BOTTLE" | "VIAL" | "ATOMIZER" | "SINGLE" | null;
    reference_distribution_percentage: number | null;
    distribution_percentage: number;
    safety_percentage: number;
};
type Tx = Prisma.TransactionClient;

const asNumber = (value: Prisma.Decimal | number | null): number | null =>
    value === null ? null : Number(value);
const round2 = (value: number): number => Math.round(value * 100) / 100;
// BR1, BR7: only a live (not in Trash) ACTIVE FG item can join a group.
const eligibleItem = { type: "FG", deleted_at: null, status: "ACTIVE" } as const;
const normalizeMembers = (
    members: RequestForecastGroupDTO["members"],
): GroupMemberInput[] =>
    members.map((member) => ({
        item_id: member.item_id,
        role: member.role,
        reference_distribution_percentage:
            member.reference_distribution_percentage === null
                ? null
                : Number(member.reference_distribution_percentage),
        distribution_percentage: Number(member.distribution_percentage),
        safety_percentage: Number(member.safety_percentage),
    }));

type WarehouseSafetyColumns = {
    warehouse_safety_top6_percentage: number;
    warehouse_safety_top6_sales_window_months: number;
    warehouse_safety_top6_application_months: number;
    warehouse_safety_others_percentage: number;
    warehouse_safety_others_sales_window_months: number;
    warehouse_safety_others_application_months: number;
};

function warehouseSafetyOf(row: WarehouseSafetyColumns): WarehouseSafetyDTO {
    return {
        top6: {
            percentage: row.warehouse_safety_top6_percentage,
            sales_window_months: row.warehouse_safety_top6_sales_window_months,
            application_months: row.warehouse_safety_top6_application_months,
        },
        others: {
            percentage: row.warehouse_safety_others_percentage,
            sales_window_months: row.warehouse_safety_others_sales_window_months,
            application_months: row.warehouse_safety_others_application_months,
        },
    };
}

function warehouseSafetyColumns(scopes: WarehouseSafetyDTO): WarehouseSafetyColumns {
    return {
        warehouse_safety_top6_percentage: scopes.top6.percentage,
        warehouse_safety_top6_sales_window_months: scopes.top6.sales_window_months,
        warehouse_safety_top6_application_months: scopes.top6.application_months,
        warehouse_safety_others_percentage: scopes.others.percentage,
        warehouse_safety_others_sales_window_months: scopes.others.sales_window_months,
        warehouse_safety_others_application_months: scopes.others.application_months,
    };
}

function settingResponse(row: {
    forecast_method: "MODEL" | "PERCENTAGE";
    use_lead_time: boolean;
    sales_history_months: number;
    safety_window_months: number;
    fg_forecast_active: boolean;
    outlet_service_level: Prisma.Decimal;
    warehouse_safety_top6_percentage: number;
    warehouse_safety_top6_sales_window_months: number;
    warehouse_safety_top6_application_months: number;
    warehouse_safety_others_percentage: number;
    warehouse_safety_others_sales_window_months: number;
    warehouse_safety_others_application_months: number;
    fg_horizon_months: number;
    auto_selection_metric: "MAE" | "MAPE";
    auto_mape_threshold: Prisma.Decimal | null;
    auto_switch_margin: Prisma.Decimal;
    model_decisions_since?: Date;
    updated_by: string | null;
    updated_at: Date;
}): ResponseForecastSettingDTO {
    // Explicit field list (H04, API3): the row is never spread, so a new column stays off the wire
    // until the contract owns it. model_decisions_since is internal: only the RM run reads it (BR3).
    const warehouseSafety = warehouseSafetyOf(row);
    return {
        forecast_method: row.forecast_method,
        use_lead_time: row.use_lead_time,
        sales_history_months: row.sales_history_months,
        safety_window_months: row.safety_window_months,
        fg_forecast_active: row.fg_forecast_active,
        outlet_service_level: Number(row.outlet_service_level),
        warehouse_safety: warehouseSafety,
        fg_horizon_months: row.fg_horizon_months,
        auto_selection_metric: row.auto_selection_metric,
        auto_mape_threshold: asNumber(row.auto_mape_threshold),
        auto_switch_margin: Number(row.auto_switch_margin),
        updated_by: row.updated_by,
        updated_at: row.updated_at,
    };
}

function snapshotValid(
    snapshot: ForecastConfigSnapshotDTO,
): ForecastConfigSnapshotDTO {
    return ForecastConfigSnapshotSchema.parse(snapshot);
}

function memberSnapshot(member: GroupMemberInput) {
    // A new snapshot names the FG item (S8). Old snapshots keep the FG shape and still parse (history.schema.ts).
    return {
        item_id: member.item_id,
        sku: member.sku ?? "",
        name: member.name ?? "",
        role: member.role,
        reference_distribution_percentage: member.reference_distribution_percentage,
        distribution_percentage: member.distribution_percentage,
        safety_percentage: member.safety_percentage,
    };
}

function groupSnapshot(group: {
    name: string;
    version: number;
    members: GroupMemberInput[];
}): ForecastConfigSnapshotDTO {
    return snapshotValid({
        kind: "GROUP",
        name: group.name,
        version: group.version,
        members: group.members.map(memberSnapshot),
    });
}

/**
 * D12, D14: create the singleton when it is missing. DO NOTHING never raises P2002 against a concurrent
 * writer, so the read or lock after it always finds the row. The caller's client keeps it in its transaction.
 */
async function ensureSettingRow(tx: Pick<Tx, "$executeRaw">): Promise<void> {
    await tx.$executeRaw`INSERT INTO "forecast_settings" ("id", "updated_at") VALUES (1, NOW() AT TIME ZONE 'UTC') ON CONFLICT ("id") DO NOTHING`;
}

async function loadSetting(
    tx: Tx,
): Promise<
    NonNullable<Awaited<ReturnType<typeof tx.forecastSetting.findUnique>>>
> {
    await ensureSettingRow(tx);
    return tx.forecastSetting.findUniqueOrThrow({ where: { id: 1 } });
}

export async function getGlobalSettings(): Promise<ResponseForecastSettingDTO> {
    return settingResponse(await loadSetting(prisma));
}

/**
 * Shared horizon of the Forecast FG page. One conditional-free upsert of the single settings row;
 * the global settings form (`updateGlobalSettings`) never writes this column.
 */
export async function updateForecastHorizon(
    data: RequestForecastHorizonDTO,
    actorEmail: string,
): Promise<ResponseForecastSettingDTO> {
    const values = { fg_horizon_months: data.fg_horizon_months, updated_by: actorEmail };
    // Two first writes race on the single row: the loser hits P2002; the second attempt updates it.
    for (let attempt = 1; ; attempt++) {
        try {
            return settingResponse(
                await prisma.forecastSetting.upsert({
                    where: { id: 1 },
                    create: { id: 1, ...values },
                    update: values,
                }),
            );
        } catch (error) {
            if (attempt >= 2 || !isPrismaUniqueError(error)) throw error;
        }
    }
}

export async function updateGlobalSettings(
    data: RequestForecastSettingDTO,
    actorEmail: string,
): Promise<ResponseForecastSettingDTO> {
    const parsed = RequestForecastSettingSchema.parse(data);
    const metric = parsed.fg_forecast_active ? "MAE" : "MAPE";
    const mapeThreshold = parsed.fg_forecast_active
        ? null
        : parsed.auto_mape_threshold === null || parsed.auto_mape_threshold === undefined
            ? null
            : Number(parsed.auto_mape_threshold);
    return prisma.$transaction(async (tx) => {
        // One writer at a time (D14, BR10): create the singleton when it is missing, then lock it
        // before the before image. History ids are then allocated in write order.
        await ensureSettingRow(tx);
        await tx.$queryRaw`SELECT "id" FROM "forecast_settings" WHERE "id" = 1 FOR UPDATE`;
        const before = await tx.forecastSetting.findUniqueOrThrow({ where: { id: 1 } });
        const after = await tx.forecastSetting.update({
            where: { id: 1 },
            data: {
                forecast_method: parsed.forecast_method,
                use_lead_time: parsed.use_lead_time,
                sales_history_months: Number(parsed.sales_history_months),
                safety_window_months: Number(parsed.safety_window_months),
                fg_forecast_active: parsed.fg_forecast_active,
                outlet_service_level: parsed.outlet_service_level,
                // Required in the request (AB3): every save states both scopes.
                ...warehouseSafetyColumns(parsed.warehouse_safety),
                auto_selection_metric: metric,
                auto_mape_threshold: mapeThreshold,
                // An absent margin keeps the stored value (BR8, AC25).
                ...(parsed.auto_switch_margin === undefined
                    ? {}
                    : { auto_switch_margin: parsed.auto_switch_margin }),
                updated_by: actorEmail,
            },
        });
        const beforeSnapshot = snapshotValid({
            kind: "SETTINGS",
            forecast_method: before.forecast_method,
            use_lead_time: before.use_lead_time,
            sales_history_months: before.sales_history_months,
            safety_window_months: before.safety_window_months,
            fg_forecast_active: before.fg_forecast_active,
            outlet_service_level: Number(before.outlet_service_level),
            warehouse_safety: warehouseSafetyOf(before),
            auto_selection_metric: before.auto_selection_metric,
            auto_mape_threshold: asNumber(before.auto_mape_threshold),
            auto_switch_margin: Number(before.auto_switch_margin),
        });
        const afterSnapshot = snapshotValid({
            kind: "SETTINGS",
            forecast_method: after.forecast_method,
            use_lead_time: after.use_lead_time,
            sales_history_months: after.sales_history_months,
            safety_window_months: after.safety_window_months,
            fg_forecast_active: after.fg_forecast_active,
            outlet_service_level: Number(after.outlet_service_level),
            warehouse_safety: warehouseSafetyOf(after),
            auto_selection_metric: after.auto_selection_metric,
            auto_mape_threshold: asNumber(after.auto_mape_threshold),
            auto_switch_margin: Number(after.auto_switch_margin),
        });
        if (JSON.stringify(beforeSnapshot) !== JSON.stringify(afterSnapshot))
            await tx.forecastConfigHistory.create({
                data: {
                    entity_type: "SETTINGS",
                    entity_id: "1",
                    action: "UPDATE",
                    before: beforeSnapshot,
                    after: afterSnapshot,
                    actor_email: actorEmail,
                },
            });
        return settingResponse(after);
    });
}

// Members are the parameter rows with an `item_id` (BR7). An old row (`fg_id` only) keeps its group and never shows,
// never counts, and is never detached (AC10).
const groupInclude = {
    members: {
        where: { item_id: { not: null } },
        include: { item: { include: { category: true } } },
    },
} as const;
type ParamRow = Prisma.FinishGoodForecastParamGetPayload<{ include: { item: true } }>;
type GroupRow = Prisma.ForecastGroupGetPayload<{ include: typeof groupInclude }>;
type GroupSummaryRow = Prisma.ForecastGroupGetPayload<{
    select: {
        id: true;
        name: true;
        version: true;
        updated_at: true;
    };
}>;
type GroupSummaryAggregateRow = {
    forecast_group_id: string;
    member_count: number;
    edar_total: Prisma.Decimal | number | string | null;
    acuan_total: Prisma.Decimal | number | string | null;
    warning_count: number;
};

/** A member row always has its item: the CHECK `num_nonnulls(fg_id, item_id) = 1` and the `item_id IS NOT NULL` filter. */
function itemOf<T extends { item: Item | null }>(param: T): Item {
    if (!param.item) throw new ConflictError("Parameter item tidak ditemukan");
    return param.item;
}

function responseMember(param: ParamRow): ResponseForecastGroupMemberDTO {
    const item = itemOf(param);
    return {
        item_id: item.id,
        sku: item.sku,
        name: item.name,
        role: param.forecast_role,
        reference_distribution_percentage: asNumber(
            param.reference_distribution_percentage,
        ),
        distribution_percentage: Number(param.distribution_percentage),
        safety_percentage: Number(param.safety_percentage),
        is_forecast_eligible: item.deleted_at === null && item.status === "ACTIVE",
    };
}

function responseGroup(group: GroupRow): ResponseForecastGroupDTO {
    const members = group.members.map(responseMember);
    const diagnostics = diagnoseForecastGroup({
        name: group.name,
        members: members.map((member, index) => ({
            ...member,
            category_slug: group.members[index]!.item?.category.slug ?? null,
        })),
    });
    return {
        id: group.id,
        name: group.name,
        version: group.version,
        members,
        diagnostics,
        totals: {
            edar: round2(
                members.reduce(
                    (sum, item) => sum + item.distribution_percentage,
                    0,
                ),
            ),
            acuan: round2(
                members.reduce(
                    (sum, item) =>
                        sum +
                        Number(item.reference_distribution_percentage ?? 0),
                    0,
                ),
            ),
        },
        created_at: group.created_at,
        updated_at: group.updated_at,
    };
}

function responseGroupSummary(
    group: GroupSummaryRow,
    aggregate?: GroupSummaryAggregateRow,
): ResponseForecastGroupSummaryDTO {
    return {
        id: group.id,
        name: group.name,
        version: group.version,
        member_count: aggregate?.member_count ?? 0,
        warning_count: aggregate?.warning_count ?? 3,
        totals: {
            edar: round2(Number(aggregate?.edar_total ?? 0)),
            acuan: round2(Number(aggregate?.acuan_total ?? 0)),
        },
        updated_at: group.updated_at,
    };
}

function inputMembers(group: GroupRow): GroupMemberInput[] {
    return group.members.map((member) => {
        const item = itemOf(member);
        return {
            item_id: item.id,
            sku: item.sku,
            name: item.name,
            role: member.forecast_role,
            reference_distribution_percentage: asNumber(
                member.reference_distribution_percentage,
            ),
            distribution_percentage: Number(member.distribution_percentage),
            safety_percentage: Number(member.safety_percentage),
        };
    });
}

function hasStructureDiff(
    existing: GroupRow | null,
    data: Pick<GroupRow, "name"> & {
        members: GroupMemberInput[];
    },
): boolean {
    if (!existing) return true;
    if (
        existing.name !== data.name ||
        existing.members.length !== data.members.length
    ) {
        return true;
    }

    const submittedById = new Map(
        data.members.map((member) => [member.item_id, member]),
    );
    return inputMembers(existing).some((member) => {
        const submitted = submittedById.get(member.item_id);
        return (
            !submitted ||
            submitted.role !== member.role ||
            submitted.safety_percentage !== member.safety_percentage
        );
    });
}

/**
 * BR12: the group of an `OPEN` Prodev Projection belongs to Prodev. Settings refuse it with 409. The projection
 * row is read `FOR SHARE`, so a finish waits for this transaction (lock order Projection → ForecastGroup, N2).
 */
async function assertGroupNotInOpenProdev(client: typeof prisma | Tx, id: string): Promise<void> {
    const open = await client.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM prodev_projections
        WHERE forecast_group_id = ${id} AND status = 'OPEN'
        FOR SHARE
    `;
    if (open.length > 0)
        throw new ConflictError("Group dipakai Proyeksi Prodev yang masih OPEN", "PRODEV_GROUP_OPEN");
}

async function getGroupRow(
    client: typeof prisma | Tx,
    id: string,
): Promise<GroupRow> {
    await assertGroupNotInOpenProdev(client, id);
    const row = await client.forecastGroup.findFirst({
        where: { id },
        include: groupInclude,
    });
    if (!row) throw new NotFoundError("Forecast group tidak ditemukan");
    return row;
}

export async function listGroups(
    query: QueryForecastGroupDTO,
): Promise<
    PaginatedResponse<ResponseForecastGroupSummaryDTO, QueryForecastGroupDTO>
> {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 25));
    const where: Prisma.ForecastGroupWhereInput = {
        // BR12: a group of an OPEN Prodev Projection stays out of the list until the finish.
        NOT: { prodev_projection: { is: { status: "OPEN" } } },
        ...(query.search
            ? { name: { contains: query.search, mode: "insensitive" } }
            : {}),
    };
    const [groups, total] = await Promise.all([
        prisma.forecastGroup.findMany({
            where,
            skip,
            take,
            orderBy: [{ updated_at: "desc" }, { id: "desc" }],
            select: {
                id: true,
                name: true,
                version: true,
                updated_at: true,
            },
        }),
        prisma.forecastGroup.count({ where }),
    ]);
    const groupIds = groups.map((group) => group.id);
    const aggregateRows = groupIds.length
        ? await prisma.$queryRaw<GroupSummaryAggregateRow[]>`
            WITH member_flags AS (
                SELECT
                    p.forecast_group_id,
                    p.item_id,
                    p.forecast_role,
                    p.reference_distribution_percentage,
                    p.distribution_percentage,
                    item.status,
                    item.deleted_at
                FROM finish_good_forecast_params p
                JOIN items item ON item.id = p.item_id
                WHERE p.forecast_group_id IN (${Prisma.join(groupIds)})
                  AND p.item_id IS NOT NULL
            ), grouped AS (
                SELECT
                    forecast_group_id,
                    COUNT(*)::int AS member_count,
                    COALESCE(SUM(distribution_percentage), 0) AS edar_total,
                    COALESCE(SUM(distribution_percentage) FILTER (
                        WHERE forecast_role = 'MAIN_BOTTLE'
                          AND deleted_at IS NULL AND status = 'ACTIVE'
                    ), 0) AS edar_main_bottle,
                    COUNT(*) FILTER (
                        WHERE forecast_role = 'MAIN_BOTTLE'
                          AND deleted_at IS NULL AND status = 'ACTIVE'
                    )::int AS eligible_main_bottle_count,
                    COALESCE(SUM(distribution_percentage) FILTER (
                        WHERE forecast_role = 'VIAL'
                          AND deleted_at IS NULL AND status = 'ACTIVE'
                    ), 0) AS edar_vial,
                    COUNT(*) FILTER (
                        WHERE forecast_role = 'VIAL'
                          AND deleted_at IS NULL AND status = 'ACTIVE'
                    )::int AS eligible_vial_count,
                    COALESCE(SUM(COALESCE(reference_distribution_percentage, 0)), 0) AS acuan_total,
                    COUNT(*) FILTER (WHERE forecast_role IS NULL)::int AS missing_role_count,
                    COUNT(*) FILTER (
                        WHERE deleted_at IS NOT NULL OR status <> 'ACTIVE'
                    )::int AS ineligible_count,
                    COUNT(*) FILTER (WHERE forecast_role = 'MAIN_BOTTLE')::int AS anchor_count
                FROM member_flags
                GROUP BY forecast_group_id
            )
            SELECT
                forecast_group_id,
                member_count,
                edar_total,
                acuan_total,
                (
                    missing_role_count
                    + ineligible_count
                    + CASE WHEN anchor_count = 0 THEN 1 ELSE 0 END
                    + CASE WHEN eligible_main_bottle_count > 0 AND ROUND(edar_main_bottle * 100) <> 10000 THEN 1 ELSE 0 END
                    + CASE WHEN eligible_vial_count > 0 AND ROUND(edar_vial * 100) <> 10000 THEN 1 ELSE 0 END
                    + CASE WHEN ROUND(acuan_total * 100) <> 10000 THEN 1 ELSE 0 END
                )::int AS warning_count
            FROM grouped
        `
        : [];
    const aggregateByGroupId = new Map(
        aggregateRows.map((row) => [row.forecast_group_id, row]),
    );
    return {
        items: groups.map((group) =>
            responseGroupSummary(group, aggregateByGroupId.get(group.id)),
        ),
        total,
        page,
        take,
        query,
    };
}

export async function getGroup(id: string): Promise<ResponseForecastGroupDTO> {
    return responseGroup(await getGroupRow(prisma, id));
}

/**
 * Loads the parameter rows of FG items by id. An id that is not a live FG item (an RM item, an unknown id, an item in
 * Trash) makes `invalid()` throw (AC9). An FG item without a parameter row gets one with the defaults (the item options
 * show the defaults for it, so adding it to a group must work). The write is `ON CONFLICT DO NOTHING` on the unique
 * `item_id`, so a parallel writer never raises P2002 here (D12).
 */
async function loadMemberRows(tx: Tx, ids: string[], invalid: () => Error): Promise<ParamRow[]> {
    // S9a BR14, BR20, D14: lock the member items in id order first (the caller holds the group lock). A Prodev write holds
    // the same row lock until it commits its membership, so the membership read below never misses a committed one.
    const items = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM items
        WHERE id = ANY(${ids}::text[]) AND type = 'FG' AND deleted_at IS NULL
        ORDER BY id
        FOR UPDATE`;
    if (items.length !== ids.length) throw invalid();
    // S9a BR14: a member item of an OPEN Projection stays in its group and keeps its role until the finish. The group guard
    // covers the group of the Projection; this read covers a member that another group or the bootstrap would take.
    if ((await findOpenProdevMembers(tx, ids)).size > 0) throw new ConflictError(PRODEV_MANAGED_MESSAGE);
    await tx.finishGoodForecastParam.createMany({
        data: ids.map((id) => ({ item_id: id, item_type: "FG" as const })),
        skipDuplicates: true,
    });
    const rows = await tx.finishGoodForecastParam.findMany({
        where: { item_id: { in: ids } },
        include: { item: true },
    });
    if (rows.length !== ids.length) throw invalid();
    return rows;
}

async function validateMembers(
    tx: Tx,
    members: GroupMemberInput[],
    groupId: string | null,
    permissions: ForecastSettingsPermissions,
    preloadedById?: Map<string, ParamRow>,
): Promise<ParamRow[]> {
    const ids = members.map((member) => member.item_id);
    if (new Set(ids).size !== ids.length)
        throw new BadRequestError("Item FG duplikat dalam group");
    let byId: Map<string, ParamRow>;
    if (preloadedById) {
        byId = preloadedById;
        if (ids.some((id) => !byId.has(id)))
            throw new ValidationError("Item FG tidak ditemukan");
    } else {
        const rows = ids.length
            ? await loadMemberRows(tx, ids, () => new ValidationError("Hanya item FG yang aktif yang dapat menjadi member group"))
            : [];
        byId = new Map(rows.map((row) => [itemOf(row).id, row]));
    }
    const rows = ids.map((id) => byId.get(id)!);
    for (const member of members) {
        const row = byId.get(member.item_id)!;
        const item = itemOf(row);
        const isExistingMember = groupId !== null && row.forecast_group_id === groupId;
        if (!isExistingMember && item.status !== "ACTIVE")
            throw new BadRequestError("Item FG tidak eligible");
        if (row.forecast_group_id !== null && row.forecast_group_id !== groupId)
            throw new ConflictError("Item FG sudah berada di group lain");
        const effectiveAcuan =
            row.reference_distribution_percentage === null
                ? Number(row.distribution_percentage)
                : Number(row.reference_distribution_percentage);
        if (
            !permissions.canManageAcuan &&
            (row.reference_distribution_percentage === null ||
                member.reference_distribution_percentage !== effectiveAcuan)
        )
            throw new ForbiddenError("Perubahan ACUAN tidak diizinkan");
        if (
            !permissions.canManageEdar &&
            member.distribution_percentage !==
                Number(row.distribution_percentage)
        )
            throw new ForbiddenError("Perubahan EDAR tidak diizinkan");
    }
    return rows;
}

async function persistGroup(
    tx: Tx,
    data: {
        id?: string;
        name: string;
        members: GroupMemberInput[];
        version: number;
    },
    permissions: ForecastSettingsPermissions,
    actorEmail: string,
    action: "CREATE" | "UPDATE",
    reason?: string,
    writeHistory = true,
    preloadedById?: Map<string, ParamRow>,
): Promise<ResponseForecastGroupDTO> {
    const key = normalizeForecastGroupName(data.name);
    const existing = data.id ? await getGroupRow(tx, data.id) : null;
    if (existing && existing.name_key !== key) {
        /* name diff is covered below */
    }
    if (existing && existing.version !== data.version)
        throw new ConflictError("Forecast group version sudah berubah");
    if (!permissions.canManageStructure && hasStructureDiff(existing, data))
        throw new ForbiddenError("Perubahan struktur tidak diizinkan");
    const rows = await validateMembers(
        tx,
        data.members,
        data.id ?? null,
        permissions,
        preloadedById,
    );
    // The aggregate id is known without a reload here; the single post-write
    // fetch below builds the response from committed state.
    let id: string;
    try {
        if (existing) {
            const update = await tx.forecastGroup.updateMany({
                where: { id: existing.id, version: data.version },
                data: {
                    name: data.name,
                    name_key: key,
                    version: { increment: 1 },
                    updated_by: actorEmail,
                },
            });
            if (update.count !== 1)
                throw new ConflictError("Forecast group version sudah berubah");
            id = existing.id;
        } else {
            const created = await tx.forecastGroup.create({
                data: {
                    name: data.name,
                    name_key: key,
                    created_by: actorEmail,
                    updated_by: actorEmail,
                },
            });
            id = created.id;
        }
    } catch (error) {
        if (isPrismaUniqueError(error))
            throw new BadRequestError("Nama group sudah digunakan");
        throw error;
    }
    // Item rows only: an old FG row (`item_id` null) keeps its group (AC10).
    await tx.finishGoodForecastParam.updateMany({
        where: {
            forecast_group_id: id,
            item_id: { not: null, notIn: rows.map((row) => itemOf(row).id) },
        },
        data: {
            forecast_group_id: null,
            forecast_role: null,
        },
    });
    const attached = await tx.finishGoodForecastParam.updateMany({
        where: {
            item_id: { in: rows.map((row) => itemOf(row).id) },
            OR: [{ forecast_group_id: null }, { forecast_group_id: id }],
        },
        data: { forecast_group_id: id },
    });
    if (attached.count !== rows.length)
        throw new ConflictError("Item FG sudah berada di group lain");
    // One bulk write per group instead of one round-trip per member: the
    // per-row expected-value predicates preserve the optimistic-concurrency
    // guard (a concurrent FG edit drops that row from RETURNING).
    const memberWrites = data.members.map((member) => {
        const row = rows.find((param) => itemOf(param).id === member.item_id)!;
        return {
            itemId: itemOf(row).id,
            role: member.role,
            referenceDistributionPercentage:
                row.reference_distribution_percentage === null
                    ? (member.reference_distribution_percentage ??
                      Number(row.distribution_percentage))
                    : member.reference_distribution_percentage,
            distributionPercentage: member.distribution_percentage,
            safetyPercentage: member.safety_percentage,
            expectedDistributionPercentage: Number(
                row.distribution_percentage,
            ),
            expectedReferenceDistributionPercentage:
                row.reference_distribution_percentage === null
                    ? null
                    : Number(row.reference_distribution_percentage),
            expectedSafetyPercentage: Number(row.safety_percentage),
        };
    });
    if (memberWrites.length > 0) {
        const updatedParams = await tx.$queryRaw<Array<{ item_id: string }>>`
            UPDATE "finish_good_forecast_params" AS "p"
            SET
                "forecast_role" = "v"."role"::"ForecastRole",
                "reference_distribution_percentage" = "v"."reference_distribution_percentage",
                "distribution_percentage" = "v"."distribution_percentage",
                "safety_percentage" = "v"."safety_percentage",
                "updated_at" = NOW() AT TIME ZONE 'UTC'
            FROM (
                SELECT *
                FROM unnest(
                    ${memberWrites.map((write) => write.itemId)}::text[],
                    ${memberWrites.map((write) => write.role)}::text[],
                    ${memberWrites.map((write) => write.referenceDistributionPercentage)}::numeric[],
                    ${memberWrites.map((write) => write.distributionPercentage)}::numeric[],
                    ${memberWrites.map((write) => write.safetyPercentage)}::numeric[],
                    ${memberWrites.map((write) => write.expectedDistributionPercentage)}::numeric[],
                    ${memberWrites.map((write) => write.expectedReferenceDistributionPercentage)}::numeric[],
                    ${memberWrites.map((write) => write.expectedSafetyPercentage)}::numeric[]
                )
            ) AS "v"(
                "item_id",
                "role",
                "reference_distribution_percentage",
                "distribution_percentage",
                "safety_percentage",
                "expected_distribution_percentage",
                "expected_reference_distribution_percentage",
                "expected_safety_percentage"
            )
            WHERE "p"."item_id" = "v"."item_id"
              AND "p"."forecast_group_id" = ${id}
              AND "p"."distribution_percentage" = "v"."expected_distribution_percentage"
              AND "p"."reference_distribution_percentage" IS NOT DISTINCT FROM "v"."expected_reference_distribution_percentage"
              AND "p"."safety_percentage" = "v"."expected_safety_percentage"
            RETURNING "p"."item_id"
        `;
        if (updatedParams.length !== memberWrites.length)
            throw new ConflictError("Item FG berubah selama penyimpanan");
    }
    const result = responseGroup(await getGroupRow(tx, id));
    const before = existing
        ? groupSnapshot({
              name: existing.name,
              version: existing.version,
              members: inputMembers(existing),
          })
        : null;
    const after = groupSnapshot({
        name: result.name,
        version: result.version,
        members: result.members.map((item) => ({
            item_id: item.item_id,
            sku: item.sku,
            name: item.name,
            role: item.role,
            reference_distribution_percentage:
                item.reference_distribution_percentage,
            distribution_percentage: item.distribution_percentage,
            safety_percentage: item.safety_percentage,
        })),
    });
    if (writeHistory)
        await tx.forecastConfigHistory.create({
            data: {
                entity_type: "GROUP",
                entity_id: id,
                group_id: id,
                action,
                ...(before ? { before } : {}),
                after,
                actor_email: actorEmail,
                reason,
            },
        });
    return result;
}

export async function createGroup(
    data: Omit<RequestForecastGroupDTO, "version">,
    permissions: ForecastSettingsPermissions,
    actorEmail: string,
): Promise<ResponseForecastGroupDTO> {
    return prisma.$transaction((tx) =>
        persistGroup(
            tx,
            {
                name: data.name,
                members: normalizeMembers(data.members),
                version: 1,
            },
            permissions,
            actorEmail,
            "CREATE",
            data.reason,
        ),
    );
}
export async function updateGroup(
    id: string,
    data: RequestForecastGroupDTO &
        Required<Pick<RequestForecastGroupDTO, "version">>,
    permissions: ForecastSettingsPermissions,
    actorEmail: string,
): Promise<ResponseForecastGroupDTO> {
    return prisma.$transaction((tx) =>
        persistGroup(
            tx,
            {
                name: data.name,
                members: normalizeMembers(data.members),
                id,
                version: data.version,
            },
            permissions,
            actorEmail,
            "UPDATE",
            data.reason,
        ),
    );
}
export async function deleteGroup(
    id: string,
    actorEmail: string,
): Promise<{ message: string }> {
    try {
        return await prisma.$transaction(async (tx) => {
            const group = await getGroupRow(tx, id);
            // S9a AC28: a group that any Projection uses stays (FINISHED, or old with `fg_id` members): the FK is Restrict.
            const [used] = await tx.$queryRaw<Array<{ id: string }>>`
                SELECT id FROM prodev_projections WHERE forecast_group_id = ${id} FOR SHARE`;
            if (used) throw new ConflictError("Group dipakai Proyeksi Prodev", "PRODEV_GROUP_USED");
            const before = groupSnapshot({
                name: group.name,
                version: group.version,
                members: inputMembers(group),
            });
            // Item rows only; the FK `ON DELETE SET NULL` frees the old FG rows of the group.
            await tx.finishGoodForecastParam.updateMany({
                where: { forecast_group_id: id, item_id: { not: null } },
                data: {
                    forecast_group_id: null,
                    forecast_role: null,
                },
            });
            await tx.forecastGroup.delete({ where: { id } });
            await tx.forecastConfigHistory.create({
                data: {
                    entity_type: "GROUP",
                    entity_id: id,
                    group_id: id,
                    action: "DELETE",
                    before,
                    actor_email: actorEmail,
                },
            });
            return { message: "Forecast group berhasil dihapus" };
        });
    } catch (error) {
        if (isPrismaNotFoundError(error))
            throw new NotFoundError("Forecast group tidak ditemukan");
        throw error;
    }
}

export async function listItemOptions(
    query: QueryForecastItemOptionDTO,
): Promise<
    PaginatedResponse<ResponseForecastItemOptionDTO, QueryForecastItemOptionDTO>
> {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 25));
    const where: Prisma.ItemWhereInput = {
        ...eligibleItem,
        ...(query.search
            ? {
                  OR: [
                      { sku: { contains: query.search, mode: "insensitive" } },
                      { name: { contains: query.search, mode: "insensitive" } },
                  ],
              }
            : {}),
    };
    const [items, total] = await Promise.all([
        prisma.item.findMany({
            where,
            skip,
            take,
            orderBy: [{ sku: "asc" }, { id: "asc" }],
            include: { forecast_params: { take: 1 } },
        }),
        prisma.item.count({ where }),
    ]);
    return {
        items: items.map((item) => {
            const param = item.forecast_params[0];
            return {
                item_id: item.id,
                sku: item.sku,
                name: item.name,
                status: item.status,
                reference_distribution_percentage:
                    param?.reference_distribution_percentage == null
                        ? null
                        : Number(param.reference_distribution_percentage),
                distribution_percentage: Number(param?.distribution_percentage ?? 0),
                safety_percentage: Number(param?.safety_percentage ?? 0),
            };
        }),
        total,
        page,
        take,
        query,
    };
}

/** The engine keys rows by `key`; the wire names the FG item by `item_id`, `sku`, and `name` (BR18). */
function bootstrapResponse(suggestion: ForecastBootstrapSuggestion): ResponseForecastBootstrapDTO {
    return {
        groups: suggestion.groups.map((group) => ({
            name: group.name,
            members: group.members.map((member) => ({
                item_id: member.key,
                sku: member.code ?? "",
                name: member.name,
                role: member.role,
                reference_distribution_percentage: member.reference_distribution_percentage,
                distribution_percentage: member.distribution_percentage,
                safety_percentage: member.safety_percentage,
            })),
        })),
        diagnostics: suggestion.diagnostics.map(({ key, ...diagnostic }) => ({
            ...diagnostic,
            ...(key ? { item_id: key } : {}),
        })),
    };
}

export async function previewBootstrap(
    data: RequestForecastBootstrapDTO,
): Promise<ResponseForecastBootstrapDTO> {
    // Live ACTIVE FG items that are in no group. An item without a parameter row shows with the defaults (BR10).
    const rows = await prisma.item.findMany({
        where: {
            ...eligibleItem,
            forecast_params: { none: { forecast_group_id: { not: null } } },
            ...(data.search
                ? {
                      OR: [
                          { sku: { contains: data.search, mode: "insensitive" } },
                          { name: { contains: data.search, mode: "insensitive" } },
                      ],
                  }
                : {}),
        },
        include: { category: true, size: true, forecast_params: { take: 1 } },
        orderBy: [{ sku: "asc" }, { id: "asc" }],
    });
    return bootstrapResponse(
        suggestForecastGroups(
            rows.map((row) => {
                const param = row.forecast_params[0];
                return {
                    key: row.id,
                    code: row.sku,
                    name: row.name,
                    is_others: row.is_others,
                    category_slug: row.category.slug,
                    category_name: row.category.name,
                    size: row.size?.size ?? 0,
                    distribution_percentage: Number(param?.distribution_percentage ?? 0),
                    reference_distribution_percentage: asNumber(param?.reference_distribution_percentage ?? null),
                    safety_percentage: Number(param?.safety_percentage ?? 0),
                };
            }),
        ),
    );
}
export async function confirmBootstrap(
    data: { groups: RequestForecastBootstrapCandidateDTO[]; reason?: string },
    permissions: ForecastSettingsPermissions,
    actorEmail: string,
): Promise<ResponseForecastBootstrapConfirmDTO> {
    return prisma.$transaction(async (tx) => {
        if (!permissions.canManageStructure)
            throw new ForbiddenError("Perubahan struktur tidak diizinkan");
        const ids = data.groups.flatMap((group) =>
            group.members.map((member) => member.item_id),
        );
        if (new Set(ids).size !== ids.length)
            throw new BadRequestError("Item FG duplikat dalam bootstrap");
        const candidates = data.groups.map((candidate) => ({
            name: candidate.name,
            nameKey: normalizeForecastGroupName(candidate.name),
            members: normalizeMembers(candidate.members),
        }));
        if (new Set(candidates.map((candidate) => candidate.nameKey)).size !== candidates.length)
            throw new BadRequestError("Nama group sudah digunakan");
        const stale = () => new ConflictError("Bootstrap sudah tidak berlaku");
        const rows = ids.length ? await loadMemberRows(tx, ids, stale) : [];
        if (
            rows.some(
                (row) =>
                    row.forecast_group_id !== null ||
                    itemOf(row).status !== "ACTIVE",
            )
        )
            throw stale();
        const byId = new Map(rows.map((row) => [itemOf(row).id, row]));
        await Promise.all(
            candidates.map((candidate) =>
                validateMembers(
                    tx,
                    candidate.members,
                    null,
                    permissions,
                    byId,
                ),
            ),
        );
        let createdGroups: Array<{
            id: string;
            name_key: string;
        }>;
        try {
            createdGroups = await tx.forecastGroup.createManyAndReturn({
                data: candidates.map((candidate) => ({
                    name: candidate.name,
                    name_key: candidate.nameKey,
                    created_by: actorEmail,
                    updated_by: actorEmail,
                })),
                select: { id: true, name_key: true },
            });
        } catch (error) {
            if (isPrismaUniqueError(error))
                throw new BadRequestError("Nama group sudah digunakan");
            throw error;
        }
        const groupIdByNameKey = new Map(
            createdGroups.map((group) => [group.name_key, group.id]),
        );
        const memberWrites = candidates.flatMap((candidate) => {
            const groupId = groupIdByNameKey.get(candidate.nameKey);
            if (!groupId) throw stale();
            return candidate.members.map((member) => {
                const row = byId.get(member.item_id)!;
                return {
                    groupId,
                    itemId: member.item_id,
                    role: member.role,
                    referenceDistributionPercentage:
                        row.reference_distribution_percentage === null
                            ? (member.reference_distribution_percentage ??
                              Number(row.distribution_percentage))
                            : member.reference_distribution_percentage,
                    distributionPercentage: member.distribution_percentage,
                    safetyPercentage: member.safety_percentage,
                    expectedDistributionPercentage: Number(
                        row.distribution_percentage,
                    ),
                    expectedReferenceDistributionPercentage:
                        row.reference_distribution_percentage === null
                            ? null
                            : Number(row.reference_distribution_percentage),
                    expectedSafetyPercentage: Number(row.safety_percentage),
                };
            });
        });
        if (memberWrites.length > 0) {
            const updatedParams = await tx.$queryRaw<Array<{ item_id: string }>>`
                UPDATE "finish_good_forecast_params" AS "p"
                SET
                    "forecast_group_id" = "v"."group_id",
                    "forecast_role" = "v"."role"::"ForecastRole",
                    "reference_distribution_percentage" = "v"."reference_distribution_percentage",
                    "distribution_percentage" = "v"."distribution_percentage",
                    "safety_percentage" = "v"."safety_percentage",
                    "updated_at" = NOW() AT TIME ZONE 'UTC'
                FROM (
                    SELECT *
                    FROM unnest(
                        ${memberWrites.map((write) => write.itemId)}::text[],
                        ${memberWrites.map((write) => write.groupId)}::text[],
                        ${memberWrites.map((write) => write.role)}::text[],
                        ${memberWrites.map((write) => write.referenceDistributionPercentage)}::numeric[],
                        ${memberWrites.map((write) => write.distributionPercentage)}::numeric[],
                        ${memberWrites.map((write) => write.safetyPercentage)}::numeric[],
                        ${memberWrites.map((write) => write.expectedDistributionPercentage)}::numeric[],
                        ${memberWrites.map((write) => write.expectedReferenceDistributionPercentage)}::numeric[],
                        ${memberWrites.map((write) => write.expectedSafetyPercentage)}::numeric[]
                    )
                ) AS "v"(
                    "item_id",
                    "group_id",
                    "role",
                    "reference_distribution_percentage",
                    "distribution_percentage",
                    "safety_percentage",
                    "expected_distribution_percentage",
                    "expected_reference_distribution_percentage",
                    "expected_safety_percentage"
                )
                WHERE "p"."item_id" = "v"."item_id"
                  AND "p"."forecast_group_id" IS NULL
                  AND "p"."distribution_percentage" = "v"."expected_distribution_percentage"
                  AND "p"."reference_distribution_percentage" IS NOT DISTINCT FROM "v"."expected_reference_distribution_percentage"
                  AND "p"."safety_percentage" = "v"."expected_safety_percentage"
                RETURNING "p"."item_id"
            `;
            if (updatedParams.length !== memberWrites.length)
                throw stale();
        }
        const groupRows = await tx.forecastGroup.findMany({
            where: { id: { in: createdGroups.map((group) => group.id) } },
            include: groupInclude,
        });
        const groupById = new Map(groupRows.map((group) => [group.id, group]));
        const groups = candidates.map((candidate) => {
            const groupId = groupIdByNameKey.get(candidate.nameKey);
            const group = groupId ? groupById.get(groupId) : null;
            if (!group) throw stale();
            return responseGroup(group);
        });
        const diagnostics = groups.flatMap((group) => group.diagnostics);
        const orderedGroups = [...groups].sort((left, right) =>
            normalizeForecastGroupName(left.name).localeCompare(
                normalizeForecastGroupName(right.name),
            ),
        );
        await tx.forecastConfigHistory.create({
            data: {
                entity_type: "BOOTSTRAP",
                action: "CONFIRM",
                actor_email: actorEmail,
                reason: data.reason,
                after: snapshotValid({
                    kind: "BOOTSTRAP",
                    groups: orderedGroups.map((group) => ({
                        name: group.name,
                        members: [...group.members]
                            .sort(
                                (left, right) =>
                                    left.sku.localeCompare(right.sku) ||
                                    left.item_id.localeCompare(right.item_id),
                            )
                            .map((member) => memberSnapshot(member)),
                    })),
                }),
            },
        });
        return { groups, diagnostics };
    });
}

export async function getPercentages(
    query: QueryForecastPercentageDTO,
): Promise<ResponseForecastPercentageDTO[]> {
    const year = Number(query.year);
    const rows = await prisma.forecastPercentage.findMany({
        where: { year },
        orderBy: { month: "asc" },
    });
    const byMonth = new Map(rows.map((row) => [row.month, row]));
    return Array.from({ length: 12 }, (_, index) => {
        const row = byMonth.get(index + 1);
        return {
            year,
            month: index + 1,
            value: row ? Number(row.value) : null,
            updated_by: row?.updated_by ?? null,
            updated_at: row?.updated_at ?? null,
        };
    });
}
export async function updatePercentages(
    data: RequestForecastPercentageDTO,
    actorEmail: string,
): Promise<ResponseForecastPercentageDTO[]> {
    const parsed = RequestForecastPercentageSchema.parse(data);
    const year = parsed.year;
    const entries = parsed.values.map((input) => ({
        month: Number(input.month),
        value: input.value === null ? null : Number(input.value),
    }));
    await prisma.$transaction(async (tx) => {
        const existingRows = await tx.forecastPercentage.findMany({
            where: { year, month: { in: entries.map((entry) => entry.month) } },
        });
        const oldByMonth = new Map(existingRows.map((row) => [row.month, row]));
        // Namespace 0x47524f57 ("GROW") plus year serializes every Growth writer.
        // Transaction-scoped locks release automatically on commit or rollback.
        // Retain initial present-row baselines for optimistic conflicts, while
        // refreshing missing rows so first upserts audit the actual previous save.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${0x47524f57}::int, ${year}::int)`;
        const missingMonths = entries
            .filter((entry) => !oldByMonth.has(entry.month))
            .map((entry) => entry.month);
        if (missingMonths.length > 0) {
            const refreshed = await tx.forecastPercentage.findMany({
                where: { year, month: { in: missingMonths } },
            });
            for (const row of refreshed) oldByMonth.set(row.month, row);
        }
        const changed = entries.flatMap((entry) => {
            const old = oldByMonth.get(entry.month);
            const oldValue = old ? Number(old.value) : null;
            if (oldValue === entry.value) return [];
            return [{ ...entry, oldValue, existed: old !== undefined }];
        });

        if (changed.length === 0) return;

        const deletes = changed.filter(
            (entry): entry is (typeof changed)[number] & {
                value: null;
                oldValue: number;
            } => entry.value === null && entry.existed,
        );
        const updates = changed.filter(
            (entry): entry is (typeof changed)[number] & {
                value: number;
                oldValue: number;
            } => entry.value !== null && entry.existed,
        );
        const inserts = changed.filter(
            (entry): entry is (typeof changed)[number] & { value: number } =>
                entry.value !== null && !entry.existed,
        );

        if (deletes.length > 0) {
            const deleted = await tx.$queryRaw<Array<{ month: number }>>`
                DELETE FROM "forecast_percentages" AS "p"
                USING (
                    SELECT *
                    FROM unnest(
                        ${deletes.map(() => year)}::smallint[],
                        ${deletes.map((entry) => entry.month)}::smallint[],
                        ${deletes.map((entry) => entry.oldValue)}::numeric[]
                    )
                ) AS "v"("year", "month", "old_value")
                WHERE "p"."year" = "v"."year"
                  AND "p"."month" = "v"."month"
                  AND "p"."value" = "v"."old_value"
                RETURNING "p"."month"
            `;
            if (deleted.length !== deletes.length)
                throw new ConflictError("Forecast percentage berubah selama penyimpanan");
        }

        if (updates.length > 0) {
            const updated = await tx.$queryRaw<Array<{ month: number }>>`
                UPDATE "forecast_percentages" AS "p"
                SET
                    "value" = "v"."value",
                    "updated_by" = "v"."updated_by",
                    "updated_at" = NOW() AT TIME ZONE 'UTC'
                FROM (
                    SELECT *
                    FROM unnest(
                        ${updates.map(() => year)}::smallint[],
                        ${updates.map((entry) => entry.month)}::smallint[],
                        ${updates.map((entry) => entry.value)}::numeric[],
                        ${updates.map((entry) => entry.oldValue)}::numeric[],
                        ${updates.map(() => actorEmail)}::text[]
                    )
                ) AS "v"("year", "month", "value", "old_value", "updated_by")
                WHERE "p"."year" = "v"."year"
                  AND "p"."month" = "v"."month"
                  AND "p"."value" = "v"."old_value"
                RETURNING "p"."month"
            `;
            if (updated.length !== updates.length)
                throw new ConflictError("Forecast percentage berubah selama penyimpanan");
        }

        if (inserts.length > 0)
            await tx.$executeRaw`
                INSERT INTO "forecast_percentages" (
                    "year",
                    "month",
                    "value",
                    "updated_by",
                    "created_at",
                    "updated_at"
                )
                SELECT "year", "month", "value", "updated_by", NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC'
                FROM unnest(
                    ${inserts.map(() => year)}::smallint[],
                    ${inserts.map((entry) => entry.month)}::smallint[],
                    ${inserts.map((entry) => entry.value)}::numeric[],
                    ${inserts.map(() => actorEmail)}::text[]
                ) AS "v"("year", "month", "value", "updated_by")
                ON CONFLICT ("year", "month") DO UPDATE SET
                    "value" = EXCLUDED."value",
                    "updated_by" = EXCLUDED."updated_by",
                    "updated_at" = NOW() AT TIME ZONE 'UTC'
            `;

        const historyRows = changed.map((entry) => ({
            entity_type: "PERCENTAGE" as const,
            entity_id: `${year}-${String(entry.month).padStart(2, "0")}`,
            action: "UPDATE" as const,
            before: snapshotValid({
                kind: "PERCENTAGE",
                entries: [{ year, month: entry.month, value: entry.oldValue }],
            }),
            after: snapshotValid({
                kind: "PERCENTAGE",
                entries: [{ year, month: entry.month, value: entry.value }],
            }),
            actor_email: actorEmail,
            reason: parsed.reason,
        }));
        await tx.forecastConfigHistory.createMany({ data: historyRows });
    });
    return getPercentages({ year });
}
export async function listHistory(
    query: QueryForecastHistoryDTO,
): Promise<
    PaginatedResponse<ResponseForecastHistoryDTO, QueryForecastHistoryDTO>
> {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 25));
    const start = query.start_date
        ? new Date(`${query.start_date}T00:00:00.000Z`)
        : undefined;
    const end = query.end_date
        ? new Date(`${query.end_date}T00:00:00.000Z`)
        : undefined;
    if (end) end.setUTCDate(end.getUTCDate() + 1);
    const where: Prisma.ForecastConfigHistoryWhereInput = {
        ...(query.entity_type ? { entity_type: query.entity_type } : {}),
        ...(query.action ? { action: query.action } : {}),
        ...(query.group_id ? { group_id: query.group_id } : {}),
        ...(query.actor
            ? { actor_email: { contains: query.actor, mode: "insensitive" } }
            : {}),
        ...(start || end
            ? {
                  created_at: {
                      ...(start ? { gte: start } : {}),
                      ...(end ? { lt: end } : {}),
                  },
              }
            : {}),
    };
    const [rows, total] = await Promise.all([
        prisma.forecastConfigHistory.findMany({
            where,
            skip,
            take,
            // id is the insert order; created_at can disagree for writes that waited on a row lock (AC20, AC28).
            orderBy: { id: "desc" },
        }),
        prisma.forecastConfigHistory.count({ where }),
    ]);
    return {
        items: rows.map((row) => ({
            id: row.id,
            entity_type: row.entity_type,
            entity_id: row.entity_id,
            action: row.action,
            before: row.before
                ? ForecastConfigSnapshotSchema.parse(row.before)
                : null,
            after: row.after
                ? ForecastConfigSnapshotSchema.parse(row.after)
                : null,
            group_id: row.group_id,
            actor_email: row.actor_email,
            reason: row.reason,
            created_at: row.created_at,
        })),
        total,
        page,
        take,
        query,
    };
}

export async function clearHistory(
    input: RequestForecastHistoryClearDTO,
): Promise<ResponseForecastCountDTO> {
    const where: Prisma.ForecastConfigHistoryWhereInput =
        input.mode === "olderThan"
            ? { created_at: { lt: new Date(Date.now() - input.days * 24 * 60 * 60 * 1000) } }
            : {};
    // Bulk delete; deleteMany never raises P2025/P2002 → no try/catch (R007 N/A).
    const { count } = await prisma.forecastConfigHistory.deleteMany({ where });
    return { count };
}

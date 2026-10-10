import { Prisma } from "@prisma/client";
import type {
    QueryForecastGroupDTO,
    QueryForecastFgOptionDTO,
    QueryForecastHistoryDTO,
    QueryForecastPercentageDTO,
    RequestForecastBootstrapCandidateDTO,
    RequestForecastBootstrapDTO,
    RequestForecastGroupDTO,
    RequestForecastHistoryClearDTO,
    RequestForecastPercentageDTO,
    RequestForecastSettingDTO,
    ResponseForecastBootstrapConfirmDTO,
    ResponseForecastBootstrapDTO,
    ResponseForecastFgOptionDTO,
    ResponseForecastGroupDTO,
    ResponseForecastGroupMemberDTO,
    ResponseForecastGroupSummaryDTO,
    ResponseForecastHistoryDTO,
    ResponseForecastPercentageDTO,
    ForecastConfigSnapshotDTO,
    ResponseForecastSettingDTO,
} from "./settings.schema.js";
import type { FGStatus } from "@prisma/client";
import type { ResponseForecastCountDTO } from "../forecast.schema.js";
import { ForecastConfigSnapshotSchema, RequestForecastPercentageSchema, RequestForecastSettingSchema } from "./settings.schema.js";
import prisma from "../../../../config/prisma.js";
import {
    BadRequestError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
} from "../../../../lib/errors.js";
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
} from "./settings.bootstrap.engine.js";

type ForecastSettingsPermissions = {
    canManageStructure: boolean;
    canManageAcuan: boolean;
    canManageEdar: boolean;
};
type GroupMemberInput = {
    fg_slug: string;
    fg_code?: string | null;
    fg_name?: string | null;
    role: "MAIN_BOTTLE" | "VIAL" | "ATOMIZER" | "SINGLE" | null;
    mirror_source_fg_slug: string | null;
    reference_distribution_percentage: number | null;
    distribution_percentage: number;
    safety_percentage: number;
};
type Tx = Prisma.TransactionClient;

const asNumber = (value: Prisma.Decimal | number | null): number | null =>
    value === null ? null : Number(value);
const round2 = (value: number): number => Math.round(value * 100) / 100;
const eligible = { in: ["ACTIVE", "FAVOURITE"] as FGStatus[] };
const normalizeMembers = (
    members: RequestForecastGroupDTO["members"],
): GroupMemberInput[] =>
    members.map((member) => ({
        fg_slug: member.fg_slug,
        role: member.role,
        mirror_source_fg_slug: member.mirror_source_fg_slug,
        reference_distribution_percentage:
            member.reference_distribution_percentage === null
                ? null
                : Number(member.reference_distribution_percentage),
        distribution_percentage: Number(member.distribution_percentage),
        safety_percentage: Number(member.safety_percentage),
    }));

function settingResponse(row: {
    forecast_method: "MODEL" | "PERCENTAGE";
    use_lead_time: boolean;
    sales_history_months: number;
    safety_window_months: number;
    fg_forecast_active: boolean;
    outlet_service_level: Prisma.Decimal;
    auto_selection_metric: "MAE" | "MAPE";
    auto_mape_threshold: Prisma.Decimal | null;
    updated_by: string | null;
    updated_at: Date;
}): ResponseForecastSettingDTO {
    return {
        ...row,
        outlet_service_level: Number(row.outlet_service_level),
        auto_mape_threshold: asNumber(row.auto_mape_threshold),
    };
}

function snapshotValid(
    snapshot: ForecastConfigSnapshotDTO,
): ForecastConfigSnapshotDTO {
    return ForecastConfigSnapshotSchema.parse(snapshot);
}

function memberSnapshot(
    member: GroupMemberInput,
): ForecastConfigSnapshotDTO["kind"] extends never
    ? never
    : {
           fg_slug: string;
          fg_code?: string | null;
          fg_name?: string | null;
          role: GroupMemberInput["role"];
          mirror_source_fg_slug: string | null;
          reference_distribution_percentage: number | null;
          distribution_percentage: number;
          safety_percentage: number;
      } {
    return {
        fg_slug: member.fg_slug,
        fg_code: member.fg_code,
        fg_name: member.fg_name,
        role: member.role,
        mirror_source_fg_slug: member.mirror_source_fg_slug,
        reference_distribution_percentage:
            member.reference_distribution_percentage,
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

async function loadSetting(
    tx: Tx,
): Promise<
    NonNullable<Awaited<ReturnType<typeof tx.forecastSetting.findUnique>>>
> {
    return tx.forecastSetting.upsert({
        where: { id: 1 },
        create: { id: 1 },
        update: {},
    });
}

export async function getGlobalSettings(): Promise<ResponseForecastSettingDTO> {
    return settingResponse(await loadSetting(prisma));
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
    const persist = () => prisma.$transaction(async (tx) => {
        const before = await loadSetting(tx);
        const after = await tx.forecastSetting.update({
            where: { id: 1 },
            data: {
                forecast_method: parsed.forecast_method,
                use_lead_time: parsed.use_lead_time,
                sales_history_months: Number(parsed.sales_history_months),
                safety_window_months: Number(parsed.safety_window_months),
                fg_forecast_active: parsed.fg_forecast_active,
                outlet_service_level: parsed.outlet_service_level,
                auto_selection_metric: metric,
                auto_mape_threshold: mapeThreshold,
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
            auto_selection_metric: before.auto_selection_metric,
            auto_mape_threshold: asNumber(before.auto_mape_threshold),
        });
        const afterSnapshot = snapshotValid({
            kind: "SETTINGS",
            forecast_method: after.forecast_method,
            use_lead_time: after.use_lead_time,
            sales_history_months: after.sales_history_months,
            safety_window_months: after.safety_window_months,
            fg_forecast_active: after.fg_forecast_active,
            outlet_service_level: Number(after.outlet_service_level),
            auto_selection_metric: after.auto_selection_metric,
            auto_mape_threshold: asNumber(after.auto_mape_threshold),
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
    try {
        return await persist();
    } catch (error) {
        if (isPrismaUniqueError(error)) return persist();
        throw error;
    }
}

type ParamRow = Prisma.FinishGoodForecastParamGetPayload<{
    include: { fg: true };
}>;
type GroupParamRow = Prisma.FinishGoodForecastParamGetPayload<{
    include: { fg: { include: { category: true } } };
}>;
type GroupRow = Prisma.ForecastGroupGetPayload<{
    include: {
        members: {
            include: { fg: { include: { category: true } } };
        };
    };
}>;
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
type GroupMirrorEdgeRow = {
    forecast_group_id: string;
    fg_id: string;
    mirror_source_fg_id: string | null;
};

function groupsWithMirrorCycle(edges: GroupMirrorEdgeRow[]): Set<string> {
    const edgesByGroup = new Map<string, GroupMirrorEdgeRow[]>();
    for (const edge of edges) {
        const groupEdges = edgesByGroup.get(edge.forecast_group_id) ?? [];
        groupEdges.push(edge);
        edgesByGroup.set(edge.forecast_group_id, groupEdges);
    }
    const cyclicGroups = new Set<string>();
    for (const [groupId, groupEdges] of edgesByGroup) {
        const memberIds = new Set(groupEdges.map((edge) => edge.fg_id));
        const nextById = new Map(
            groupEdges
                .filter(
                    (edge) =>
                        edge.mirror_source_fg_id !== null &&
                        memberIds.has(edge.mirror_source_fg_id),
                )
                .map((edge) => [edge.fg_id, edge.mirror_source_fg_id!]),
        );
        const completed = new Set<string>();
        for (const startId of memberIds) {
            if (completed.has(startId)) continue;
            const path = new Set<string>();
            let currentId: string | undefined = startId;
            while (currentId && !completed.has(currentId)) {
                if (path.has(currentId)) {
                    cyclicGroups.add(groupId);
                    break;
                }
                path.add(currentId);
                currentId = nextById.get(currentId);
            }
            for (const memberId of path) completed.add(memberId);
        }
    }
    return cyclicGroups;
}

function responseMember(param: ParamRow): ResponseForecastGroupMemberDTO {
    return {
        fg_slug: param.fg.slug,
        fg_code: param.fg.code,
        fg_name: param.fg.name,
        role: param.forecast_role,
        mirror_source_fg_slug: null,
        reference_distribution_percentage: asNumber(
            param.reference_distribution_percentage,
        ),
        distribution_percentage: Number(param.distribution_percentage),
        safety_percentage: Number(param.safety_percentage),
        is_forecast_eligible:
            param.fg.deleted_at === null &&
            (param.fg.status === "ACTIVE" || param.fg.status === "FAVOURITE"),
    };
}

function responseGroup(group: GroupRow): ResponseForecastGroupDTO {
    const members = group.members.map(responseMember);
    const byId = new Map(
        group.members.map((param) => [param.fg_id, param.fg.slug]),
    );
    for (const [index, param] of group.members.entries())
        members[index]!.mirror_source_fg_slug = param.mirror_source_fg_id
            ? (byId.get(param.mirror_source_fg_id) ?? null)
            : null;
    const diagnostics = diagnoseForecastGroup({
        name: group.name,
        members: members.map((member, index) => ({
            ...member,
            category_slug: group.members[index]!.fg.category?.slug ?? null,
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
    const slugById = new Map(
        group.members.map((member) => [member.fg_id, member.fg.slug]),
    );
    return group.members.map((member) => ({
        fg_slug: member.fg.slug,
        fg_code: member.fg.code,
        fg_name: member.fg.name,
        role: member.forecast_role,
        mirror_source_fg_slug: member.mirror_source_fg_id
            ? (slugById.get(member.mirror_source_fg_id) ?? null)
            : null,
        reference_distribution_percentage: asNumber(
            member.reference_distribution_percentage,
        ),
        distribution_percentage: Number(member.distribution_percentage),
        safety_percentage: Number(member.safety_percentage),
    }));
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

    const submittedBySlug = new Map(
        data.members.map((member) => [member.fg_slug, member]),
    );
    return inputMembers(existing).some((member) => {
        const submitted = submittedBySlug.get(member.fg_slug);
        return (
            !submitted ||
            submitted.role !== member.role ||
            submitted.mirror_source_fg_slug !== member.mirror_source_fg_slug ||
            submitted.safety_percentage !== member.safety_percentage
        );
    });
}

const groupInclude = {
    members: { include: { fg: { include: { category: true } } } },
} as const;
async function getGroupRow(
    client: typeof prisma | Tx,
    id: string,
): Promise<GroupRow> {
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
    const [aggregateRows, mirrorEdges] = groupIds.length
        ? await Promise.all([
              prisma.$queryRaw<GroupSummaryAggregateRow[]>`
            WITH member_flags AS (
                SELECT
                    p.forecast_group_id,
                    p.fg_id,
                    p.forecast_role,
                    p.mirror_source_fg_id,
                    p.reference_distribution_percentage,
                    p.distribution_percentage,
                    fg.status,
                    fg.deleted_at,
                    LOWER(category.slug) AS category_slug,
                    source.forecast_group_id AS source_group_id
                FROM finish_good_forecast_params p
                JOIN finish_goods fg ON fg.id = p.fg_id
                LEFT JOIN finish_good_categories category ON category.id = fg.category_id
                LEFT JOIN finish_good_forecast_params source
                    ON source.fg_id = p.mirror_source_fg_id
                WHERE p.forecast_group_id IN (${Prisma.join(groupIds)})
            ), grouped AS (
                SELECT
                    forecast_group_id,
                    COUNT(*)::int AS member_count,
                    COALESCE(SUM(distribution_percentage), 0) AS edar_total,
                    COALESCE(SUM(distribution_percentage) FILTER (
                        WHERE forecast_role = 'MAIN_BOTTLE'
                          AND deleted_at IS NULL AND status IN ('ACTIVE', 'FAVOURITE')
                    ), 0) AS edar_main_bottle,
                    COUNT(*) FILTER (
                        WHERE forecast_role = 'MAIN_BOTTLE'
                          AND deleted_at IS NULL AND status IN ('ACTIVE', 'FAVOURITE')
                    )::int AS eligible_main_bottle_count,
                    COALESCE(SUM(distribution_percentage) FILTER (
                        WHERE forecast_role = 'VIAL'
                          AND deleted_at IS NULL AND status IN ('ACTIVE', 'FAVOURITE')
                    ), 0) AS edar_vial,
                    COUNT(*) FILTER (
                        WHERE forecast_role = 'VIAL'
                          AND deleted_at IS NULL AND status IN ('ACTIVE', 'FAVOURITE')
                    )::int AS eligible_vial_count,
                    COALESCE(SUM(COALESCE(reference_distribution_percentage, 0)), 0) AS acuan_total,
                    COUNT(*) FILTER (WHERE forecast_role IS NULL)::int AS missing_role_count,
                    COUNT(*) FILTER (
                        WHERE forecast_role = 'VIAL' AND mirror_source_fg_id IS NULL
                    )::int AS missing_mirror_count,
                    COUNT(*) FILTER (
                        WHERE mirror_source_fg_id IS NOT NULL
                          AND (mirror_source_fg_id = fg_id OR source_group_id IS DISTINCT FROM forecast_group_id)
                    )::int AS invalid_mirror_count,
                    COUNT(*) FILTER (
                        WHERE deleted_at IS NOT NULL OR status NOT IN ('ACTIVE', 'FAVOURITE')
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
                    + missing_mirror_count
                    + invalid_mirror_count
                    + ineligible_count
                    + CASE WHEN anchor_count = 0 THEN 1 ELSE 0 END
                    + CASE WHEN eligible_main_bottle_count > 0 AND ROUND(edar_main_bottle * 100) <> 10000 THEN 1 ELSE 0 END
                    + CASE WHEN eligible_vial_count > 0 AND ROUND(edar_vial * 100) <> 10000 THEN 1 ELSE 0 END
                    + CASE WHEN ROUND(acuan_total * 100) <> 10000 THEN 1 ELSE 0 END
                )::int AS warning_count
            FROM grouped
        `,
              prisma.$queryRaw<GroupMirrorEdgeRow[]>`
                SELECT forecast_group_id, fg_id, mirror_source_fg_id
                FROM finish_good_forecast_params
                WHERE forecast_group_id IN (${Prisma.join(groupIds)})
            `,
          ])
        : [[], []];
    const cyclicGroupIds = groupsWithMirrorCycle(mirrorEdges);
    const aggregateByGroupId = new Map(
        aggregateRows.map((row) => [
            row.forecast_group_id,
            {
                ...row,
                warning_count:
                    row.warning_count +
                    (cyclicGroupIds.has(row.forecast_group_id) ? 1 : 0),
            },
        ]),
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

function validateCandidateStructure(members: GroupMemberInput[]): void {
    const memberSlugs = new Set(members.map((member) => member.fg_slug));
    for (const member of members) {
        if (
            member.mirror_source_fg_slug &&
            (member.mirror_source_fg_slug === member.fg_slug ||
                !memberSlugs.has(member.mirror_source_fg_slug))
        ) {
            throw new BadRequestError("Mirror source tidak valid");
        }
    }
    const edges = new Map(
        members.map((member) => [member.fg_slug, member.mirror_source_fg_slug]),
    );
    const visiting = new Set<string>();
    const visited = new Set<string>();
    const visit = (slug: string): boolean => {
        if (visiting.has(slug)) return true;
        if (visited.has(slug)) return false;
        visiting.add(slug);
        const source = edges.get(slug);
        const cycle = source ? visit(source) : false;
        visiting.delete(slug);
        visited.add(slug);
        return cycle;
    };
    if (members.map((member) => member.fg_slug).some(visit))
        throw new BadRequestError("Mirror cycle terdeteksi");
}

async function validateMembers(
    tx: Tx,
    members: GroupMemberInput[],
    groupId: string | null,
    permissions: ForecastSettingsPermissions,
    preloadedBySlug?: Map<string, ParamRow>,
): Promise<ParamRow[]> {
    const slugs = members.map((member) => member.fg_slug);
    if (new Set(slugs).size !== slugs.length)
        throw new BadRequestError("FG duplikat dalam group");
    let bySlug: Map<string, ParamRow>;
    if (preloadedBySlug) {
        bySlug = preloadedBySlug;
        if (slugs.some((slug) => !bySlug.has(slug)))
            throw new NotFoundError("Finish Good tidak ditemukan");
    } else {
        const rows = await tx.finishGoodForecastParam.findMany({
            where: { fg: { slug: { in: slugs } } },
            include: { fg: true },
        });
        if (rows.length !== slugs.length)
            throw new NotFoundError("Finish Good tidak ditemukan");
        bySlug = new Map(rows.map((row) => [row.fg.slug, row]));
    }
    const rows = slugs.map((slug) => bySlug.get(slug)!);
    for (const member of members) {
        const row = bySlug.get(member.fg_slug)!;
        const isExistingMember = groupId !== null && row.forecast_group_id === groupId;
        if (
            !isExistingMember &&
            (row.fg.deleted_at !== null || !eligible.in.includes(row.fg.status))
        )
            throw new BadRequestError("Finish Good tidak eligible");
        if (row.forecast_group_id !== null && row.forecast_group_id !== groupId)
            throw new ConflictError("Finish Good sudah berada di group lain");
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
    validateCandidateStructure(members);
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
    preloadedBySlug?: Map<string, ParamRow>,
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
        preloadedBySlug,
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
    await tx.finishGoodForecastParam.updateMany({
        where: {
            forecast_group_id: id,
            fg_id: { notIn: rows.map((row) => row.fg_id) },
        },
        data: {
            forecast_group_id: null,
            forecast_role: null,
            mirror_source_fg_id: null,
        },
    });
    const attached = await tx.finishGoodForecastParam.updateMany({
        where: {
            fg_id: { in: rows.map((row) => row.fg_id) },
            OR: [{ forecast_group_id: null }, { forecast_group_id: id }],
        },
        data: { forecast_group_id: id },
    });
    if (attached.count !== rows.length)
        throw new ConflictError("Finish Good sudah berada di group lain");
    // One bulk write per group instead of one round-trip per member: the
    // per-row expected-value predicates preserve the optimistic-concurrency
    // guard (a concurrent FG edit drops that row from RETURNING).
    const memberWrites = data.members.map((member) => {
        const row = rows.find((item) => item.fg.slug === member.fg_slug)!;
        const source = data.members.find(
            (item) => item.fg_slug === member.mirror_source_fg_slug,
        );
        return {
            fgId: row.fg_id,
            role: member.role,
            mirrorSourceFgId: source
                ? rows.find((item) => item.fg.slug === source.fg_slug)!.fg_id
                : null,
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
        const updatedParams = await tx.$queryRaw<Array<{ fg_id: string }>>`
            UPDATE "finish_good_forecast_params" AS "p"
            SET
                "forecast_role" = "v"."role"::"ForecastRole",
                "mirror_source_fg_id" = "v"."mirror_source_fg_id",
                "reference_distribution_percentage" = "v"."reference_distribution_percentage",
                "distribution_percentage" = "v"."distribution_percentage",
                "safety_percentage" = "v"."safety_percentage",
                "updated_at" = NOW()
            FROM (
                SELECT *
                FROM unnest(
                    ${memberWrites.map((write) => write.fgId)}::text[],
                    ${memberWrites.map((write) => write.role)}::text[],
                    ${memberWrites.map((write) => write.mirrorSourceFgId)}::text[],
                    ${memberWrites.map((write) => write.referenceDistributionPercentage)}::numeric[],
                    ${memberWrites.map((write) => write.distributionPercentage)}::numeric[],
                    ${memberWrites.map((write) => write.safetyPercentage)}::numeric[],
                    ${memberWrites.map((write) => write.expectedDistributionPercentage)}::numeric[],
                    ${memberWrites.map((write) => write.expectedReferenceDistributionPercentage)}::numeric[],
                    ${memberWrites.map((write) => write.expectedSafetyPercentage)}::numeric[]
                )
            ) AS "v"(
                "fg_id",
                "role",
                "mirror_source_fg_id",
                "reference_distribution_percentage",
                "distribution_percentage",
                "safety_percentage",
                "expected_distribution_percentage",
                "expected_reference_distribution_percentage",
                "expected_safety_percentage"
            )
            WHERE "p"."fg_id" = "v"."fg_id"
              AND "p"."forecast_group_id" = ${id}
              AND "p"."distribution_percentage" = "v"."expected_distribution_percentage"
              AND "p"."reference_distribution_percentage" IS NOT DISTINCT FROM "v"."expected_reference_distribution_percentage"
              AND "p"."safety_percentage" = "v"."expected_safety_percentage"
            RETURNING "p"."fg_id"
        `;
        if (updatedParams.length !== memberWrites.length)
            throw new ConflictError("Finish Good berubah selama penyimpanan");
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
            fg_slug: item.fg_slug,
            fg_code: item.fg_code,
            fg_name: item.fg_name,
            role: item.role,
            mirror_source_fg_slug: item.mirror_source_fg_slug,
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
            const before = groupSnapshot({
                name: group.name,
                version: group.version,
                members: inputMembers(group),
            });
            await tx.finishGoodForecastParam.updateMany({
                where: { forecast_group_id: id },
                data: {
                    forecast_group_id: null,
                    forecast_role: null,
                    mirror_source_fg_id: null,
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

export async function listFgOptions(
    query: QueryForecastFgOptionDTO,
): Promise<
    PaginatedResponse<ResponseForecastFgOptionDTO, QueryForecastFgOptionDTO>
> {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 25));
    const where: Prisma.FinishGoodWhereInput = {
        deleted_at: null,
        status: eligible,
        ...(query.search
            ? {
                  OR: [
                      { code: { contains: query.search, mode: "insensitive" } },
                      { name: { contains: query.search, mode: "insensitive" } },
                  ],
              }
            : {}),
    };
    const [items, total] = await Promise.all([
        prisma.finishGood.findMany({
            where,
            skip,
            take,
            orderBy: [{ code: "asc" }, { slug: "asc" }],
            include: { forecast_param: true },
        }),
        prisma.finishGood.count({ where }),
    ]);
    return {
        items: items.map((item) => ({
            fg_slug: item.slug,
            fg_code: item.code,
            fg_name: item.name,
            status: item.status,
            reference_distribution_percentage:
                item.forecast_param?.reference_distribution_percentage == null
                    ? null
                    : Number(
                          item.forecast_param.reference_distribution_percentage,
                      ),
            distribution_percentage: Number(
                item.forecast_param?.distribution_percentage ?? 0,
            ),
            safety_percentage: Number(
                item.forecast_param?.safety_percentage ?? 0,
            ),
        })),
        total,
        page,
        take,
        query,
    };
}
export async function previewBootstrap(
    data: RequestForecastBootstrapDTO,
): Promise<ResponseForecastBootstrapDTO> {
    const rows = await prisma.finishGoodForecastParam.findMany({
        where: {
            forecast_group_id: null,
            fg: {
                deleted_at: null,
                status: eligible,
                ...(data.search
                    ? {
                          OR: [
                              {
                                  code: {
                                      contains: data.search,
                                      mode: "insensitive",
                                  },
                              },
                              {
                                  name: {
                                      contains: data.search,
                                      mode: "insensitive",
                                  },
                              },
                          ],
                      }
                    : {}),
            },
        },
        include: { fg: { include: { category: true, size: true } } },
        orderBy: { fg: { code: "asc" } },
    });
    return suggestForecastGroups(
        rows.map((row) => ({
            fg_slug: row.fg.slug,
            fg_code: row.fg.code,
            fg_name: row.fg.name,
            category_slug: row.fg.category?.slug ?? null,
            category_name: row.fg.category?.name ?? "",
            size: row.fg.size?.size ?? 0,
            distribution_percentage: Number(row.distribution_percentage),
            reference_distribution_percentage: asNumber(
                row.reference_distribution_percentage,
            ),
            safety_percentage: Number(row.safety_percentage),
        })),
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
        const slugs = data.groups.flatMap((group) =>
            group.members.map((member) => member.fg_slug),
        );
        if (new Set(slugs).size !== slugs.length)
            throw new BadRequestError("FG duplikat dalam bootstrap");
        const candidates = data.groups.map((candidate) => ({
            name: candidate.name,
            nameKey: normalizeForecastGroupName(candidate.name),
            members: normalizeMembers(candidate.members),
        }));
        if (new Set(candidates.map((candidate) => candidate.nameKey)).size !== candidates.length)
            throw new BadRequestError("Nama group sudah digunakan");
        const rows = await tx.finishGoodForecastParam.findMany({
            where: { fg: { slug: { in: slugs } } },
            include: { fg: true },
        });
        if (
            rows.length !== slugs.length ||
            rows.some(
                (row) =>
                    row.forecast_group_id !== null ||
                    row.fg.deleted_at !== null ||
                    !eligible.in.includes(row.fg.status),
            )
        )
            throw new ConflictError("Bootstrap sudah tidak berlaku");
        const bySlug = new Map(rows.map((row) => [row.fg.slug, row]));
        await Promise.all(
            candidates.map((candidate) =>
                validateMembers(
                    tx,
                    candidate.members,
                    null,
                    permissions,
                    bySlug,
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
            if (!groupId) throw new ConflictError("Bootstrap sudah tidak berlaku");
            const rowBySlug = new Map(
                candidate.members.map((member) => [member.fg_slug, bySlug.get(member.fg_slug)!]),
            );
            return candidate.members.map((member) => {
                const row = rowBySlug.get(member.fg_slug)!;
                const source = member.mirror_source_fg_slug
                    ? rowBySlug.get(member.mirror_source_fg_slug)
                    : null;
                return {
                    groupId,
                    fgId: row.fg_id,
                    role: member.role,
                    mirrorSourceFgId: source?.fg_id ?? null,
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
            const updatedParams = await tx.$queryRaw<Array<{ fg_id: string }>>`
                UPDATE "finish_good_forecast_params" AS "p"
                SET
                    "forecast_group_id" = "v"."group_id",
                    "forecast_role" = "v"."role"::"ForecastRole",
                    "mirror_source_fg_id" = "v"."mirror_source_fg_id",
                    "reference_distribution_percentage" = "v"."reference_distribution_percentage",
                    "distribution_percentage" = "v"."distribution_percentage",
                    "safety_percentage" = "v"."safety_percentage",
                    "updated_at" = NOW()
                FROM (
                    SELECT *
                    FROM unnest(
                        ${memberWrites.map((write) => write.fgId)}::text[],
                        ${memberWrites.map((write) => write.groupId)}::text[],
                        ${memberWrites.map((write) => write.role)}::text[],
                        ${memberWrites.map((write) => write.mirrorSourceFgId)}::text[],
                        ${memberWrites.map((write) => write.referenceDistributionPercentage)}::numeric[],
                        ${memberWrites.map((write) => write.distributionPercentage)}::numeric[],
                        ${memberWrites.map((write) => write.safetyPercentage)}::numeric[],
                        ${memberWrites.map((write) => write.expectedDistributionPercentage)}::numeric[],
                        ${memberWrites.map((write) => write.expectedReferenceDistributionPercentage)}::numeric[],
                        ${memberWrites.map((write) => write.expectedSafetyPercentage)}::numeric[]
                    )
                ) AS "v"(
                    "fg_id",
                    "group_id",
                    "role",
                    "mirror_source_fg_id",
                    "reference_distribution_percentage",
                    "distribution_percentage",
                    "safety_percentage",
                    "expected_distribution_percentage",
                    "expected_reference_distribution_percentage",
                    "expected_safety_percentage"
                )
                WHERE "p"."fg_id" = "v"."fg_id"
                  AND "p"."forecast_group_id" IS NULL
                  AND "p"."distribution_percentage" = "v"."expected_distribution_percentage"
                  AND "p"."reference_distribution_percentage" IS NOT DISTINCT FROM "v"."expected_reference_distribution_percentage"
                  AND "p"."safety_percentage" = "v"."expected_safety_percentage"
                RETURNING "p"."fg_id"
            `;
            if (updatedParams.length !== memberWrites.length)
                throw new ConflictError("Bootstrap sudah tidak berlaku");
        }
        const groupRows = await tx.forecastGroup.findMany({
            where: { id: { in: createdGroups.map((group) => group.id) } },
            include: groupInclude,
        });
        const groupById = new Map(groupRows.map((group) => [group.id, group]));
        const groups = candidates.map((candidate) => {
            const groupId = groupIdByNameKey.get(candidate.nameKey);
            const group = groupId ? groupById.get(groupId) : null;
            if (!group) throw new ConflictError("Bootstrap sudah tidak berlaku");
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
                                    (left.fg_code ?? "").localeCompare(
                                        right.fg_code ?? "",
                                    ) ||
                                    left.fg_slug.localeCompare(right.fg_slug),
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
                        ${deletes.map((entry) => year)}::smallint[],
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
                    "updated_at" = NOW()
                FROM (
                    SELECT *
                    FROM unnest(
                        ${updates.map((entry) => year)}::smallint[],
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
                SELECT "year", "month", "value", "updated_by", NOW(), NOW()
                FROM unnest(
                    ${inserts.map((entry) => year)}::smallint[],
                    ${inserts.map((entry) => entry.month)}::smallint[],
                    ${inserts.map((entry) => entry.value)}::numeric[],
                    ${inserts.map(() => actorEmail)}::text[]
                ) AS "v"("year", "month", "value", "updated_by")
                ON CONFLICT ("year", "month") DO UPDATE SET
                    "value" = EXCLUDED."value",
                    "updated_by" = EXCLUDED."updated_by",
                    "updated_at" = NOW()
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
            orderBy: [{ created_at: "desc" }, { id: "desc" }],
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

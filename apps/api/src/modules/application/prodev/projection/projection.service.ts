import { Prisma, type ForecastRole } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../../lib/errors.js";
import { isPrismaUniqueError, isPrismaUniqueErrorOn } from "../../../../lib/prisma-errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { normalizeForecastGroupName } from "../../../../lib/planning/settings.bootstrap.engine.js";
import { REFERENCE_FG_WHERE, loadSalesHistoryMonths } from "../internal/prodev.fg.shared.js";
import { periodKey, periodsBefore } from "../internal/prodev.period.utils.js";
import { ROLE_CANDIDATE_SELECT, suggestRoles } from "../internal/prodev.role.utils.js";
import type {
    QueryProdevProjectionDTO,
    RequestProdevProjectionDTO,
    RequestProdevProjectionMemberDTO,
    RequestUpdateProdevProjectionDTO,
    ResponseListProdevProjectionDTO,
    ResponseProdevBomDTO,
    ResponseProdevProjectionDTO,
    ResponseProdevProjectionDeleteDTO,
    ResponseProdevProjectionMemberDTO,
    ResponseProdevSalesDTO,
} from "./projection.schema.js";

type Db = Prisma.TransactionClient;

const TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 };

const projectionNotFound = () => new NotFoundError("Proyeksi tidak ditemukan");
const staleProjection = () => new ConflictError("Proyeksi sudah berubah. Muat ulang lalu coba lagi.");
const finishedProjection = () => new ConflictError("Proyeksi sudah selesai dan tidak bisa diubah");

// ── Read model ───────────────────────────────────────────────────────────────

const PROJECTION_INCLUDE = {
    forecast_group: { select: { name: true } },
    reference_group: { select: { name: true } },
    _count: { select: { members: true } },
} satisfies Prisma.ProdevProjectionInclude;

type ProjectionRow = Prisma.ProdevProjectionGetPayload<{ include: typeof PROJECTION_INCLUDE }>;
type ProjectionCounts = { work_order_count: number; draft_work_order_count: number; has_forecast: boolean };

/** Work Order and forecast counts for a set of Projections. Two queries, whatever the set size. */
const loadCounts = async (db: Db, ids: string[]): Promise<Map<string, ProjectionCounts>> => {
    const orders = await db.rMWorkOrder.groupBy({
        by: ["prodev_projection_id", "status"],
        where: { prodev_projection_id: { in: ids } },
        _count: { _all: true },
    });
    const forecasts = await db.prodevForecast.groupBy({
        by: ["projection_id"],
        where: { projection_id: { in: ids } },
        _count: { _all: true },
    });
    const withForecast = new Set(forecasts.map((row) => row.projection_id));
    const counts = new Map<string, ProjectionCounts>(
        ids.map((id) => [id, { work_order_count: 0, draft_work_order_count: 0, has_forecast: withForecast.has(id) }]),
    );
    for (const row of orders) {
        const entry = row.prodev_projection_id ? counts.get(row.prodev_projection_id) : undefined;
        if (!entry) continue;
        entry.work_order_count += row._count._all;
        if (row.status === "DRAFT") entry.draft_work_order_count += row._count._all;
    }
    return counts;
};

const toResponse = (
    row: ProjectionRow,
    counts: ProjectionCounts | undefined,
    members?: ResponseProdevProjectionMemberDTO[],
): ResponseProdevProjectionDTO => ({
    id: row.id,
    group_id: row.forecast_group_id,
    group_name: row.forecast_group.name,
    reference_group_id: row.reference_group_id,
    reference_group_name: row.reference_group.name,
    launch_month: row.launch_month,
    launch_year: row.launch_year,
    horizon: row.horizon,
    status: row.status,
    version: row.version,
    member_count: row._count.members,
    work_order_count: counts?.work_order_count ?? 0,
    draft_work_order_count: counts?.draft_work_order_count ?? 0,
    has_forecast: counts?.has_forecast ?? false,
    finished_at: row.finished_at,
    finished_by: row.finished_by,
    created_by: row.created_by,
    updated_by: row.updated_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
    ...(members ? { members } : {}),
});

const readDetail = async (db: Db, id: string): Promise<ResponseProdevProjectionDTO> => {
    const row = await db.prodevProjection.findUnique({ where: { id }, include: PROJECTION_INCLUDE });
    if (!row) throw projectionNotFound();
    const counts = await loadCounts(db, [id]);
    const members = await db.prodevProjectionMember.findMany({
        where: { projection_id: id },
        orderBy: [{ fg: { code: "asc" } }, { fg_id: "asc" }],
        select: {
            fg: { select: { slug: true, code: true, name: true, forecast_param: { select: { forecast_role: true } } } },
            reference_fg: { select: { slug: true, code: true, name: true } },
        },
    });
    return toResponse(row, counts.get(id), members.map((member) => ({
        fg_slug: member.fg.slug,
        fg_code: member.fg.code,
        fg_name: member.fg.name,
        role: member.fg.forecast_param?.forecast_role ?? null,
        reference_fg_slug: member.reference_fg.slug,
        reference_fg_code: member.reference_fg.code,
        reference_fg_name: member.reference_fg.name,
    })));
};

/** Lists Projections with their counts. A fixed number of queries per page (6 measured), none per row. */
export const list = async (query: QueryProdevProjectionDTO): Promise<ResponseListProdevProjectionDTO> => {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 20));
    const where: Prisma.ProdevProjectionWhereInput = {
        ...(query.status ? { status: query.status } : {}),
        ...(query.search ? { forecast_group: { name: { contains: query.search, mode: "insensitive" } } } : {}),
    };
    const order = query.sortOrder ?? "desc";
    const orderBy: Prisma.ProdevProjectionOrderByWithRelationInput[] = query.sortBy === "launch"
        ? [{ launch_year: order }, { launch_month: order }, { id: order }]
        : [{ created_at: order }, { id: order }];
    const [rows, total] = await Promise.all([
        prisma.prodevProjection.findMany({ where, skip, take, orderBy, include: PROJECTION_INCLUDE }),
        prisma.prodevProjection.count({ where }),
    ]);
    const counts = await loadCounts(prisma, rows.map((row) => row.id));
    return { items: rows.map((row) => toResponse(row, counts.get(row.id))), total, page, take, query };
};

/** Returns one Projection with its members. Throws NotFoundError for an unknown id. */
export const detail = (id: string): Promise<ResponseProdevProjectionDTO> => readDetail(prisma, id);

/** Returns the copied sales of every member. Throws NotFoundError for an unknown id. */
export const salesCopies = async (id: string): Promise<ResponseProdevSalesDTO> => {
    const row = await prisma.prodevProjection.findUnique({
        where: { id },
        select: {
            members: {
                orderBy: [{ fg: { code: "asc" } }, { fg_id: "asc" }],
                select: {
                    fg: { select: { slug: true, code: true, name: true } },
                    sales_copies: { orderBy: [{ year: "asc" }, { month: "asc" }], select: { year: true, month: true, qty: true } },
                },
            },
        },
    });
    if (!row) throw projectionNotFound();
    return {
        members: row.members.map((member) => ({
            fg_slug: member.fg.slug, fg_code: member.fg.code, fg_name: member.fg.name, months: member.sales_copies,
        })),
    };
};

/** Returns the BOM of every member. Throws NotFoundError for an unknown id. */
export const memberBoms = async (id: string): Promise<ResponseProdevBomDTO> => {
    const row = await prisma.prodevProjection.findUnique({
        where: { id },
        select: {
            members: {
                orderBy: [{ fg: { code: "asc" } }, { fg_id: "asc" }],
                select: {
                    fg: {
                        select: {
                            slug: true, code: true, name: true,
                            recipe: {
                                select: {
                                    items: {
                                        orderBy: { id: "asc" },
                                        select: {
                                            quantity: true, use_size_calc: true,
                                            rm: { select: { slug: true, name: true, barcode: true, unit: { select: { name: true } } } },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
    });
    if (!row) throw projectionNotFound();
    return {
        members: row.members.map(({ fg }) => ({
            fg_slug: fg.slug,
            fg_code: fg.code,
            fg_name: fg.name,
            items: (fg.recipe?.items ?? []).map((item) => ({
                rm_slug: item.rm.slug,
                rm_name: item.rm.name,
                rm_barcode: item.rm.barcode,
                rm_unit: item.rm.unit?.name ?? null,
                quantity: Number(item.quantity),
                use_size_calc: item.use_size_calc,
            })),
        })),
    };
};

// ── Locks (N2: Projection → ForecastGroup → FG → RM → Work Order) ────────────

type LockedProjection = {
    id: string;
    forecast_group_id: string;
    status: "OPEN" | "FINISHED";
    version: number;
    launch_month: number;
    launch_year: number;
    horizon: number;
};

const lockProjection = async (tx: Db, id: string): Promise<LockedProjection> => {
    const [row] = await tx.$queryRaw<LockedProjection[]>`
        SELECT id, forecast_group_id, status, version, launch_month, launch_year, horizon
        FROM "prodev_projections" WHERE id = ${id} FOR UPDATE`;
    if (!row) throw projectionNotFound();
    return row;
};

const lockGroup = async (tx: Db, groupId: string): Promise<void> => {
    await tx.$queryRaw`SELECT id FROM "forecast_groups" WHERE id = ${groupId} FOR UPDATE`;
};

/** Locks FG rows in id order (BR19). Matches by slug or by id. */
const lockFgs = async (tx: Db, slugs: string[], ids: string[]): Promise<void> => {
    const conditions: Prisma.Sql[] = [];
    if (slugs.length > 0) conditions.push(Prisma.sql`slug IN (${Prisma.join(slugs)})`);
    if (ids.length > 0) conditions.push(Prisma.sql`id IN (${Prisma.join(ids)})`);
    if (conditions.length === 0) return;
    await tx.$queryRaw(Prisma.sql`SELECT id FROM "finish_goods" WHERE ${Prisma.join(conditions, " OR ")} ORDER BY id FOR UPDATE`);
};

// ── Member preparation (BR1, BR2, BR15, BR19) ────────────────────────────────

type BomItem = RequestProdevProjectionMemberDTO["bom"][number];
type PreparedMember = { fgId: string; referenceFgId: string; role: ForecastRole; items: BomItem[] };

const assertDistinctMembers = (members: RequestProdevProjectionDTO["members"]): void => {
    if (new Set(members.map((member) => member.fg_slug)).size !== members.length) {
        throw new BadRequestError("FG yang sama tidak boleh muncul di dua baris");
    }
};

const assertReferenceGroup = async (tx: Db, groupId: string): Promise<void> => {
    const eligible = await tx.finishGoodForecastParam.findFirst({
        where: { forecast_group_id: groupId, fg: REFERENCE_FG_WHERE },
        select: { fg_id: true },
    });
    if (!eligible) throw new BadRequestError("Grup referensi tidak valid atau tidak punya FG ACTIVE/FAVOURITE");
};

type CurrentMember = { fg_id: string; reference_fg_id: string };

/**
 * Locks and checks the members of a save, then resolves their roles, reference FG, and BOM materials.
 * `own` is set on an edit: that Projection and its group may already hold the FG.
 */
const prepareMembers = async (
    tx: Db,
    data: RequestProdevProjectionDTO,
    own: { projectionId: string; groupId: string; current: CurrentMember[] } | null,
): Promise<{ members: PreparedMember[]; rmIdBySlug: Map<string, string> }> => {
    await assertReferenceGroup(tx, data.reference_group_id);
    const slugs = data.members.map((member) => member.fg_slug);
    await lockFgs(tx, slugs, own?.current.map((member) => member.fg_id) ?? []);

    // Read after the lock: a writer that changed the status committed first (AB12).
    const fgs = await tx.finishGood.findMany({
        where: { slug: { in: slugs } },
        select: { id: true, status: true, is_others: true, deleted_at: true, ...ROLE_CANDIDATE_SELECT },
    });
    const fgBySlug = new Map(fgs.map((fg) => [fg.slug, fg]));
    for (const slug of slugs) {
        const fg = fgBySlug.get(slug);
        if (!fg || fg.deleted_at !== null) throw new BadRequestError(`FG ${slug} tidak ditemukan`);
        if (fg.is_others) throw new BadRequestError(`FG ${fg.code} adalah FG Others`);
        if (fg.status !== "NEW_LAUNCHING") throw new BadRequestError(`FG ${fg.code} harus berstatus NEW_LAUNCHING`);
    }
    const fgIds = fgs.map((fg) => fg.id);

    const taken = await tx.prodevProjectionMember.findFirst({
        where: { fg_id: { in: fgIds }, ...(own ? { projection_id: { not: own.projectionId } } : {}) },
        select: { fg: { select: { code: true } } },
    });
    if (taken) throw new ConflictError(`FG ${taken.fg.code} sudah dipakai Proyeksi lain`);
    const grouped = await tx.finishGoodForecastParam.findFirst({
        where: { fg_id: { in: fgIds }, forecast_group_id: own ? { notIn: [own.groupId] } : { not: null } },
        select: { fg: { select: { code: true } } },
    });
    if (grouped) throw new BadRequestError(`FG ${grouped.fg.code} sudah punya grup forecast`);

    const referenceSlugs = [...new Set(data.members.map((member) => member.reference_fg_slug))];
    const references = await tx.finishGood.findMany({
        where: { ...REFERENCE_FG_WHERE, slug: { in: referenceSlugs } },
        select: { id: true, slug: true },
    });
    const referenceIdBySlug = new Map(references.map((fg) => [fg.slug, fg.id]));
    for (const slug of referenceSlugs) {
        if (!referenceIdBySlug.has(slug)) throw new BadRequestError(`FG referensi ${slug} tidak valid`);
    }

    const rmSlugs = [...new Set(data.members.flatMap((member) => member.bom.map((item) => item.rm_slug)))];
    const rms = await tx.$queryRaw<Array<{ id: string; slug: string }>>(Prisma.sql`
        SELECT id, slug FROM "raw_materials"
        WHERE slug IN (${Prisma.join(rmSlugs)}) AND is_others = false AND deleted_at IS NULL
        ORDER BY id FOR SHARE`);
    if (rms.length !== rmSlugs.length) throw new BadRequestError("Satu atau lebih bahan baku tidak ditemukan atau tidak valid");

    const roles = suggestRoles(fgs);
    return {
        members: data.members.map((member) => {
            const fg = fgBySlug.get(member.fg_slug)!;
            return {
                fgId: fg.id,
                referenceFgId: referenceIdBySlug.get(member.reference_fg_slug)!,
                role: roles.get(fg.slug) ?? "SINGLE",
                items: member.bom,
            };
        }),
        rmIdBySlug: new Map(rms.map((rm) => [rm.slug, rm.id])),
    };
};

// ── Member writes ────────────────────────────────────────────────────────────

/** Puts the members in the group with their role. A missing param row is created with the defaults. */
const writeParams = async (tx: Db, members: PreparedMember[], groupId: string): Promise<void> => {
    const existing = await tx.finishGoodForecastParam.findMany({
        where: { fg_id: { in: members.map((member) => member.fgId) } },
        select: { fg_id: true },
    });
    const have = new Set(existing.map((param) => param.fg_id));
    const missing = members.filter((member) => !have.has(member.fgId));
    if (missing.length > 0) {
        await tx.finishGoodForecastParam.createMany({
            data: missing.map((member) => ({ fg_id: member.fgId, forecast_group_id: groupId, forecast_role: member.role })),
        });
    }
    const idsByRole = new Map<ForecastRole, string[]>();
    for (const member of members.filter((candidate) => have.has(candidate.fgId))) {
        idsByRole.set(member.role, [...(idsByRole.get(member.role) ?? []), member.fgId]);
    }
    await Promise.all([...idsByRole].map(([role, ids]) =>
        tx.finishGoodForecastParam.updateMany({ where: { fg_id: { in: ids } }, data: { forecast_group_id: groupId, forecast_role: role } })));
};

/** Replaces the BOM of each member, as the Recipe write does (BR15). The FG and RM rows are locked already. */
const replaceBoms = async (
    tx: Db,
    members: PreparedMember[],
    rmIdBySlug: Map<string, string>,
    actorEmail: string,
): Promise<void> => {
    const fgIds = members.map((member) => member.fgId);
    await tx.fGRecipe.createMany({ data: fgIds.map((fg_id) => ({ fg_id, updated_by: actorEmail })), skipDuplicates: true });
    await tx.fGRecipe.updateMany({ where: { fg_id: { in: fgIds } }, data: { updated_by: actorEmail } });
    await tx.fGRecipeItem.deleteMany({ where: { fg_id: { in: fgIds } } });
    await tx.fGRecipeItem.createMany({
        data: members.flatMap((member) => member.items.map((item) => ({
            fg_id: member.fgId,
            rm_id: rmIdBySlug.get(item.rm_slug)!,
            quantity: item.quantity,
            use_size_calc: item.use_size_calc ?? false,
        }))),
    });
};

/** Copies the reference sales of the months before the launch month, zero months included (BR3). */
const copySales = async (
    tx: Db,
    projectionId: string,
    members: Array<Pick<PreparedMember, "fgId" | "referenceFgId">>,
    launch: { year: number; month: number },
): Promise<void> => {
    if (members.length === 0) return;
    const periods = periodsBefore(launch, await loadSalesHistoryMonths(tx));
    const referenceIds = [...new Set(members.map((member) => member.referenceFgId))];
    const sums = await tx.fGIssuance.groupBy({
        by: ["fg_id", "year", "month"],
        _sum: { qty: true },
        where: { fg_id: { in: referenceIds }, OR: periods.map((period) => ({ year: period.year, month: period.month })) },
    });
    const qtyByKey = new Map(sums.map((row) => [`${row.fg_id}|${periodKey(row)}`, Number(row._sum.qty ?? 0)]));
    await tx.prodevSalesCopy.deleteMany({ where: { fg_id: { in: members.map((member) => member.fgId) } } });
    await tx.prodevSalesCopy.createMany({
        data: members.flatMap((member) => periods.map((period) => ({
            projection_id: projectionId,
            fg_id: member.fgId,
            year: period.year,
            month: period.month,
            qty: qtyByKey.get(`${member.referenceFgId}|${periodKey(period)}`) ?? 0,
        }))),
    });
};

const mapConflict = (error: unknown): never => {
    if (isPrismaUniqueErrorOn(error, "name_key")) throw new ConflictError("Nama grup sudah dipakai");
    if (isPrismaUniqueError(error)) throw new ConflictError("FG sudah dipakai Proyeksi lain");
    throw error;
};

// ── Writes ───────────────────────────────────────────────────────────────────

/** Creates a Projection with its group, members, member BOMs, and copied sales in one transaction. Throws BadRequestError or ConflictError. */
export const create = async (data: RequestProdevProjectionDTO, actorEmail: string): Promise<ResponseProdevProjectionDTO> => {
    assertDistinctMembers(data.members);
    try {
        return await prisma.$transaction(async (tx) => {
            const { members, rmIdBySlug } = await prepareMembers(tx, data, null);
            const group = await tx.forecastGroup.create({
                data: {
                    name: data.group_name,
                    name_key: normalizeForecastGroupName(data.group_name),
                    created_by: actorEmail,
                    updated_by: actorEmail,
                },
            });
            const projection = await tx.prodevProjection.create({
                data: {
                    forecast_group_id: group.id,
                    reference_group_id: data.reference_group_id,
                    launch_month: data.launch_month,
                    launch_year: data.launch_year,
                    horizon: data.horizon,
                    created_by: actorEmail,
                },
            });
            await tx.prodevProjectionMember.createMany({
                data: members.map((member) => ({ projection_id: projection.id, fg_id: member.fgId, reference_fg_id: member.referenceFgId })),
            });
            await writeParams(tx, members, group.id);
            await replaceBoms(tx, members, rmIdBySlug, actorEmail);
            await copySales(tx, projection.id, members, { year: data.launch_year, month: data.launch_month });
            return readDetail(tx, projection.id);
        }, TX_OPTIONS);
    } catch (error) {
        return mapConflict(error);
    }
};

/**
 * Edits a Projection. A removed member loses its copy, forecast, and group link. A member with a new
 * reference FG copies again. A new launch month copies every member again and clears the forecast.
 * A new horizon clears the forecast too, because its rows no longer fit the horizon: a new run is needed.
 */
export const update = async (
    id: string,
    data: RequestUpdateProdevProjectionDTO,
    actorEmail: string,
): Promise<ResponseProdevProjectionDTO> => {
    assertDistinctMembers(data.members);
    try {
        return await prisma.$transaction(async (tx) => {
            const locked = await lockProjection(tx, id);
            if (locked.status !== "OPEN") throw finishedProjection();
            if (locked.version !== data.version) throw staleProjection();
            await lockGroup(tx, locked.forecast_group_id);
            const current = await tx.prodevProjectionMember.findMany({
                where: { projection_id: id },
                select: { fg_id: true, reference_fg_id: true },
            });
            const { members, rmIdBySlug } = await prepareMembers(tx, data, { projectionId: id, groupId: locked.forecast_group_id, current });

            const currentByFg = new Map(current.map((member) => [member.fg_id, member]));
            const requestedIds = new Set(members.map((member) => member.fgId));
            const removed = current.filter((member) => !requestedIds.has(member.fg_id));
            const referenceChanged = members.filter((member) => {
                const before = currentByFg.get(member.fgId);
                return before !== undefined && before.reference_fg_id !== member.referenceFgId;
            });
            const added = members.filter((member) => !currentByFg.has(member.fgId));
            const launchChanged = locked.launch_month !== data.launch_month || locked.launch_year !== data.launch_year;
            const horizonChanged = locked.horizon !== data.horizon;

            // Deleting a member row cascades to its copy and forecast rows.
            const dropped = [...removed.map((member) => member.fg_id), ...referenceChanged.map((member) => member.fgId)];
            if (dropped.length > 0) await tx.prodevProjectionMember.deleteMany({ where: { fg_id: { in: dropped } } });
            if (removed.length > 0) {
                await tx.finishGoodForecastParam.updateMany({
                    where: { fg_id: { in: removed.map((member) => member.fg_id) } },
                    data: { forecast_group_id: null, forecast_role: null },
                });
            }
            const recreated = [...added, ...referenceChanged];
            if (recreated.length > 0) {
                await tx.prodevProjectionMember.createMany({
                    data: recreated.map((member) => ({ projection_id: id, fg_id: member.fgId, reference_fg_id: member.referenceFgId })),
                });
            }
            if (launchChanged || horizonChanged) await tx.prodevForecast.deleteMany({ where: { projection_id: id } });

            await writeParams(tx, members, locked.forecast_group_id);
            await replaceBoms(tx, members, rmIdBySlug, actorEmail);
            await copySales(tx, id, launchChanged ? members : recreated, { year: data.launch_year, month: data.launch_month });

            try {
                await tx.forecastGroup.update({
                    where: { id: locked.forecast_group_id },
                    data: {
                        name: data.group_name,
                        name_key: normalizeForecastGroupName(data.group_name),
                        version: { increment: 1 },
                        updated_by: actorEmail,
                    },
                });
            } catch (error) {
                return mapConflict(error);
            }
            await tx.prodevProjection.update({
                where: { id },
                data: {
                    reference_group_id: data.reference_group_id,
                    launch_month: data.launch_month,
                    launch_year: data.launch_year,
                    horizon: data.horizon,
                    version: { increment: 1 },
                    updated_by: actorEmail,
                },
            });
            return readDetail(tx, id);
        }, TX_OPTIONS);
    } catch (error) {
        return mapConflict(error);
    }
};

/** Deletes an OPEN Projection without Work Orders, with its copies, forecast, corrections, and group (BR17). */
export const destroy = async (id: string): Promise<ResponseProdevProjectionDeleteDTO> => {
    await prisma.$transaction(async (tx) => {
        const locked = await lockProjection(tx, id);
        if (locked.status !== "OPEN") throw finishedProjection();
        await lockGroup(tx, locked.forecast_group_id);
        const members = await tx.prodevProjectionMember.findMany({ where: { projection_id: id }, select: { fg_id: true } });
        await lockFgs(tx, [], members.map((member) => member.fg_id));
        if (await tx.rMWorkOrder.count({ where: { prodev_projection_id: id } }) > 0) {
            throw new ConflictError("Proyeksi punya Work Order Prodev dan tidak bisa dihapus");
        }
        await tx.finishGoodForecastParam.updateMany({
            where: { forecast_group_id: locked.forecast_group_id },
            data: { forecast_group_id: null, forecast_role: null },
        });
        await tx.prodevProjection.delete({ where: { id } });
        await tx.forecastGroup.delete({ where: { id: locked.forecast_group_id } });
    }, TX_OPTIONS);
    return { message: "Proyeksi berhasil dihapus" };
};

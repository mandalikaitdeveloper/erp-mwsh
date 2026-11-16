import { Prisma, type ForecastRole, type GENDER } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, ConflictError, NotFoundError, ValidationError } from "../../../../lib/errors.js";
import { generateUniqueFGSlugs } from "../../../../lib/fg-slug.js";
import { lockItems } from "../../../../lib/item-lock.js";
import { logger } from "../../../../lib/logger.js";
import { isPrismaUniqueError, isPrismaUniqueErrorOn } from "../../../../lib/prisma-errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { normalizeForecastGroupName } from "../../../../lib/planning/settings.bootstrap.engine.js";
import { MAX_PRODEV_MEMBERS } from "@erp/shared/prodev/prodev.fields";
import { enqueueFGSheetSync } from "../../../../queues/fg-sheet.queue.js";
import {
    ADOPTED_PARAM_SELECT, REFERENCE_FG_WHERE, REFERENCE_ITEM_WHERE, hasAdoptableMembers, loadSalesHistoryMonths, toAdoptedFg,
} from "../internal/prodev.fg.shared.js";
import {
    lockGroup, lockOpenProjection, memberHasRmRole, projectionNotFound, staleProjection, type LockedProjection,
} from "../internal/prodev.lock.shared.js";
import { periodKey, periodsBefore } from "../internal/prodev.period.utils.js";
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
    group_adopted: row.group_adopted,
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
        orderBy: [{ fg: { item: { sku: "asc" } } }, { fg_id: "asc" }],
        select: {
            fg_created: true,
            fg: { select: { gender: true, forecast_param: { select: { forecast_role: true } }, item: { select: { slug: true, sku: true, name: true } } } },
            reference_fg: { select: { item: { select: { slug: true, sku: true, name: true } } } },
        },
    });
    const response = toResponse(row, counts.get(id), members.map((member) => ({
        fg_slug: member.fg.item.slug,
        fg_code: member.fg.item.sku,
        fg_name: member.fg.item.name,
        role: member.fg.forecast_param?.forecast_role ?? null,
        reference_fg_slug: member.reference_fg.item.slug,
        reference_fg_code: member.reference_fg.item.sku,
        reference_fg_name: member.reference_fg.item.name,
        fg_created: member.fg_created,
    })));
    // Defaults for the edit modal: new FG of an edit start from these (BR24, N10).
    return {
        ...response,
        default_abbreviation: defaultAbbreviation(members[0]?.fg.item.sku),
        gender: majorityGender(members.map((member) => member.fg.gender)),
    };
};

/** The text after the first `-` of a FG code; null when the code has no `-` or nothing after it (BR24). */
const defaultAbbreviation = (code: string | undefined): string | null => {
    const dash = code?.indexOf("-") ?? -1;
    return code && dash >= 0 && dash < code.length - 1 ? code.slice(dash + 1) : null;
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
                orderBy: [{ fg: { item: { sku: "asc" } } }, { fg_id: "asc" }],
                select: {
                    fg: { select: { item: { select: { slug: true, sku: true, name: true } } } },
                    sales_copies: { orderBy: [{ year: "asc" }, { month: "asc" }], select: { year: true, month: true, qty: true } },
                },
            },
        },
    });
    if (!row) throw projectionNotFound();
    return {
        members: row.members.map((member) => ({
            fg_slug: member.fg.item.slug, fg_code: member.fg.item.sku, fg_name: member.fg.item.name, months: member.sales_copies,
        })),
    };
};

/** Returns the BOM of every member. Throws NotFoundError for an unknown id. */
export const memberBoms = async (id: string): Promise<ResponseProdevBomDTO> => {
    const row = await prisma.prodevProjection.findUnique({
        where: { id },
        select: {
            members: {
                orderBy: [{ fg: { item: { sku: "asc" } } }, { fg_id: "asc" }],
                select: {
                    fg: {
                        select: {
                            item: { select: { slug: true, sku: true, name: true } },
                            recipe: {
                                select: {
                                    items: {
                                        orderBy: { id: "asc" },
                                        select: {
                                            quantity: true, use_size_calc: true,
                                            rm: { select: { item: { select: { slug: true, name: true, sku: true, unit: { select: { name: true } } } } } },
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
            fg_slug: fg.item.slug,
            fg_code: fg.item.sku,
            fg_name: fg.item.name,
            items: (fg.recipe?.items ?? []).map((item) => ({
                rm_slug: item.rm.item.slug,
                rm_name: item.rm.item.name,
                rm_barcode: item.rm.item.sku,
                rm_unit: item.rm.item.unit?.name ?? null,
                quantity: Number(item.quantity),
                use_size_calc: item.use_size_calc,
            })),
        })),
    };
};

// ── Member preparation (BR1, BR2, BR15, BR19, BR23, BR25) ────────────────────

type SaveBody = Pick<RequestProdevProjectionDTO, "group" | "reference_group_id" | "members">;
type RequestMember = RequestProdevProjectionMemberDTO;
type NewFgMember = Extract<RequestMember, { code: string }>;
type BomItem = RequestMember["bom"][number];

type AdoptedMember = Extract<RequestMember, { fg_slug: string }>;

const isNewFgMember = (member: RequestMember): member is NewFgMember => "code" in member;
const isAdoptedMember = (member: RequestMember): member is AdoptedMember => "fg_slug" in member;

type PreparedMember = { fgId: string; referenceFgId: string; items: BomItem[]; created: boolean };
type FgRef = { id: string; code: string };
type SaveResult = { detail: ResponseProdevProjectionDTO; createdFgs: FgRef[]; deletedFgs: FgRef[] };

/** What an edit changed besides the Projection: the FG that Prodev created and soft deleted. For the activity log (S02). */
export type ProjectionChange = { projection: ResponseProdevProjectionDTO; createdFgCodes: string[]; deletedFgCodes: string[] };

const assertDistinctMembers = (members: RequestMember[]): void => {
    const keys = members.map((member) => (isNewFgMember(member) ? `code:${member.code}` : `slug:${member.fg_slug}`));
    if (new Set(keys).size !== keys.length) {
        throw new BadRequestError("FG yang sama tidak boleh muncul di dua baris");
    }
};

const assertReferenceGroup = async (tx: Db, groupId: string): Promise<void> => {
    const eligible = await tx.finishGoodForecastParam.findFirst({
        where: { forecast_group_id: groupId, fg: REFERENCE_FG_WHERE },
        select: { fg_id: true },
    });
    if (!eligible) throw new BadRequestError("Grup referensi tidak valid atau tidak punya FG ACTIVE");
};

const REFERENCE_SELECT = {
    id: true, slug: true, is_others: true, category_id: true, unit_id: true,
    fg_detail: {
        select: {
            description: true, size_id: true,
            forecast_param: {
                select: {
                    forecast_group_id: true, forecast_role: true, z_value: true, lead_time: true,
                    reference_distribution_percentage: true, distribution_percentage: true, safety_percentage: true,
                },
            },
        },
    },
} satisfies Prisma.ItemSelect;

type ReferenceFg = Prisma.ItemGetPayload<{ select: typeof REFERENCE_SELECT }>;

const referenceParam = (reference: ReferenceFg) => reference.fg_detail?.forecast_param ?? null;

/** Reads the reference FG of the rows in one query; each must sit in the reference group (BR2). */
const resolveReferences = async (tx: Db, body: SaveBody): Promise<Map<string, ReferenceFg>> => {
    await assertReferenceGroup(tx, body.reference_group_id);
    const slugs = [...new Set(body.members.map((member) => member.reference_fg_slug))];
    const found = await tx.item.findMany({ where: { ...REFERENCE_ITEM_WHERE, slug: { in: slugs } }, select: REFERENCE_SELECT });
    const bySlug = new Map(
        found.filter((fg) => referenceParam(fg)?.forecast_group_id === body.reference_group_id).map((fg) => [fg.slug, fg]),
    );
    for (const slug of slugs) {
        if (!bySlug.has(slug)) throw new BadRequestError(`FG referensi ${slug} tidak valid`);
    }
    return bySlug;
};

/** The role of a new FG is the role of its reference row; an Others or role-less reference offers none (BR23). */
const newFgRole = (reference: ReferenceFg): ForecastRole => {
    const role = referenceParam(reference)?.forecast_role ?? null;
    if (reference.is_others || role === null) {
        throw new BadRequestError(`FG referensi ${reference.slug} tidak bisa dipakai untuk FG baru`);
    }
    return role;
};

/** The gender that most FG have; UNISEX on a tie (BR24). */
const majorityGender = (genders: GENDER[]): GENDER => {
    const counts = new Map<GENDER, number>();
    for (const gender of genders) counts.set(gender, (counts.get(gender) ?? 0) + 1);
    const [top, runnerUp] = [...counts].sort((left, right) => right[1] - left[1]);
    return !top || (runnerUp && runnerUp[1] === top[1]) ? "UNISEX" : top[0];
};

type NewFgRow = { member: NewFgMember; reference: ReferenceFg; role: ForecastRole };
type GroupTarget = { id: string; name: string; gender: GENDER };

/** Writes the new FG and their forecast params: one read of slugs, one insert, one insert (N3, N4). */
const createFgs = async (
    tx: Db,
    rows: NewFgRow[],
    group: GroupTarget,
    actorEmail: string,
): Promise<Map<string, PreparedMember>> => {
    if (rows.length === 0) return new Map();
    const slugs = await generateUniqueFGSlugs(tx, rows.map(() => group.name));
    const idByCode = new Map(rows.map(({ member }) => [member.code, crypto.randomUUID()]));
    // IM1: the registry PK serializes two creates of one SKU, and keeps an SKU of a Trash item taken.
    await tx.itemSkuRegistry.createMany({ data: rows.map(({ member }) => ({ sku: member.code, item_id: idByCode.get(member.code)! })) });
    await tx.item.createMany({
        data: rows.map(({ member, reference }, index) => ({
            id: idByCode.get(member.code)!,
            sku: member.code,
            slug: slugs[index]!,
            name: group.name,
            status: "NEW_LAUNCHING" as const,
            is_others: false,
            category_id: reference.category_id,
            unit_id: reference.unit_id,
            updated_by: actorEmail,
        })),
    });
    // A new Prodev FG is FG-only (IM12): an FG role row and no RM role row.
    await tx.finishGoodDetail.createMany({
        data: rows.map(({ member, reference }) => ({
            item_id: idByCode.get(member.code)!,
            gender: group.gender,
            description: reference.fg_detail?.description ?? null,
            size_id: reference.fg_detail?.size_id ?? null,
        })),
    });
    await tx.finishGoodForecastParam.createMany({
        data: rows.map(({ member, reference, role }) => {
            const param = referenceParam(reference);
            return {
                fg_id: idByCode.get(member.code)!,
                forecast_group_id: group.id,
                forecast_role: role,
                z_value: param?.z_value ?? null,
                lead_time: param?.lead_time ?? null,
                reference_distribution_percentage: param?.reference_distribution_percentage ?? null,
                distribution_percentage: param?.distribution_percentage ?? 0,
                safety_percentage: param?.safety_percentage ?? 0,
            };
        }),
    });
    return new Map(rows.map(({ member, reference }) => [
        member.code,
        { fgId: idByCode.get(member.code)!, referenceFgId: reference.id, items: member.bom, created: true },
    ]));
};

const RM_INVALID = "Satu atau lebih bahan baku tidak ditemukan atau tidak valid";

/** The ids of the BOM materials by slug: live, non-Others items. The role is checked after the item lock (IM13). */
const resolveMaterialIds = async (tx: Db, members: RequestMember[]): Promise<Map<string, string>> => {
    const rmSlugs = [...new Set(members.flatMap((member) => member.bom.map((item) => item.rm_slug)))];
    const rms = await tx.item.findMany({ where: { slug: { in: rmSlugs }, is_others: false, deleted_at: null }, select: { id: true, slug: true } });
    if (rms.length !== rmSlugs.length) throw new BadRequestError(RM_INVALID);
    return new Map(rms.map((rm) => [rm.slug, rm.id]));
};

/**
 * Locks the member items and the BOM materials in one statement, ids ascending (D14, N3), then checks what
 * the lock showed: each material is live, non-Others, and has an active RM role (IM13). Returns the locked
 * state of every id.
 */
const lockMemberItems = async (tx: Db, fgIds: string[], rmIdBySlug: Map<string, string>) => {
    const locked = await lockItems(tx, [...fgIds, ...rmIdBySlug.values()]);
    for (const id of rmIdBySlug.values()) {
        const rm = locked.get(id);
        if (!rm || rm.deleted_at !== null || rm.is_others || !rm.rm_role) throw new BadRequestError(RM_INVALID);
    }
    return locked;
};

type AdoptedGroup = GroupTarget & { fgs: Array<{ id: string; slug: string; code: string }> };

/** Locks the group and reads its member ids (the caller locks the items with the BOM materials, D14). Throws 404 for an unknown group. */
const readGroupMemberIds = async (tx: Db, groupId: string): Promise<string[]> => {
    if (!(await lockGroup(tx, groupId))) throw new NotFoundError("Grup yang dipakai tidak ditemukan");
    const params = await tx.finishGoodForecastParam.findMany({
        where: { forecast_group_id: groupId },
        select: { fg_id: true },
        take: MAX_PRODEV_MEMBERS + 1,
    });
    return params.map((param) => param.fg_id);
};

/**
 * Reads the group again after the item lock and checks BR25: no Projection uses it, 1 to 20 members, every
 * member live, non-Others, NEW_LAUNCHING, with an active FG role and no active RM role (IM12).
 */
const loadAdoptedGroup = async (tx: Db, groupId: string, gender: GENDER): Promise<AdoptedGroup> => {
    // Read after the locks: a writer that changed a status or a role committed first (AB18).
    const group = await tx.forecastGroup.findUniqueOrThrow({
        where: { id: groupId },
        select: {
            name: true,
            prodev_projection: { select: { id: true } },
            members: {
                orderBy: [{ fg: { item: { sku: "asc" } } }, { fg_id: "asc" }],
                take: MAX_PRODEV_MEMBERS + 1,
                select: ADOPTED_PARAM_SELECT,
            },
        },
    });
    if (group.prodev_projection) throw new ConflictError("Grup sudah dipakai Proyeksi lain");
    const fgs = group.members.map(toAdoptedFg);
    if (!hasAdoptableMembers(fgs)) {
        throw new BadRequestError(`Grup hanya boleh berisi 1 sampai ${MAX_PRODEV_MEMBERS} FG New Launching tanpa peran RM`);
    }
    return { id: groupId, name: group.name, gender, fgs };
};

// ── Member writes ────────────────────────────────────────────────────────────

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
    const sums = await tx.itemIssuance.groupBy({
        by: ["item_id", "year", "month"],
        _sum: { qty: true },
        where: { item_id: { in: referenceIds }, OR: periods.map((period) => ({ year: period.year, month: period.month })) },
    });
    const qtyByKey = new Map(sums.map((row) => [`${row.item_id}|${periodKey(row)}`, Number(row._sum.qty ?? 0)]));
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

// ── Save errors and the sheet sync (BR24, BR27, N2, N3, N5) ──────────────────

const MAX_SAVE_ATTEMPTS = 3;

const mapConflict = (error: unknown): never => {
    if (isPrismaUniqueErrorOn(error, "name_key")) throw new ConflictError("Nama grup sudah dipakai");
    if (isPrismaUniqueError(error)) throw new ConflictError("FG sudah dipakai Proyeksi lain");
    throw error;
};

/** Reads which request codes exist and names their rows, as the FG builder does (N2). */
const codeTakenError = async (members: RequestMember[]): Promise<Error> => {
    const codes = members.filter(isNewFgMember).map((member) => member.code);
    // The registry holds every SKU ever used, Trash included (IM1).
    const rows = await prisma.itemSkuRegistry.findMany({ where: { sku: { in: codes } }, select: { sku: true } });
    const taken = new Set(rows.map((row) => row.sku));
    const details = members.flatMap((member, index) =>
        isNewFgMember(member) && taken.has(member.code) ? [{ path: ["members", index, "code"], message: "Kode FG sudah dipakai" }] : []);
    return details.length > 0
        ? new ValidationError("Kode FG sudah dipakai", details, 400)
        : new BadRequestError("Kode FG bentrok dengan proses lain. Coba lagi.");
};

/**
 * Runs a save. A taken code is a 400 with the row paths. A slug that a parallel save took first runs the
 * save again with a new slug read, at most 3 attempts (N3). Never retries on a code.
 */
const saveWithRetry = async <T>(save: () => Promise<T>, members: RequestMember[], attempt = 1): Promise<T> => {
    try {
        return await save();
    } catch (error) {
        if (isPrismaUniqueErrorOn(error, "slug")) {
            if (attempt >= MAX_SAVE_ATTEMPTS) throw new BadRequestError("Slug FG bentrok dengan proses lain. Coba lagi.");
            return saveWithRetry(save, members, attempt + 1);
        }
        if (isPrismaUniqueErrorOn(error, "sku")) throw await codeTakenError(members);
        return mapConflict(error);
    }
};

/** Queues the FG sheet sync of each FG after the commit. An enqueue error is logged and never fails the save (BR27). */
const enqueueSheetSync = (action: "upsert" | "delete", fgIds: string[]): void => {
    for (const fgId of fgIds) {
        void enqueueFGSheetSync({ action, fgId }).catch((error: unknown) => {
            logger.error("Prodev: FG sheet sync enqueue failed", { fgId, action, error: error instanceof Error ? error.message : String(error) });
        });
    }
};

// ── Writes ───────────────────────────────────────────────────────────────────

/** Soft deletes FG that Prodev created and clears their group and role, as an FG page ungroup does (BR26, N6). The BOM stays; the FG page can restore. */
const softDeleteCreatedFgs = async (tx: Db, fgIds: string[], actorEmail: string): Promise<void> => {
    if (fgIds.length === 0) return;
    await tx.item.updateMany({ where: { id: { in: fgIds } }, data: { deleted_at: new Date(), updated_by: actorEmail } });
    await tx.finishGoodForecastParam.updateMany({ where: { fg_id: { in: fgIds } }, data: { forecast_group_id: null, forecast_role: null } });
};

/** The group mode and the adopted group never change on edit (BR25). */
const assertSameGroup = (locked: LockedProjection, group: RequestProdevProjectionDTO["group"]): void => {
    const sameMode = locked.group_adopted ? group.mode === "ADOPT" : group.mode === "NEW";
    if (!sameMode || (group.mode === "ADOPT" && group.group_id !== locked.forecast_group_id)) {
        throw new BadRequestError("Mode grup Proyeksi tidak bisa diubah");
    }
};

const createInTransaction = async (tx: Db, data: RequestProdevProjectionDTO, actorEmail: string): Promise<SaveResult> => {
    const { group: groupMode } = data;
    const requestedSlugs = data.members.filter(isAdoptedMember).map((member) => member.fg_slug);
    const groupMemberIds = groupMode.mode === "ADOPT" ? await readGroupMemberIds(tx, groupMode.group_id) : [];
    const rmIdBySlug = await resolveMaterialIds(tx, data.members);
    await lockMemberItems(tx, groupMemberIds, rmIdBySlug);
    const adopted = groupMode.mode === "ADOPT" ? await loadAdoptedGroup(tx, groupMode.group_id, groupMode.gender) : null;
    const adoptedIdBySlug = new Map((adopted?.fgs ?? []).map((fg) => [fg.slug, fg.id]));
    if (!adopted && requestedSlugs.length > 0) throw new BadRequestError("Grup baru hanya boleh berisi FG baru dari kode");
    for (const slug of requestedSlugs) {
        if (!adoptedIdBySlug.has(slug)) throw new BadRequestError(`FG ${slug} bukan anggota grup yang dipakai`);
    }
    for (const fg of adopted?.fgs ?? []) {
        if (!requestedSlugs.includes(fg.slug)) throw new BadRequestError(`FG ${fg.code} adalah anggota grup dan wajib ikut Proyeksi`);
    }

    const references = await resolveReferences(tx, data);
    const newRows = data.members.filter(isNewFgMember).map((member) => {
        const reference = references.get(member.reference_fg_slug)!;
        return { member, reference, role: newFgRole(reference) };
    });

    const group: GroupTarget = adopted ?? await createGroup(tx, groupMode, actorEmail);
    const createdByCode = await createFgs(tx, newRows, group, actorEmail);
    const members = data.members.map((member): PreparedMember => isNewFgMember(member)
        ? createdByCode.get(member.code)!
        : { fgId: adoptedIdBySlug.get(member.fg_slug)!, referenceFgId: references.get(member.reference_fg_slug)!.id, items: member.bom, created: false });

    const projection = await tx.prodevProjection.create({
        data: {
            forecast_group_id: group.id,
            reference_group_id: data.reference_group_id,
            launch_month: data.launch_month,
            launch_year: data.launch_year,
            horizon: data.horizon,
            group_adopted: adopted !== null,
            created_by: actorEmail,
        },
    });
    await tx.prodevProjectionMember.createMany({
        data: members.map((member) => ({
            projection_id: projection.id, fg_id: member.fgId, reference_fg_id: member.referenceFgId, fg_created: member.created,
        })),
    });
    await replaceBoms(tx, members, rmIdBySlug, actorEmail);
    await copySales(tx, projection.id, members, { year: data.launch_year, month: data.launch_month });
    return { detail: await readDetail(tx, projection.id), createdFgs: refsOf(members, createdByCode), deletedFgs: [] };
};

/** The id and code of the FG that Prodev created in this save, in request order. */
const refsOf = (members: PreparedMember[], createdByCode: Map<string, PreparedMember>): FgRef[] => {
    const idByCode = new Map([...createdByCode].map(([code, member]) => [member.fgId, code]));
    return members.flatMap((member) => (member.created ? [{ id: member.fgId, code: idByCode.get(member.fgId)! }] : []));
};

const createGroup = async (
    tx: Db,
    group: RequestProdevProjectionDTO["group"],
    actorEmail: string,
): Promise<GroupTarget> => {
    // The caller creates a group only for the mode NEW; an adopted group is loaded instead.
    if (group.mode !== "NEW") throw new BadRequestError("Mode grup tidak valid");
    const created = await tx.forecastGroup.create({
        data: { name: group.name, name_key: normalizeForecastGroupName(group.name), created_by: actorEmail, updated_by: actorEmail },
    });
    return { id: created.id, name: created.name, gender: group.gender };
};

/** Creates a Projection with its group (new or adopted), members, new FG, member BOMs, and copied sales in one transaction. Throws BadRequestError, ConflictError, or ValidationError. */
export const create = async (data: RequestProdevProjectionDTO, actorEmail: string): Promise<ResponseProdevProjectionDTO> => {
    assertDistinctMembers(data.members);
    const saved = await saveWithRetry(() => prisma.$transaction((tx) => createInTransaction(tx, data, actorEmail), TX_OPTIONS), data.members);
    enqueueSheetSync("upsert", saved.createdFgs.map((fg) => fg.id));
    return saved.detail;
};

type CurrentMember = { fg_id: string; reference_fg_id: string; fg_created: boolean; fg: { slug: string; code: string } };

type CurrentRow = { fg_id: string; reference_fg_id: string; fg_created: boolean; fg: { item: { slug: string; sku: string } } };
const toCurrentMember = (row: CurrentRow): CurrentMember => ({
    fg_id: row.fg_id, reference_fg_id: row.reference_fg_id, fg_created: row.fg_created, fg: { slug: row.fg.item.slug, code: row.fg.item.sku },
});

const updateInTransaction = async (
    tx: Db,
    id: string,
    data: RequestUpdateProdevProjectionDTO,
    actorEmail: string,
): Promise<SaveResult> => {
    const locked = await lockOpenProjection(tx, id);
    if (locked.version !== data.version) throw staleProjection();
    await lockGroup(tx, locked.forecast_group_id);
    const current: CurrentMember[] = (await tx.prodevProjectionMember.findMany({
        where: { projection_id: id },
        select: { fg_id: true, reference_fg_id: true, fg_created: true, fg: { select: { item: { select: { slug: true, sku: true } } } } },
    })).map(toCurrentMember);
    assertSameGroup(locked, data.group);
    const rmIdBySlug = await resolveMaterialIds(tx, data.members);
    // Read after the lock: a writer that changed an item committed first (AB12).
    const lockedItems = await lockMemberItems(tx, current.map((member) => member.fg_id), rmIdBySlug);
    for (const member of current) {
        const fg = lockedItems.get(member.fg_id);
        if (!fg || fg.deleted_at !== null || fg.is_others || fg.status !== "NEW_LAUNCHING") throw new BadRequestError(`FG ${member.fg.code} harus berstatus NEW_LAUNCHING`);
        if (fg.rm_role) throw memberHasRmRole();
    }
    const currentIdBySlug = new Map(current.map((member) => [member.fg.slug, member.fg_id]));
    for (const member of data.members) {
        if (!isNewFgMember(member) && !currentIdBySlug.has(member.fg_slug)) throw new BadRequestError(`FG ${member.fg_slug} bukan anggota Proyeksi ini`);
    }
    // Only an FG that Prodev created can leave (BR25, BR26): an adopted FG stays with its group.
    const keptSlugs = new Set(data.members.filter(isAdoptedMember).map((member) => member.fg_slug));
    for (const member of current) {
        if (!keptSlugs.has(member.fg.slug) && !member.fg_created) {
            throw new BadRequestError(`FG ${member.fg.code} adalah anggota grup yang dipakai dan tidak bisa dikeluarkan`);
        }
    }

    const references = await resolveReferences(tx, data);
    const newRows = data.members.filter(isNewFgMember).map((member) => {
        const reference = references.get(member.reference_fg_slug)!;
        return { member, reference, role: newFgRole(reference) };
    });

    const stored = await tx.forecastGroup.findUniqueOrThrow({ where: { id: locked.forecast_group_id }, select: { name: true } });
    // The body gender applies to the FG this edit adds only; saved FG keep theirs (BR23, N10).
    const group: GroupTarget = {
        id: locked.forecast_group_id,
        name: data.group.mode === "NEW" ? data.group.name : stored.name,
        gender: data.group.gender,
    };
    const createdByCode = await createFgs(tx, newRows, group, actorEmail);
    const members = data.members.map((member): PreparedMember => isNewFgMember(member)
        ? createdByCode.get(member.code)!
        : { fgId: currentIdBySlug.get(member.fg_slug)!, referenceFgId: references.get(member.reference_fg_slug)!.id, items: member.bom, created: false });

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
    // Forecast row versions must not repeat after a delete (ABA, BR22): the new Projection version passes the highest one.
    // The Projection lock is held, so no run or adjustment writes between this read and the delete.
    const deletesForecast = dropped.length > 0 || launchChanged || horizonChanged;
    const highestRowVersion = deletesForecast
        ? (await tx.prodevForecast.aggregate({ where: { projection_id: id }, _max: { version: true } }))._max.version ?? 0
        : 0;
    if (dropped.length > 0) await tx.prodevProjectionMember.deleteMany({ where: { fg_id: { in: dropped } } });
    await softDeleteCreatedFgs(tx, removed.map((member) => member.fg_id), actorEmail);
    const recreated = [...added, ...referenceChanged];
    if (recreated.length > 0) {
        await tx.prodevProjectionMember.createMany({
            data: recreated.map((member) => ({
                projection_id: id,
                fg_id: member.fgId,
                reference_fg_id: member.referenceFgId,
                fg_created: currentByFg.get(member.fgId)?.fg_created ?? member.created,
            })),
        });
    }
    if (launchChanged || horizonChanged) await tx.prodevForecast.deleteMany({ where: { projection_id: id } });

    await replaceBoms(tx, members, rmIdBySlug, actorEmail);
    await copySales(tx, id, launchChanged ? members : recreated, { year: data.launch_year, month: data.launch_month });

    await tx.forecastGroup.update({
        where: { id: locked.forecast_group_id },
        data: {
            ...(data.group.mode === "NEW" ? { name: data.group.name, name_key: normalizeForecastGroupName(data.group.name) } : {}),
            version: { increment: 1 },
            updated_by: actorEmail,
        },
    });
    await tx.prodevProjection.update({
        where: { id },
        data: {
            reference_group_id: data.reference_group_id,
            launch_month: data.launch_month,
            launch_year: data.launch_year,
            horizon: data.horizon,
            version: Math.max(locked.version + 1, highestRowVersion + 1),
            updated_by: actorEmail,
        },
    });
    return {
        detail: await readDetail(tx, id),
        createdFgs: refsOf(added, createdByCode),
        deletedFgs: removed.map((member) => ({ id: member.fg_id, code: member.fg.code })),
    };
};

/**
 * Edits a Projection. A removed member is an FG that Prodev created: it is soft deleted (BR26) and loses its copy and
 * forecast. A removed adopted FG is a 400. A member with a new reference FG copies again. A new launch month copies every
 * member again and clears the forecast. A new horizon clears the forecast too: a new run is needed.
 * The group mode and the adopted group never change (BR25).
 */
export const update = async (
    id: string,
    data: RequestUpdateProdevProjectionDTO,
    actorEmail: string,
): Promise<ProjectionChange> => {
    assertDistinctMembers(data.members);
    const saved = await saveWithRetry(() => prisma.$transaction((tx) => updateInTransaction(tx, id, data, actorEmail), TX_OPTIONS), data.members);
    enqueueSheetSync("upsert", saved.createdFgs.map((fg) => fg.id));
    enqueueSheetSync("delete", saved.deletedFgs.map((fg) => fg.id));
    return {
        projection: saved.detail,
        createdFgCodes: saved.createdFgs.map((fg) => fg.code),
        deletedFgCodes: saved.deletedFgs.map((fg) => fg.code),
    };
};

/**
 * Deletes an OPEN Projection without Work Orders, with its copies, forecast, and corrections (BR17). Each FG that
 * Prodev created is soft deleted (BR26). A new group is deleted; an adopted group stays with its FG (BR25).
 */
export const destroy = async (
    id: string,
    actorEmail: string,
): Promise<ResponseProdevProjectionDeleteDTO & { deletedFgCodes: string[] }> => {
    const deleted = await prisma.$transaction(async (tx) => {
        const locked = await lockOpenProjection(tx, id);
        await lockGroup(tx, locked.forecast_group_id);
        const members = await tx.prodevProjectionMember.findMany({
            where: { projection_id: id },
            select: { fg_id: true, fg_created: true, fg: { select: { item: { select: { sku: true } } } } },
        });
        await lockItems(tx, members.map((member) => member.fg_id));
        if (await tx.rMWorkOrder.count({ where: { prodev_projection_id: id } }) > 0) {
            throw new ConflictError("Proyeksi punya Work Order Prodev dan tidak bisa dihapus");
        }
        const created = members.filter((member) => member.fg_created);
        if (!locked.group_adopted) {
            await tx.finishGoodForecastParam.updateMany({
                where: { forecast_group_id: locked.forecast_group_id },
                data: { forecast_group_id: null, forecast_role: null },
            });
        }
        await softDeleteCreatedFgs(tx, created.map((member) => member.fg_id), actorEmail);
        await tx.prodevProjection.delete({ where: { id } });
        if (!locked.group_adopted) await tx.forecastGroup.delete({ where: { id: locked.forecast_group_id } });
        return created.map((member) => ({ id: member.fg_id, code: member.fg.item.sku }));
    }, TX_OPTIONS);
    enqueueSheetSync("delete", deleted.map((fg) => fg.id));
    return { message: "Proyeksi berhasil dihapus", deletedFgCodes: deleted.map((fg) => fg.code) };
};

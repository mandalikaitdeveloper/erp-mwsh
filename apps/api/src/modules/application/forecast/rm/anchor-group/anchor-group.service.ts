import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import { isPrismaUniqueError, isPrismaUniqueErrorOn } from "../../../../../lib/prisma-errors.js";
import {
    ResponseRmAnchorGroupPreviewSchema,
    ResponseRmAnchorGroupSchema,
    type QueryRmAnchorGroupDTO,
    type QueryRmAnchorGroupPreviewDTO,
    type RequestRmAnchorGroupDTO,
    type ResponseRmAnchorGroupDTO,
    type ResponseRmAnchorGroupPreviewDTO,
} from "./anchor-group.schema.js";
import { loadRmPlanningSource } from "../internal/rm-planning.source.shared.js";
import {
    buildAnchorPreview,
    evaluateGroupItems,
    evaluateStoredGroups,
    loadGroupRecipeLines,
    toCheckItem,
    type AnchorGroupCheckItem,
} from "./anchor-group.read.shared.js";

const GROUP_INCLUDE = {
    items: {
        orderBy: [{ role: "asc" }, { id: "asc" }],
        include: {
            rm: {
                select: {
                    slug: true,
                    barcode: true,
                    name: true,
                    is_others: true,
                    deleted_at: true,
                    paired_fg_id: true,
                    paired_fg: { select: { deleted_at: true } },
                },
            },
        },
    },
} satisfies Prisma.RmAnchorGroupInclude;

type StoredGroup = Prisma.RmAnchorGroupGetPayload<{ include: typeof GROUP_INCLUDE }>;

/** Every planning read loads all groups, so the count is capped (security finding M1). */
const MAX_GROUPS = 200;

const nameTaken =() => new ConflictError("Nama grup anchor sudah dipakai");
const rmTaken = () => new ConflictError("Salah satu RM sudah menjadi anchor atau anggota di grup anchor lain");

const toResponse = (group: StoredGroup, reasons: string[]): ResponseRmAnchorGroupDTO =>
    ResponseRmAnchorGroupSchema.parse({
        id: group.id,
        name: group.name,
        anchor_unit_label: group.anchor_unit_label,
        units_per_pack: group.units_per_pack,
        stock_per_anchor_unit: group.stock_per_anchor_unit.toNumber(),
        is_valid: reasons.length === 0,
        invalid_reasons: reasons,
        items: group.items.map((item) => ({
            rm_slug: item.rm.slug,
            rm_barcode: item.rm.barcode,
            rm_name: item.rm.name,
            role: item.role,
            yield_per_anchor_unit: item.yield_per_anchor_unit?.toNumber() ?? null,
        })),
        updated_by: group.updated_by,
        updated_at: group.updated_at,
    });

const findGroup = async (db: Pick<typeof prisma, "rmAnchorGroup">, id: number): Promise<StoredGroup> => {
    const group = await db.rmAnchorGroup.findUnique({ where: { id }, include: GROUP_INCLUDE });
    if (!group) throw new NotFoundError("Grup anchor tidak ditemukan");
    return group;
};

export const list = async (query: QueryRmAnchorGroupDTO): Promise<{ items: ResponseRmAnchorGroupDTO[]; total: number; page: number; take: number }> => {
    const page = query.page ?? 1;
    const take = query.take ?? 20;
    const search = query.search?.trim();
    const where: Prisma.RmAnchorGroupWhereInput = search
        ? {
              OR: [
                  { name: { contains: search, mode: "insensitive" } },
                  { items: { some: { rm: { OR: [{ name: { contains: search, mode: "insensitive" } }, { barcode: { contains: search, mode: "insensitive" } }] } } } },
              ],
          }
        : {};
    const [total, groups] = await Promise.all([
        prisma.rmAnchorGroup.count({ where }),
        prisma.rmAnchorGroup.findMany({
            where,
            orderBy: [{ name: "asc" }, { id: "asc" }],
            skip: (page - 1) * take,
            take,
            include: GROUP_INCLUDE,
        }),
    ]);
    const reasons = await evaluateStoredGroups(prisma, groups);
    await addOverflowReasons(groups, reasons);
    return { items: groups.map((group) => toResponse(group, reasons.get(group.id) ?? [])), total, page, take };
};

const OVERFLOW_REASON = "Hasil konversi melebihi batas angka";

/**
 * BR12: a valid group whose conversion overflows for the current month is inactive on read.
 * Reads the planning source once for the valid groups of the page; the source skips overflowing groups.
 */
const addOverflowReasons = async (groups: StoredGroup[], reasons: Map<number, string[]>): Promise<void> => {
    const valid = groups.filter((group) => (reasons.get(group.id) ?? []).length === 0);
    if (valid.length === 0) return;
    const now = new Date();
    const overflowGroupIds = new Set<number>();
    await loadRmPlanningSource(
        prisma,
        valid.flatMap((group) => group.items.map((item) => item.rm_id)),
        { month: now.getUTCMonth() + 1, year: now.getUTCFullYear(), horizon: 2 },
        undefined,
        { ignoreOverrides: true, overflowGroupIds },
    );
    for (const id of overflowGroupIds) reasons.set(id, [OVERFLOW_REASON]);
};

export const detail = async (id: number): Promise<ResponseRmAnchorGroupDTO> => {
    const group = await findGroup(prisma, id);
    const reasons = await evaluateStoredGroups(prisma, [group]);
    return toResponse(group, reasons.get(group.id) ?? []);
};

/**
 * Saved-group demand for one month. It reads the same planning source as the list in either mode,
 * ignores every saved override, and writes nothing (flow → Preview).
 */
export const preview = async (id: number, query: QueryRmAnchorGroupPreviewDTO): Promise<ResponseRmAnchorGroupPreviewDTO> => {
    const group = await findGroup(prisma, id);
    const reasons = (await evaluateStoredGroups(prisma, [group])).get(group.id) ?? [];
    if (reasons.length > 0) throw new ConflictError(`Grup anchor tidak valid: ${reasons.join("; ")}`);

    const anchorItem = group.items.find((item) => item.role === "ANCHOR")!;
    const memberItems = group.items.filter((item) => item.role === "MEMBER");
    const source = await loadRmPlanningSource(
        prisma,
        group.items.map((item) => item.rm_id),
        { month: query.month, year: query.year, horizon: 2 },
        undefined,
        { ignoreOverrides: true },
    );
    const fgNetDemand = new Map(memberItems.map((item) => [item.rm_id, source.get(item.rm_id)?.monthly[0]?.toNumber() ?? 0]));

    return ResponseRmAnchorGroupPreviewSchema.parse(buildAnchorPreview({
        group,
        anchor: { id: anchorItem.rm_id, slug: anchorItem.rm.slug, barcode: anchorItem.rm.barcode, name: anchorItem.rm.name },
        members: memberItems.map((item) => ({
            id: item.rm_id,
            slug: item.rm.slug,
            barcode: item.rm.barcode,
            name: item.rm.name,
            yield_per_anchor_unit: item.yield_per_anchor_unit?.toNumber() ?? 0,
        })),
        month: query.month,
        year: query.year,
        source,
        fgNetDemand,
    }));
};

type SaveItem = { rm_slug: string; role: "ANCHOR" | "MEMBER"; yield_per_anchor_unit: number | null };

const toSaveItems = (body: RequestRmAnchorGroupDTO): SaveItem[] => [
    { rm_slug: body.anchor_rm_slug, role: "ANCHOR", yield_per_anchor_unit: null },
    ...body.members.map((member) => ({ rm_slug: member.rm_slug, role: "MEMBER" as const, yield_per_anchor_unit: member.yield_per_anchor_unit })),
];

/**
 * Resolves the RM of a save, locks them FOR SHARE in id order, and checks BR5, BR5b, and BR6.
 * 404 (missing, deleted RM, deleted member FG) comes before 409 (rule broken, RM already in a group).
 */
const prepareItems = async (tx: Prisma.TransactionClient, saveItems: SaveItem[], groupId: number | null) => {
    const slugs = saveItems.map((item) => item.rm_slug);
    const rms = await tx.rawMaterial.findMany({
        where: { slug: { in: slugs } },
        select: {
            id: true,
            slug: true,
            name: true,
            is_others: true,
            deleted_at: true,
            paired_fg_id: true,
            paired_fg: { select: { deleted_at: true } },
        },
    });
    const bySlug = new Map(rms.map((rm) => [rm.slug, rm]));
    const missing = slugs.filter((slug) => !bySlug.has(slug) || bySlug.get(slug)!.deleted_at !== null);
    if (missing.length > 0) throw new NotFoundError(`RM tidak ditemukan: ${missing.join(", ")}`);

    const checkItems: AnchorGroupCheckItem[] = saveItems.map((item) => {
        const rm = bySlug.get(item.rm_slug)!;
        return toCheckItem({ rm_id: rm.id, role: item.role, rm });
    });
    const deletedFg = checkItems.filter((item) => item.role === "MEMBER" && item.paired_fg_deleted);
    if (deletedFg.length > 0) throw new NotFoundError(`FG pasangan sudah dihapus: ${deletedFg.map((item) => item.rm_name).join(", ")}`);

    const rmIds = checkItems.map((item) => item.rm_id).sort();
    await tx.$queryRaw`SELECT id FROM raw_materials WHERE id IN (${Prisma.join(rmIds)}) ORDER BY id FOR SHARE`;

    const taken = await tx.rmAnchorGroupItem.count({
        where: { rm_id: { in: rmIds }, ...(groupId === null ? {} : { group_id: { not: groupId } }) },
    });
    if (taken > 0) throw rmTaken();

    const reasons = evaluateGroupItems(checkItems, await loadGroupRecipeLines(tx, checkItems));
    if (reasons.length > 0) throw new ConflictError(reasons.join("; "));

    return saveItems.map((item) => ({
        rm_id: bySlug.get(item.rm_slug)!.id,
        role: item.role,
        yield_per_anchor_unit: item.yield_per_anchor_unit === null ? null : new Prisma.Decimal(item.yield_per_anchor_unit),
    }));
};

/** Serializes writers of one group. 404 when the row is gone (D12). */
const lockGroup = async (tx: Prisma.TransactionClient, id: number): Promise<void> => {
    const rows = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM rm_anchor_groups WHERE id = ${id} FOR UPDATE`;
    if (rows.length === 0) throw new NotFoundError("Grup anchor tidak ditemukan");
};

const groupData = (body: RequestRmAnchorGroupDTO, actorEmail: string) => ({
    name: body.name,
    anchor_unit_label: body.anchor_unit_label,
    units_per_pack: body.units_per_pack,
    stock_per_anchor_unit: new Prisma.Decimal(body.stock_per_anchor_unit),
    updated_by: actorEmail,
});

export const create = async (body: RequestRmAnchorGroupDTO, actorEmail: string): Promise<ResponseRmAnchorGroupDTO> => {
    try {
        const id = await prisma.$transaction(async (tx) => {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('rm_anchor_groups_cap'))`;
            if ((await tx.rmAnchorGroup.count()) >= MAX_GROUPS) throw new ConflictError(`Jumlah grup anchor sudah mencapai batas ${MAX_GROUPS}`);
            const items = await prepareItems(tx, toSaveItems(body), null);
            const group = await tx.rmAnchorGroup.create({
                data: {
                    ...groupData(body, actorEmail),
                    items: { create: items.map((item) => ({ ...item, updated_by: actorEmail })) },
                },
                select: { id: true },
            });
            return group.id;
        });
        return await detail(id);
    } catch (error) {
        if (isPrismaUniqueError(error)) throw conflictFor(error);
        throw error;
    }
};

export const update = async (id: number, body: RequestRmAnchorGroupDTO, actorEmail: string): Promise<ResponseRmAnchorGroupDTO> => {
    try {
        await prisma.$transaction(async (tx) => {
            await lockGroup(tx, id);
            const items = await prepareItems(tx, toSaveItems(body), id);
            await tx.rmAnchorGroupItem.deleteMany({ where: { group_id: id } });
            await tx.rmAnchorGroup.update({
                where: { id },
                data: {
                    ...groupData(body, actorEmail),
                    items: { create: items.map((item) => ({ ...item, updated_by: actorEmail })) },
                },
            });
        });
        return await detail(id);
    } catch (error) {
        if (isPrismaUniqueError(error)) throw conflictFor(error);
        throw error;
    }
};

export const remove = async (id: number): Promise<{ id: number; name: string }> =>
    prisma.$transaction(async (tx) => {
        await lockGroup(tx, id);
        const group = await tx.rmAnchorGroup.findUniqueOrThrow({ where: { id }, select: { id: true, name: true } });
        await tx.rmAnchorGroup.delete({ where: { id } });
        return group;
    });

/** P2002 on the group name is a taken name; on `rm_id` or the anchor index it is a taken RM (BR1, BR2). */
function conflictFor(error: unknown): ConflictError {
    return isPrismaUniqueErrorOn(error, "name") ? nameTaken() : rmTaken();
}

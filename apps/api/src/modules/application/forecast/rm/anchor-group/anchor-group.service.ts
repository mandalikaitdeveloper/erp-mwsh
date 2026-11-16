import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { ConflictError, NotFoundError, ValidationError } from "../../../../../lib/errors.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../../types/index.js";
import { isPrismaUniqueError, isPrismaUniqueErrorOn } from "../../../../../lib/prisma-errors.js";
import {
    ResponseRmAnchorGroupPreviewSchema,
    ResponseRmAnchorGroupSchema,
    type QueryRmAnchorGroupDTO,
    type QueryRmAnchorGroupMaterialDTO,
    type QueryRmAnchorGroupPreviewDTO,
    type RequestRmAnchorGroupDTO,
    type ResponseRmAnchorGroupDTO,
    type ResponseRmAnchorGroupMaterialOptionDTO,
    type ResponseRmAnchorGroupPreviewDTO,
} from "./anchor-group.schema.js";
import { lockItems } from "../../../../../lib/item-lock.js";
import { itemNotFound } from "../../../inventory/shared/item-access.shared.js";
import { resolveItemIds } from "../../../inventory/shared/item-resolve.shared.js";
import { loadBomProjection } from "../../recipe/recipe-bom.shared.js";
import { liveRmItemWhere } from "../internal/rm-forecast.types.shared.js";
import type { ForecastRmReadDb } from "../internal/rm-forecast.db.shared.js";
import { withRmPlanningSnapshot } from "../internal/rm-planning.snapshot.shared.js";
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
                    item: {
                        select: {
                            slug: true,
                            sku: true,
                            name: true,
                            is_others: true,
                            deleted_at: true,
                            fg_detail: { select: { removed_at: true } },
                        },
                    },
                },
            },
        },
    },
} satisfies Prisma.RmAnchorGroupInclude;

type StoredGroup = Prisma.RmAnchorGroupGetPayload<{ include: typeof GROUP_INCLUDE }>;

/** Every planning read loads all groups, so the count is capped (security finding M1). */
const MAX_GROUPS = 200;

const nameTaken =() => new ConflictError("Nama grup anchor sudah dipakai");
const RM_TAKEN_MESSAGE = "Salah satu RM sudah menjadi anchor atau anggota di grup anchor lain";
const RM_TAKEN_DETAIL = "RM sudah terdaftar di grup anchor lain";
/** `takenPaths` marks the field of each taken RM; the race path has none, so it sends one root-level message. */
const rmTaken = (takenPaths?: (string | number)[][]) =>
    new ConflictError(
        RM_TAKEN_MESSAGE,
        "CONFLICT",
        takenPaths ? takenPaths.map((path) => ({ path, message: RM_TAKEN_DETAIL })) : [{ message: RM_TAKEN_DETAIL }],
    );

const toResponse = (group: StoredGroup, reasons: string[]): ResponseRmAnchorGroupDTO =>
    ResponseRmAnchorGroupSchema.parse({
        id: group.id,
        name: group.name,
        anchor_unit_label: group.anchor_unit_label,
        units_per_pack: group.units_per_pack,
        stock_per_anchor_unit: group.stock_per_anchor_unit.toNumber(),
        reference_packs: group.reference_packs,
        reference_stock_quantity: group.reference_stock_quantity.toNumber(),
        minimum_order_packs: group.minimum_order_packs,
        safety_percentage: group.safety_percentage.toNumber(),
        is_valid: reasons.length === 0,
        invalid_reasons: reasons,
        items: group.items.map((item) => ({
            rm_slug: item.rm.item.slug,
            rm_barcode: item.rm.item.sku,
            rm_name: item.rm.item.name,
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

export const list = async (query: QueryRmAnchorGroupDTO): Promise<PaginatedResponse<ResponseRmAnchorGroupDTO, QueryRmAnchorGroupDTO>> => {
    const { skip, take } = GetPagination(query.page ?? 1, query.take ?? 20);
    const page = query.page ?? 1;
    const search = query.search?.trim();
    const where: Prisma.RmAnchorGroupWhereInput = search
        ? {
              OR: [
                  { name: { contains: search, mode: "insensitive" } },
                  { items: { some: { rm: { item: { OR: [{ name: { contains: search, mode: "insensitive" } }, { sku: { contains: search, mode: "insensitive" } }] } } } } },
              ],
          }
        : {};
    const [total, groups] = await Promise.all([
        prisma.rmAnchorGroup.count({ where }),
        prisma.rmAnchorGroup.findMany({
            where,
            orderBy: [{ name: "asc" }, { id: "asc" }],
            skip,
            take,
            include: GROUP_INCLUDE,
        }),
    ]);
    const reasons = await evaluateStoredGroups(prisma, groups);
    return { items: groups.map((group) => toResponse(group, reasons.get(group.id) ?? [])), total, page, take, query };
};

/** Regular, non-deleted RM for the group form picker; same shape as the recipe material lookup. */
export const materialOptions = async (
    query: QueryRmAnchorGroupMaterialDTO,
): Promise<PaginatedResponse<ResponseRmAnchorGroupMaterialOptionDTO, QueryRmAnchorGroupMaterialDTO>> => {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 50));
    const where: Prisma.ItemWhereInput = {
        ...liveRmItemWhere(),
        is_others: false,
        ...(query.search ? { OR: [
            { name: { contains: query.search, mode: "insensitive" } },
            { sku: { contains: query.search, mode: "insensitive" } },
        ] } : {}),
    };
    const [rows, total] = await Promise.all([
        prisma.item.findMany({
            where, skip, take, orderBy: [{ name: "asc" }, { id: "asc" }],
            select: { slug: true, name: true, sku: true },
        }),
        prisma.item.count({ where }),
    ]);
    const items = rows.map((row) => ({ slug: row.slug, name: row.name, barcode: row.sku }));
    return { items, total, page, take, query };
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
export const preview = (id: number, query: QueryRmAnchorGroupPreviewDTO): Promise<ResponseRmAnchorGroupPreviewDTO> =>
    // One RepeatableRead snapshot: the group, its validity, the source, and the FG projection read the same state (BR13).
    withRmPlanningSnapshot(prisma, (db) => previewInSnapshot(db, id, query));

const previewInSnapshot = async (
    db: ForecastRmReadDb,
    id: number,
    query: QueryRmAnchorGroupPreviewDTO,
): Promise<ResponseRmAnchorGroupPreviewDTO> => {
    const group = await findGroup(db, id);
    const reasons = (await evaluateStoredGroups(db, [group])).get(group.id) ?? [];
    if (reasons.length > 0) throw new ConflictError(`Grup anchor tidak valid: ${reasons.join("; ")}`);

    const anchorItem = group.items.find((item) => item.role === "ANCHOR")!;
    const memberItems = group.items.filter((item) => item.role === "MEMBER");
    const source = await loadRmPlanningSource(
        db,
        group.items.map((item) => item.rm_id),
        { month: query.month, year: query.year, horizon: 2 },
        undefined,
        { ignoreOverrides: true },
    );
    // FG demand before the recipe conversion: the gross forecast of the first month (BR7). The FG
    // stock is subtracted once, as member stock (BR8), so the net forecast would subtract it twice.
    // A member is its own FG item (IM2): the FG id is the item id.
    const memberFgIds = memberItems.map((item) => item.rm_id);
    const projection = await loadBomProjection(
        db,
        memberFgIds,
        { start_month: query.month, start_year: query.year, horizon: 2 },
        undefined,
        new Set(memberFgIds),
    );
    const fgNetDemand = new Map(memberItems.map((item) => {
        const amount = projection.get(item.rm_id)?.projection.forecast[0]?.amount;
        return [item.rm_id, amount?.available ? amount.value : 0];
    }));

    return ResponseRmAnchorGroupPreviewSchema.parse(buildAnchorPreview({
        group,
        anchor: { id: anchorItem.rm_id, slug: anchorItem.rm.item.slug, barcode: anchorItem.rm.item.sku, name: anchorItem.rm.item.name },
        members: memberItems.map((item) => ({
            id: item.rm_id,
            slug: item.rm.item.slug,
            barcode: item.rm.item.sku,
            name: item.rm.item.name,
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
 * Resolves the RM of a save, locks the items (lib/item-lock.ts: ids ascending, one statement, N3), reads
 * their roles after the lock, and checks BR5, BR5b, and BR6. 404 (missing, in Trash, no RM role, member
 * without an FG role) comes before 409 (rule broken, RM already in a group).
 */
const prepareItems = async (tx: Prisma.TransactionClient, saveItems: SaveItem[], groupId: number | null) => {
    const slugs = saveItems.map((item) => item.rm_slug);
    // Ids from the slugs first (no lock); the item lock below re-checks every one of them (L045).
    const idBySlug = await resolveItemIds(tx, slugs, "RM");
    const unknown = slugs.filter((slug) => !idBySlug.has(slug));
    if (unknown.length > 0) throw itemNotFound(`RM tidak ditemukan: ${unknown.join(", ")}`);
    // Lock first, read after: a writer that holds an item must commit before this save reads its roles (BR6, IM4, D14).
    const locked = await lockItems(tx, [...idBySlug.values()]);
    const missing = slugs.filter((slug) => {
        const row = locked.get(idBySlug.get(slug)!);
        return !row || row.deleted_at !== null || !row.rm_role;
    });
    if (missing.length > 0) throw itemNotFound(`RM tidak ditemukan: ${missing.join(", ")}`);
    const rms = await tx.item.findMany({
        where: { id: { in: [...idBySlug.values()] } },
        select: { id: true, name: true, is_others: true, deleted_at: true, fg_detail: { select: { removed_at: true } } },
    });
    const byId = new Map(rms.map((rm) => [rm.id, rm]));

    const checkItems: AnchorGroupCheckItem[] = saveItems.map((item) => {
        const id = idBySlug.get(item.rm_slug)!;
        return toCheckItem({ rm_id: id, role: item.role, rm: { item: byId.get(id)! } });
    });

    const rmIds = checkItems.map((item) => item.rm_id).sort();

    const taken = await tx.rmAnchorGroupItem.findMany({
        where: { rm_id: { in: rmIds }, ...(groupId === null ? {} : { group_id: { not: groupId } }) },
        select: { rm_id: true },
    });
    if (taken.length > 0) {
        const takenIds = new Set(taken.map((item) => item.rm_id));
        // checkItems follows saveItems: index 0 is the anchor, index i is members[i - 1].
        const takenPaths = checkItems.flatMap((item, index) =>
            takenIds.has(item.rm_id) ? [index === 0 ? ["anchor_rm_slug"] : ["members", index - 1, "rm_slug"]] : [],
        );
        throw rmTaken(takenPaths);
    }

    const reasons = evaluateGroupItems(checkItems, await loadGroupRecipeLines(tx, checkItems));
    if (reasons.length > 0) throw new ConflictError(reasons.join("; "));

    return saveItems.map((item) => ({
        rm_id: idBySlug.get(item.rm_slug)!,
        role: item.role,
        yield_per_anchor_unit: item.yield_per_anchor_unit === null ? null : new Prisma.Decimal(item.yield_per_anchor_unit),
    }));
};

/** Serializes writers of one group. 404 when the row is gone (D12). */
const lockGroup = async (tx: Prisma.TransactionClient, id: number): Promise<void> => {
    const rows = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM rm_anchor_groups WHERE id = ${id} FOR UPDATE`;
    if (rows.length === 0) throw new NotFoundError("Grup anchor tidak ditemukan");
};

/** Same value as the contract default of `safety_percentage` in `@erp/shared`. */
const DEFAULT_SAFETY_PERCENTAGE = 25;

/** Same bound as the CHECK on `stock_per_anchor_unit` (migration 20261021050812_rm_anchor_groups). */
const MAX_STOCK_PER_ANCHOR_UNIT = 1_000_000;

/**
 * BR16: stock per sheet = reference weight ÷ (reference packs × sheets per pack), rounded half-up to 9
 * decimals. The bound check runs after rounding, so a value that rounds to 0 is rejected too.
 */
const deriveStockPerAnchorUnit = (body: RequestRmAnchorGroupDTO): Prisma.Decimal => {
    const derived = new Prisma.Decimal(body.reference_stock_quantity)
        .div(new Prisma.Decimal(body.reference_packs).mul(body.units_per_pack))
        .toDecimalPlaces(9, Prisma.Decimal.ROUND_HALF_UP);
    if (derived.lte(0) || derived.gt(MAX_STOCK_PER_ANCHOR_UNIT)) {
        throw new ValidationError("Konversi stok per lembar di luar batas", [
            { path: ["reference_stock_quantity"], message: "Berat terlalu kecil atau terlalu besar untuk jumlah pack dan isi per pack ini" },
        ]);
    }
    return derived;
};

const groupData = (body: RequestRmAnchorGroupDTO, actorEmail: string) => ({
    name: body.name,
    anchor_unit_label: body.anchor_unit_label,
    units_per_pack: body.units_per_pack,
    stock_per_anchor_unit: deriveStockPerAnchorUnit(body),
    reference_packs: body.reference_packs,
    reference_stock_quantity: new Prisma.Decimal(body.reference_stock_quantity),
    minimum_order_packs: body.minimum_order_packs ?? null,
    safety_percentage: new Prisma.Decimal(body.safety_percentage ?? DEFAULT_SAFETY_PERCENTAGE),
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

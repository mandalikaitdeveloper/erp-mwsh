import prisma from "../../../../config/prisma.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { NotFoundError, BadRequestError } from "../../../../lib/errors.js";
import { isPrismaNotFoundError, isPrismaForeignKeyError } from "../../../../lib/prisma-errors.js";
import { Prisma } from "@prisma/client";
import type { PaginatedResponse } from "../../../../types/index.js";
import type { RequestFGRecipeDTO, ResponseFGRecipeDTO, QueryFGRecipeDTO } from "./recipe.schema.js";

const FG_RECIPE_INCLUDE = {
    unit: true,
    recipe: {
        include: {
            items: { include: { rm: { include: { unit: true } } } },
        },
    },
} satisfies Prisma.FinishGoodInclude;

type FGWithRecipe = Prisma.FinishGoodGetPayload<{ include: typeof FG_RECIPE_INCLUDE }>;

const mapResponse = (fg: FGWithRecipe): ResponseFGRecipeDTO => ({
    fg_slug: fg.slug,
    fg_code: fg.code,
    fg_name: fg.name,
    fg_unit: fg.unit?.name ?? null,
    description: fg.recipe?.description ?? null,
    items: (fg.recipe?.items ?? []).map((item) => ({
        rm_slug: item.rm.slug,
        rm_name: item.rm.name,
        rm_barcode: item.rm.barcode,
        rm_unit: item.rm.unit?.name ?? null,
        quantity: Number(item.quantity),
        use_size_calc: item.use_size_calc,
    })),
    item_count: fg.recipe?.items.length ?? 0,
    updated_by: fg.recipe?.updated_by ?? null,
    updated_at: fg.recipe?.updated_at ?? fg.updated_at,
});

export const list = async (
    query: QueryFGRecipeDTO,
): Promise<PaginatedResponse<ResponseFGRecipeDTO, QueryFGRecipeDTO>> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 25));

    const conditions: Prisma.Sql[] = [
        Prisma.sql`fg.is_others = false`,
        Prisma.sql`fg.deleted_at IS NULL`,
    ];
    if (query.search) {
        const pattern = `%${query.search}%`;
        conditions.push(Prisma.sql`(fg.name ILIKE ${pattern} OR fg.code ILIKE ${pattern})`);
    }
    const whereSql = Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`;

    // COALESCE(fr.updated_at, fg.updated_at) so FG without a recipe yet sort as
    // "last touched = FG's own updated_at" instead of SQL NULL — Postgres's default
    // NULLS FIRST on DESC would otherwise push every recipe-less FG ahead of FG with
    // an actually-recent recipe edit, inverting the "recently updated first" intent.
    // Prisma's relation `orderBy` can't express NULLS placement on a to-one relation,
    // hence raw SQL for the ordering pass only (detail/upsert/destroy stay pure Prisma).
    const sortBy = query.sortBy ?? "updated_at";
    const sortOrder = query.sortOrder ?? "desc";
    const directionSql = sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    const orderColumnSql =
        sortBy === "fg_name" ? Prisma.sql`fg.name`
        : sortBy === "fg_code" ? Prisma.sql`fg.code`
        : Prisma.sql`COALESCE(fr.updated_at, fg.updated_at)`;

    const countRows = await prisma.$queryRaw<Array<{ total: bigint }>>(Prisma.sql`
        SELECT COUNT(*)::bigint AS total
        FROM "finish_goods" fg
        LEFT JOIN "fg_recipes" fr ON fr.fg_id = fg.id
        ${whereSql}
    `);
    const total = Number(countRows[0]?.total ?? 0);
    const page = Number(query.page ?? 1);
    if (total === 0) return { items: [], total: 0, page, take, query };

    const idRows = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT fg.id
        FROM "finish_goods" fg
        LEFT JOIN "fg_recipes" fr ON fr.fg_id = fg.id
        ${whereSql}
        ORDER BY ${orderColumnSql} ${directionSql}
        LIMIT ${take} OFFSET ${skip}
    `);
    const orderedIds = idRows.map((r) => r.id);

    const rows = await prisma.finishGood.findMany({
        where: { id: { in: orderedIds } },
        include: FG_RECIPE_INCLUDE,
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const ordered = orderedIds
        .map((id) => byId.get(id))
        .filter((row): row is FGWithRecipe => row != null);

    return { items: ordered.map(mapResponse), total, page, take, query };
};

export const detail = async (fgSlug: string): Promise<ResponseFGRecipeDTO> => {
    const fg = await prisma.finishGood.findFirst({
        where: { slug: fgSlug, is_others: false, deleted_at: null },
        include: FG_RECIPE_INCLUDE,
    });
    if (!fg) throw new NotFoundError("FG tidak ditemukan");
    return mapResponse(fg);
};

export const upsert = async (
    fgSlug: string,
    data: RequestFGRecipeDTO,
    actorEmail: string,
): Promise<ResponseFGRecipeDTO> => {
    const fg = await prisma.finishGood.findFirst({
        where: { slug: fgSlug, is_others: false, deleted_at: null },
        select: { id: true },
    });
    if (!fg) throw new NotFoundError("FG tidak ditemukan");

    const rmSlugs = data.items.map((i) => i.rm_slug);
    const rms = await prisma.rawMaterial.findMany({
        where: { slug: { in: rmSlugs }, is_others: false, deleted_at: null },
        select: { id: true, slug: true },
    });
    if (rms.length !== new Set(rmSlugs).size) {
        throw new BadRequestError("Satu atau lebih bahan baku tidak ditemukan atau tidak valid");
    }
    const rmIdBySlug = new Map(rms.map((r) => [r.slug, r.id]));

    try {
        await prisma.$transaction(async (tx) => {
            await tx.fGRecipe.upsert({
                where: { fg_id: fg.id },
                create: { fg_id: fg.id, description: data.description ?? null, updated_by: actorEmail },
                update: { description: data.description ?? null, updated_by: actorEmail },
            });
            await tx.fGRecipeItem.deleteMany({ where: { fg_id: fg.id } });
            await tx.fGRecipeItem.createMany({
                data: data.items.map((item) => ({
                    fg_id: fg.id,
                    rm_id: rmIdBySlug.get(item.rm_slug)!,
                    quantity: Number(item.quantity),
                    use_size_calc: item.use_size_calc ?? false,
                })),
            });
        });
    } catch (err) {
        if (isPrismaForeignKeyError(err)) {
            throw new BadRequestError("Satu atau lebih bahan baku tidak ditemukan atau tidak valid");
        }
        throw err;
    }

    return detail(fgSlug);
};

export const destroy = async (fgSlug: string): Promise<{ message: string }> => {
    const fg = await prisma.finishGood.findFirst({ where: { slug: fgSlug }, select: { id: true } });
    if (!fg) throw new NotFoundError("FG tidak ditemukan");
    try {
        await prisma.fGRecipe.delete({ where: { fg_id: fg.id } });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Resep belum ada utk FG ini");
        throw err;
    }
    return { message: "Resep berhasil dihapus" };
};

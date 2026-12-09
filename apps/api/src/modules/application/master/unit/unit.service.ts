import { Prisma, type Unit } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../../lib/errors.js";
import { isPrismaForeignKeyError, isPrismaNotFoundError, isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import type { QueryUnitDTO, RequestUnitDTO, ResponseUnitDTO } from "./unit.schema.js";

// D05: the keys are the shared enum of the query; each key names its column.
const UNIT_SORT_COLUMN: Record<NonNullable<QueryUnitDTO["sortBy"]>, keyof Prisma.UnitOrderByWithRelationInput> = {
    id: "id", name: "name", slug: "slug",
};

const UNIT_IN_USE_MESSAGE = "Unit masih digunakan oleh item, Finish Good, Raw Material, atau konversi";

// Every relation whose FK restricts a unit delete (BR13): items, finish goods, raw materials,
// conversion base units, and conversion level units (parent or child).
const UNIT_USAGE_COUNT = {
    select: {
        finishGoods: true,
        rawMaterials: true,
        items: true,
        unit_conversions: true,
        parent_conversion_levels: true,
        child_conversion_levels: true,
    },
} satisfies Prisma.UnitCountOutputTypeDefaultArgs;

const isUsed = (counts: Readonly<Record<string, number>>): boolean =>
    Object.values(counts).some((count) => count > 0);

// A parallel write that wins the race fails the delete with an FK error (D14). It is the same 409.
const mapDeleteError = (error: unknown): unknown => {
    if (error instanceof NotFoundError || error instanceof ConflictError) return error;
    if (isPrismaNotFoundError(error)) return new NotFoundError("Unit tidak ditemukan");
    if (isPrismaForeignKeyError(error)) return new ConflictError(UNIT_IN_USE_MESSAGE, "UNIT_IN_USE");
    return error;
};

const mapResponse = (unit: Unit): ResponseUnitDTO => ({
    id: unit.id,
    slug: unit.slug,
    name: unit.name,
});

// BR5: the unit name is unique by its slug. A pre-check and a P2002 from a parallel write give the same 409.
const nameTaken = () =>
    new ConflictError("Nama unit sudah ada", "UNIT_NAME_TAKEN", [
        { path: ["name"], message: "Nama unit sudah ada" },
    ]);

const toSlug = (name: string): string => {
    const slug = normalizeSlug(name);
    if (!slug) throw new BadRequestError("Nama unit harus menghasilkan slug yang valid");
    return slug;
};

const assertSlugFree = async (
    client: Prisma.TransactionClient,
    slug: string,
    excludedId?: number,
): Promise<void> => {
    const taken = await client.unit.findFirst({
        where: { slug, ...(excludedId !== undefined && { NOT: { id: excludedId } }) },
        select: { id: true },
    });
    if (taken) throw nameTaken();
};

export const listUnits = async (
    query: QueryUnitDTO,
): Promise<PaginatedResponse<ResponseUnitDTO, QueryUnitDTO>> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 20));
    const where: Prisma.UnitWhereInput = query.search
        ? { name: { contains: query.search, mode: "insensitive" } }
        : {};
    const sortBy = UNIT_SORT_COLUMN[query.sortBy ?? "name"];
    const sortOrder = query.sortOrder === "desc" ? "desc" : "asc";

    const [items, total] = await Promise.all([
        prisma.unit.findMany({
            where,
            orderBy: [{ [sortBy]: sortOrder }, { slug: "asc" }],
            skip,
            take,
        }),
        prisma.unit.count({ where }),
    ]);

    return {
        items: items.map(mapResponse),
        total,
        page: Number(query.page ?? 1),
        take,
        query,
    };
};

export const list = listUnits;

export const detail = async (id: number): Promise<ResponseUnitDTO> => {
    const unit = await prisma.unit.findUnique({ where: { id } });
    if (!unit) throw new NotFoundError("Unit tidak ditemukan");
    return mapResponse(unit);
};

export const create = async (
    data: RequestUnitDTO,
    _actorEmail: string,
): Promise<ResponseUnitDTO> => {
    try {
        const unit = await prisma.$transaction(async (tx) => {
            const name = data.name.trim();
            const slug = toSlug(name);
            await assertSlugFree(tx, slug);
            return tx.unit.create({ data: { name, slug } });
        });
        return mapResponse(unit);
    } catch (error) {
        if (isPrismaUniqueError(error)) {
            throw nameTaken();
        }
        throw error;
    }
};

export const update = async (
    id: number,
    data: Partial<RequestUnitDTO>,
    _actorEmail: string,
): Promise<ResponseUnitDTO> => {
    try {
        const unit = await prisma.$transaction(async (tx) => {
            const existing = await tx.unit.findUnique({ where: { id } });
            if (!existing) throw new NotFoundError("Unit tidak ditemukan");

            const name = data.name?.trim() ?? existing.name;
            let slug = existing.slug;
            // BR6: a rename to the same slug keeps the stored slug (a legacy `kg-2` stays editable).
            if (data.name !== undefined && toSlug(name) !== normalizeSlug(existing.name)) {
                slug = toSlug(name);
                await assertSlugFree(tx, slug, id);
            }

            return tx.unit.update({ where: { id }, data: { name, slug } });
        });
        return mapResponse(unit);
    } catch (error) {
        if (error instanceof NotFoundError) throw error;
        if (isPrismaNotFoundError(error)) throw new NotFoundError("Unit tidak ditemukan");
        if (isPrismaUniqueError(error)) throw nameTaken();
        throw error;
    }
};

export const remove = async (
    id: number,
    _actorEmail: string,
): Promise<{ deleted: number }> => {
    try {
        return await prisma.$transaction(async (tx) => {
            const unit = await tx.unit.findUnique({
                where: { id },
                select: { id: true, _count: UNIT_USAGE_COUNT },
            });
            if (!unit) throw new NotFoundError("Unit tidak ditemukan");
            if (isUsed(unit._count)) throw new ConflictError(UNIT_IN_USE_MESSAGE, "UNIT_IN_USE");

            await tx.unit.delete({ where: { id } });
            return { deleted: 1 };
        });
    } catch (error) {
        throw mapDeleteError(error);
    }
};

export const bulkRemove = async (
    ids: number[],
    _actorEmail: string,
): Promise<{ deleted: number }> => {
    const uniqueIds = [...new Set(ids)];
    try {
        return await prisma.$transaction(async (tx) => {
            const units = await tx.unit.findMany({
                where: { id: { in: uniqueIds } },
                select: { id: true, _count: UNIT_USAGE_COUNT },
            });
            const foundIds = new Set(units.map((unit) => unit.id));
            const missingId = uniqueIds.find((id) => !foundIds.has(id));
            if (missingId !== undefined) {
                throw new NotFoundError(`Unit #${missingId} tidak ditemukan`);
            }
            if (units.some((unit) => isUsed(unit._count))) {
                throw new ConflictError(UNIT_IN_USE_MESSAGE, "UNIT_IN_USE");
            }

            const result = await tx.unit.deleteMany({ where: { id: { in: uniqueIds } } });
            return { deleted: result.count };
        });
    } catch (error) {
        throw mapDeleteError(error);
    }
};

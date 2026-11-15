import { Prisma, type Unit } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../../lib/errors.js";
import { isPrismaForeignKeyError, isPrismaNotFoundError, isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import type { QueryUnitDTO, RequestUnitDTO, ResponseUnitDTO } from "./unit.schema.js";

const UNIT_SORT_KEYS = new Set(["id", "name", "slug"]);

const mapResponse = (unit: Unit): ResponseUnitDTO => ({
    id: unit.id,
    slug: unit.slug,
    name: unit.name,
});

const generateUniqueSlug = async (
    client: Prisma.TransactionClient,
    name: string,
    excludedId?: number,
): Promise<string> => {
    const base = normalizeSlug(name);
    if (!base) throw new BadRequestError("Nama unit harus menghasilkan slug yang valid");
    let slug = base;
    let counter = 2;

    while (
        await client.unit.findFirst({
            where: { slug, ...(excludedId !== undefined && { NOT: { id: excludedId } }) },
            select: { id: true },
        })
    ) {
        if (counter > 100) {
            throw new BadRequestError("Gagal generate slug unik — terlalu banyak duplikasi");
        }
        slug = `${base}-${counter++}`;
    }

    return slug;
};

export const listUnits = async (
    query: QueryUnitDTO,
): Promise<PaginatedResponse<ResponseUnitDTO, QueryUnitDTO>> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 20));
    const where: Prisma.UnitWhereInput = query.search
        ? { name: { contains: query.search, mode: "insensitive" } }
        : {};
    const sortBy = UNIT_SORT_KEYS.has(String(query.sortBy)) ? query.sortBy! : "name";
    const sortOrder = query.sortOrder === "desc" ? "desc" : "asc";

    const [items, total] = await Promise.all([
        prisma.unit.findMany({
            where,
            orderBy: { [sortBy]: sortOrder },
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
            const slug = await generateUniqueSlug(tx, name);
            return tx.unit.create({ data: { name, slug } });
        });
        return mapResponse(unit);
    } catch (error) {
        if (isPrismaUniqueError(error)) {
            throw new BadRequestError("Slug unit sudah digunakan");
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
            const slug = data.name === undefined
                ? existing.slug
                : await generateUniqueSlug(tx, name, id);

            return tx.unit.update({ where: { id }, data: { name, slug } });
        });
        return mapResponse(unit);
    } catch (error) {
        if (error instanceof NotFoundError) throw error;
        if (isPrismaNotFoundError(error)) throw new NotFoundError("Unit tidak ditemukan");
        if (isPrismaUniqueError(error)) throw new BadRequestError("Slug unit sudah digunakan");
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
                select: { id: true, _count: { select: { items: true } } },
            });
            if (!unit) throw new NotFoundError("Unit tidak ditemukan");
            // items counts Trash rows too: the FK is Restrict (data.md).
            if (unit._count.items > 0) {
                throw new ConflictError("Unit masih digunakan oleh item");
            }

            await tx.unit.delete({ where: { id } });
            return { deleted: 1 };
        });
    } catch (error) {
        if (error instanceof NotFoundError || error instanceof ConflictError) throw error;
        if (isPrismaNotFoundError(error)) throw new NotFoundError("Unit tidak ditemukan");
        // An item took the unit after the count: the Restrict FK still refuses.
        if (isPrismaForeignKeyError(error)) throw new ConflictError("Unit masih digunakan oleh item");
        throw error;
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
                select: { id: true, _count: { select: { items: true } } },
            });
            const foundIds = new Set(units.map((unit) => unit.id));
            const missingId = uniqueIds.find((id) => !foundIds.has(id));
            if (missingId !== undefined) {
                throw new NotFoundError(`Unit #${missingId} tidak ditemukan`);
            }
            const referenced = units.find((unit) => unit._count.items > 0);
            if (referenced) {
                throw new ConflictError("Salah satu unit masih digunakan oleh item");
            }

            const result = await tx.unit.deleteMany({ where: { id: { in: uniqueIds } } });
            return { deleted: result.count };
        });
    } catch (error) {
        if (error instanceof NotFoundError || error instanceof ConflictError) throw error;
        if (isPrismaForeignKeyError(error)) {
            throw new ConflictError("Salah satu unit masih digunakan oleh item");
        }
        throw error;
    }
};

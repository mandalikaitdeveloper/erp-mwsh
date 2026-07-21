import prisma from "../../../../config/prisma.js";
import { ConflictError, NotFoundError } from "../../../../lib/errors.js";
import { isPrismaNotFoundError, isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type {
    RequestDivisionDTO,
    QueryDivisionDTO,
} from "./division.schema.js";

async function assertNameAvailable(name: string, excludeId?: string) {
    const existing = await prisma.division.findFirst({
        where: {
            name: { equals: name, mode: "insensitive" },
            ...(excludeId && { NOT: { id: excludeId } }),
        },
    });
    if (existing) throw new ConflictError("Nama Division sudah digunakan");
}

export async function createDivision(data: RequestDivisionDTO) {
    await assertNameAvailable(data.name);

    const slug = normalizeSlug(data.name);

    try {
        return await prisma.division.create({ data: { name: data.name, slug } });
    } catch (err: unknown) {
        if (isPrismaUniqueError(err))
            throw new ConflictError("Slug sudah digunakan");
        throw err;
    }
}

export async function listDivisions(query: QueryDivisionDTO) {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 20));
    const search = query.search;

    const where = {
        deleted_at: null,
        ...(search && {
            name: { contains: search, mode: "insensitive" as const },
        }),
    };

    const [items, total] = await Promise.all([
        prisma.division.findMany({
            where,
            orderBy: { name: "asc" },
            skip,
            take,
        }),
        prisma.division.count({ where }),
    ]);

    return { items, total, page, take, query };
}

export async function getDivision(id: string) {
    const div = await prisma.division.findFirst({
        where: { id, deleted_at: null },
        select: {
            id:         true,
            name:       true,
            slug:       true,
            created_at: true,
            updated_at: true,
            deleted_at: true,
        },
    });
    if (!div) throw new NotFoundError("Division tidak ditemukan");
    return div;
}

export async function updateDivision(
    id: string,
    data: Partial<RequestDivisionDTO>,
) {
    try {
        return await prisma.$transaction(async (tx) => {
            const div = await tx.division.findFirst({ where: { id, deleted_at: null } });
            if (!div) throw new NotFoundError("Division tidak ditemukan");

            if (data.name) {
                const existing = await tx.division.findFirst({
                    where: { name: { equals: data.name, mode: "insensitive" }, NOT: { id } },
                });
                if (existing) throw new ConflictError("Nama Division sudah digunakan");
            }

            return tx.division.update({ where: { id }, data: { name: data.name } });
        });
    } catch (err) {
        if (err instanceof ConflictError || err instanceof NotFoundError) throw err;
        if (isPrismaUniqueError(err))
            throw new ConflictError("Slug sudah digunakan");
        throw err;
    }
}

export async function changeVisibilitiesDivision(
    id: string,
    action: "hide" | "show",
) {
    try {
        return await prisma.$transaction(async (tx) => {
            const div = await tx.division.findFirst({ where: { id } });
            if (!div) throw new NotFoundError("Division tidak ditemukan");

            if (action === "hide" && div.deleted_at !== null)
                throw new ConflictError("Divisi sudah disembunyikan");
            if (action === "show" && div.deleted_at === null)
                throw new ConflictError("Divisi sudah terlihat");

            if (action === "hide") {
                const accounts = await tx.account.count({ where: { position: { division_id: id } } });
                if (accounts > 0)
                    throw new ConflictError(`Divisi memiliki ${accounts} akun aktif`);
            }

            return tx.division.update({
                where: { id },
                data: { deleted_at: action === "hide" ? new Date() : null },
            });
        });
    } catch (err) {
        if (err instanceof ConflictError || err instanceof NotFoundError) throw err;
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Division tidak ditemukan");
        throw err;
    }
}

export async function hardDeleteDivision(id: string) {
    try {
        return await prisma.$transaction(async (tx) => {
            const div = await tx.division.findFirst({ where: { id } });
            if (!div) throw new NotFoundError("Division tidak ditemukan");

            const positionCount = await tx.position.count({ where: { division_id: id } });
            if (positionCount > 0)
                throw new ConflictError(`Hapus ${positionCount} position dulu sebelum hapus divisi`);

            return tx.division.delete({ where: { id } });
        });
    } catch (err) {
        if (err instanceof ConflictError || err instanceof NotFoundError) throw err;
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Division tidak ditemukan");
        throw err;
    }
}

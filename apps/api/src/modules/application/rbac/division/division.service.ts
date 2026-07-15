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
    await getDivision(id);

    if (data.name) {
        await assertNameAvailable(data.name, id);
    }

    try {
        return await prisma.division.update({ where: { id }, data: { name: data.name } });
    } catch (err: unknown) {
        if (isPrismaUniqueError(err))
            throw new ConflictError("Slug sudah digunakan");
        throw err;
    }
}

export async function changeVisibilitiesDivision(
    id: string,
    action: "hide" | "show",
) {
    const div = await prisma.division.findFirst({ where: { id } });
    if (!div) throw new NotFoundError("Division tidak ditemukan");

    if (action === "hide" && div.deleted_at !== null)
        throw new ConflictError("Divisi sudah disembunyikan");
    if (action === "show" && div.deleted_at === null)
        throw new ConflictError("Divisi sudah terlihat");

    if (action === "hide") {
        // Account has no soft delete — every row (including SUSPENDED) still
        // references its position, so any account blocks hiding the division.
        const accounts = await prisma.account.count({
            where: { position: { division_id: id } },
        });
        if (accounts > 0)
            throw new ConflictError(`Divisi memiliki ${accounts} akun aktif`);
    }

    try {
        return await prisma.division.update({
            where: { id },
            data: { deleted_at: action === "hide" ? new Date() : null },
        });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Division tidak ditemukan");
        throw err;
    }
}

export async function hardDeleteDivision(id: string) {
    // No deleted_at filter — hard delete must work on both visible and hidden divisions
    const div = await prisma.division.findFirst({ where: { id } });
    if (!div) throw new NotFoundError("Division tidak ditemukan");

    const positionCount = await prisma.position.count({
        where: { division_id: id },
    });
    if (positionCount > 0)
        throw new ConflictError(
            `Hapus ${positionCount} position dulu sebelum hapus divisi`,
        );

    try {
        return await prisma.division.delete({ where: { id } });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Division tidak ditemukan");
        throw err;
    }
}

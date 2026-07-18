import prisma from "../../../../config/prisma.js";
import {
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ValidationError,
} from "../../../../lib/errors.js";
import { isPrismaNotFoundError, isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import { isValidPermissionKey } from "../../../../lib/permissions.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { RequestPositionDTO, QueryPositionDTO } from "./position.schema.js";

function assertValidPermissionKeys(permissions: string[]) {
    const invalidKeys = permissions.filter((k) => !isValidPermissionKey(k));
    if (invalidKeys.length > 0)
        throw new ValidationError(`Permission key tidak valid: ${invalidKeys.join(", ")}`);
}

async function assertPositionNameAvailable(name: string, excludeId?: string) {
    const existing = await prisma.position.findFirst({
        where: {
            name: { equals: name, mode: "insensitive" },
            ...(excludeId && { NOT: { id: excludeId } }),
        },
    });
    if (existing) throw new ConflictError("Nama Position sudah digunakan");
}

export async function createPosition(data: RequestPositionDTO) {
    assertValidPermissionKeys(data.permissions ?? []);
    await assertPositionNameAvailable(data.name);

    const slug = normalizeSlug(data.name);

    try {
        return await prisma.position.create({
            data: { ...data, slug },
            include: { division: true },
        });
    } catch (err: unknown) {
        if (isPrismaUniqueError(err)) throw new ConflictError("Slug sudah digunakan");
        throw err;
    }
}

export async function listPositions(query: QueryPositionDTO) {
    const { search, division_id } = query;
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 20));
    const where = {
        deleted_at: null,
        ...(division_id && { division_id }),
        ...(search && { name: { contains: search, mode: "insensitive" as const } }),
    };
    const [items, total] = await Promise.all([
        prisma.position.findMany({
            where,
            include: { division: true },
            orderBy: { name: "asc" },
            skip,
            take,
        }),
        prisma.position.count({ where }),
    ]);
    return { items, total, page, take, query };
}

export async function getPosition(id: string) {
    const pos = await prisma.position.findFirst({
        where: { id, deleted_at: null },
        select: {
            id:          true,
            division_id: true,
            name:        true,
            slug:        true,
            permissions: true,
            is_system:   true,
            created_at:  true,
            updated_at:  true,
            deleted_at:  true,
            division:    { select: { id: true, name: true, slug: true } },
        },
    });
    if (!pos) throw new NotFoundError("Position tidak ditemukan");
    return pos;
}

export async function updatePosition(
    id: string,
    data: Partial<Omit<RequestPositionDTO, "permissions">>,
) {
    await getPosition(id);

    if (data.name) {
        await assertPositionNameAvailable(data.name, id);
    }

    try {
        return await prisma.position.update({ where: { id }, data, include: { division: true } });
    } catch (err: unknown) {
        if (isPrismaUniqueError(err)) throw new ConflictError("Slug sudah digunakan");
        throw err;
    }
}

export async function updatePositionPermissions(id: string, permissions: string[]) {
    await getPosition(id);
    assertValidPermissionKeys(permissions);

    try {
        return await prisma.position.update({
            where: { id },
            data: { permissions },
            include: { division: true },
        });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Position tidak ditemukan");
        throw err;
    }
}

export async function softDeletePosition(id: string) {
    const pos = await getPosition(id);
    if (pos.is_system) throw new ForbiddenError("System position tidak bisa dihapus");

    // Account has no soft delete — any row (including SUSPENDED) still occupies
    // this position and must block removal.
    const activeAccounts = await prisma.account.count({
        where: { position_id: id },
    });
    if (activeAccounts > 0)
        throw new ConflictError(`Position digunakan oleh ${activeAccounts} akun aktif`);

    try {
        return await prisma.position.update({ where: { id }, data: { deleted_at: new Date() } });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Position tidak ditemukan");
        throw err;
    }
}

export async function hardDeletePosition(id: string) {
    // No deleted_at filter — hard delete must work on both visible and soft-deleted positions
    const pos = await prisma.position.findFirst({ where: { id }, include: { division: true } });
    if (!pos) throw new NotFoundError("Position tidak ditemukan");

    if (pos.is_system) throw new ForbiddenError("System position tidak bisa dihapus");

    const activeAccounts = await prisma.account.count({
        where: { position_id: id },
    });
    if (activeAccounts > 0)
        throw new ConflictError(`Position digunakan oleh ${activeAccounts} akun aktif`);

    try {
        return await prisma.position.delete({ where: { id } });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Position tidak ditemukan");
        throw err;
    }
}

export async function assignPositionToAccount(accountId: string, positionId: string) {
    await getPosition(positionId);

    const account = await prisma.account.findFirst({ where: { id: accountId } });
    if (!account) throw new NotFoundError("Account tidak ditemukan");

    try {
        return await prisma.account.update({
            where: { id: accountId },
            data: { position_id: positionId },
            select: { id: true, email: true, position_id: true },
        });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Account tidak ditemukan");
        throw err;
    }
}

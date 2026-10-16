import prisma from "../../../../config/prisma.js";
import {
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ValidationError,
} from "../../../../lib/errors.js";
import {
    isPrismaForeignKeyError,
    isPrismaNotFoundError,
    isPrismaUniqueError,
} from "../../../../lib/prisma-errors.js";
import { isValidPermissionKey } from "../../../../lib/permissions.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { RequestPositionDTO, QueryPositionDTO } from "./position.schema.js";
import type { RequestUser } from "../../../../types/index.js";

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

    const division = await prisma.division.findFirst({
        where: { id: data.division_id, deleted_at: null },
        select: { id: true },
    });
    if (!division) throw new NotFoundError("Division tidak ditemukan");

    const slug = normalizeSlug(data.name);

    try {
        return await prisma.position.create({
            data: { ...data, slug },
            include: { division: true },
        });
    } catch (err: unknown) {
        if (isPrismaUniqueError(err)) throw new ConflictError("Slug sudah digunakan");
        if (isPrismaForeignKeyError(err)) throw new NotFoundError("Division tidak ditemukan");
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
    try {
        return await prisma.$transaction(async (tx) => {
            const pos = await tx.position.findFirst({ where: { id, deleted_at: null } });
            if (!pos) throw new NotFoundError("Position tidak ditemukan");

            if (data.name) {
                const existing = await tx.position.findFirst({
                    where: { name: { equals: data.name, mode: "insensitive" }, NOT: { id } },
                });
                if (existing) throw new ConflictError("Nama Position sudah digunakan");
            }

            if (data.division_id !== undefined) {
                const division = await tx.division.findFirst({
                    where: { id: data.division_id, deleted_at: null },
                    select: { id: true },
                });
                if (!division) throw new NotFoundError("Division tidak ditemukan");
            }

            return tx.position.update({ where: { id }, data, include: { division: true } });
        });
    } catch (err) {
        if (err instanceof ConflictError || err instanceof NotFoundError) throw err;
        if (isPrismaUniqueError(err)) throw new ConflictError("Slug sudah digunakan");
        if (isPrismaForeignKeyError(err)) throw new NotFoundError("Division tidak ditemukan");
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
    try {
        return await prisma.$transaction(async (tx) => {
            const pos = await tx.position.findFirst({ where: { id, deleted_at: null }, include: { division: true } });
            if (!pos) throw new NotFoundError("Position tidak ditemukan");
            if (pos.is_system) throw new ForbiddenError("System position tidak bisa dihapus");

            const activeAccounts = await tx.account.count({ where: { position_id: id } });
            if (activeAccounts > 0)
                throw new ConflictError(`Position digunakan oleh ${activeAccounts} akun aktif`);

            return tx.position.update({ where: { id }, data: { deleted_at: new Date() } });
        });
    } catch (err) {
        if (err instanceof ConflictError || err instanceof NotFoundError || err instanceof ForbiddenError) throw err;
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Position tidak ditemukan");
        throw err;
    }
}

export async function hardDeletePosition(id: string) {
    try {
        return await prisma.$transaction(async (tx) => {
            const pos = await tx.position.findFirst({ where: { id }, include: { division: true } });
            if (!pos) throw new NotFoundError("Position tidak ditemukan");
            if (pos.is_system) throw new ForbiddenError("System position tidak bisa dihapus");

            const activeAccounts = await tx.account.count({ where: { position_id: id } });
            if (activeAccounts > 0)
                throw new ConflictError(`Position digunakan oleh ${activeAccounts} akun aktif`);

            return tx.position.delete({ where: { id } });
        });
    } catch (err) {
        if (err instanceof ConflictError || err instanceof NotFoundError || err instanceof ForbiddenError) throw err;
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Position tidak ditemukan");
        throw err;
    }
}

// Same rule as user.service `isProtected`; duplicated because cross-feature service imports are banned (S1).
function isProtectedPosition(position: { slug: string; is_system: boolean }): boolean {
    return position.slug === "developer" || position.is_system;
}

export async function assignPositionToAccount(
    accountId: string,
    positionId: string,
    actor: Pick<RequestUser, "id" | "is_system">,
) {
    if (accountId === actor.id) throw new ForbiddenError("Tidak dapat mengubah posisi akun sendiri");

    const position = await getPosition(positionId);

    try {
        return await prisma.$transaction(async (tx) => {
            // Lock the row so the protection check and the update see the same Position.
            await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM accounts WHERE id = ${accountId} FOR UPDATE`;
            const account = await tx.account.findFirst({
                where: { id: accountId },
                select: { position: { select: { slug: true, is_system: true } } },
            });
            if (!account) throw new NotFoundError("Account tidak ditemukan");

            if (!actor.is_system && (isProtectedPosition(position) || isProtectedPosition(account.position)))
                throw new ForbiddenError("Posisi Developer atau System hanya dapat dikelola oleh akun System");

            const updated = await tx.account.update({
                where: { id: accountId },
                data: { position_id: positionId },
                select: { id: true, email: true, position_id: true },
            });
            await tx.refreshToken.updateMany({
                where: { account_id: accountId, revoked_at: null },
                data: { revoked_at: new Date() },
            });
            return updated;
        });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Account tidak ditemukan");
        throw err;
    }
}

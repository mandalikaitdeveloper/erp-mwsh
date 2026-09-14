import prisma from "../../../config/prisma.js";
import {
    NotFoundError,
    ForbiddenError,
    ConflictError,
} from "../../../lib/errors.js";
import {
    isPrismaUniqueError,
    isPrismaNotFoundError,
    isPrismaForeignKeyError,
} from "../../../lib/prisma-errors.js";
import { hashPassword } from "../../../lib/password.js";
import { GetPagination } from "../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../types/index.js";
import type { Prisma } from "@prisma/client";
import type {
    QueryUserDTO,
    RequestUserDTO,
    ResponseUserDTO,
} from "./user.schema.js";
import type { ResponsePositionOptionDTO } from "@erp/shared/rbac/position/position-options.schema";

// ── constants ─────────────────────────────────────────────────────────────────

const POSITION_SELECT = {
    id: true,
    name: true,
    slug: true,
    is_system: true,
} satisfies Prisma.PositionSelect;
const PROFILE_SELECT = {
    first_name: true,
    last_name: true,
    photo: true,
    phone: true,
    whatsapp: true,
} satisfies Prisma.UserSelect;

// ── exports ───────────────────────────────────────────────────────────────────

export async function list(
    query: QueryUserDTO,
    actorId: string,
): Promise<PaginatedResponse<ResponseUserDTO, QueryUserDTO>> {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 20));
    const search = query.search;
    const position_id = query.position_id;
    const status = query.status;
    const where: Prisma.AccountWhereInput = {
        id: { not: actorId },
        position: { slug: { not: "developer" } },
        ...(status && { status: status as import("@prisma/client").STATUS }),
        ...(position_id && { position_id }),
        ...(search && {
            OR: [
                {
                    user: {
                        first_name: { contains: search, mode: "insensitive" },
                    },
                },
                {
                    user: {
                        last_name: { contains: search, mode: "insensitive" },
                    },
                },
                { email: { contains: search, mode: "insensitive" } },
            ],
        }),
    };

    const [items, total] = await Promise.all([
        prisma.account.findMany({
            where,
            orderBy: { created_at: "desc" },
            skip,
            take,
            include: {
                position: { select: POSITION_SELECT },
                user: { select: PROFILE_SELECT },
            },
        }),
        prisma.account.count({ where }),
    ]);

    return {
        items: items.map((a) => ({
            id: a.id,
            email: a.email,
            status: a.status,
            is_restricted: isProtected(a.position),
            position: {
                id: a.position.id,
                name: a.position.name,
                slug: a.position.slug,
                is_system: a.position.is_system,
            },
            profile: {
                first_name: a.user?.first_name ?? "",
                last_name: a.user?.last_name ?? null,
                photo: a.user?.photo ?? null,
                phone: a.user?.phone ?? null,
                whatsapp: a.user?.whatsapp ?? null,
            },
            created_at: a.created_at,
            updated_at: a.updated_at,
        })),
        total,
        page,
        take,
        query, // echo-back — FE uses this to restore filter state (list SOP)
    };
}

export async function listPositionOptions(): Promise<ResponsePositionOptionDTO[]> {
    return prisma.position.findMany({
        where: { deleted_at: null },
        select: POSITION_SELECT,
        orderBy: { name: "asc" },
    });
}

export async function getById(id: string): Promise<ResponseUserDTO> {
    const account = await prisma.account.findFirst({
        where: { id },
        include: {
            position: { select: POSITION_SELECT },
            user: { select: PROFILE_SELECT },
        },
    });
    if (!account) throw new NotFoundError("User tidak ditemukan");

    return {
        id: account.id,
        email: account.email,
        status: account.status,
        is_restricted: isProtected(account.position),
        position: {
            id: account.position.id,
            name: account.position.name,
            slug: account.position.slug,
            is_system: account.position.is_system,
        },
        profile: {
            first_name: account.user?.first_name ?? "",
            last_name: account.user?.last_name ?? null,
            photo: account.user?.photo ?? null,
            phone: account.user?.phone ?? null,
            whatsapp: account.user?.whatsapp ?? null,
        },
        created_at: account.created_at,
        updated_at: account.updated_at,
    };
}

export async function create(
    data: Omit<RequestUserDTO, "status">,
): Promise<ResponseUserDTO> {
    const position = await prisma.position.findUnique({
        where: { id: data.position_id, deleted_at: null },
    });
    if (!position) throw new NotFoundError("Posisi tidak ditemukan");
    assertAssignablePosition(position);

    const hashedPw = await hashPassword(data.password);

    try {
        const result = await prisma.$transaction(async (tx) => {
            const acc = await tx.account.create({
                data: {
                    email: data.email,
                    password: hashedPw,
                    status: "ACTIVE",
                    position_id: data.position_id,
                },
                include: { position: { select: POSITION_SELECT } },
            });
            const user = await tx.user.create({
                data: {
                    account_id: acc.id,
                    first_name: data.first_name,
                    last_name: data.last_name ?? null,
                },
            });
            return { acc, user };
        });

        return {
            id: result.acc.id,
            email: result.acc.email,
            status: result.acc.status,
            is_restricted: isProtected(result.acc.position),
            position: {
                id: result.acc.position.id,
                name: result.acc.position.name,
                slug: result.acc.position.slug,
                is_system: result.acc.position.is_system,
            },
            profile: {
                first_name: result.user.first_name,
                last_name: result.user.last_name,
                photo: null,
                phone: null,
                whatsapp: null,
            },
            created_at: result.acc.created_at,
            updated_at: result.acc.updated_at,
        };
    } catch (err) {
        if (isPrismaUniqueError(err))
            throw new ConflictError("Email sudah digunakan");
        throw err;
    }
}

export async function update(
    id: string,
    data: Partial<RequestUserDTO>,
    actorId?: string,
): Promise<ResponseUserDTO> {
    await fetchManageable(id, actorId);

    const { first_name, last_name } = data;

    try {
      const result = await prisma.$transaction(async (tx) => {
        await tx.user.upsert({
            where: { account_id: id },
            create: { account_id: id, first_name: first_name ?? "", last_name: last_name ?? null },
            update: { first_name, last_name },
        });
        const account = await tx.account.update({
            where: { id },
            data: { updated_at: new Date() },
            include: {
                position: { select: POSITION_SELECT },
                user: { select: PROFILE_SELECT },
            },
        });
        return account;
      });

      return {
        id: result.id,
        email: result.email,
        status: result.status,
        is_restricted: isProtected(result.position),
        position: {
            id: result.position.id,
            name: result.position.name,
            slug: result.position.slug,
            is_system: result.position.is_system,
        },
        profile: {
            first_name: result.user?.first_name ?? "",
            last_name: result.user?.last_name ?? null,
            photo: result.user?.photo ?? null,
            phone: result.user?.phone ?? null,
            whatsapp: result.user?.whatsapp ?? null,
        },
        created_at: result.created_at,
        updated_at: result.updated_at,
      };
    } catch (err) {
      if (isPrismaNotFoundError(err)) throw new NotFoundError("User tidak ditemukan");
      if (isPrismaForeignKeyError(err)) throw new ConflictError("User tidak dapat diperbarui");
      throw err;
    }
}

export async function changePosition(
    id: string,
    data: Pick<RequestUserDTO, "position_id">,
    actorId?: string,
): Promise<ResponseUserDTO> {
    await fetchManageable(id, actorId);

    const newPos = await prisma.position.findFirst({
        where: { id: data.position_id, deleted_at: null },
    });
    if (!newPos) throw new NotFoundError("Posisi tidak ditemukan");
    assertAssignablePosition(newPos);

    try {
    const result = await prisma.$transaction(async (tx) => {
        const acc = await tx.account.update({
            where: { id },
            data: { position_id: data.position_id },
            include: {
                position: { select: POSITION_SELECT },
                user: { select: PROFILE_SELECT },
            },
        });
        await revokeAllTokens(tx, id);
        return acc;
    });

    return {
        id: result.id,
        email: result.email,
        status: result.status,
        is_restricted: isProtected(result.position),
        position: {
            id: result.position.id,
            name: result.position.name,
            slug: result.position.slug,
            is_system: result.position.is_system,
        },
        profile: {
            first_name: result.user?.first_name ?? "",
            last_name: result.user?.last_name ?? null,
            photo: result.user?.photo ?? null,
            phone: result.user?.phone ?? null,
            whatsapp: result.user?.whatsapp ?? null,
        },
        created_at: result.created_at,
        updated_at: result.updated_at,
    };
    } catch (err) {
      if (isPrismaNotFoundError(err)) throw new NotFoundError("User tidak ditemukan");
      if (isPrismaForeignKeyError(err)) throw new ConflictError("Posisi tidak dapat ditetapkan");
      throw err;
    }
}

export async function changeStatus(
    id: string,
    data: Pick<RequestUserDTO, "status">,
    actorId?: string,
): Promise<ResponseUserDTO> {
    await fetchManageable(id, actorId);

    try {
    const result = await prisma.$transaction(async (tx) => {
        const current = await tx.account.findUnique({
            where: { id },
            select: { id: true, status: true },
        });
        if (!current) throw new NotFoundError("User tidak ditemukan");

        const acc = await tx.account.update({
            where: { id },
            data: { status: data.status, updated_at: new Date() },
            include: {
                position: { select: POSITION_SELECT },
                user: { select: PROFILE_SELECT },
            },
        });
        if (data.status === "SUSPENDED") {
            await revokeAllTokens(tx, id);
        }
        return acc;
    });

    return {
        id: result.id,
        email: result.email,
        status: result.status,
        is_restricted: isProtected(result.position),
        position: {
            id: result.position.id,
            name: result.position.name,
            slug: result.position.slug,
            is_system: result.position.is_system,
        },
        profile: {
            first_name: result.user?.first_name ?? "",
            last_name: result.user?.last_name ?? null,
            photo: result.user?.photo ?? null,
            phone: result.user?.phone ?? null,
            whatsapp: result.user?.whatsapp ?? null,
        },
        created_at: result.created_at,
        updated_at: result.updated_at,
    };
    } catch (err) {
      if (isPrismaNotFoundError(err)) throw new NotFoundError("User tidak ditemukan");
      throw err;
    }
}

export async function resetPassword(id: string, newPassword: string, actorId?: string): Promise<{ success: true }> {
    await fetchManageable(id, actorId);

    const hashedPw = await hashPassword(newPassword);

    try { await prisma.$transaction(async (tx) => {
        await tx.account.update({ where: { id }, data: { password: hashedPw } });
        await revokeAllTokens(tx, id);
    }); } catch (err) {
      if (isPrismaNotFoundError(err)) throw new NotFoundError("User tidak ditemukan");
      throw err;
    }

    return { success: true };
}

export async function hardDelete(id: string, actorId?: string): Promise<{ message: string }> {
    if (actorId && id === actorId) throw new ForbiddenError("Tidak dapat mengelola akun sendiri");
    const account = await prisma.account.findFirst({
        where: { id, status: "SUSPENDED" },
        include: { position: { select: { slug: true, is_system: true } } },
    });
    if (!account) {
        const live = await prisma.account.findFirst({
            where: { id },
            select: { id: true },
        });
        if (live) {
            throw new ConflictError(
                "User harus di-suspend terlebih dahulu",
            );
        }
        throw new NotFoundError("User tidak ditemukan");
    }
    if (isProtected(account.position)) {
        throw new ForbiddenError(
            "Tidak dapat mengelola user dengan posisi Developer atau System",
        );
    }

    // Re-check status atomically — a concurrent unsuspend between the guard
    // above and this delete must not purge an active account (TOCTOU).
    const deleted = await prisma.account.deleteMany({
        where: { id, status: "SUSPENDED" },
    });
    if (deleted.count === 0) throw new NotFoundError("User tidak ditemukan");
    return { message: "User permanently deleted" };
}

// ── private helpers ───────────────────────────────────────────────────────────

function isProtected(position: { slug: string; is_system: boolean }): boolean {
    return position.slug === "developer" || position.is_system;
}

function assertAssignablePosition(position: { slug: string; is_system: boolean }): void {
    if (isProtected(position)) {
        throw new ForbiddenError("Posisi Developer atau System hanya dapat ditetapkan melalui RBAC");
    }
}

async function revokeAllTokens(
    tx: Prisma.TransactionClient,
    accountId: string,
): Promise<void> {
    await tx.refreshToken.updateMany({
        where: { account_id: accountId, revoked_at: null },
        data: { revoked_at: new Date() },
    });
}

async function fetchManageable(id: string, actorId?: string) {
    if (actorId && id === actorId) throw new ForbiddenError("Tidak dapat mengelola akun sendiri");
    const account = await prisma.account.findFirst({
        where: { id },
        include: { position: { select: POSITION_SELECT } },
    });
    if (!account) throw new NotFoundError("User tidak ditemukan");
    if (isProtected(account.position)) {
        throw new ForbiddenError(
            "Tidak dapat mengelola user dengan posisi Developer atau System",
        );
    }
    return account;
}

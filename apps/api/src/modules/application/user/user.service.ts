import prisma from "../../../config/prisma.js";
import {
    NotFoundError,
    ForbiddenError,
    ConflictError,
} from "../../../lib/errors.js";
import { isPrismaUniqueError, isPrismaNotFoundError } from "../../../lib/prisma-errors.js";
import { hashPassword } from "../../../lib/password.js";
import type { Prisma } from "@prisma/client";
import type {
    QueryUserDTO,
    RequestUserDTO,
    ResponseUserDTO,
} from "./user.schema.js";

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
): Promise<{
    items: Array<ResponseUserDTO>;
    total: number;
    page: number;
    take: number;
}> {
    const page = (query.page as number) ?? 1;
    const take = (query.take as number) ?? 20;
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
            skip: (page - 1) * take,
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
    };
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
): Promise<ResponseUserDTO> {
    await fetchManageable(id);

    const { first_name, last_name } = data;

    const result = await prisma.$transaction(async (tx) => {
        await tx.user.update({
            where: { account_id: id },
            data: { first_name, last_name },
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
}

export async function changePosition(
    id: string,
    data: Pick<RequestUserDTO, "position_id">,
): Promise<ResponseUserDTO> {
    await fetchManageable(id);

    const newPos = await prisma.position.findFirst({
        where: { id: data.position_id, deleted_at: null },
    });
    if (!newPos) throw new NotFoundError("Posisi tidak ditemukan");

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
}

export async function changeStatus(
    id: string,
    data: Pick<RequestUserDTO, "status">,
): Promise<ResponseUserDTO> {
    await fetchManageable(id);

    const result = await prisma.$transaction(async (tx) => {
        const acc = await tx.account.update({
            where: { id },
            data: { status: data.status },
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
}

export async function resetPassword(id: string, newPassword: string): Promise<{ success: true }> {
    await fetchManageable(id);

    const hashedPw = await hashPassword(newPassword);

    await prisma.$transaction(async (tx) => {
        await tx.account.update({ where: { id }, data: { password: hashedPw } });
        await revokeAllTokens(tx, id);
    });

    return { success: true };
}

export async function hardDelete(id: string): Promise<{ message: string }> {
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

export async function suspend(id: string): Promise<ResponseUserDTO> {
    await fetchManageable(id);

    return prisma.$transaction(async (tx) => {
        const result = await tx.account.update({
            where: { id },
            data: { status: "SUSPENDED", updated_at: new Date() },
            include: {
                position: { select: POSITION_SELECT },
                user: { select: PROFILE_SELECT },
            },
        });
        await revokeAllTokens(tx, id);
        return mapResponse(result);
    });
}

export async function unsuspend(id: string): Promise<ResponseUserDTO> {
    const account = await prisma.account.findFirst({
        where: { id, status: "SUSPENDED" },
        include: { position: { select: POSITION_SELECT } },
    });
    if (!account) throw new NotFoundError("User tidak ditemukan atau tidak dalam status Suspend");
    if (isProtected(account.position)) {
        throw new ForbiddenError(
            "Tidak dapat mengelola user dengan posisi Developer atau System",
        );
    }

    try {
        const result = await prisma.account.update({
            where: { id },
            data: { status: "ACTIVE", updated_at: new Date() },
            include: {
                position: { select: POSITION_SELECT },
                user: { select: PROFILE_SELECT },
            },
        });
        return mapResponse(result);
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("User tidak ditemukan");
        throw err;
    }
}

// ── private helpers ───────────────────────────────────────────────────────────

function mapResponse(result: {
    id: string;
    email: string;
    status: import("@prisma/client").STATUS;
    position: { id: string; name: string; slug: string; is_system: boolean };
    user: { first_name: string; last_name: string | null; photo: string | null; phone: string | null; whatsapp: string | null } | null;
    created_at: Date;
    updated_at: Date;
}): ResponseUserDTO {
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
}

function isProtected(position: { slug: string; is_system: boolean }): boolean {
    return position.slug === "developer" || position.is_system;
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

async function fetchManageable(id: string) {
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

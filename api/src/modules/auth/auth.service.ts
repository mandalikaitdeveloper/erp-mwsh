import prisma from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { hashPassword, verifyPassword } from "../../lib/password.js";
import {
    encryptAccess,
    encryptRefresh,
    decryptRefresh,
    newJti,
    newFamilyId,
} from "../../lib/paseto.js";
import { ConflictError, UnauthorizedError, TooManyRequestsError } from "../../lib/errors.js";
import { redisClient } from "../../config/redis.js";
import type { RequestRegisterDTO, RequestLoginDTO, DeviceMeta } from "./auth.schema.js";

const LOGIN_ATTEMPT_MAX = 10;
const LOGIN_ATTEMPT_WINDOW_SEC = 900; // 15 minutes

const DEFAULT_POSITION_SLUG = "staff";

export async function register(input: RequestRegisterDTO) {
    const hashed = await hashPassword(input.password);

    const position = await prisma.position.findUniqueOrThrow({ where: { slug: DEFAULT_POSITION_SLUG } });

    try {
        const account = await prisma.$transaction(async (tx) => {
            const acc = await tx.account.create({
                data: {
                    email: input.email,
                    password: hashed,
                    status: "ACTIVE",
                    position_id: position.id,
                },
            });
            const user = await tx.user.create({
                data: {
                    account_id: acc.id,
                    first_name: input.first_name,
                    last_name: input.last_name ?? null,
                },
            });
            return { acc, user };
        });

        return {
            account: {
                id: account.acc.id,
                email: account.acc.email,
                status: account.acc.status,
                created_at: account.acc.created_at.toISOString(),
                user: {
                    first_name: account.user.first_name,
                    last_name: account.user.last_name,
                },
            },
        };
    } catch (err: unknown) {
        if (
            typeof err === "object" &&
            err !== null &&
            "code" in err &&
            (err as { code: string }).code === "P2002"
        ) {
            throw new ConflictError("Email already registered");
        }
        throw err;
    }
}

export async function login(input: RequestLoginDTO, device: DeviceMeta) {
    // H1: Per-email brute-force protection
    const attemptKey = `login_attempts:${input.email}`;
    const attempts = await redisClient.incr(attemptKey);
    if (attempts === 1) await redisClient.expire(attemptKey, LOGIN_ATTEMPT_WINDOW_SEC);
    if (attempts > LOGIN_ATTEMPT_MAX) {
        throw new TooManyRequestsError("Too many login attempts. Try again later.");
    }

    const account = await prisma.account.findUnique({
        where: { email: input.email },
        include: {
            position: { select: { slug: true, permissions: true, is_system: true } },
            user: true,
        },
    });

    if (!account || account.deleted_at !== null) {
        throw new UnauthorizedError("Invalid credentials");
    }

    // C1+L1: Check status before password verify — fail fast, no status enumeration
    if (account.status !== "ACTIVE") {
        throw new UnauthorizedError("Invalid credentials");
    }

    const valid = await verifyPassword(account.password, input.password);
    if (!valid) throw new UnauthorizedError("Invalid credentials");

    // Reset attempt counter on successful login
    await redisClient.del(attemptKey);

    const jti = newJti();
    const familyId = newFamilyId();
    const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_SEC * 1000);

    await prisma.refreshToken.create({
        data: {
            jti,
            family_id: familyId,
            account_id: account.id,
            expires_at: expiresAt,
            user_agent: device.userAgent,
            ip: device.ip,
        },
    });

    const perms = account.position.permissions;

    const [accessToken, refreshToken] = await Promise.all([
        encryptAccess({ sub: account.id, role: account.position.slug, perms, is_system: account.position.is_system, email: account.email }),
        encryptRefresh({ sub: account.id, jti, fid: familyId }),
    ]);

    return {
        user: {
            id: account.id,
            email: account.email,
            status: account.status,
            role: account.position.slug,
            permissions: perms,
            profile: {
                first_name: account.user?.first_name ?? "",
                last_name: account.user?.last_name ?? null,
                photo: account.user?.photo ?? null,
            },
        },
        accessToken,
        refreshToken,
        accessTokenExpiresIn: env.ACCESS_TOKEN_TTL_SEC,
        refreshTokenExpiresIn: env.REFRESH_TOKEN_TTL_SEC,
    };
}

export async function refresh(rawToken: string | undefined, device: DeviceMeta) {
    if (!rawToken) throw new UnauthorizedError("Refresh token required");

    let claims: Awaited<ReturnType<typeof decryptRefresh>>;
    try {
        claims = await decryptRefresh(rawToken);
    } catch {
        throw new UnauthorizedError("Invalid refresh token");
    }

    const record = await prisma.refreshToken.findUnique({ where: { jti: claims.jti } });
    if (!record) throw new UnauthorizedError("Refresh token not recognized");

    // M5: Use <= to avoid rejecting valid tokens at exact expiry boundary (clock skew)
    if (record.expires_at <= new Date()) {
        throw new UnauthorizedError("Refresh token expired");
    }

    const newJtiValue = newJti();
    const newExpiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_SEC * 1000);

    let reuseDetected = false;

    // C2: Atomic rotate inside $transaction — prevents TOCTOU race on concurrent refresh requests.
    // updateMany guards on revoked_at/replaced_by_id; count=0 means token already used → reuse.
    await prisma.$transaction(async (tx) => {
        const revoked = await tx.refreshToken.updateMany({
            where: { jti: claims.jti, revoked_at: null, replaced_by_id: null },
            data: { revoked_at: new Date() },
        });
        if (revoked.count === 0) {
            await tx.refreshToken.updateMany({
                where: { family_id: claims.fid, revoked_at: null },
                data: { revoked_at: new Date() },
            });
            reuseDetected = true;
            return;
        }
        const created = await tx.refreshToken.create({
            data: {
                jti: newJtiValue,
                family_id: claims.fid,
                account_id: record.account_id,
                expires_at: newExpiresAt,
                user_agent: device.userAgent,
                ip: device.ip,
            },
        });
        await tx.refreshToken.update({
            where: { id: record.id },
            data: { replaced_by_id: created.id },
        });
        return created;
    });

    if (reuseDetected) {
        throw new UnauthorizedError("Refresh token reuse detected");
    }

    // Fetch current position + permissions for new access token
    const account = await prisma.account.findUniqueOrThrow({
        where: { id: record.account_id },
        include: { position: { select: { slug: true, permissions: true, is_system: true } } },
    });

    if (account.deleted_at !== null || account.status !== "ACTIVE") {
        await prisma.refreshToken.updateMany({
            where: { family_id: claims.fid, revoked_at: null },
            data: { revoked_at: new Date() },
        });
        throw new UnauthorizedError("Invalid credentials");
    }

    const perms = account.position.permissions;

    const [accessToken, refreshToken] = await Promise.all([
        encryptAccess({ sub: account.id, role: account.position.slug, perms, is_system: account.position.is_system, email: account.email }),
        encryptRefresh({ sub: account.id, jti: newJtiValue, fid: claims.fid }),
    ]);

    return {
        accessToken,
        refreshToken,
        accessTokenExpiresIn: env.ACCESS_TOKEN_TTL_SEC,
        refreshTokenExpiresIn: env.REFRESH_TOKEN_TTL_SEC,
    };
}

export async function logout(rawToken: string | undefined): Promise<string | undefined> {
    if (!rawToken) return;
    // M3: Only catch decode errors — DB failures must propagate (user must know logout failed)
    let payload: Awaited<ReturnType<typeof decryptRefresh>>;
    try {
        payload = await decryptRefresh(rawToken);
    } catch {
        return; // Invalid token — treat as already logged out
    }
    const account = await prisma.account.findUnique({ where: { id: payload.sub } });
    // C3: Revoke (soft-delete) instead of hard-delete — preserves audit trail
    await prisma.refreshToken.updateMany({
        where: { family_id: payload.fid, revoked_at: null },
        data: { revoked_at: new Date() },
    });
    return account?.email;
}

export async function me(sub: string) {
    const account = await prisma.account.findUnique({
        where: { id: sub },
        include: {
            user: true,
            position: { select: { slug: true, permissions: true } },
        },
    });

    if (!account || account.deleted_at !== null || account.status !== "ACTIVE") {
        throw new UnauthorizedError("Invalid credentials");
    }

    const perms = account.position.permissions;

    return {
        account: {
            id: account.id,
            email: account.email,
            status: account.status,
            role: account.position.slug,
            permissions: perms,
            profile: {
                first_name: account.user?.first_name ?? "",
                last_name: account.user?.last_name ?? null,
                photo: account.user?.photo ?? null,
            },
            created_at: account.created_at.toISOString(),
        },
    };
}

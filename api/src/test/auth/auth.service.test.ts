import { describe, test, expect, beforeAll } from "bun:test";
import prisma from "../../config/prisma.js";
import { decryptRefresh } from "../../lib/paseto.js";
import { register, login, refresh, logout, me } from "../../modules/auth/auth.service.js";

const device = { ip: "127.0.0.1", userAgent: "bun-test/1.0" };
let staffRoleId: string;

beforeAll(async () => {
    const role = await prisma.position.findUnique({ where: { slug: "staff" } });
    if (!role) throw new Error("STAFF position not found — run seed first");
    staffRoleId = role.id;
});

// ── register ──────────────────────────────────────────────────────────
describe("register", () => {
    test("creates account + user and returns account data", async () => {
        const result = await register({
            email: "reg1@example.com",
            password: "Password1!",
            first_name: "Alice",
        });
        expect(result.account.email).toBe("reg1@example.com");
        expect(result.account.status).toBe("ACTIVE");
        expect(result.account.user.first_name).toBe("Alice");
        expect(result.account.user.last_name).toBeNull();
    });

    test("creates account with last_name", async () => {
        const result = await register({
            email: "reg2@example.com",
            password: "Password1!",
            first_name: "Bob",
            last_name: "Smith",
        });
        expect(result.account.user.last_name).toBe("Smith");
    });

    test("throws ConflictError on duplicate email", async () => {
        await register({ email: "dup@example.com", password: "Password1!", first_name: "Dup" });
        expect(
            register({ email: "dup@example.com", password: "Password1!", first_name: "Dup2" }),
        ).rejects.toThrow("Email already registered");
    });
});

// ── login ─────────────────────────────────────────────────────────────
describe("login", () => {
    test("returns user + token pair on valid credentials", async () => {
        await register({
            email: "login1@example.com",
            password: "Password1!",
            first_name: "Login",
        });
        const result = await login({ email: "login1@example.com", password: "Password1!" }, device);
        expect(result.user.email).toBe("login1@example.com");
        expect(result.accessToken).toMatch(/^v3\.local\./);
        expect(result.refreshToken).toMatch(/^v3\.local\./);
        expect(result.accessTokenExpiresIn).toBe(900);
        expect(result.refreshTokenExpiresIn).toBe(2592000);
    });

    test("throws UnauthorizedError on wrong password", async () => {
        await register({ email: "login2@example.com", password: "Password1!", first_name: "X" });
        expect(
            login({ email: "login2@example.com", password: "WrongPass2@" }, device),
        ).rejects.toThrow("Invalid credentials");
    });

    test("throws UnauthorizedError on unknown email", () => {
        expect(
            login({ email: "nobody@example.com", password: "Password1!" }, device),
        ).rejects.toThrow("Invalid credentials");
    });

    test("throws ForbiddenError when account is SUSPENDED", async () => {
        await register({ email: "suspended@example.com", password: "Password1!", first_name: "S" });
        await prisma.account.update({
            where: { email: "suspended@example.com" },
            data: { status: "SUSPENDED" },
        });
        expect(
            login({ email: "suspended@example.com", password: "Password1!" }, device),
        ).rejects.toThrow("Invalid credentials");
    });

    test("throws UnauthorizedError when account is soft-deleted", async () => {
        await register({ email: "deleted@example.com", password: "Password1!", first_name: "D" });
        await prisma.account.update({
            where: { email: "deleted@example.com" },
            data: { deleted_at: new Date() },
        });
        expect(
            login({ email: "deleted@example.com", password: "Password1!" }, device),
        ).rejects.toThrow("Invalid credentials");
    });
});

// ── refresh ───────────────────────────────────────────────────────────
describe("refresh", () => {
    test("rotates refresh token and returns new token pair", async () => {
        await register({ email: "ref1@example.com", password: "Password1!", first_name: "R" });
        const { refreshToken: rt1 } = await login(
            { email: "ref1@example.com", password: "Password1!" },
            device,
        );
        const result = await refresh(rt1, device);
        expect(result.accessToken).toMatch(/^v3\.local\./);
        expect(result.refreshToken).toMatch(/^v3\.local\./);
        expect(result.refreshToken).not.toBe(rt1);
    });

    test("throws UnauthorizedError when called without token", () => {
        expect(refresh(undefined, device)).rejects.toThrow("Refresh token required");
    });

    test("throws UnauthorizedError on unknown jti", () => {
        const garbage = "v3.local.garbage";
        expect(refresh(garbage, device)).rejects.toThrow();
    });

    test("throws on reuse detection and revokes entire family", async () => {
        await register({ email: "reuse@example.com", password: "Password1!", first_name: "Reuse" });
        const { refreshToken: rt1 } = await login(
            { email: "reuse@example.com", password: "Password1!" },
            device,
        );
        const { refreshToken: rt2 } = await refresh(rt1, device);
        // rt1 is now replaced — using it again triggers reuse detection
        expect(refresh(rt1, device)).rejects.toThrow("Refresh token reuse detected");
        // rt2 should also be revoked now (entire family revoked)
        expect(refresh(rt2, device)).rejects.toThrow();
    });

    test("throws on expired refresh token", async () => {
        await register({ email: "expired@example.com", password: "Password1!", first_name: "E" });
        const { refreshToken: rt } = await login(
            { email: "expired@example.com", password: "Password1!" },
            device,
        );
        // Force expire the token in DB
        const claims = await decryptRefresh(rt);
        await prisma.refreshToken.update({
            where: { jti: claims.jti },
            data: { expires_at: new Date(Date.now() - 1000) },
        });
        expect(refresh(rt, device)).rejects.toThrow("Refresh token expired");
    });

    test("throws UnauthorizedError when account is SUSPENDED and revokes family", async () => {
        await register({ email: "ref_susp@example.com", password: "Password1!", first_name: "S" });
        const { refreshToken: rt } = await login(
            { email: "ref_susp@example.com", password: "Password1!" },
            device,
        );
        await prisma.account.update({
            where: { email: "ref_susp@example.com" },
            data: { status: "SUSPENDED" },
        });
        await expect(refresh(rt, device)).rejects.toThrow("Invalid credentials");
        // Verify family is revoked
        const claims = await decryptRefresh(rt);
        const tokens = await prisma.refreshToken.findMany({
            where: { family_id: claims.fid, revoked_at: null }
        });
        expect(tokens.length).toBe(0);
    });

    test("throws UnauthorizedError when account is soft-deleted and revokes family", async () => {
        await register({ email: "ref_del@example.com", password: "Password1!", first_name: "D" });
        const { refreshToken: rt } = await login(
            { email: "ref_del@example.com", password: "Password1!" },
            device,
        );
        await prisma.account.update({
            where: { email: "ref_del@example.com" },
            data: { deleted_at: new Date() },
        });
        await expect(refresh(rt, device)).rejects.toThrow("Invalid credentials");
        // Verify family is revoked
        const claims = await decryptRefresh(rt);
        const tokens = await prisma.refreshToken.findMany({
            where: { family_id: claims.fid, revoked_at: null }
        });
        expect(tokens.length).toBe(0);
    });
});

// ── logout ────────────────────────────────────────────────────────────
describe("logout", () => {
    test("revokes all tokens in family", async () => {
        await register({ email: "lo1@example.com", password: "Password1!", first_name: "L" });
        const { refreshToken: rt } = await login(
            { email: "lo1@example.com", password: "Password1!" },
            device,
        );
        await logout(rt);
        expect(refresh(rt, device)).rejects.toThrow();
    });

    test("is idempotent — undefined token does nothing", async () => {
        await expect(logout(undefined)).resolves.toBeUndefined();
    });

    test("is idempotent — garbage token does nothing", async () => {
        await expect(logout("v3.local.garbage")).resolves.toBeUndefined();
    });
});

// ── me ────────────────────────────────────────────────────────────────
describe("me", () => {
    test("returns account data for active account", async () => {
        const reg = await register({
            email: "me1@example.com",
            password: "Password1!",
            first_name: "Me",
        });
        const result = await me(reg.account.id);
        expect(result.account.email).toBe("me1@example.com");
        expect(result.account.profile.first_name).toBe("Me");
        expect(Array.isArray(result.account.permissions)).toBe(true);
    });

    test("throws UnauthorizedError for unknown account id", () => {
        expect(me("non-existent-id")).rejects.toThrow("Invalid credentials");
    });
});

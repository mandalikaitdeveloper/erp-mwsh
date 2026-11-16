import { describe, expect, test } from "bun:test";
import { Hono } from "hono";
import prisma from "../../config/prisma.js";
import { hashPassword } from "../../lib/password.js";
import { decryptAccess, decryptRefresh, encryptAccess } from "../../lib/paseto.js";
import { login, refresh } from "../../modules/auth/auth.service.js";
import { authenticate } from "../../middleware/auth.js";
import type { RequestUser } from "../../types/index.js";

const device = { ip: "127.0.0.1", userAgent: "bun-test/1.0" };
const PASSWORD = "Password1!";

async function createAccount(email: string) {
    const role = await prisma.role.findUnique({ where: { slug: "staff" } });
    if (!role) throw new Error("Role staff not found — check src/test/setup.ts");
    return prisma.account.create({
        data: { email, password: await hashPassword(PASSWORD), status: "ACTIVE", role_id: role.id },
    });
}

describe("access token family claim (fid)", () => {
    test("login carries the family of its refresh token", async () => {
        await createAccount("fid-login@example.com");

        const result = await login({ email: "fid-login@example.com", password: PASSWORD }, device);

        const access = await decryptAccess(result.accessToken);
        const refreshClaims = await decryptRefresh(result.refreshToken);
        expect(access.fid).toBeString();
        expect(access.fid).toBe(refreshClaims.fid);
    });

    test("refresh keeps the same family in the new access token", async () => {
        await createAccount("fid-refresh@example.com");
        const first = await login({ email: "fid-refresh@example.com", password: PASSWORD }, device);
        const firstFid = (await decryptRefresh(first.refreshToken)).fid;

        const second = await refresh(first.refreshToken, device);

        expect((await decryptAccess(second.accessToken)).fid).toBe(firstFid);
        expect((await decryptRefresh(second.refreshToken)).fid).toBe(firstFid);
    });

    test("authenticate puts the family on the request user", async () => {
        const app = new Hono<{ Variables: { user: RequestUser } }>();
        app.get("/who", authenticate, (c) => c.json({ fid: c.get("user").fid ?? null }));
        const token = await encryptAccess({
            sub: "acc-1",
            role: "staff",
            perms: [],
            is_system: false,
            email: "x@example.com",
            fid: "family-1",
        });

        const res = await app.request("/who", { headers: { Authorization: `Bearer ${token}` } });

        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ fid: "family-1" });
    });
});

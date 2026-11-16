import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { hashPassword } from "../../lib/password.js";
import { decryptRefresh } from "../../lib/paseto.js";
import { login, logout, refresh } from "../../modules/auth/auth.service.js";
import { getSsoEndQueue } from "../../queues/sso-session.queue.js";
import { cleanupRbacFixtures } from "../fixtures/rbac.js";
import { flushRedis } from "../setup.js";

const device = { ip: "127.0.0.1", userAgent: "bun-test/1.0" };
const PASSWORD = "Password1!";
const PREFIX = `authsso${Date.now()}`;
let counter = 0;

async function newAccount() {
    const role = await prisma.role.findUniqueOrThrow({ where: { slug: "staff" } });
    const email = `${PREFIX}-${++counter}@example.com`;
    const account = await prisma.account.create({
        data: { email, password: await hashPassword(PASSWORD), status: "ACTIVE", role_id: role.id },
    });
    return { id: account.id, email };
}

async function sessionOf(email: string) {
    const result = await login({ email, password: PASSWORD }, device);
    return { ...result, fid: (await decryptRefresh(result.refreshToken)).fid };
}

const endJobs = async () => (await getSsoEndQueue().getJobs(["waiting", "delayed", "active"])).map((job) => ({ id: job.id, data: job.data }));

beforeEach(flushRedis);
afterEach(async () => {
    await prisma.refreshToken.deleteMany({ where: { account: { email: { startsWith: PREFIX } } } });
});
afterAll(async () => {
    await prisma.account.deleteMany({ where: { email: { startsWith: PREFIX } } });
    await cleanupRbacFixtures(PREFIX);
});

describe("logout ends the SSO sessions of its own ERP session only (AC17b)", () => {
    test("enqueues the family job for the logged-out family and none for the other device", async () => {
        const { email } = await newAccount();
        const laptop = await sessionOf(email);
        const phone = await sessionOf(email);

        await logout(laptop.refreshToken);

        expect(await endJobs()).toEqual([{ id: `fid-${laptop.fid}`, data: { kind: "family", fid: laptop.fid } }]);
        expect(phone.fid).not.toBe(laptop.fid);
    });

    test("enqueues after the commit: the family is already revoked when the job is added", async () => {
        const { email } = await newAccount();
        const session = await sessionOf(email);
        const live: number[] = [];
        const add = spyOn(getSsoEndQueue(), "add").mockImplementation(async () => {
            live.push(await prisma.refreshToken.count({ where: { family_id: session.fid, revoked_at: null } }));
            return undefined as never;
        });

        await logout(session.refreshToken);

        add.mockRestore();
        expect(live).toEqual([0]);
    });

    test("a logout with an unknown or already revoked token enqueues nothing", async () => {
        const { email } = await newAccount();
        const session = await sessionOf(email);
        await logout(session.refreshToken);
        await flushRedis();

        await logout(session.refreshToken);
        await logout("garbage");
        await logout(undefined);

        expect(await endJobs()).toEqual([]);
    });

    test("a failed enqueue does not fail the logout (AC17c)", async () => {
        const { email } = await newAccount();
        const session = await sessionOf(email);
        const add = spyOn(getSsoEndQueue(), "add").mockRejectedValueOnce(new Error("redis down"));

        await expect(logout(session.refreshToken)).resolves.toBe(email);

        add.mockRestore();
        expect(await prisma.refreshToken.count({ where: { family_id: session.fid, revoked_at: null } })).toBe(0);
    });
});

describe("refresh revocation enqueues the family job", () => {
    test("reuse detection ends the sessions of the family, after the commit, and still answers 401", async () => {
        const { email } = await newAccount();
        const session = await sessionOf(email);
        await refresh(session.refreshToken, device);

        await expect(refresh(session.refreshToken, device)).rejects.toThrow("Refresh token reuse detected");

        expect(await endJobs()).toEqual([{ id: `fid-${session.fid}`, data: { kind: "family", fid: session.fid } }]);
        expect(await prisma.refreshToken.count({ where: { family_id: session.fid, revoked_at: null } })).toBe(0);
    });

    test("a failed enqueue does not change the reuse answer", async () => {
        const { email } = await newAccount();
        const session = await sessionOf(email);
        await refresh(session.refreshToken, device);
        const add = spyOn(getSsoEndQueue(), "add").mockRejectedValueOnce(new Error("redis down"));

        await expect(refresh(session.refreshToken, device)).rejects.toThrow("Refresh token reuse detected");

        add.mockRestore();
    });

    test("a refresh of an account that is no longer ACTIVE revokes the family and enqueues the family job", async () => {
        const { id, email } = await newAccount();
        const session = await sessionOf(email);
        await prisma.account.update({ where: { id }, data: { status: "SUSPENDED" } });

        await expect(refresh(session.refreshToken, device)).rejects.toThrow("Invalid credentials");

        expect(await endJobs()).toEqual([{ id: `fid-${session.fid}`, data: { kind: "family", fid: session.fid } }]);
    });

    test("a normal rotation enqueues nothing", async () => {
        const { email } = await newAccount();
        const session = await sessionOf(email);

        await refresh(session.refreshToken, device);

        expect(await endJobs()).toEqual([]);
    });
});

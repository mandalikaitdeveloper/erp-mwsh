import { afterAll, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { hashPassword } from "../../lib/password.js";
import * as UserService from "../../modules/application/user/user.service.js";
import * as RbacAccountService from "../../modules/application/rbac/account/account.service.js";
import * as MeService from "../../modules/application/me/me.service.js";
import { getSsoEndQueue } from "../../queues/sso-session.queue.js";
import { cleanupRbacFixtures, createAccountFixture, createRoleFixture, type RoleFixture } from "../fixtures/rbac.js";
import { flushRedis } from "../setup.js";

const PREFIX = `usersso${Date.now()}`;
const PASSWORD = "Password1!";
let regular: RoleFixture;
let other: RoleFixture;
let actorId = "";
let counter = 0;

async function newTarget() {
    const account = await prisma.account.create({
        data: { email: `${PREFIX}-t${++counter}@t.com`, password: await hashPassword(PASSWORD), status: "ACTIVE", role_id: regular.roleId },
    });
    await prisma.refreshToken.create({
        data: { jti: crypto.randomUUID(), family_id: "f".repeat(32), account_id: account.id, expires_at: new Date(Date.now() + 3_600_000) },
    });
    return account;
}

const endJobs = async () => (await getSsoEndQueue().getJobs(["waiting", "delayed", "active"])).map((job) => job.data);

beforeAll(async () => {
    regular = await createRoleFixture(PREFIX, "regular", { permissions: ["supplier:read"] });
    other = await createRoleFixture(PREFIX, "other", { permissions: ["supplier:read"] });
    actorId = await createAccountFixture(PREFIX, "actor", regular.roleId);
});
beforeEach(flushRedis);
afterAll(async () => {
    await prisma.refreshToken.deleteMany({ where: { account: { email: { startsWith: PREFIX } } } });
    await cleanupRbacFixtures(PREFIX);
    await prisma.account.deleteMany({ where: { email: { startsWith: PREFIX } } });
});

// Every revocation of all refresh families of an account ends its SSO sessions (AC17, AC17c, BR13).
describe("account-wide revocation enqueues the account job", () => {
    const expectAccountJob = async (accountId: string) => {
        const jobs = await endJobs();
        expect(jobs.length).toBe(1);
        expect(jobs[0]).toMatchObject({ kind: "account", subject: accountId });
    };

    test("suspend (AC17)", async () => {
        const target = await newTarget();
        await UserService.changeStatus(target.id, { status: "SUSPENDED" }, actorId);
        await expectAccountJob(target.id);
    });

    test("unsuspend enqueues nothing", async () => {
        const target = await newTarget();
        await prisma.account.update({ where: { id: target.id }, data: { status: "SUSPENDED" } });

        await UserService.changeStatus(target.id, { status: "ACTIVE" }, actorId);

        expect(await endJobs()).toEqual([]);
    });

    test("role change by the user module (AC17c)", async () => {
        const target = await newTarget();
        await UserService.changeRole(target.id, { role_id: other.roleId }, actorId);
        await expectAccountJob(target.id);
    });

    test("password reset (AC17c)", async () => {
        const target = await newTarget();
        await UserService.resetPassword(target.id, "NewPassword1!", actorId);
        await expectAccountJob(target.id);
    });

    test("role assignment by the rbac module (AC17c)", async () => {
        const target = await newTarget();
        await RbacAccountService.assignRole(target.id, other.roleId, actorId);
        await expectAccountJob(target.id);
    });

    test("own password change", async () => {
        const target = await newTarget();
        await MeService.changePassword(target.id, { current_password: PASSWORD, new_password: "AnotherPass2!" });
        await expectAccountJob(target.id);
    });

    test("a refused change (wrong current password, protected target) enqueues nothing", async () => {
        const target = await newTarget();
        await expect(MeService.changePassword(target.id, { current_password: "wrong", new_password: "AnotherPass2!" })).rejects.toThrow();
        await expect(UserService.changeStatus(actorId, { status: "SUSPENDED" }, actorId)).rejects.toThrow();

        expect(await endJobs()).toEqual([]);
    });

    test("enqueues after the commit: the refresh rows are revoked when the job is added", async () => {
        const target = await newTarget();
        const live: number[] = [];
        const add = spyOn(getSsoEndQueue(), "add").mockImplementation(async () => {
            live.push(await prisma.refreshToken.count({ where: { account_id: target.id, revoked_at: null } }));
            return undefined as never;
        });

        await UserService.changeStatus(target.id, { status: "SUSPENDED" }, actorId);
        await UserService.resetPassword((await newTarget()).id, "NewPassword1!", actorId);

        add.mockRestore();
        expect(live).toEqual([0, 0]);
    });

    test("a failed enqueue does not fail the request (AC17c)", async () => {
        const target = await newTarget();
        const add = spyOn(getSsoEndQueue(), "add").mockRejectedValue(new Error("redis down"));

        const suspended = await UserService.changeStatus(target.id, { status: "SUSPENDED" }, actorId);
        await UserService.resetPassword((await newTarget()).id, "NewPassword1!", actorId);
        await UserService.changeRole((await newTarget()).id, { role_id: other.roleId }, actorId);
        await RbacAccountService.assignRole((await newTarget()).id, other.roleId, actorId);
        const mine = await newTarget();
        await MeService.changePassword(mine.id, { current_password: PASSWORD, new_password: "AnotherPass2!" });

        add.mockRestore();
        expect(suspended.status).toBe("SUSPENDED");
        expect(await prisma.refreshToken.count({ where: { account_id: mine.id, revoked_at: null } })).toBe(0);
    });
});

import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { ResponseActAsGrantSchema } from "@erp/shared/user/act-as-grant.schema";
import { getGrant, revokeGrant, setGrant } from "../../modules/application/user/act-as-grant/act-as-grant.service.js";
import { cleanupRbacFixtures, createAccountFixture, createRoleFixture } from "../fixtures/rbac.js";

// BR1, BR2, BR14 (service); AC3, AC4; ASSUMPTION A4; D13 (docs/modules/act-as/README.md).
const P = `aag-${Date.now()}`;
const DEV = { email: `${P}-dev@test.local` };
const ids: Record<string, string> = {};
const MISSING = "00000000-0000-4000-8000-000000000000";

beforeAll(async () => {
    for (const key of ["d1", "d2", "d3"]) {
        ids[`div:${key}`] = (await prisma.division.create({ data: { name: `${P} ${key}`, slug: `${P}-${key}` }, select: { id: true } })).id;
    }
    ids["div:hidden"] = (await prisma.division.create({
        data: { name: `${P} hidden`, slug: `${P}-hidden`, deleted_at: new Date() }, select: { id: true },
    })).id;
    const staff = await createRoleFixture(P, "staff", { divisionId: ids["div:d1"]! });
    const system = await createRoleFixture(P, "sys", { isSystem: true, divisionId: ids["div:d1"]! });
    ids["acc:budi"] = await createAccountFixture(P, "budi", staff.roleId);
    ids["acc:sys"] = await createAccountFixture(P, "sys", system.roleId);
});
beforeEach(async () => {
    await prisma.actAsGrantDivision.deleteMany({ where: { account_id: ids["acc:budi"]! } });
    await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: P } } });
});
afterAll(async () => {
    await prisma.actAsGrantDivision.deleteMany({ where: { account: { email: { startsWith: P } } } });
    await cleanupRbacFixtures(P);
    await prisma.division.deleteMany({ where: { slug: { startsWith: P } } });
});

const d = (...keys: string[]) => keys.map((key) => ids[`div:${key}`]!);
const rows = () => prisma.actAsGrantDivision.findMany({ where: { account_id: ids["acc:budi"]! }, select: { division_id: true, granted_by: true } });

describe("setGrant", () => {
    test("one grant covers several Divisions, saved by the system account (AC3)", async () => {
        const result = await setGrant(ids["acc:budi"]!, { division_ids: d("d1", "d2") }, DEV);

        expect(ResponseActAsGrantSchema.safeParse(result.grant).success).toBe(true);
        expect([...result.grant.division_ids].sort()).toEqual(d("d1", "d2").sort());
        expect(result.grant.granted_by).toBe(DEV.email);
        expect(result.before).toEqual([]);
        expect((await rows()).map((row) => row.granted_by)).toEqual([DEV.email, DEV.email]);
    });

    test("a second save replaces the set and reports the set before", async () => {
        await setGrant(ids["acc:budi"]!, { division_ids: d("d1", "d2") }, DEV);

        const result = await setGrant(ids["acc:budi"]!, { division_ids: d("d3") }, DEV);

        expect(result.before.sort()).toEqual([`${P} d1`, `${P} d2`]);
        expect((await rows()).map((row) => row.division_id)).toEqual(d("d3"));
    });

    test("refuses a system account with 409 ACT_AS_GRANTEE_SYSTEM (AC4)", async () => {
        await expect(setGrant(ids["acc:sys"]!, { division_ids: d("d1") }, DEV))
            .rejects.toMatchObject({ statusCode: 409, code: "ACT_AS_GRANTEE_SYSTEM" });
        expect(await prisma.actAsGrantDivision.count({ where: { account_id: ids["acc:sys"]! } })).toBe(0);
    });

    test("refuses a hidden Division with 409 DIVISION_HIDDEN, and keeps the grant unchanged (A4)", async () => {
        await setGrant(ids["acc:budi"]!, { division_ids: d("d1") }, DEV);

        await expect(setGrant(ids["acc:budi"]!, { division_ids: d("d1", "hidden") }, DEV))
            .rejects.toMatchObject({ statusCode: 409, code: "DIVISION_HIDDEN" });
        expect((await rows()).map((row) => row.division_id)).toEqual(d("d1"));
    });

    test("an existing grant keeps a Division that became hidden (A4)", async () => {
        await prisma.actAsGrantDivision.create({ data: { account_id: ids["acc:budi"]!, division_id: ids["div:hidden"]!, granted_by: "x" } });

        const result = await setGrant(ids["acc:budi"]!, { division_ids: d("hidden", "d2") }, DEV);

        expect([...result.grant.division_ids].sort()).toEqual(d("hidden", "d2").sort());
    });

    test("refuses an unknown Division with 422", async () => {
        await expect(setGrant(ids["acc:budi"]!, { division_ids: [ids["div:d1"]!, MISSING] }, DEV))
            .rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });
        expect(await rows()).toHaveLength(0);
    });

    test("refuses an unknown account with 404", async () => {
        await expect(setGrant(MISSING, { division_ids: d("d1") }, DEV)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("two parallel saves end with one complete set (D13)", async () => {
        const first = d("d1", "d2");
        const second = d("d2", "d3");

        await Promise.all([
            setGrant(ids["acc:budi"]!, { division_ids: first }, DEV),
            setGrant(ids["acc:budi"]!, { division_ids: second }, DEV),
        ]);

        const final = (await rows()).map((row) => row.division_id).sort();
        expect([first.slice().sort(), second.slice().sort()]).toContainEqual(final);
    });

    test("waits for a held lock on the grantee account row (D13)", async () => {
        let release!: () => void;
        const held = new Promise<void>((resolve) => { release = resolve; });
        const locked = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM accounts WHERE id = ${ids["acc:budi"]!} FOR UPDATE`;
            await held;
        });
        await new Promise((resolve) => setTimeout(resolve, 100));

        let settled = false;
        const saving = setGrant(ids["acc:budi"]!, { division_ids: d("d1") }, DEV).then(() => { settled = true; });
        await new Promise((resolve) => setTimeout(resolve, 400));
        expect(settled).toBe(false);

        release();
        await locked;
        await saving;
        expect(settled).toBe(true);
    });
});

describe("getGrant", () => {
    test("returns the Division ids and names", async () => {
        await setGrant(ids["acc:budi"]!, { division_ids: d("d1", "d2") }, DEV);

        const grant = await getGrant(ids["acc:budi"]!);

        expect(grant.account_id).toBe(ids["acc:budi"]!);
        expect(grant.divisions.map((division) => division.name).sort()).toEqual([`${P} d1`, `${P} d2`]);
    });

    test("404 for an account without a grant, and for an unknown account", async () => {
        await expect(getGrant(ids["acc:budi"]!)).rejects.toMatchObject({ statusCode: 404 });
        await expect(getGrant(MISSING)).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("revokeGrant", () => {
    test("removes every row and reports the revoked set", async () => {
        await setGrant(ids["acc:budi"]!, { division_ids: d("d1", "d2") }, DEV);

        const result = await revokeGrant(ids["acc:budi"]!);

        expect(result.before.sort()).toEqual([`${P} d1`, `${P} d2`]);
        expect(await rows()).toHaveLength(0);
    });

    test("404 when no grant exists, also on a repeat", async () => {
        await expect(revokeGrant(ids["acc:budi"]!)).rejects.toMatchObject({ statusCode: 404 });
        await setGrant(ids["acc:budi"]!, { division_ids: d("d1") }, DEV);
        await revokeGrant(ids["acc:budi"]!);
        await expect(revokeGrant(ids["acc:budi"]!)).rejects.toMatchObject({ statusCode: 404 });
    });
});

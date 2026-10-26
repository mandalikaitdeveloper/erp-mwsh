import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { canDecide, eligibleSubmitterEmails, lockDecisionParties, type DecisionParty } from "../../lib/rbac/approval-hierarchy.js";
import { cleanupRbacFixtures } from "../fixtures/rbac.js";

// #110: who may decide a PO submitted by whom (docs/modules/purchase/README.md BR1-BR4).
const P = `ahy-${Date.now()}`;
const email = (key: string) => `${P}-${key}@test.local`;
const ids: Record<string, string> = {};

async function division(key: string, parentKey?: string) {
    ids[`div:${key}`] = (await prisma.division.create({
        data: { name: `${P} ${key}`, slug: `${P}-${key}`, parent_id: parentKey ? ids[`div:${parentKey}`]! : null },
        select: { id: true },
    })).id;
}
async function position(key: string, rank: number | null, crossDivision = false, isSystem = false) {
    ids[`pos:${key}`] = (await prisma.position.create({
        data: { name: `${P} ${key}`, slug: `${P}-${key}`, rank, is_cross_division: crossDivision, is_system: isSystem },
        select: { id: true },
    })).id;
}
// One Role per Division × Position pair (unique key); accounts of the same pair share it.
async function account(key: string, divisionKey: string, positionKey: string) {
    const division_id = ids[`div:${divisionKey}`]!;
    const position_id = ids[`pos:${positionKey}`]!;
    const role = await prisma.role.upsert({
        where: { division_id_position_id: { division_id, position_id } },
        create: { slug: `${P}-${divisionKey}-${positionKey}`, division_id, position_id, permissions: [] },
        update: {},
        select: { id: true },
    });
    await prisma.account.create({
        data: { email: email(key), password: "x", status: "ACTIVE", role_id: role.id, user: { create: { first_name: key } } },
    });
}

beforeAll(async () => {
    // Ops → Purchasing → Purchasing Lokal; Finance is a sibling of Ops.
    await division("ops");
    await division("purchasing", "ops");
    await division("lokal", "purchasing");
    await division("finance");
    await position("clevel", 1_000_001, true);
    await position("manager", 1_000_002);
    await position("head", 1_000_003);
    await position("staff", 1_000_004);
    await position("sys", null, false, true);
    await account("staff-lokal", "lokal", "staff");
    await account("head-lokal", "lokal", "head");
    await account("mgr-purchasing", "purchasing", "manager");
    await account("mgr-ops", "ops", "manager");
    await account("mgr-finance", "finance", "manager");
    await account("clevel-finance", "finance", "clevel");
    await account("staff-purchasing", "purchasing", "staff");
    await account("mgr2-purchasing", "purchasing", "manager");
    await account("sys", "finance", "sys");
});
afterAll(() => cleanupRbacFixtures(P));

const parties = async (approver: string, submitter: string) =>
    prisma.$transaction((tx) => lockDecisionParties(tx, email(approver), email(submitter)));

describe("canDecide (BR1-BR4)", () => {
    test("a higher Position in the submitter's Division or an ancestor Division decides", async () => {
        expect(canDecide(await parties("head-lokal", "staff-lokal"))).toBe(true);
        expect(canDecide(await parties("mgr-purchasing", "staff-lokal"))).toBe(true);
        expect(canDecide(await parties("mgr-ops", "staff-lokal"))).toBe(true);
    });

    test("a higher Position in another Division line cannot decide without cross-division", async () => {
        expect(canDecide(await parties("mgr-finance", "staff-lokal"))).toBe(false);
    });

    test("a cross-division Position decides for a lower Position in any Division", async () => {
        expect(canDecide(await parties("clevel-finance", "staff-lokal"))).toBe(true);
    });

    test("the same or a lower rank cannot decide, and a child Division cannot decide for its parent", async () => {
        expect(canDecide(await parties("mgr2-purchasing", "mgr-purchasing"))).toBe(false);
        expect(canDecide(await parties("staff-purchasing", "mgr-purchasing"))).toBe(false);
        expect(canDecide(await parties("head-lokal", "staff-purchasing"))).toBe(false);
    });

    test("a system account decides for anyone; nobody else decides for a system or unknown submitter", async () => {
        expect(canDecide(await parties("sys", "staff-lokal"))).toBe(true);
        expect(canDecide(await parties("sys", "mgr-ops"))).toBe(true);
        expect(canDecide(await parties("clevel-finance", "sys"))).toBe(false);
        const unknown = await prisma.$transaction((tx) => lockDecisionParties(tx, email("clevel-finance"), `${P}-gone@test.local`));
        expect(unknown.submitter).toBeNull();
        expect(canDecide(unknown)).toBe(false);
        const unknownSys = await prisma.$transaction((tx) => lockDecisionParties(tx, email("sys"), `${P}-gone@test.local`));
        expect(canDecide(unknownSys)).toBe(true);
    });

    test("an approver without an account cannot decide", async () => {
        const result = await prisma.$transaction((tx) => lockDecisionParties(tx, `${P}-nobody@test.local`, email("staff-lokal")));
        expect(result.approver).toBeNull();
        expect(canDecide(result)).toBe(false);
    });

    test("emails match case-insensitively", async () => {
        const result = await prisma.$transaction((tx) => lockDecisionParties(tx, email("head-lokal").toUpperCase(), email("staff-lokal")));
        expect(canDecide(result)).toBe(true);
    });
});

describe("lockDecisionParties", () => {
    test("holds FOR SHARE on both account rows until the transaction ends", async () => {
        let parked: DecisionParty | null = null;
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let locked!: () => void;
        const lockTaken = new Promise<void>((resolve) => { locked = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            parked = (await lockDecisionParties(tx, email("head-lokal"), email("staff-lokal"))).approver;
            locked();
            await released;
        }, { timeout: 20_000 });
        await lockTaken;
        const [row] = await prisma.$queryRaw<Array<{ n: number }>>`
            SELECT COUNT(*)::int AS n FROM pg_locks l JOIN pg_class c ON c.oid = l.relation
            WHERE c.relname = 'accounts' AND l.mode = 'RowShareLock' AND l.granted`;
        release();
        await holder;
        expect(parked).not.toBeNull();
        expect(row?.n ?? 0).toBeGreaterThan(0);
    });
});

describe("lockDecisionParties without locks (N9)", () => {
    test("reads the same parties and takes no row lock", async () => {
        const result = await prisma.$transaction(async (tx) => {
            const parties = await lockDecisionParties(tx, email("head-lokal"), email("staff-lokal"), { lock: false });
            const [row] = await tx.$queryRaw<Array<{ n: number }>>`
                SELECT COUNT(*)::int AS n FROM pg_locks l JOIN pg_class c ON c.oid = l.relation
                WHERE c.relname IN ('accounts', 'positions') AND l.mode = 'RowShareLock' AND l.pid = pg_backend_pid()`;
            return { parties, locks: row?.n ?? 0 };
        });
        expect(canDecide(result.parties)).toBe(true);
        expect(result.locks).toBe(0);
    });
});

describe("eligibleSubmitterEmails (inbox, D09)", () => {
    test("returns the lower Positions in the approver's Division subtree", async () => {
        const result = await eligibleSubmitterEmails(email("mgr-purchasing"));
        expect(result.all).toBe(false);
        const own = [...result.emails].filter((e) => e.startsWith(P)).sort();
        expect(own).toEqual([email("head-lokal"), email("staff-lokal"), email("staff-purchasing")].sort());
    });

    test("a cross-division approver gets every lower Position; a system approver gets all", async () => {
        const cross = await eligibleSubmitterEmails(email("clevel-finance"));
        const own = [...cross.emails].filter((e) => e.startsWith(P));
        expect(own).toContain(email("staff-lokal"));
        expect(own).toContain(email("mgr-finance"));
        expect(own).not.toContain(email("sys"));
        expect(own).not.toContain(email("clevel-finance"));
        expect((await eligibleSubmitterEmails(email("sys"))).all).toBe(true);
    });

    test("an unknown approver gets nobody", async () => {
        const result = await eligibleSubmitterEmails(`${P}-nobody@test.local`);
        expect(result).toEqual({ all: false, emails: new Set() });
    });
});

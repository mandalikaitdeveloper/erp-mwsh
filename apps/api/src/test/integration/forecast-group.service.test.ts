import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { Prisma } from "@prisma/client";
import {
    INTEGRATION_FORECAST_GROUP_MEMBERS_MAX, ResponseIntegrationForecastGroupPageSchema,
    type QueryIntegrationForecastGroupPageDTO,
} from "@erp/shared/integration/forecast-group/forecast-group.schema";
import prisma from "../../config/prisma.js";
import * as forecastGroupService from "../../modules/integration/forecast-group/forecast-group.service.js";
import {
    addIssuance, cleanupForecastGroupFixtures, createChannel, createFgs, createGroup, FG_FIXTURE_PREFIX as P,
} from "./forecast-group.fixture.js";

// 2026-11-19 Asia/Jakarta: the latest closed month is 2026-10 (AC11, AC12).
const NOW = new Date("2026-11-19T05:00:00Z");
const MIB_3 = 3 * 1024 * 1024;
const ITEM_STATUS = ["ACTIVE", "NEW_LAUNCHING", "DISCONTINUE"] as const;

const query = (search: string, extra: Partial<QueryIntegrationForecastGroupPageDTO> = {}): QueryIntegrationForecastGroupPageDTO =>
    ({ page: 1, take: 25, search, ...extra });
const names = (items: Array<{ name: string | null }>) => items.map((item) => item.name);
const bytes = (members: unknown[]) => members.reduce<number>((sum, member) => sum + Buffer.byteLength(JSON.stringify(member)), 0);

// Records the row count of every $queryRaw in the service transaction, so a test can bound the rows ERP reads (BR14).
// spyOn(prisma, "$transaction") does not intercept the PrismaClient 7 proxy, so the property is replaced and restored.
async function withRowCounts<T>(run: () => Promise<T>): Promise<{ result: T; rowCounts: number[] }> {
    const rowCounts: number[] = [];
    const counting = (tx: Prisma.TransactionClient) => new Proxy(tx, {
        get(target, key, receiver) {
            const value: unknown = Reflect.get(target, key, receiver);
            if (key !== "$queryRaw" || typeof value !== "function") return value;
            return async (...args: unknown[]) => {
                const rows: unknown = await Reflect.apply(value, target, args);
                if (Array.isArray(rows)) rowCounts.push(rows.length);
                return rows;
            };
        },
    });
    const original = prisma.$transaction;
    const bound = prisma.$transaction.bind(prisma);
    Reflect.set(prisma, "$transaction", (fn: (tx: Prisma.TransactionClient) => Promise<unknown>, options?: Parameters<typeof bound>[1]) =>
        bound((tx) => fn(counting(tx)), options));
    try {
        return { result: await run(), rowCounts };
    } finally {
        prisma.$transaction = original;
    }
}

beforeAll(cleanupForecastGroupFixtures);
afterAll(cleanupForecastGroupFixtures);

describe("section order by issuance of the latest closed month (BR8, AC11, AC12)", () => {
    afterAll(cleanupForecastGroupFixtures);

    test("orders by the closed-month sum of every channel, then name A–Z, with UNGROUPED last (AC11)", async () => {
        await cleanupForecastGroupFixtures();
        const [web, shop] = await Promise.all([createChannel("ord-web"), createChannel("ord-shop")]);
        const [alpha, beta, gamma, delta] = await Promise.all(["Alpha", "Beta", "Gamma", "Delta"].map((n) => createGroup(`${P} ord ${n}`)));
        const ids = await createFgs([
            { code: `${P}-ord-a1`, groupId: alpha!.id }, { code: `${P}-ord-a2`, groupId: alpha!.id },
            { code: `${P}-ord-b1`, groupId: beta!.id },
            { code: `${P}-ord-g1`, groupId: gamma!.id }, { code: `${P}-ord-d1`, groupId: delta!.id },
            { code: `${P}-ord-u1` },
        ]);
        // Alpha 200 + 300 over two channels and two members = 500; Beta 900.
        await addIssuance(ids.get(`${P}-ord-a1`)!, web.id, 2026, 10, 200);
        await addIssuance(ids.get(`${P}-ord-a2`)!, shop.id, 2026, 10, 300);
        await addIssuance(ids.get(`${P}-ord-b1`)!, web.id, 2026, 10, 900);
        // Gamma and Delta have no issuance in the month; an older month does not count.
        await addIssuance(ids.get(`${P}-ord-g1`)!, web.id, 2026, 9, 5000);
        // Ungrouped issuance never lifts UNGROUPED above a group.
        await addIssuance(ids.get(`${P}-ord-u1`)!, web.id, 2026, 10, 99999);

        const result = await forecastGroupService.page(query(P), NOW);

        expect(names(result.items)).toEqual([`${P} ord Beta`, `${P} ord Alpha`, `${P} ord Delta`, `${P} ord Gamma`, null]);
        expect(result.items.at(-1)).toMatchObject({ kind: "UNGROUPED", id: null, member_count: 1 });
        expect(result.total).toBe(5);
    });

    test("ignores the open month: Beta 300 in 2026-10 beats Alpha 900 in 2026-11 (AC12)", async () => {
        await cleanupForecastGroupFixtures();
        const channel = await createChannel("open");
        const [alpha, beta] = await Promise.all(["Alpha", "Beta"].map((n) => createGroup(`${P} open ${n}`)));
        const ids = await createFgs([{ code: `${P}-open-a`, groupId: alpha!.id }, { code: `${P}-open-b`, groupId: beta!.id }]);
        await addIssuance(ids.get(`${P}-open-a`)!, channel.id, 2026, 11, 900);
        await addIssuance(ids.get(`${P}-open-a`)!, channel.id, 2026, 10, 100);
        await addIssuance(ids.get(`${P}-open-b`)!, channel.id, 2026, 10, 300);

        const result = await forecastGroupService.page(query(P), NOW);

        expect(names(result.items)).toEqual([`${P} open Beta`, `${P} open Alpha`]);
    });

    test("picks the closed month in Asia/Jakarta: 2026-11-30 20:00 UTC is already December there", async () => {
        await cleanupForecastGroupFixtures();
        const channel = await createChannel("zone");
        const [alpha, beta] = await Promise.all(["Alpha", "Beta"].map((n) => createGroup(`${P} zone ${n}`)));
        const ids = await createFgs([{ code: `${P}-zone-a`, groupId: alpha!.id }, { code: `${P}-zone-b`, groupId: beta!.id }]);
        await addIssuance(ids.get(`${P}-zone-a`)!, channel.id, 2026, 11, 10);
        await addIssuance(ids.get(`${P}-zone-b`)!, channel.id, 2026, 10, 50);

        const result = await forecastGroupService.page(query(P), new Date("2026-11-30T20:00:00Z"));

        expect(names(result.items)).toEqual([`${P} zone Alpha`, `${P} zone Beta`]);
    });

    test("breaks equal totals by name_key, then the order stays stable across pages", async () => {
        await cleanupForecastGroupFixtures();
        const groups = await Promise.all(["c", "a", "b"].map((n) => createGroup(`${P} tie ${n}`)));
        await createFgs(groups.map((group, i) => ({ code: `${P}-tie-${i}`, groupId: group.id })));

        const first = await forecastGroupService.page(query(P, { take: 2 }), NOW);
        const second = await forecastGroupService.page(query(P, { take: 2, page: 2 }), NOW);

        expect([...names(first.items), ...names(second.items)]).toEqual([`${P} tie a`, `${P} tie b`, `${P} tie c`]);
        expect(first.total).toBe(3);
    });

    test("breaks equal totals by name key in byte order, so Z before an accented É (BR8, byte order)", async () => {
        await cleanupForecastGroupFixtures();
        const [accented, plain] = await Promise.all([createGroup(`${P} bytes ÉCLAIR`), createGroup(`${P} bytes ZETA`)]);
        await createFgs([{ code: `${P}-bytes-1`, groupId: accented.id }, { code: `${P}-bytes-2`, groupId: plain.id }]);

        const result = await forecastGroupService.page(query(`${P} bytes`), NOW);

        expect(names(result.items)).toEqual([`${P} bytes ZETA`, `${P} bytes ÉCLAIR`]);
    });
});

describe("members and counts (BR6, BR9)", () => {
    afterAll(cleanupForecastGroupFixtures);

    test("counts every status of a non-deleted member and skips a deleted one; an empty group has 0 (AC8, AC9)", async () => {
        await cleanupForecastGroupFixtures();
        const [beta, empty] = await Promise.all([createGroup(`${P} mem Beta`), createGroup(`${P} mem Empty`)]);
        await createFgs([
            { code: `${P}-mem-1`, groupId: beta.id, status: "ACTIVE" },
            { code: `${P}-mem-2`, groupId: beta.id, status: "DISCONTINUE" },
            { code: `${P}-mem-3`, groupId: beta.id, deleted: true },
        ]);

        const result = await forecastGroupService.page(query(P), NOW);

        const betaSection = result.items.find((item) => item.id === beta.id)!;
        expect(betaSection.member_count).toBe(2);
        expect(betaSection.members.map((m) => [m.code, m.status])).toEqual([[`${P}-mem-1`, "ACTIVE"], [`${P}-mem-2`, "DISCONTINUE"]]);
        expect(result.items.find((item) => item.id === empty.id)).toMatchObject({ member_count: 0, members: [] });
    });

    test("sends every item status value and the page parses with the shared response schema", async () => {
        await cleanupForecastGroupFixtures();
        const group = await createGroup(`${P} stat Alpha`);
        await createFgs(ITEM_STATUS.map((status, i) => ({ code: `${P}-stat-${i}`, groupId: group.id, status, role: i % 2 === 0 ? "VIAL" : null })));

        const result = await forecastGroupService.page(query(P), NOW);

        expect(ResponseIntegrationForecastGroupPageSchema.safeParse(result).success).toBe(true);
        expect(result.items[0]!.members.map((m) => m.status).sort()).toEqual([...ITEM_STATUS].sort());
    });

    test("orders members MAIN_BOTTLE, VIAL, ATOMIZER, SINGLE, then no role, then code (AC13)", async () => {
        await cleanupForecastGroupFixtures();
        const group = await createGroup(`${P} role Alpha`);
        await createFgs([
            { code: `${P}-r-003`, groupId: group.id, role: "ATOMIZER" },
            { code: `${P}-r-009`, groupId: group.id, role: "MAIN_BOTTLE" },
            { code: `${P}-r-002`, groupId: group.id, role: "VIAL" },
            { code: `${P}-r-001`, groupId: group.id, role: null },
            { code: `${P}-r-007`, groupId: group.id, role: "SINGLE" },
            { code: `${P}-r-005`, groupId: group.id, role: "VIAL" },
        ]);

        const result = await forecastGroupService.page(query(P), NOW);

        expect(result.items[0]!.members.map((m) => m.code)).toEqual([
            `${P}-r-009`, `${P}-r-002`, `${P}-r-005`, `${P}-r-003`, `${P}-r-007`, `${P}-r-001`,
        ]);
    });

    test("orders members by code in byte order, so `-B` sorts before `-a` in groups and UNGROUPED (BR9)", async () => {
        await cleanupForecastGroupFixtures();
        const group = await createGroup(`${P} byte Alpha`);
        await createFgs([
            { code: `${P}-a`, groupId: group.id }, { code: `${P}-B`, groupId: group.id },
            { code: `${P}-u-a` }, { code: `${P}-u-B` },
        ]);

        const result = await forecastGroupService.page(query(P), NOW);

        expect(result.items.find((item) => item.id === group.id)!.members.map((m) => m.code)).toEqual([`${P}-B`, `${P}-a`]);
        expect(result.items.at(-1)).toMatchObject({ kind: "UNGROUPED" });
        expect(result.items.at(-1)!.members.map((m) => m.code)).toEqual([`${P}-u-B`, `${P}-u-a`]);
    });
});

describe("search (BR10, N6)", () => {
    afterAll(cleanupForecastGroupFixtures);

    test("a member match returns the group with all its members; a group-name match does too (AC14)", async () => {
        await cleanupForecastGroupFixtures();
        const [alpha, other] = await Promise.all([createGroup(`${P} srch Alpha`), createGroup(`${P} srch Other`)]);
        await createFgs([
            { code: `${P}-srch-1`, name: "Rose zzq", groupId: alpha.id },
            { code: `${P}-srch-2`, name: "Musk", groupId: alpha.id },
            { code: `${P}-srch-3`, name: "Plain", groupId: other.id },
        ]);

        const byName = await forecastGroupService.page(query("ROSE zzq"), NOW);
        const byGroup = await forecastGroupService.page(query(`${P} srch alpha`), NOW);
        const byCode = await forecastGroupService.page(query(`${P}-srch-2`), NOW);

        for (const result of [byName, byGroup, byCode]) {
            expect(result.items).toHaveLength(1);
            expect(result.items[0]!.members.map((m) => m.code)).toEqual([`${P}-srch-1`, `${P}-srch-2`]);
            expect(result.items[0]!.member_count).toBe(2);
            expect(result.total).toBe(1);
        }
    });

    test("a deleted FG that matches never makes its group or UNGROUPED match (BR6, BR10)", async () => {
        await cleanupForecastGroupFixtures();
        const group = await createGroup(`${P} del Alpha`);
        await createFgs([
            { code: `${P}-del-live`, name: "Live", groupId: group.id },
            { code: `${P}-del-gone`, name: "Ghostword", groupId: group.id, deleted: true },
            { code: `${P}-del-free`, name: "Ghostword free", deleted: true },
        ]);

        const result = await forecastGroupService.page(query("ghostword"), NOW);

        expect(result).toEqual({ items: [], total: 0, page: 1, take: 25 });
    });

    test("UNGROUPED keeps only matching FG, counts them, and disappears without a match", async () => {
        await cleanupForecastGroupFixtures();
        await createFgs([
            { code: `${P}-un-aaa` }, { code: `${P}-un-aab` }, { code: `${P}-un-bbb`, name: "Other", groupId: null },
        ]);

        const some = await forecastGroupService.page(query(`${P}-un-aa`), NOW);
        const none = await forecastGroupService.page(query(`${P}-un-zzz`), NOW);

        expect(some.items).toHaveLength(1);
        expect(some.items[0]).toMatchObject({ kind: "UNGROUPED", member_count: 2 });
        expect(some.items[0]!.members.map((m) => m.code)).toEqual([`${P}-un-aaa`, `${P}-un-aab`]);
        expect(none).toMatchObject({ items: [], total: 0 });
    });

    test("escapes %, _, and \\ so they match as plain text", async () => {
        await cleanupForecastGroupFixtures();
        const groups = await Promise.all([`${P} esc 100% pure`, `${P} esc 100x pure`, `${P} esc a_b`, `${P} esc axb`, `${P} esc back\\slash`].map(createGroup));
        await createFgs(groups.map((group, i) => ({ code: `${P}-esc-${i}`, groupId: group.id })));

        const percent = await forecastGroupService.page(query("100%"), NOW);
        const underscore = await forecastGroupService.page(query("a_b"), NOW);
        const backslash = await forecastGroupService.page(query("back\\slash"), NOW);
        const lone = await forecastGroupService.page(query("\\"), NOW);

        expect(names(percent.items)).toEqual([`${P} esc 100% pure`]);
        expect(names(underscore.items)).toEqual([`${P} esc a_b`]);
        expect(names(backslash.items)).toEqual([`${P} esc back\\slash`]);
        expect(names(lone.items)).toEqual([`${P} esc back\\slash`]);
    });

    test("a group of an OPEN Prodev projection appears like any other group (BR4)", async () => {
        await cleanupForecastGroupFixtures();
        const [proto, reference] = await Promise.all([createGroup(`${P} proto Open`), createGroup(`${P} proto Ref`)]);
        await prisma.prodevProjection.create({
            data: { forecast_group_id: proto.id, reference_group_id: reference.id, launch_month: 12, launch_year: 2026, horizon: 6, status: "OPEN", created_by: "fixture@test.local" },
        });
        await createFgs([{ code: `${P}-proto-1`, groupId: proto.id }]);

        const result = await forecastGroupService.page(query(`${P} proto`), NOW);

        expect(names(result.items)).toEqual([`${P} proto Open`, `${P} proto Ref`]);
    });
});

describe("paging", () => {
    afterAll(cleanupForecastGroupFixtures);

    test("UNGROUPED counts as one section; an out-of-range page returns no items and the total (AC16)", async () => {
        await cleanupForecastGroupFixtures();
        const groups = await Promise.all(Array.from({ length: 4 }, (_, i) => createGroup(`${P} pg ${i}`)));
        await createFgs([...groups.map((group, i) => ({ code: `${P}-pg-${i}`, groupId: group.id })), { code: `${P}-pg-u` }]);

        const last = await forecastGroupService.page(query(P, { take: 2, page: 3 }), NOW);
        const beyond = await forecastGroupService.page(query(P, { take: 2, page: 4 }), NOW);

        expect(last.total).toBe(5);
        expect(last.items.map((item) => item.kind)).toEqual(["UNGROUPED"]);
        expect(beyond).toMatchObject({ items: [], total: 5, page: 4, take: 2 });
    });

    test("an empty database page has total 0 and no UNGROUPED section", async () => {
        await cleanupForecastGroupFixtures();

        const result = await forecastGroupService.page(query(`${P}-nothing`), NOW);

        expect(result).toEqual({ items: [], total: 0, page: 1, take: 25 });
    });
});

describe("member caps (BR14, N5)", () => {
    afterAll(cleanupForecastGroupFixtures);

    test("25 groups of 500: 10 sections send 500 members, 15 send none but keep member_count (AC19)", async () => {
        await cleanupForecastGroupFixtures();
        const groups = await Promise.all(Array.from({ length: 25 }, (_, i) => createGroup(`${P} cap ${String(i).padStart(2, "0")}`)));
        await createFgs(groups.flatMap((group, g) =>
            Array.from({ length: 500 }, (_, m) => ({ code: `${P}-cap-${String(g).padStart(2, "0")}-${String(m).padStart(3, "0")}`, groupId: group.id }))));

        const { result, rowCounts } = await withRowCounts(() => forecastGroupService.page(query(`${P} cap`), NOW));

        // The member read stops at the page budget plus one count row per later section, not 25 × 500 rows.
        expect(Math.max(...rowCounts)).toBeLessThanOrEqual(5000 + 25);
        expect(result.items).toHaveLength(25);
        expect(result.items.slice(0, 10).map((item) => item.members.length)).toEqual(Array(10).fill(500));
        expect(result.items.slice(10).map((item) => item.members.length)).toEqual(Array(15).fill(0));
        expect(result.items.map((item) => item.member_count)).toEqual(Array(25).fill(500));
        expect(result.items.flatMap((item) => item.members)).toHaveLength(5000);
        expect(ResponseIntegrationForecastGroupPageSchema.safeParse(result).success).toBe(true);
    }, 120_000);

    test("a section of 600 members sends 500 and keeps member_count 600, in role then code order", async () => {
        await cleanupForecastGroupFixtures();
        const group = await createGroup(`${P} six Alpha`);
        await createFgs(Array.from({ length: 600 }, (_, i) => ({
            code: `${P}-six-${String(i).padStart(3, "0")}`, groupId: group.id, role: i === 599 ? "MAIN_BOTTLE" as const : null,
        })));

        const result = await forecastGroupService.page(query(`${P} six`), NOW);

        expect(result.items[0]).toMatchObject({ member_count: 600 });
        expect(result.items[0]!.members).toHaveLength(500);
        expect(result.items[0]!.members[0]!.code).toBe(`${P}-six-599`);
        expect(result.items[0]!.members[1]!.code).toBe(`${P}-six-000`);
    }, 60_000);

    test("612 ungrouped FG: UNGROUPED sends 500 members and member_count 612 (AC18)", async () => {
        await cleanupForecastGroupFixtures();
        await createFgs(Array.from({ length: 612 }, (_, i) => ({ code: `${P}-big-${String(i).padStart(4, "0")}` })));

        const result = await forecastGroupService.page(query(`${P}-big-`), NOW);

        expect(result.items).toHaveLength(1);
        expect(result.items[0]).toMatchObject({ kind: "UNGROUPED", member_count: 612 });
        expect(result.items[0]!.members).toHaveLength(INTEGRATION_FORECAST_GROUP_MEMBERS_MAX);
        expect(result.items[0]!.members[0]!.code).toBe(`${P}-big-0000`);
    }, 60_000);

    test("heavy 4-byte members stop at 3 MiB of serialized members, later sections shrink to none (AC21)", async () => {
        await cleanupForecastGroupFixtures();
        // Unique ASCII SKU of 100 characters (items.sku is VARCHAR(100)); the emoji name keeps 400 bytes and ends in a unique ASCII tail.
        const code = (index: number) => `${P}-h-${String(index).padStart(5, "0")}`.padEnd(100, "a");
        const groups = await Promise.all(Array.from({ length: 10 }, (_, i) => createGroup(`${P} heavy ${String(i).padStart(2, "0")}`)));
        await createFgs(groups.flatMap((group, g) => Array.from({ length: 500 }, (_, m) => {
            const index = g * 500 + m;
            return {
                code: code(index), name: `${"😀".repeat(200)} ${P}-h-${String(index).padStart(5, "0")}`, groupId: group.id,
            };
        })));

        const result = await forecastGroupService.page(query(`${P} heavy`), NOW);

        const sent = result.items.flatMap((item) => item.members);
        expect(sent.length).toBeLessThan(5000);
        expect(bytes(sent)).toBeLessThanOrEqual(MIB_3);
        const largest = Math.max(...sent.map((member) => Buffer.byteLength(JSON.stringify(member))));
        expect(bytes(sent) + largest).toBeGreaterThan(MIB_3); // stopped because of the byte budget, not early
        expect(result.items.map((item) => item.member_count)).toEqual(Array(10).fill(500));
        const lengths = result.items.map((item) => item.members.length);
        const cut = lengths.findIndex((length) => length < 500);
        expect(cut).toBeGreaterThan(0);
        expect(lengths.slice(cut + 1)).toEqual(Array(lengths.length - cut - 1).fill(0));
    }, 180_000);
});

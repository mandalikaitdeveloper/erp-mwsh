import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { addPeriodMonths, currentPeriodMonth, latestClosedPeriod } from "@erp/shared/lib/period-month";
import { ResponseIntegrationForecastGroupPageSchema } from "@erp/shared/integration/forecast-group/forecast-group.schema";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { flushRedis } from "../setup.js";
import { cleanupIntegrationClients, createIntegrationClientWithKey } from "./integration.fixture.js";
import {
    addIssuance, cleanupForecastGroupFixtures, createChannel, createFgs, createGroup, createOldFgMember, FG_FIXTURE_PREFIX as P,
} from "./forecast-group.fixture.js";

const BASE = "/api/integration/v1/forecast-groups";

let auth: { Authorization: string } = { Authorization: "" };
let catalogOnly: { Authorization: string } = { Authorization: "" };
let warehouseOnly: { Authorization: string } = { Authorization: "" };

type Member = { code: string; name: string; role: string | null; status: string };
type Section = { kind: string; id: string | null; name: string | null; member_count: number; members: Member[] };
type PageBody = { status: string; data: { items: Section[]; total: number; page: number; take: number } };

const request = (query: string, headers: Record<string, string> = auth) => app.request(`${BASE}${query}`, { headers });
const page = async (query: string) => {
    const res = await request(`?${query}`);
    return { status: res.status, text: await res.clone().text(), body: (await res.json()) as PageBody };
};
const own = (extra = "") => `search=${encodeURIComponent(P)}${extra}`;
const names = (items: Section[]) => items.map((item) => item.name);

const closed = latestClosedPeriod();
const open = currentPeriodMonth();
const [openYear, openMonth] = open.split("-").map(Number) as [number, number];
const older = addPeriodMonths(open, -2).split("-").map(Number) as [number, number];

beforeAll(async () => {
    await cleanupForecastGroupFixtures();
    await cleanupIntegrationClients();
    await flushRedis();
    auth = (await createIntegrationClientWithKey({ code: "fgread", scopes: ["integration:forecast-group:read"] })).authHeader;
    catalogOnly = (await createIntegrationClientWithKey({ code: "fgread-catalog", scopes: ["integration:catalog:read"] })).authHeader;
    warehouseOnly = (await createIntegrationClientWithKey({ code: "fgread-wh", scopes: ["integration:warehouse:read"] })).authHeader;

    const channel = await createChannel("routes");
    const [alpha, beta, , proto, reference] = await Promise.all(
        ["Alpha", "Beta", "Empty", "Proto", "Ref"].map((name) => createGroup(`${P} ${name}`)),
    );
    await prisma.prodevProjection.create({
        data: { forecast_group_id: proto!.id, reference_group_id: reference!.id, launch_month: openMonth, launch_year: openYear, horizon: 6, status: "OPEN", created_by: "fixture@test.local" },
    });
    const ids = await createFgs([
        { code: `${P}-001`, name: "Rose Absolu", groupId: alpha!.id, role: "ATOMIZER" },
        { code: `${P}-002`, name: "Musk Tonka", groupId: alpha!.id, role: "MAIN_BOTTLE", status: "DISCONTINUE" },
        { code: `${P}-003`, name: "Beta One", groupId: beta!.id },
        { code: `${P}-004`, name: "Beta Gone", groupId: beta!.id, deleted: true },
        { code: `${P}-005`, name: "Proto One", groupId: proto!.id },
        { code: `${P}-006`, name: "Free Ranger" },
        { code: `${P}-007`, name: "Role Only", role: "VIAL" },
        { code: `${P}-008`, name: "Free Deleted", deleted: true },
    ]);
    await addIssuance(ids.get(`${P}-001`)!, channel.id, closed.year, closed.month, 40);
    await addIssuance(ids.get(`${P}-003`)!, channel.id, closed.year, closed.month, 70);
    // The open month and an older month never count.
    await addIssuance(ids.get(`${P}-001`)!, channel.id, openYear, openMonth, 9999);
    await addIssuance(ids.get(`${P}-003`)!, channel.id, older[0], older[1], 9999);
});
beforeEach(flushRedis);
afterAll(async () => {
    await cleanupForecastGroupFixtures();
    await cleanupIntegrationClients();
});

describe("auth and scope (AC5, AB4)", () => {
    test("no key is 401", async () => {
        const res = await request("", {});
        expect(res.status).toBe(401);
        expect(await res.json()).toMatchObject({ success: false, code: "INTEGRATION_UNAUTHORIZED" });
    });

    test("a key with only integration:catalog:read is 403 INTEGRATION_FORBIDDEN_SCOPE (AC5, AB4)", async () => {
        const res = await request("", catalogOnly);
        expect(res.status).toBe(403);
        expect(await res.json()).toMatchObject({ success: false, code: "INTEGRATION_FORBIDDEN_SCOPE" });
    });

    test("a key with another scope is 403 as well", async () => {
        expect((await request("", warehouseOnly)).status).toBe(403);
    });

    test("the group scope does not open the catalog routes", async () => {
        const res = await app.request("/api/integration/v1/catalog/finished-goods", { headers: auth });
        expect(res.status).toBe(403);
    });
});

describe("query validation", () => {
    for (const [label, query] of [
        ["an unknown key", "foo=1"],
        ["a removed catalog key", "cursor=abc"],
        ["page 0", "page=0"],
        ["take 101", "take=101"],
        ["take 0", "take=0"],
        ["a search over 100 characters", `search=${"a".repeat(101)}`],
        ["a window above 10000 (AC10)", "page=101&take=100"],
        ["a deep page with take 1 (AB3)", "page=10001&take=1"],
        ["a huge page", "page=2147483647&take=100"],
        ["a text page", "page=abc"],
    ] as const) {
        test(`${label} is 422 VALIDATION_ERROR`, async () => {
            const res = await request(`?${query}`);
            expect(res.status).toBe(422);
            expect(await res.json()).toMatchObject({ success: false, code: "VALIDATION_ERROR" });
        });
    }

    test("the window bound itself is accepted: page 100 with take 100 answers 200 (AC10)", async () => {
        const { status, body } = await page(own("&page=100&take=100"));
        expect(status).toBe(200);
        expect(body.data).toMatchObject({ items: [], page: 100, take: 100 });
    });

    test("the 422 for a window above the bound names page", async () => {
        const res = await request("?page=101&take=100");
        const body = (await res.json()) as { details: Array<{ path: Array<string | number>; message: string }> };
        expect(res.status).toBe(422);
        expect(body.details[0]?.path).toEqual(["page"]);
        expect(body.details[0]?.message).toBe("Halaman melebihi batas data");
    });

    test("an empty search means no search", async () => {
        const { status, body } = await page("search=");
        expect(status).toBe(200);
        expect(body.data.total).toBeGreaterThanOrEqual(5);
    });
});

describe("sections (AC6, AC8, AC9, AC10, AC11, AC12)", () => {
    test("lists every group, an OPEN Prodev group and an empty one included, then UNGROUPED last", async () => {
        const { status, body } = await page(own());

        expect(status).toBe(200);
        expect(body.status).toBe("success");
        // Beta 70 > Alpha 40 in the closed month; the rest have 0 and sort by name; open and old months are ignored.
        expect(names(body.data.items)).toEqual([`${P} Beta`, `${P} Alpha`, `${P} Empty`, `${P} Proto`, `${P} Ref`, null]);
        expect(body.data.total).toBe(6);
        expect(body.data.items.at(-1)).toMatchObject({ kind: "UNGROUPED", id: null, name: null, member_count: 2 });
        expect(ResponseIntegrationForecastGroupPageSchema.safeParse(body.data).success).toBe(true);
    });

    test("members: every non-deleted status, deleted skipped, role then code; an empty group has 0 FG", async () => {
        const { body } = await page(own());
        const byName = (name: string) => body.data.items.find((item) => item.name === `${P} ${name}`)!;

        expect(byName("Beta")).toMatchObject({ kind: "GROUP", member_count: 1 });
        expect(byName("Beta").members.map((m) => m.code)).toEqual([`${P}-003`]);
        expect(byName("Alpha").members.map((m) => [m.code, m.role, m.status])).toEqual([
            [`${P}-002`, "MAIN_BOTTLE", "DISCONTINUE"], [`${P}-001`, "ATOMIZER", "ACTIVE"],
        ]);
        expect(byName("Empty")).toMatchObject({ member_count: 0, members: [] });
        expect(byName("Proto").members).toHaveLength(1);
        expect(typeof byName("Alpha").id).toBe("string");
    });

    test("UNGROUPED holds FG without a param row and FG whose group is null, never a deleted FG (AC10)", async () => {
        const { body } = await page(own());
        const ungrouped = body.data.items.at(-1)!;

        expect(ungrouped.members.map((m) => [m.code, m.role])).toEqual([[`${P}-007`, "VIAL"], [`${P}-006`, null]]);
        expect(ungrouped.member_count).toBe(2);
    });

    test("search by member name returns the group with all members (AC14)", async () => {
        const { body } = await page("search=ROSE%20absolu");

        expect(body.data.total).toBe(1);
        expect(body.data.items[0]!.name).toBe(`${P} Alpha`);
        expect(body.data.items[0]!.members.map((m) => m.code)).toEqual([`${P}-002`, `${P}-001`]);
    });

    test("UNGROUPED under a search keeps only the matching FG", async () => {
        const { body } = await page("search=free%20ranger");

        expect(body.data.items).toHaveLength(1);
        expect(body.data.items[0]).toMatchObject({ kind: "UNGROUPED", member_count: 1 });
        expect(body.data.items[0]!.members.map((m) => m.code)).toEqual([`${P}-006`]);
    });

    test("paging: page 2 of take 2, and an out-of-range page returns empty items with the total", async () => {
        const second = await page(own("&take=2&page=2"));
        const beyond = await page(own("&take=2&page=9"));

        expect(names(second.body.data.items)).toEqual([`${P} Empty`, `${P} Proto`]);
        expect(second.body.data).toMatchObject({ total: 6, page: 2, take: 2 });
        expect(beyond.status).toBe(200);
        expect(beyond.body.data).toEqual({ items: [], total: 6, page: 9, take: 2 });
    });

    test("a search that matches nothing returns an empty page, not an error", async () => {
        const { status, body } = await page("search=zzz-no-match-itfg");

        expect(status).toBe(200);
        expect(body.data).toEqual({ items: [], total: 0, page: 1, take: 25 });
    });
});

describe("response shape (AB5, AC7)", () => {
    test("sections and members hold only the contract keys; no issuance, percentage, version, or actor", async () => {
        const { text, body } = await page(own());

        for (const section of body.data.items) {
            expect(Object.keys(section).sort()).toEqual(["id", "kind", "member_count", "members", "name"]);
            for (const member of section.members) expect(Object.keys(member).sort()).toEqual(["code", "name", "role", "status"]);
        }
        expect(Object.keys(body.data).sort()).toEqual(["items", "page", "take", "total"]);
        expect(text).not.toMatch(/issu|qty|percent|version|deleted_at|updated_by|created_by|warning|eligib/i);
    });
});

describe("members are FG items (BR5, BR14, AC20, AC20c)", () => {
    const members = async (groupName: string): Promise<{ count: number; members: Member[] }> => {
        const { body } = await page(`search=${encodeURIComponent(groupName)}`);
        const section = body.data.items.find((item) => item.name === groupName)!;
        return { count: section.member_count, members: section.members };
    };

    test("code is the SKU, name comes from the item, and no slug is sent (AC20)", async () => {
        const group = await createGroup(`${P} ac20`);
        await createFgs([
            { code: "itfg-rs-100", name: "Rose EDP 100 ml", groupId: group.id, role: "MAIN_BOTTLE" },
            { code: "itfg-ll-50", name: "Lily EDP 50 ml", groupId: group.id, role: "VIAL" },
        ]);

        const result = await members(`${P} ac20`);

        expect(result.count).toBe(2);
        expect(result.members.map((m) => [m.code, m.name])).toEqual([["itfg-rs-100", "Rose EDP 100 ml"], ["itfg-ll-50", "Lily EDP 50 ml"]]);
        for (const member of result.members) expect(Object.keys(member).sort()).toEqual(["code", "name", "role", "status"]);
    });

    test("an old FG member (fg_id, no item_id) is never read: not listed, not counted (AC20c)", async () => {
        const group = await createGroup(`${P} ac20c`);
        await createFgs([{ code: "itfg-ac20c-a", name: "Item A", groupId: group.id }]);
        await createOldFgMember("itfg-ac20c-old", group.id);

        const result = await members(`${P} ac20c`);

        expect(result.count).toBe(1);
        expect(result.members.map((m) => m.code)).toEqual(["itfg-ac20c-a"]);
    });
});

describe("DB pool busy (outlet stock rule)", () => {
    test("a transaction that cannot start in time (P2028) is 503 INTEGRATION_BUSY with Retry-After: 1", async () => {
        const busy = new Prisma.PrismaClientKnownRequestError("Transaction API error: Unable to start a transaction in the given time.", {
            code: "P2028", clientVersion: Prisma.prismaVersion.client,
        });
        // spyOn(prisma, "$transaction") does not intercept the PrismaClient 7 proxy; replace the property in this test only.
        const original = prisma.$transaction;
        const rejectOnce = mock(() => Promise.reject(busy));
        prisma.$transaction = rejectOnce;
        try {
            const res = await request(`?${own()}`);
            expect(rejectOnce).toHaveBeenCalledTimes(1);
            expect(res.status).toBe(503);
            expect(res.headers.get("Retry-After")).toBe("1");
            expect(((await res.json()) as { code: string }).code).toBe("INTEGRATION_BUSY");
        } finally {
            prisma.$transaction = original;
        }
        expect((await request(`?${own()}`)).status).toBe(200);
    });

    test("an expired transaction (P2028 with meta.operation) stays 500, not 503", async () => {
        const expired = new Prisma.PrismaClientKnownRequestError("Transaction API error: A commit cannot be executed on an expired transaction.", {
            code: "P2028", clientVersion: Prisma.prismaVersion.client, meta: { operation: "commit", timeout: 5000, timeTaken: 5100 },
        });
        const original = prisma.$transaction;
        const rejectOnce = mock(() => Promise.reject(expired));
        prisma.$transaction = rejectOnce;
        try {
            const res = await request(`?${own()}`);
            expect(rejectOnce).toHaveBeenCalledTimes(1);
            expect(res.status).toBe(500);
            expect(res.headers.get("Retry-After")).toBeNull();
        } finally {
            prisma.$transaction = original;
        }
    });
});

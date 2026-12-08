import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { z } from "zod";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { suggestForecastGroups } from "../../../lib/planning/settings.bootstrap.engine.js";
import {
    confirmBootstrap,
    createGroup,
    getGroup,
    listGroups,
    listHistory,
    listItemOptions,
    previewBootstrap,
    updateGroup,
} from "../../../modules/application/forecast/settings/settings.service.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { itemForecastFixture } from "../fixtures/item-forecast.fixture.js";
import {
    QueryForecastItemOptionSchema,
    ResponseForecastItemOptionSchema,
} from "@erp/shared/forecast/settings/item-option.schema";
import {
    ResponseForecastGroupSchema,
    ResponseForecastGroupSummarySchema,
} from "@erp/shared/forecast/settings/group.schema";
import { ResponseForecastHistorySchema } from "@erp/shared/forecast/settings/history.schema";

// Settings on FG items (S8 T11, docs/modules/forecast/fg-items): members by item_id, member count of item rows
// only (AC10), live FG items only (AC9), item options, history snapshots, and the bootstrap Others rule (AC15).
const PREFIX = "FSETITM-";
const GROUP_PREFIX = "FSETITM-G";
const OLD_FG_PREFIX = "FSETITM-OLD-";
const ACTOR = "forecast-settings-items@test.local";
const BASE = "/api/app/forecast/settings";
const ALL = { canManageStructure: true, canManageAcuan: true, canManageEdar: true };
const fixture = itemForecastFixture({ prefix: PREFIX });

let allToken: string;
let readToken: string;

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const json = (token: string) => ({ ...auth(token), "content-type": "application/json" });
const envelope = <T extends z.ZodType>(schema: T) => z.object({ status: z.literal("success"), data: schema });
const member = (itemId: string, role: "MAIN_BOTTLE" | "VIAL" | "ATOMIZER" | "SINGLE" | null = "MAIN_BOTTLE") => ({
    item_id: itemId,
    role,
    reference_distribution_percentage: 100,
    distribution_percentage: 100,
    safety_percentage: 20,
});

async function cleanup(): Promise<void> {
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
    await prisma.forecastConfigHistory.deleteMany({ where: { actor_email: ACTOR } });
    await prisma.finishGoodForecastParam.updateMany({
        where: { OR: [{ item: { sku: { startsWith: PREFIX } } }, { fg: { code: { startsWith: OLD_FG_PREFIX } } }] },
        data: { forecast_group_id: null, forecast_role: null },
    });
    await prisma.forecastGroup.deleteMany({ where: { name_key: { startsWith: PREFIX } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: OLD_FG_PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: OLD_FG_PREFIX } } });
    await fixture.cleanup();
}

async function createRmItem(suffix: string): Promise<{ id: string }> {
    const category = await prisma.itemCategory.upsert({
        where: { slug: "fsetitm-rm-kategori" },
        create: { slug: "fsetitm-rm-kategori", name: "FSETITM RM KATEGORI" },
        update: {},
    });
    const unit = await prisma.unit.upsert({
        where: { slug: "fsetitm-rm-unit" },
        create: { slug: "fsetitm-rm-unit", name: "FSETITM RM UNIT" },
        update: {},
    });
    return prisma.item.create({
        data: { sku: `${PREFIX}${suffix}`, type: "RM", name: `FSETITM ${suffix}`, category_id: category.id, unit_id: unit.id, updated_by: ACTOR },
        select: { id: true },
    });
}

async function createOldFgMember(suffix: string, groupId: string): Promise<void> {
    const code = `${OLD_FG_PREFIX}${suffix}`;
    await prisma.finishGood.create({
        data: {
            code,
            slug: code.toLowerCase(),
            name: code,
            gender: "UNISEX",
            status: "ACTIVE",
            forecast_param: { create: { forecast_group_id: groupId, forecast_role: "MAIN_BOTTLE", distribution_percentage: 50 } },
        },
    });
}

beforeAll(async () => {
    const mint = (perms: string[]) =>
        encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: ACTOR });
    allToken = await mint(["forecast:read", "forecast:settings", "forecast:acuan-manage", "forecast:edar-manage"]);
    readToken = await mint(["forecast:read"]);
});
beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

describe("AC8: a planner adds an FG item to a group", () => {
    test("the item shows in the group and the member count is 1", async () => {
        const item = await fixture.createFgItem({ suffix: "A" });

        const response = await app.request(`${BASE}/groups`, {
            method: "POST",
            headers: json(allToken),
            body: JSON.stringify({ name: `${GROUP_PREFIX}8`, members: [member(item.id)] }),
        });

        expect(response.status).toBe(201);
        const group = envelope(ResponseForecastGroupSchema).parse(await response.json()).data;
        expect(group.members.map((row) => [row.item_id, row.sku])).toEqual([[item.id, item.sku]]);
        const list = await app.request(`${BASE}/groups?search=${GROUP_PREFIX}8`, { headers: auth(readToken) });
        const summary = envelope(z.object({ items: z.array(ResponseForecastGroupSummarySchema) })).parse(await list.json()).data.items;
        expect(summary.map((row) => row.member_count)).toEqual([1]);
    });

    test("an FG item without a parameter row gets one with the member values", async () => {
        const item = await fixture.createFgItem({ suffix: "NOPARAM", withParam: false });

        const group = await createGroup({ name: `${GROUP_PREFIX}NP`, members: [member(item.id)] }, ALL, ACTOR);

        expect(group.members).toHaveLength(1);
        const param = await prisma.finishGoodForecastParam.findUnique({ where: { item_id: item.id } });
        expect(param?.forecast_group_id).toBe(group.id);
        expect(param?.item_type).toBe("FG");
        expect(param?.fg_id).toBeNull();
    });

    test("an item that is in another group is refused with 409", async () => {
        const item = await fixture.createFgItem({ suffix: "TAKEN" });
        await createGroup({ name: `${GROUP_PREFIX}ONE`, members: [member(item.id)] }, ALL, ACTOR);

        await expect(createGroup({ name: `${GROUP_PREFIX}TWO`, members: [member(item.id)] }, ALL, ACTOR)).rejects.toMatchObject({
            statusCode: 409,
        });
    });

    test("an update detaches the item that left and keeps the version check", async () => {
        const first = await fixture.createFgItem({ suffix: "KEEP" });
        const second = await fixture.createFgItem({ suffix: "LEAVE" });
        const created = await createGroup({ name: `${GROUP_PREFIX}UP`, members: [member(first.id), member(second.id, "VIAL")] }, ALL, ACTOR);

        await expect(
            updateGroup(created.id, { name: created.name, version: created.version + 1, members: [member(first.id)] }, ALL, ACTOR),
        ).rejects.toMatchObject({ statusCode: 409 });
        const updated = await updateGroup(created.id, { name: created.name, version: created.version, members: [member(first.id)] }, ALL, ACTOR);

        expect(updated.members.map((row) => row.item_id)).toEqual([first.id]);
        expect((await prisma.finishGoodForecastParam.findUnique({ where: { item_id: second.id } }))?.forecast_group_id).toBeNull();
    });
});

describe("AC9: only live FG items join a group", () => {
    test("an RM item is refused with 422 and nothing is written", async () => {
        const rm = await createRmItem("RM1");

        const response = await app.request(`${BASE}/groups`, {
            method: "POST",
            headers: json(allToken),
            body: JSON.stringify({ name: `${GROUP_PREFIX}9`, members: [member(rm.id)] }),
        });

        expect(response.status).toBe(422);
        expect(await prisma.forecastGroup.count({ where: { name_key: { startsWith: GROUP_PREFIX } } })).toBe(0);
        expect(await prisma.finishGoodForecastParam.count({ where: { item_id: rm.id } })).toBe(0);
    });

    test("an unknown item id and an FG item in Trash are refused with 422", async () => {
        const trashed = await fixture.createFgItem({ suffix: "TRASH", deleted: true });

        await expect(
            createGroup({ name: `${GROUP_PREFIX}U1`, members: [member("11111111-1111-4111-8111-111111111111")] }, ALL, ACTOR),
        ).rejects.toMatchObject({ statusCode: 422 });
        await expect(createGroup({ name: `${GROUP_PREFIX}U2`, members: [member(trashed.id)] }, ALL, ACTOR)).rejects.toMatchObject({
            statusCode: 422,
        });
    });
});

describe("AC10: old FG members never count", () => {
    test("a group with 2 old FG members and 1 FG item member shows member count 1", async () => {
        const item = await fixture.createFgItem({ suffix: "NEW" });
        const group = await createGroup({ name: `${GROUP_PREFIX}10`, members: [member(item.id)] }, ALL, ACTOR);
        await createOldFgMember("1", group.id);
        await createOldFgMember("2", group.id);

        const list = await listGroups({ search: `${GROUP_PREFIX}10`, page: 1, take: 25 });
        const detail = await getGroup(group.id);

        expect(list.items.map((row) => row.member_count)).toEqual([1]);
        expect(detail.members.map((row) => row.item_id)).toEqual([item.id]);
        expect(detail.totals.edar).toBe(100);
    });

    test("a save of the group keeps the old FG rows in the group", async () => {
        const item = await fixture.createFgItem({ suffix: "NEW2" });
        const group = await createGroup({ name: `${GROUP_PREFIX}10B`, members: [member(item.id)] }, ALL, ACTOR);
        await createOldFgMember("3", group.id);

        await updateGroup(group.id, { name: group.name, version: group.version, members: [] }, ALL, ACTOR);

        const old = await prisma.finishGoodForecastParam.findFirst({ where: { fg: { code: `${OLD_FG_PREFIX}3` } } });
        expect(old?.forecast_group_id).toBe(group.id);
    });
});

describe("GET /item-options", () => {
    test("lists live ACTIVE FG items with the stored percentages, and defaults without a row", async () => {
        const withRow = await fixture.createFgItem({ suffix: "OPT1" });
        await prisma.finishGoodForecastParam.update({
            where: { item_id: withRow.id },
            data: { reference_distribution_percentage: 60, distribution_percentage: 55, safety_percentage: 12 },
        });
        const noRow = await fixture.createFgItem({ suffix: "OPT2", withParam: false });
        await fixture.createFgItem({ suffix: "OPT3", status: "NEW_LAUNCHING" });
        await fixture.createFgItem({ suffix: "OPT4", deleted: true });
        await createRmItem("OPT5");

        const response = await app.request(`${BASE}/item-options?search=${PREFIX}OPT&take=50`, { headers: auth(readToken) });

        expect(response.status).toBe(200);
        const page = envelope(
            z.object({ items: z.array(ResponseForecastItemOptionSchema), total: z.number(), query: QueryForecastItemOptionSchema }),
        ).parse(await response.json()).data;
        expect(page.items.map((row) => row.sku)).toEqual([`${PREFIX}OPT1`, `${PREFIX}OPT2`]);
        expect(page.items[0]).toMatchObject({ item_id: withRow.id, status: "ACTIVE", reference_distribution_percentage: 60, distribution_percentage: 55, safety_percentage: 12 });
        expect(page.items[1]).toMatchObject({ item_id: noRow.id, reference_distribution_percentage: null, distribution_percentage: 0, safety_percentage: 0 });
        expect((await listItemOptions({ search: `${PREFIX}OPT`, page: 1, take: 50 })).total).toBe(2);
    });

    test("the old /fg-options path is gone", async () => {
        const response = await app.request(`${BASE}/fg-options`, { headers: auth(readToken) });
        expect(response.status).toBe(404);
    });

    test("401 without a token and 403 without forecast:read", async () => {
        const noPerm = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: ACTOR });

        expect((await app.request(`${BASE}/item-options`)).status).toBe(401);
        expect((await app.request(`${BASE}/item-options`, { headers: auth(noPerm) })).status).toBe(403);
    });
});

describe("history snapshots", () => {
    test("a new snapshot names the item, and an old FG snapshot still parses", async () => {
        const item = await fixture.createFgItem({ suffix: "HIST" });
        const group = await createGroup({ name: `${GROUP_PREFIX}H`, members: [member(item.id)] }, ALL, ACTOR);
        await prisma.forecastConfigHistory.create({
            data: {
                entity_type: "GROUP",
                entity_id: group.id,
                group_id: group.id,
                action: "UPDATE",
                before: {
                    kind: "GROUP",
                    name: "OLD",
                    version: 1,
                    members: [
                        { fg_slug: "old-fg", fg_code: "OLD-1", fg_name: "Old FG", role: "VIAL", reference_distribution_percentage: null, distribution_percentage: 10, safety_percentage: 0 },
                    ],
                },
                actor_email: ACTOR,
            },
        });

        const page = await listHistory({ group_id: group.id, page: 1, take: 25 });

        const parsed = page.items.map((row) => ResponseForecastHistorySchema.parse(JSON.parse(JSON.stringify(row))));
        const created = parsed.find((row) => row.action === "CREATE");
        const old = parsed.find((row) => row.action === "UPDATE");
        expect(created?.after?.kind === "GROUP" && created.after.members).toEqual([
            expect.objectContaining({ item_id: item.id, sku: item.sku, name: expect.any(String) }),
        ]);
        expect(old?.before?.kind === "GROUP" && old.before.members[0]).toMatchObject({ fg_slug: "old-fg" });
    });
});

describe("AC15: bootstrap finds Others by items.is_others", () => {
    test("the engine gives an Others item the SINGLE role with no suggestion warning", () => {
        const base = { code: "X", category_slug: "edp", category_name: "EDP", size: 100, distribution_percentage: 0, reference_distribution_percentage: null, safety_percentage: 0 };

        const result = suggestForecastGroups([
            { ...base, key: "item-a", name: "ALPHA", is_others: true },
            { ...base, key: "item-b", name: "BETA", is_others: false },
        ]);

        const byKey = new Map(result.groups.flatMap((group) => group.members.map((row) => [row.key, row.role] as const)));
        expect(byKey.get("item-a")).toBe("SINGLE");
        expect(result.diagnostics.some((row) => row.key === "item-a")).toBe(false);
    });

    test("preview and confirm put item A (is_others) in Others and keep item B out of it", async () => {
        const a = await fixture.createFgItem({ suffix: "OTH 100", isOthers: true });
        const b = await fixture.createFgItem({ suffix: "REG 100", isOthers: false });

        const preview = await previewBootstrap({ search: PREFIX });

        const members = preview.groups.flatMap((group) => group.members);
        const memberA = members.find((row) => row.item_id === a.id);
        const memberB = members.find((row) => row.item_id === b.id);
        expect(memberA).toMatchObject({ role: "SINGLE", sku: a.sku });
        expect(preview.diagnostics.map((row) => row.item_id)).not.toContain(a.id);
        expect(preview.diagnostics.map((row) => row.item_id)).toContain(b.id);
        expect(memberB?.sku).toBe(b.sku);

        const confirmed = await confirmBootstrap(
            { groups: preview.groups.map((group) => ({ name: group.name, members: group.members.map(({ sku: _sku, name: _name, ...rest }) => rest) })) },
            ALL,
            ACTOR,
        );
        expect(confirmed.groups.flatMap((group) => group.members).map((row) => row.item_id).sort()).toEqual([a.id, b.id].sort());
    });
});

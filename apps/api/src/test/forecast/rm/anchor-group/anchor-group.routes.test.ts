import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Pool, type PoolClient } from "pg";
import { z } from "zod";
import { env } from "../../../../config/env.js";
import { Prisma } from "@prisma/client";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../setup.js";
import { ResponseFGRecipeMaterialListSchema } from "@erp/shared/forecast/recipe/recipe.schema";
import { ResponseRmAnchorGroupPreviewSchema, ResponseRmAnchorGroupSchema } from "@erp/shared/forecast/rm/anchor-group.schema";
import { givePairUnit } from "../../../fixtures/pair-unit.js";

const BASE = "/api/app/forecast/rm/anchor-groups";
const ACTOR_EMAIL = "anchor-group-routes@test.local";
const RM_PREFIX = "AGR-";
const FG_PREFIX = "AGRFG-";
const GROUP_PREFIX = "AGR group";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const json = (token: string) => ({ ...auth(token), "content-type": "application/json" });

/** Polls pg_stat_activity until another backend waits on a lock, so the test never depends on a fixed delay. */
async function waitForLockWait(connection: PoolClient): Promise<void> {
    for (let attempt = 0; attempt < 200; attempt += 1) {
        const { rows } = await connection.query(
            "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND pid <> pg_backend_pid()",
        );
        if (rows.length > 0) return;
        await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error("the preview never waited on the recipe lock");
}

const ItemEnvelopeSchema = z.object({ status: z.literal("success"), data: ResponseRmAnchorGroupSchema });
const ListEnvelopeSchema = z.object({
    status: z.literal("success"),
    data: z.object({ items: ResponseRmAnchorGroupSchema.array(), total: z.number() }),
});

let superToken: string;
let noPermToken: string;
let forecastReadToken: string;
let rmReadToken: string;
let anchorGroupsToken: string;

async function cleanup(): Promise<void> {
    await prisma.rmAnchorGroup.deleteMany({ where: { name: { startsWith: GROUP_PREFIX } } });
    await prisma.rMNeedOverride.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.forecast.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.fGRecipeItem.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: RM_PREFIX } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR_EMAIL } });
}

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: ACTOR_EMAIL });
    noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: ACTOR_EMAIL });
    forecastReadToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:read"], is_system: false, email: ACTOR_EMAIL });
    rmReadToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:read"], is_system: false, email: ACTOR_EMAIL });
    anchorGroupsToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:anchor-groups"], is_system: false, email: ACTOR_EMAIL });
});

beforeEach(cleanup);
afterEach(cleanup);

let counter = 0;
async function fixture() {
    counter += 1;
    const anchor = await prisma.rawMaterial.create({
        data: { barcode: `${RM_PREFIX}A${counter}`, slug: `${RM_PREFIX}a${counter}`.toLowerCase(), name: `AGR anchor ${counter}`, is_others: false },
    });
    const fg = await prisma.finishGood.create({
        data: { code: `${FG_PREFIX}${counter}`, slug: `${FG_PREFIX}${counter}`.toLowerCase(), name: `AGR FG ${counter}`, is_others: false, status: "ACTIVE" },
    });
    const member = await prisma.rawMaterial.create({
        data: { barcode: `${RM_PREFIX}M${counter}`, slug: `${RM_PREFIX}m${counter}`.toLowerCase(), name: `AGR member ${counter}`, is_others: false, unit_id: await givePairUnit(fg.id), paired_fg_id: fg.id },
    });
    await prisma.fGRecipe.create({ data: { fg_id: fg.id } });
    await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: member.id, quantity: new Prisma.Decimal(1) } });
    return { anchor, member, fg };
}

function validBody(anchorSlug: string, memberSlug: string, name = `${GROUP_PREFIX} ${counter}`) {
    return {
        name,
        anchor_rm_slug: anchorSlug,
        anchor_unit_label: "lembar",
        units_per_pack: 100,
        reference_packs: 140,
        reference_stock_quantity: 5000,
        minimum_order_packs: 20,
        members: [{ rm_slug: memberSlug, yield_per_anchor_unit: 256 }],
    };
}

describe("anchor groups: authentication and authorization", () => {
    test("every endpoint answers 401 without a token", async () => {
        for (const [method, path] of [["GET", BASE], ["GET", `${BASE}/1`], ["POST", BASE], ["PUT", `${BASE}/1`], ["DELETE", `${BASE}/1`]] as const) {
            expect((await app.request(path, { method })).status).toBe(401);
        }
    });

    test("GET list answers 403 without a read key (is_system: false)", async () => {
        expect((await app.request(BASE, { headers: auth(noPermToken) })).status).toBe(403);
    });

    test("C11: GET detail answers 403 without a read key (is_system: false)", async () => {
        const { anchor, member } = await fixture();
        const created = ItemEnvelopeSchema.parse(
            await (await app.request(BASE, { method: "POST", headers: json(anchorGroupsToken), body: JSON.stringify(validBody(anchor.slug, member.slug)) })).json(),
        );

        expect((await app.request(`${BASE}/${created.data.id}`, { headers: auth(noPermToken) })).status).toBe(403);
    });

    test("POST, PUT, and DELETE answer 403 without forecast:rm:anchor-groups", async () => {
        const { anchor, member } = await fixture();
        const body = JSON.stringify(validBody(anchor.slug, member.slug));
        for (const token of [noPermToken, rmReadToken, forecastReadToken]) {
            expect((await app.request(BASE, { method: "POST", headers: json(token), body })).status).toBe(403);
            expect((await app.request(`${BASE}/1`, { method: "PUT", headers: json(token), body })).status).toBe(403);
            expect((await app.request(`${BASE}/1`, { method: "DELETE", headers: auth(token) })).status).toBe(403);
        }
    });

    test("AC10: forecast:read alone lists and reads groups, forecast:rm:read alone lists", async () => {
        const { anchor, member } = await fixture();
        const created = ItemEnvelopeSchema.parse(
            await (await app.request(BASE, { method: "POST", headers: json(anchorGroupsToken), body: JSON.stringify(validBody(anchor.slug, member.slug)) })).json(),
        );

        const byForecastRead = await app.request(BASE, { headers: auth(forecastReadToken) });
        expect(byForecastRead.status).toBe(200);
        const byRmRead = await app.request(BASE, { headers: auth(rmReadToken) });
        expect(byRmRead.status).toBe(200);
        expect((await app.request(`${BASE}/${created.data.id}`, { headers: auth(forecastReadToken) })).status).toBe(200);
    });
});

describe("anchor groups: CRUD", () => {
    test("POST 201 creates, PUT 200 replaces, DELETE 200 removes, and each mutation is logged", async () => {
        const { anchor, member } = await fixture();

        const createRes = await app.request(BASE, { method: "POST", headers: json(anchorGroupsToken), body: JSON.stringify(validBody(anchor.slug, member.slug)) });
        expect(createRes.status).toBe(201);
        const created = ItemEnvelopeSchema.parse(await createRes.json()).data;
        expect(created.is_valid).toBe(true);

        const putRes = await app.request(`${BASE}/${created.id}`, {
            method: "PUT",
            headers: json(anchorGroupsToken),
            body: JSON.stringify({ ...validBody(anchor.slug, member.slug, created.name), units_per_pack: 50 }),
        });
        expect(putRes.status).toBe(200);
        expect(ItemEnvelopeSchema.parse(await putRes.json()).data.units_per_pack).toBe(50);

        const listRes = await app.request(`${BASE}?search=${encodeURIComponent(created.name)}`, { headers: auth(rmReadToken) });
        expect(ListEnvelopeSchema.parse(await listRes.json()).data.total).toBe(1);

        expect((await app.request(`${BASE}/${created.id}`, { method: "DELETE", headers: auth(anchorGroupsToken) })).status).toBe(200);
        expect((await app.request(`${BASE}/${created.id}`, { headers: auth(rmReadToken) })).status).toBe(404);

        const logs = await prisma.loggingActivity.findMany({ where: { email: ACTOR_EMAIL }, orderBy: { id: "asc" } });
        expect(logs.map((log) => log.activity)).toEqual(["CREATE", "UPDATE", "DELETE"]);
    });

    test("C13: the list answers the canonical page shape with the echoed query", async () => {
        const first = await fixture();
        await app.request(BASE, { method: "POST", headers: json(anchorGroupsToken), body: JSON.stringify(validBody(first.anchor.slug, first.member.slug)) });
        const second = await fixture();
        await app.request(BASE, { method: "POST", headers: json(anchorGroupsToken), body: JSON.stringify(validBody(second.anchor.slug, second.member.slug)) });

        const res = await app.request(`${BASE}?search=${encodeURIComponent(GROUP_PREFIX)}&page=2&take=1`, { headers: auth(rmReadToken) });

        expect(res.status).toBe(200);
        const { data } = (await res.json()) as { data: { items: unknown[]; total: number; page: number; take: number; query: Record<string, unknown> } };
        expect(data).toMatchObject({ total: 2, page: 2, take: 1, query: { search: GROUP_PREFIX, page: 2, take: 1 } });
        expect(data.items).toHaveLength(1);
    });

    test("list take: 500 is accepted, 501 is 400 VALIDATION_ERROR, and no take answers 25 (ADR 0026)", async () => {
        const take = async (search: string) => app.request(`${BASE}${search}`, { headers: auth(rmReadToken) });
        const max = await take("?take=500");
        expect(max.status).toBe(200);
        expect(((await max.json()) as { data: { take: number } }).data.take).toBe(500);
        const over = await take("?take=501");
        // This route validates its query with status 400 (anchor-group.route.ts), not the default 422.
        expect(over.status).toBe(400);
        expect(((await over.json()) as { code: string }).code).toBe("VALIDATION_ERROR");
        expect(((await (await take("")).json()) as { data: { take: number } }).data.take).toBe(25);
    });

    test("409 for a member without paired_fg_id and nothing is stored", async () => {
        const { anchor } = await fixture();
        const unpaired = await prisma.rawMaterial.create({
            data: { barcode: `${RM_PREFIX}U${counter}`, slug: `${RM_PREFIX}u${counter}`.toLowerCase(), name: "AGR unpaired", is_others: false },
        });

        const res = await app.request(BASE, { method: "POST", headers: json(anchorGroupsToken), body: JSON.stringify(validBody(anchor.slug, unpaired.slug)) });

        expect(res.status).toBe(409);
        expect(await prisma.rmAnchorGroup.count({ where: { name: { startsWith: GROUP_PREFIX } } })).toBe(0);
    });

    test("409 names the cause: taken group name, and RM already in another group", async () => {
        const first = await fixture();
        const firstBody = validBody(first.anchor.slug, first.member.slug);
        expect((await app.request(BASE, { method: "POST", headers: json(anchorGroupsToken), body: JSON.stringify(firstBody) })).status).toBe(201);

        const second = await fixture();
        const nameTaken = await app.request(BASE, {
            method: "POST",
            headers: json(anchorGroupsToken),
            body: JSON.stringify(validBody(second.anchor.slug, second.member.slug, firstBody.name)),
        });
        expect(nameTaken.status).toBe(409);
        expect(((await nameTaken.json()) as { message: string }).message).toBe("Nama grup anchor sudah dipakai");

        const rmTaken = await app.request(BASE, {
            method: "POST",
            headers: json(anchorGroupsToken),
            body: JSON.stringify(validBody(second.anchor.slug, first.member.slug, `${GROUP_PREFIX} other`)),
        });
        expect(rmTaken.status).toBe(409);
        expect(((await rmTaken.json()) as { message: string }).message).toBe(
            "Salah satu RM sudah menjadi anchor atau anggota di grup anchor lain",
        );
    });

    test("B1: 409 on a taken member carries details with the member index path", async () => {
        const first = await fixture();
        expect((await app.request(BASE, { method: "POST", headers: json(anchorGroupsToken), body: JSON.stringify(validBody(first.anchor.slug, first.member.slug)) })).status).toBe(201);

        const second = await fixture();
        const body = validBody(second.anchor.slug, second.member.slug, `${GROUP_PREFIX} other`);
        body.members.push({ rm_slug: first.member.slug, yield_per_anchor_unit: 10 });
        const res = await app.request(BASE, { method: "POST", headers: json(anchorGroupsToken), body: JSON.stringify(body) });

        expect(res.status).toBe(409);
        const payload = (await res.json()) as { code: string; details: { path: (string | number)[]; message: string }[] };
        expect(payload.code).toBe("CONFLICT");
        expect(payload.details).toHaveLength(1);
        expect(payload.details[0]!.path).toEqual(["members", 1, "rm_slug"]);
        expect(payload.details[0]!.message).toBe("RM sudah terdaftar di grup anchor lain");
    });

    test("B1: 409 on a taken anchor carries details with the anchor path", async () => {
        const first = await fixture();
        expect((await app.request(BASE, { method: "POST", headers: json(anchorGroupsToken), body: JSON.stringify(validBody(first.anchor.slug, first.member.slug)) })).status).toBe(201);

        const second = await fixture();
        const res = await app.request(BASE, {
            method: "POST",
            headers: json(anchorGroupsToken),
            body: JSON.stringify(validBody(first.anchor.slug, second.member.slug, `${GROUP_PREFIX} other`)),
        });

        expect(res.status).toBe(409);
        const payload = (await res.json()) as { code: string; details: { path: (string | number)[]; message: string }[] };
        expect(payload.code).toBe("CONFLICT");
        expect(payload.details).toEqual([{ path: ["anchor_rm_slug"], message: "RM sudah terdaftar di grup anchor lain" }]);
    });

    test("404 for an unknown RM slug and for an unknown group id", async () => {
        const { member } = await fixture();

        const missingRm = await app.request(BASE, { method: "POST", headers: json(anchorGroupsToken), body: JSON.stringify(validBody("agr-missing", member.slug)) });
        expect(missingRm.status).toBe(404);
        expect((await app.request(`${BASE}/999999999`, { headers: auth(rmReadToken) })).status).toBe(404);
        expect((await app.request(`${BASE}/999999999`, { method: "DELETE", headers: auth(anchorGroupsToken) })).status).toBe(404);
    });

    test("400 for a non-numeric group id", async () => {
        expect((await app.request(`${BASE}/abc`, { headers: auth(rmReadToken) })).status).toBe(400);
    });

    test("system position bypasses the key check", async () => {
        const { anchor, member } = await fixture();
        const res = await app.request(BASE, { method: "POST", headers: json(superToken), body: JSON.stringify(validBody(anchor.slug, member.slug)) });
        expect(res.status).toBe(201);
    });
});

describe("anchor groups: lookup materials", () => {
    const LOOKUP = `${BASE}/lookup/materials`;
    const LookupEnvelopeSchema = z.object({ status: z.literal("success"), data: ResponseFGRecipeMaterialListSchema });

    test("401 without a token, 403 without forecast:rm:anchor-groups", async () => {
        expect((await app.request(LOOKUP)).status).toBe(401);
        for (const token of [noPermToken, rmReadToken, forecastReadToken]) {
            expect((await app.request(LOOKUP, { headers: auth(token) })).status).toBe(403);
        }
    });

    test("200 lists regular, non-deleted RM in the recipe lookup shape and the path is not taken as an id", async () => {
        const { anchor } = await fixture();
        await prisma.rawMaterial.create({ data: { barcode: `${RM_PREFIX}OTH`, slug: `${RM_PREFIX}oth`.toLowerCase(), name: "AGR others", is_others: true } });
        await prisma.rawMaterial.create({ data: { barcode: `${RM_PREFIX}DEL`, slug: `${RM_PREFIX}del`.toLowerCase(), name: "AGR deleted", is_others: false, deleted_at: new Date() } });

        const res = await app.request(`${LOOKUP}?search=${RM_PREFIX}&take=50`, { headers: auth(anchorGroupsToken) });

        expect(res.status).toBe(200);
        const { data } = LookupEnvelopeSchema.parse(await res.json());
        const slugs = data.items.map((item) => item.slug);
        expect(slugs).toContain(anchor.slug);
        expect(slugs).not.toContain(`${RM_PREFIX}oth`.toLowerCase());
        expect(slugs).not.toContain(`${RM_PREFIX}del`.toLowerCase());
        expect(data).toMatchObject({ page: 1, take: 50, query: { search: RM_PREFIX } });
    });

    test("search narrows by name or barcode and pages", async () => {
        const { anchor, member } = await fixture();

        const byBarcode = LookupEnvelopeSchema.parse(await (await app.request(`${LOOKUP}?search=${anchor.barcode}`, { headers: auth(superToken) })).json()).data;
        expect(byBarcode.items.map((item) => item.slug)).toEqual([anchor.slug]);
        const byName = LookupEnvelopeSchema.parse(await (await app.request(`${LOOKUP}?search=${encodeURIComponent(member.name)}`, { headers: auth(superToken) })).json()).data;
        expect(byName.items.map((item) => item.slug)).toEqual([member.slug]);
        const paged = LookupEnvelopeSchema.parse(await (await app.request(`${LOOKUP}?search=${RM_PREFIX}&take=1&page=2`, { headers: auth(superToken) })).json()).data;
        expect(paged.items).toHaveLength(1);
        expect(paged.total).toBeGreaterThanOrEqual(2);
    });
});

describe("anchor groups: preview", () => {
    const FORECAST_SETTING_ID = 1;
    const monthDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));
    const setMode = (active: boolean) =>
        prisma.forecastSetting.upsert({
            where: { id: FORECAST_SETTING_ID },
            create: { id: FORECAST_SETTING_ID, fg_forecast_active: active },
            update: { fg_forecast_active: active },
        });
    let previousMode: boolean | null = null;
    beforeAll(async () => {
        previousMode = (await prisma.forecastSetting.findUnique({ where: { id: FORECAST_SETTING_ID } }))?.fg_forecast_active ?? null;
    });
    afterEach(async () => {
        if (previousMode === null) await prisma.forecastSetting.deleteMany({ where: { id: FORECAST_SETTING_ID } });
        else await setMode(previousMode);
    });

    async function createGroupWithForecast(demand: number) {
        const { anchor, member, fg } = await fixture();
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 10, year: 2026,
                base_forecast: new Prisma.Decimal(demand), final_forecast: new Prisma.Decimal(demand),
                model_used: "LINEAR_REGRESSION", status: "DRAFT",
                forecast_for: monthDate(10, 2026), generated_in: monthDate(10, 2026),
            },
        });
        const created = ItemEnvelopeSchema.parse(
            await (await app.request(BASE, { method: "POST", headers: json(anchorGroupsToken), body: JSON.stringify(validBody(anchor.slug, member.slug)) })).json(),
        ).data;
        return { anchor, member, fg, created };
    }

    test.each([true, false])("200 in both modes (FG_BOM %p): the saved group demand for one month", async (active) => {
        await setMode(active);
        const { anchor, member, created } = await createGroupWithForecast(5120);

        const res = await app.request(`${BASE}/${created.id}/preview?month=10&year=2026`, { headers: auth(forecastReadToken) });

        expect(res.status).toBe(200);
        const body = ResponseRmAnchorGroupPreviewSchema.parse((await res.json()).data);
        expect(body.members).toEqual([expect.objectContaining({ rm_slug: member.slug, fg_net_demand: 5120, rm_uncovered_need: 5120, yield_per_anchor_unit: 256, sheets: 20 })]);
        expect(body.anchor).toMatchObject({ rm_slug: anchor.slug, sheets: 20, packs: 0.2, stock_unit_need: 7.14 });
    });

    test.each([
        { label: "recipe multiplier 2", quantity: 2, useSize: false, multiplier: 2 },
        { label: "use_size_calc with size 3 and quantity 2", quantity: 2, useSize: true, multiplier: 6 },
    ])("C3: fg_net_demand is the FG demand before the recipe conversion ($label)", async ({ quantity, useSize, multiplier }) => {
        await setMode(true);
        const { member, fg, created } = await createGroupWithForecast(512);
        if (useSize) {
            const size = await prisma.finishGoodSize.upsert({ where: { size: 3 }, create: { size: 3 }, update: {} });
            await prisma.finishGood.update({ where: { id: fg.id }, data: { size_id: size.id } });
        }
        await prisma.fGRecipeItem.updateMany({ where: { fg_id: fg.id, rm_id: member.id }, data: { quantity: new Prisma.Decimal(quantity), use_size_calc: useSize } });

        const res = await app.request(`${BASE}/${created.id}/preview?month=10&year=2026`, { headers: auth(rmReadToken) });

        expect(res.status).toBe(200);
        const body = ResponseRmAnchorGroupPreviewSchema.parse((await res.json()).data);
        expect(body.members[0]).toMatchObject({ fg_net_demand: 512, rm_uncovered_need: 512 * multiplier });
    });

    test("audit #13: the preview FG demand is the gross forecast, so the FG stock is subtracted once (BR7, BR8)", async () => {
        await setMode(true);
        const { fg, created } = await createGroupWithForecast(562_500);
        await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "AGPV-LOC", period_month: new Date(Date.UTC(2026, 9, 1)), qty: 62_500 } });

        const res = await app.request(`${BASE}/${created.id}/preview?month=10&year=2026`, { headers: auth(rmReadToken) });

        expect(res.status).toBe(200);
        const body = ResponseRmAnchorGroupPreviewSchema.parse((await res.json()).data);
        expect(body.members[0]).toMatchObject({ fg_net_demand: 562_500, rm_uncovered_need: 500_000 });
    });

    test("rm-model-safety AC15: a non-member Model FG X gives the anchor stock_unit_need M1 440 (before T6: 600)", async () => {
        await setMode(true);
        // The member FG has no forecast row in the cover horizon 11/2026–2/2027, so the members add no need.
        const { anchor, member } = await fixture();
        const created = ItemEnvelopeSchema.parse(
            await (await app.request(BASE, { method: "POST", headers: json(anchorGroupsToken), body: JSON.stringify(validBody(anchor.slug, member.slug)) })).json(),
        ).data;
        // FG X of the common data, outside the group, with 2 RM R (the anchor) per FG X: Base M1 200, % sistem 35,
        // % manual 5, Manual Ratio 10, Final M1 300 on the first month of its run, Safety FC 70, M2 90, M3 95, M4 95,
        // FG stock 0. S = 80, M1 read 220, so the anchor need M1 is 220 × 2 = 440.
        const fgX = await prisma.finishGood.create({
            data: { code: `${FG_PREFIX}X${counter}`, slug: `${FG_PREFIX}x${counter}`.toLowerCase(), name: `AGR FG X ${counter}`, is_others: false, status: "ACTIVE" },
        });
        await prisma.fGRecipe.create({ data: { fg_id: fgX.id } });
        await prisma.fGRecipeItem.create({ data: { fg_id: fgX.id, rm_id: anchor.id, quantity: new Prisma.Decimal(2) } });
        const months = [{ month: 11, year: 2026, base: 200, final: 300 }, { month: 12, year: 2026, base: 90, final: 90 }, { month: 1, year: 2027, base: 95, final: 95 }, { month: 2, year: 2027, base: 95, final: 95 }];
        for (const [index, row] of months.entries()) {
            await prisma.forecast.create({
                data: {
                    fg_id: fgX.id, month: row.month, year: row.year,
                    base_forecast: new Prisma.Decimal(row.base), final_forecast: new Prisma.Decimal(row.final),
                    model_used: "LINEAR_REGRESSION", is_actionable: index === 0, status: "DRAFT",
                    forecast_for: monthDate(row.month, row.year), generated_in: monthDate(11, 2026),
                },
            });
        }
        await prisma.fGSafetyStock.create({
            data: {
                fg_id: fgX.id, month: 11, year: 2026, mean_absolute_error: 0, z_value_used: 1.65,
                safety_stock_quantity: new Prisma.Decimal(70), safety_stock_ratio: new Prisma.Decimal(35), additional_ratio: new Prisma.Decimal(5),
            },
        });

        const res = await app.request(`${BASE}/${created.id}/preview?month=11&year=2026`, { headers: auth(rmReadToken) });

        expect(res.status).toBe(200);
        const body = ResponseRmAnchorGroupPreviewSchema.parse((await res.json()).data);
        expect(body.members).toEqual([expect.objectContaining({ rm_slug: member.slug, fg_net_demand: 0, sheets: 0 })]);
        expect(body.anchor).toMatchObject({ rm_slug: anchor.slug, sheets: 0, stock_unit_need: 440 });
    });

    test("C9: preview reads one snapshot, so a config edit between its reads shows in neither", async () => {
        await setMode(true);
        const { member, created } = await createGroupWithForecast(512);
        // A second real connection holds an exclusive lock on the recipe table. The preview reads the
        // group first (its snapshot starts), then blocks on the recipe read. While it waits, this
        // connection commits the yield edit and releases the lock. No production function is replaced.
        const editor = new Pool({ connectionString: env.DATABASE_URL, max: 1 });
        const connection = await editor.connect();
        let res: Response;
        try {
            await connection.query("BEGIN");
            await connection.query("LOCK TABLE fg_recipe_items IN ACCESS EXCLUSIVE MODE");
            const pending = app.request(`${BASE}/${created.id}/preview?month=10&year=2026`, { headers: auth(rmReadToken) });
            await waitForLockWait(connection);
            await connection.query("UPDATE rm_anchor_group_items SET yield_per_anchor_unit = 128 WHERE rm_id = $1", [member.id]);
            await connection.query("COMMIT");
            res = await pending;
        } finally {
            connection.release();
            await editor.end();
        }

        expect(res.status).toBe(200);
        const body = ResponseRmAnchorGroupPreviewSchema.parse((await res.json()).data);
        // yield 256 as read first: 512 / 256 = 2 sheets. A read of the new yield (128) would give 4.
        expect(body.members[0]).toMatchObject({ yield_per_anchor_unit: 256, sheets: 2 });
    });

    test("ignores saved overrides and writes no row", async () => {
        await setMode(true);
        const { anchor, member, created } = await createGroupWithForecast(5120);
        const url = `${BASE}/${created.id}/preview?month=10&year=2026`;
        const plain = (await (await app.request(url, { headers: auth(rmReadToken) })).json()).data;
        await prisma.rMNeedOverride.createMany({
            data: [
                { rm_id: member.id, month: 10, year: 2026, quantity: new Prisma.Decimal(99999), created_by: ACTOR_EMAIL },
                { rm_id: anchor.id, month: 10, year: 2026, quantity: new Prisma.Decimal(77777), created_by: ACTOR_EMAIL },
            ],
        });
        const rowsBefore = await prisma.rMNeedOverride.count();
        const logsBefore = await prisma.loggingActivity.count({ where: { email: ACTOR_EMAIL } });

        const withOverrides = (await (await app.request(url, { headers: auth(rmReadToken) })).json()).data;

        expect(withOverrides).toEqual(plain);
        expect(await prisma.rMNeedOverride.count()).toBe(rowsBefore);
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR_EMAIL } })).toBe(logsBefore);
    });

    test("400 without a valid month and year, 404 for an unknown group, 401 and 403 by key", async () => {
        const { created } = await createGroupWithForecast(100);

        expect((await app.request(`${BASE}/${created.id}/preview`, { headers: auth(rmReadToken) })).status).toBe(400);
        expect((await app.request(`${BASE}/${created.id}/preview?month=13&year=2026`, { headers: auth(rmReadToken) })).status).toBe(400);
        expect((await app.request(`${BASE}/999999999/preview?month=10&year=2026`, { headers: auth(rmReadToken) })).status).toBe(404);
        expect((await app.request(`${BASE}/${created.id}/preview?month=10&year=2026`)).status).toBe(401);
        expect((await app.request(`${BASE}/${created.id}/preview?month=10&year=2026`, { headers: auth(noPermToken) })).status).toBe(403);
    });

    test("409 for an invalid group", async () => {
        const { member, created } = await createGroupWithForecast(100);
        await prisma.fGRecipeItem.deleteMany({ where: { rm_id: member.id } });

        const res = await app.request(`${BASE}/${created.id}/preview?month=10&year=2026`, { headers: auth(rmReadToken) });

        expect(res.status).toBe(409);
    });

    test.each(["ANCHOR", "MEMBER"] as const)("BR18: a group that lost its %s item is listed invalid and its preview answers 409", async (role) => {
        const { created } = await createGroupWithForecast(100);
        await prisma.rmAnchorGroupItem.deleteMany({ where: { group_id: created.id, role } });

        const list = ListEnvelopeSchema.parse(await (await app.request(`${BASE}?search=${encodeURIComponent(created.name)}`, { headers: auth(rmReadToken) })).json());
        const res = await app.request(`${BASE}/${created.id}/preview?month=10&year=2026`, { headers: auth(rmReadToken) });

        expect(list.data.items.map((item) => [item.id, item.is_valid, item.invalid_reasons])).toEqual([
            [created.id, false, [role === "ANCHOR" ? "Grup belum punya RM anchor" : "Grup belum punya anggota"]],
        ]);
        expect(res.status).toBe(409);
    });

    test.each([true, false])("AC11/BR12: an overflowing group answers 400 on the planning list (FG_BOM %p) and on preview; the settings list answers 200", async (active) => {
        await setMode(active);
        const { anchor, member, fg } = await fixture();
        // The settings list reads the current month, the planning list reads October 2026.
        const now = new Date();
        const periods = [{ month: 10, year: 2026 }, { month: now.getUTCMonth() + 1, year: now.getUTCFullYear() }];
        for (const { month, year } of periods.filter((p, i) => periods.findIndex((q) => q.month === p.month && q.year === p.year) === i)) {
            await prisma.forecast.create({
                data: {
                    fg_id: fg.id, month, year,
                    base_forecast: new Prisma.Decimal(1_000_000_000_000), final_forecast: new Prisma.Decimal(1_000_000_000_000),
                    model_used: "LINEAR_REGRESSION", status: "DRAFT",
                    forecast_for: monthDate(month, year), generated_in: monthDate(month, year),
                },
            });
        }
        const group = await prisma.rmAnchorGroup.create({
            data: {
                name: `${GROUP_PREFIX} overflow`,
                anchor_unit_label: "lembar",
                units_per_pack: 100,
                stock_per_anchor_unit: new Prisma.Decimal(1),
                items: {
                    create: [
                        { rm_id: anchor.id, role: "ANCHOR" },
                        { rm_id: member.id, role: "MEMBER", yield_per_anchor_unit: new Prisma.Decimal("0.000001") },
                    ],
                },
            },
        });

        const list = await app.request("/api/app/forecast/rm?group=TESTER&visibility=ALL&start_month=10&start_year=2026&horizon=2", { headers: auth(rmReadToken) });
        expect(list.status).toBe(400);
        expect(((await list.json()) as { message: string }).message).toContain(group.name);

        const settings = ListEnvelopeSchema.parse(await (await app.request(`${BASE}?search=${encodeURIComponent(group.name)}`, { headers: auth(rmReadToken) })).json());
        expect(settings.data.items[0]).toMatchObject({ is_valid: true });

        expect((await app.request(`${BASE}/${group.id}/preview?month=10&year=2026`, { headers: auth(rmReadToken) })).status).toBe(400);
    });
});

describe("anchor groups: abuse cases", () => {
    test("AB1: a body that carries computed values is rejected with 422", async () => {
        const { anchor, member } = await fixture();
        for (const extra of [{ need: 10 }, { sheets: 2 }, { share: 0.5 }]) {
            const res = await app.request(BASE, {
                method: "POST",
                headers: json(anchorGroupsToken),
                body: JSON.stringify({ ...validBody(anchor.slug, member.slug), ...extra }),
            });
            expect(res.status).toBe(422);
        }
        const memberExtra = await app.request(BASE, {
            method: "POST",
            headers: json(anchorGroupsToken),
            body: JSON.stringify({ ...validBody(anchor.slug, member.slug), members: [{ rm_slug: member.slug, yield_per_anchor_unit: 256, sheets: 1 }] }),
        });
        expect(memberExtra.status).toBe(422);
    });

    test("AB5: extreme numbers and member counts are rejected with 422", async () => {
        const { anchor, member } = await fixture();
        const send = (patch: Record<string, unknown>) =>
            app.request(BASE, { method: "POST", headers: json(anchorGroupsToken), body: JSON.stringify({ ...validBody(anchor.slug, member.slug), ...patch }) });

        expect((await send({ members: [{ rm_slug: member.slug, yield_per_anchor_unit: 0 }] })).status).toBe(422);
        expect((await send({ members: [{ rm_slug: member.slug, yield_per_anchor_unit: -1 }] })).status).toBe(422);
        expect((await send({ members: [{ rm_slug: member.slug, yield_per_anchor_unit: 1_000_001 }] })).status).toBe(422);
        expect((await send({ reference_stock_quantity: 0 })).status).toBe(422);
        expect((await send({ reference_packs: 0 })).status).toBe(422);
        expect((await send({ minimum_order_packs: 100_001 })).status).toBe(422);
        expect((await send({ stock_per_anchor_unit: 0.357 })).status).toBe(422);
        expect((await send({ units_per_pack: 100_001 })).status).toBe(422);
        expect((await send({ members: [] })).status).toBe(422);
        const tooMany = Array.from({ length: 201 }, (_, index) => ({ rm_slug: `agr-many-${index}`, yield_per_anchor_unit: 1 }));
        expect((await send({ members: tooMany })).status).toBe(422);
    });
});

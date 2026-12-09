import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import {
    QueryForecastGroupSchema,
    ResponseForecastGroupSchema,
    ResponseForecastGroupSummarySchema,
} from "@erp/shared/forecast/settings/group.schema";
import {
    ResponseForecastBootstrapConfirmSchema,
    ResponseForecastBootstrapSchema,
    RequestForecastBootstrapCandidateSchema,
} from "@erp/shared/forecast/settings/bootstrap.schema";
import {
    QueryForecastItemOptionSchema,
    ResponseForecastItemOptionSchema,
} from "@erp/shared/forecast/settings/item-option.schema";
import {
    FORECAST_AUTO_SWITCH_MARGIN_DEFAULT,
    ResponseForecastSettingSchema,
    WAREHOUSE_SAFETY_DEFAULTS,
} from "@erp/shared/forecast/settings/settings.schema";
import {
    QueryForecastHistorySchema,
    ResponseForecastHistorySchema,
} from "@erp/shared/forecast/settings/history.schema";
import {
    QueryForecastPercentageSchema,
    ResponseForecastPercentageSchema,
} from "@erp/shared/forecast/settings/percentage.schema";

const BASE = "/api/app/forecast/settings";
const PREFIX = "FG-SET-ROUTE-";
const CATEGORY_PREFIX = "fg-set-route-";
const ACTOR = "forecast-settings-route@test.local";
const YEARS = [2095, 2096];
const VALID_ID = "11111111-1111-4111-8111-111111111111";
// Every PUT /forecast/settings body states both scopes: the field is required with no default (AB3).
const WAREHOUSE_SAFETY_BODY = WAREHOUSE_SAFETY_DEFAULTS;

let systemToken: string;
let noPermToken: string;
let readToken: string;
let rmReadToken: string;
let settingsToken: string;
// Success paths of the main PUT and of the horizon PUT carry only their own key (S01, T02): no extra read key hides a wrong route guard.
let settingsOnlyToken: string;
let horizonOnlyToken: string;
let acuanToken: string;
let edarToken: string;
let acuanEdarToken: string;
let settingsAcuanToken: string;
let allToken: string;
let historyClearToken: string;

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const json = (token: string) => ({ ...auth(token), "content-type": "application/json" });
const successEnvelope = <T extends z.ZodType>(schema: T) =>
    z.object({ status: z.literal("success"), data: schema });
const mutationEnvelope = successEnvelope(z.object({ message: z.string() }));
const paginatedEnvelope = <T extends z.ZodType, Q extends z.ZodType>(item: T, query: Q) =>
    successEnvelope(z.object({
        items: z.array(item),
        total: z.number().int().nonnegative(),
        page: z.number().int().positive(),
        take: z.number().int().positive(),
        query,
    }));

const percentageEnvelope = successEnvelope(z.array(ResponseForecastPercentageSchema).length(12));

async function cleanup(): Promise<void> {
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
    await prisma.forecastConfigHistory.deleteMany({ where: { actor_email: ACTOR } });
    await prisma.forecastPercentage.deleteMany({ where: { year: { in: YEARS } } });
    await prisma.finishGoodForecastParam.updateMany({
        where: { item: { sku: { startsWith: PREFIX } } },
        data: { forecast_group_id: null, forecast_role: null },
    });
    await prisma.forecastGroup.deleteMany({ where: { name_key: { startsWith: PREFIX } } });
    await prisma.forecast.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.fGSafetyStock.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { slug: { startsWith: CATEGORY_PREFIX } } });
    await prisma.finishGoodSize.deleteMany({ where: { size: { gte: 9500, lte: 9699 } } });
    await prisma.forecastSetting.upsert({
        where: { id: 1 },
        create: { id: 1 },
        update: {
            forecast_method: "MODEL",
            use_lead_time: false,
            sales_history_months: 3,
            safety_window_months: 4,
            // The RM run tests of the same worker read the margin: restore the migration default (BR8).
            auto_switch_margin: FORECAST_AUTO_SWITCH_MARGIN_DEFAULT,
            // The scope tests change the six columns: restore the deploy defaults (data.md → Changed table).
            warehouse_safety_top6_percentage: WAREHOUSE_SAFETY_DEFAULTS.top6.percentage,
            warehouse_safety_top6_sales_window_months: WAREHOUSE_SAFETY_DEFAULTS.top6.sales_window_months,
            warehouse_safety_top6_application_months: WAREHOUSE_SAFETY_DEFAULTS.top6.application_months,
            warehouse_safety_others_percentage: WAREHOUSE_SAFETY_DEFAULTS.others.percentage,
            warehouse_safety_others_sales_window_months: WAREHOUSE_SAFETY_DEFAULTS.others.sales_window_months,
            warehouse_safety_others_application_months: WAREHOUSE_SAFETY_DEFAULTS.others.application_months,
            updated_by: null,
        },
    });
}

// An FG item with its parameter row keyed by item_id (S8).
async function createFg(
    suffix: string,
    options: { edar?: number; acuan?: number | null; status?: "ACTIVE" | "NEW_LAUNCHING" | "DISCONTINUE"; size?: number } = {},
) {
    const category = await prisma.itemCategory.create({
        data: { slug: `${CATEGORY_PREFIX}${suffix.toLowerCase()}`, name: "EDP" },
    });
    const unit = await prisma.unit.upsert({
        where: { slug: `${CATEGORY_PREFIX}unit` },
        create: { slug: `${CATEGORY_PREFIX}unit`, name: "FG SET ROUTE UNIT" },
        update: {},
    });
    const sizeValue = options.size ?? 9500 + suffix.charCodeAt(0);
    const size = await prisma.finishGoodSize.upsert({
        where: { size: sizeValue },
        create: { size: sizeValue },
        update: {},
    });
    const item = await prisma.item.create({
        data: {
            sku: `${PREFIX}${suffix}`,
            type: "FG",
            name: `${PREFIX}${suffix} 100`,
            status: options.status ?? "ACTIVE",
            category_id: category.id,
            unit_id: unit.id,
            size_id: size.id,
            gender: "WOMEN",
            updated_by: ACTOR,
        },
    });
    await prisma.finishGoodForecastParam.create({
        data: {
            item_id: item.id,
            item_type: "FG",
            distribution_percentage: options.edar ?? 100,
            reference_distribution_percentage: options.acuan,
            safety_percentage: 25,
            z_value: 1.8,
            lead_time: 17,
        },
    });
    return item;
}

function member(fg: { id: string }, acuan = 100, edar = 100, safety = 20) {
    return {
        item_id: fg.id,
        role: "MAIN_BOTTLE" as const,
        reference_distribution_percentage: acuan,
        distribution_percentage: edar,
        safety_percentage: safety,
    };
}

async function postGroup(token: string, suffix: string, fg: { id: string }, acuan = 100, edar = 100) {
    return app.request(`${BASE}/groups`, {
        method: "POST",
        headers: json(token),
        body: JSON.stringify({ name: `${PREFIX}${suffix}`, members: [member(fg, acuan, edar)] }),
    });
}

async function latestActivity(action: "CREATE" | "UPDATE" | "DELETE") {
    return prisma.loggingActivity.findFirst({
        where: { email: ACTOR, activity: action },
        orderBy: { id: "desc" },
    });
}

beforeAll(async () => {
    const mint = (perms: string[], isSystem = false, systemAccount = false) => encryptAccess({
        sub: systemAccount ? TEST_SUPERADMIN_ID : TEST_STAFF_ID,
        role: systemAccount ? "superadmin" : "staff",
        perms,
        is_system: isSystem,
        email: systemAccount ? "superadmin@test.local" : ACTOR,
    });
    rmReadToken = await mint(["forecast:rm:read"]);
    settingsOnlyToken = await mint(["forecast:settings"]);
    horizonOnlyToken = await mint(["forecast:horizon-settings"]);
    [systemToken, noPermToken, readToken, settingsToken, acuanToken, edarToken, acuanEdarToken, settingsAcuanToken, allToken, historyClearToken] = await Promise.all([
        mint([], true, true),
        mint([]),
        mint(["forecast:read"]),
        mint(["forecast:read", "forecast:settings"]),
        mint(["forecast:read", "forecast:acuan-manage"]),
        mint(["forecast:read", "forecast:edar-manage"]),
        mint(["forecast:read", "forecast:acuan-manage", "forecast:edar-manage"]),
        mint(["forecast:read", "forecast:settings", "forecast:acuan-manage"]),
        mint(["forecast:read", "forecast:settings", "forecast:acuan-manage", "forecast:edar-manage"]),
        mint(["forecast:read", "forecast:history-clear"]),
    ]);
});

beforeEach(cleanup);
afterEach(cleanup);

const endpointCases = [
    { name: "global read", path: BASE, method: "GET", denied: () => noPermToken },
    { name: "global update", path: BASE, method: "PUT", denied: () => readToken, body: { forecast_method: "MODEL", use_lead_time: false, sales_history_months: 3, safety_window_months: 4, warehouse_safety: WAREHOUSE_SAFETY_BODY } },
    { name: "group list", path: `${BASE}/groups`, method: "GET", denied: () => noPermToken },
    { name: "group create", path: `${BASE}/groups`, method: "POST", denied: () => readToken, body: { name: "Auth", members: [] } },
    { name: "bootstrap preview", path: `${BASE}/groups/bootstrap-preview`, method: "POST", denied: () => noPermToken, body: {} },
    { name: "bootstrap confirm", path: `${BASE}/groups/bootstrap-confirm`, method: "POST", denied: () => readToken, body: { groups: [{ name: "Auth", members: [] }] } },
    { name: "group detail", path: `${BASE}/groups/${VALID_ID}`, method: "GET", denied: () => noPermToken },
    { name: "group update", path: `${BASE}/groups/${VALID_ID}`, method: "PUT", denied: () => readToken, body: { name: "Auth", version: 1, members: [] } },
    { name: "group delete", path: `${BASE}/groups/${VALID_ID}`, method: "DELETE", denied: () => readToken },
    { name: "item options", path: `${BASE}/item-options`, method: "GET", denied: () => noPermToken },
    { name: "percentage read", path: `${BASE}/percentages?year=2095`, method: "GET", denied: () => noPermToken },
    { name: "percentage update", path: `${BASE}/percentages`, method: "PUT", denied: () => readToken, body: { year: 2095, values: [] } },
    { name: "history", path: `${BASE}/history`, method: "GET", denied: () => noPermToken },
    { name: "history clear", path: `${BASE}/history/clear`, method: "POST", denied: () => readToken, body: { mode: "all" } },
] as const;

describe("forecast settings route authentication and explicit permissions", () => {
    test("RM-only reader can read mode but cannot update settings or read FG groups", async () => {
        const response = await app.request(BASE, { headers: auth(rmReadToken) });
        expect(response.status).toBe(200);
        expect(successEnvelope(ResponseForecastSettingSchema).safeParse(await response.json()).success).toBe(true);
        expect((await app.request(BASE, { method: "PUT", headers: json(rmReadToken), body: JSON.stringify({ fg_forecast_active: false }) })).status).toBe(403);
        expect((await app.request(`${BASE}/groups`, { headers: auth(rmReadToken) })).status).toBe(403);
    });
    for (const endpoint of endpointCases) {
        test(`${endpoint.name}: 401 without authentication`, async () => {
            const hasBody = "body" in endpoint;
            const response = await app.request(endpoint.path, {
                method: endpoint.method,
                headers: hasBody ? { "content-type": "application/json" } : undefined,
                body: hasBody ? JSON.stringify(endpoint.body) : undefined,
            });
            expect(response.status).toBe(401);
        });

        test(`${endpoint.name}: 403 without the explicit route permission`, async () => {
            const hasBody = "body" in endpoint;
            const response = await app.request(endpoint.path, {
                method: endpoint.method,
                headers: hasBody ? json(endpoint.denied()) : auth(endpoint.denied()),
                body: hasBody ? JSON.stringify(endpoint.body) : undefined,
            });
            expect(response.status).toBe(403);
        });
    }
});

describe("forecast settings empty-permission system bypass", () => {
    const readEndpoints = [
        { name: "global read", path: BASE },
        { name: "group list", path: `${BASE}/groups` },
        { name: "item options", path: `${BASE}/item-options` },
        { name: "percentage read", path: `${BASE}/percentages?year=2095` },
        { name: "history", path: `${BASE}/history` },
    ] as const;

    for (const endpoint of readEndpoints) {
        test(`${endpoint.name}: empty-permission system account is not blocked`, async () => {
            const response = await app.request(endpoint.path, { headers: auth(systemToken) });
            expect(response.status).not.toBe(401);
            expect(response.status).not.toBe(403);
        });
    }

    test("bootstrap preview: empty-permission system account is not blocked", async () => {
        const response = await app.request(`${BASE}/groups/bootstrap-preview`, {
            method: "POST",
            headers: json(systemToken),
            body: JSON.stringify({}),
        });
        expect(response.status).not.toBe(401);
        expect(response.status).not.toBe(403);
    });
});

describe("forecast settings shared response parsing", () => {
    test("parses every Settings endpoint response data with the shared schemas", async () => {
        const fg = await createFg("PARSE", { edar: 100, acuan: 100, size: 100 });

        const globalResponse = await app.request(BASE, { headers: auth(readToken) });
        expect(globalResponse.status).toBe(200);
        successEnvelope(ResponseForecastSettingSchema).parse(await globalResponse.json());

        const globalUpdateResponse = await app.request(BASE, {
            method: "PUT",
            headers: json(settingsToken),
            body: JSON.stringify({
                forecast_method: "MODEL",
                use_lead_time: true,
                sales_history_months: 4,
                safety_window_months: 5,
                outlet_service_level: 95,
                warehouse_safety: WAREHOUSE_SAFETY_BODY,
            }),
        });
        expect(globalUpdateResponse.status).toBe(200);
        expect(successEnvelope(ResponseForecastSettingSchema).parse(await globalUpdateResponse.json()).data.outlet_service_level).toBe(95);
        const invalidLevel = await app.request(BASE, {
            method: "PUT", headers: json(settingsToken),
            body: JSON.stringify({ forecast_method: "MODEL", use_lead_time: true, sales_history_months: 4, safety_window_months: 5, outlet_service_level: 82, warehouse_safety: WAREHOUSE_SAFETY_BODY }),
        });
        expect(invalidLevel.status).toBe(422);

        const groupCreateResponse = await postGroup(settingsToken, "PARSE", fg);
        expect(groupCreateResponse.status).toBe(201);
        const group = successEnvelope(ResponseForecastGroupSchema).parse(await groupCreateResponse.json()).data;

        const groupListResponse = await app.request(`${BASE}/groups?page=1&take=25`, { headers: auth(readToken) });
        expect(groupListResponse.status).toBe(200);
        paginatedEnvelope(ResponseForecastGroupSummarySchema, QueryForecastGroupSchema).parse(await groupListResponse.json());

        const groupDetailResponse = await app.request(`${BASE}/groups/${group.id}`, { headers: auth(readToken) });
        expect(groupDetailResponse.status).toBe(200);
        successEnvelope(ResponseForecastGroupSchema).parse(await groupDetailResponse.json());

        const groupUpdateResponse = await app.request(`${BASE}/groups/${group.id}`, {
            method: "PUT",
            headers: json(settingsToken),
            body: JSON.stringify({
                name: `${PREFIX}PARSE-UPDATED`,
                version: group.version,
                members: [member(fg)],
            }),
        });
        expect(groupUpdateResponse.status).toBe(200);
        successEnvelope(ResponseForecastGroupSchema).parse(await groupUpdateResponse.json());

        const fgOptionsResponse = await app.request(`${BASE}/item-options?search=${encodeURIComponent(fg.sku)}&page=1&take=25`, { headers: auth(readToken) });
        expect(fgOptionsResponse.status).toBe(200);
        paginatedEnvelope(ResponseForecastItemOptionSchema, QueryForecastItemOptionSchema).parse(await fgOptionsResponse.json());

        const previewResponse = await app.request(`${BASE}/groups/bootstrap-preview`, {
            method: "POST",
            headers: json(readToken),
            body: JSON.stringify({ search: "missing-preview-candidate" }),
        });
        expect(previewResponse.status).toBe(200);
        successEnvelope(ResponseForecastBootstrapSchema).parse(await previewResponse.json());

        const percentageGetResponse = await app.request(`${BASE}/percentages?year=2095`, { headers: auth(readToken) });
        expect(percentageGetResponse.status).toBe(200);
        percentageEnvelope.parse(await percentageGetResponse.json());

        const percentagePutResponse = await app.request(`${BASE}/percentages`, {
            method: "PUT",
            headers: json(settingsToken),
            body: JSON.stringify({ year: 2095, values: [{ month: 1, value: 0 }], reason: "parse route" }),
        });
        expect(percentagePutResponse.status).toBe(200);
        percentageEnvelope.parse(await percentagePutResponse.json());

        const historyResponse = await app.request(`${BASE}/history?entity_type=PERCENTAGE&actor=${encodeURIComponent(ACTOR)}&page=1&take=25`, { headers: auth(readToken) });
        expect(historyResponse.status).toBe(200);
        paginatedEnvelope(ResponseForecastHistorySchema, QueryForecastHistorySchema).parse(await historyResponse.json());

        const deleteResponse = await app.request(`${BASE}/groups/${group.id}`, { method: "DELETE", headers: auth(settingsToken) });
        expect(deleteResponse.status).toBe(200);
        mutationEnvelope.parse(await deleteResponse.json());

        QueryForecastPercentageSchema.parse({ year: 2095 });
    });
});

describe("forecast settings group list page size (ADR 0026)", () => {
    test("accepts take 500 and echoes it", async () => {
        const response = await app.request(`${BASE}/groups?page=1&take=500`, { headers: auth(readToken) });
        expect(response.status).toBe(200);
        const body = paginatedEnvelope(ResponseForecastGroupSummarySchema, QueryForecastGroupSchema).parse(await response.json());
        expect(body.data.take).toBe(500);
    });

    test("refuses take 501 with 422", async () => {
        const response = await app.request(`${BASE}/groups?page=1&take=501`, { headers: auth(readToken) });
        expect(response.status).toBe(422);
    });
});

describe("forecast settings global routes", () => {
    test("GET and PUT use the canonical contract and PUT records request activity", async () => {
        const getResponse = await app.request(BASE, { headers: auth(readToken) });
        expect(getResponse.status).toBe(200);
        const current = successEnvelope(ResponseForecastSettingSchema).parse(await getResponse.json()).data;

        const response = await app.request(BASE, {
            method: "PUT",
            headers: json(settingsOnlyToken),
            body: JSON.stringify({
                forecast_method: "MODEL",
                use_lead_time: !current.use_lead_time,
                sales_history_months: current.sales_history_months === 8 ? 7 : 8,
                safety_window_months: current.safety_window_months === 9 ? 10 : 9,
                warehouse_safety: WAREHOUSE_SAFETY_BODY,
            }),
        });
        expect(response.status).toBe(200);
        expect(successEnvelope(ResponseForecastSettingSchema).parse(await response.json()).data.updated_by).toBe(ACTOR);
        expect((await latestActivity("UPDATE"))?.description).toContain("Forecast Settings");
    });

    test("GET, PUT, and PUT /horizon answer exactly the keys of the contract (H04, API3)", async () => {
        const horizonToken = horizonOnlyToken;
        const contractKeys = Object.keys(ResponseForecastSettingSchema.shape).sort();
        const keysOf = async (response: Response): Promise<string[]> => {
            expect(response.status).toBe(200);
            return Object.keys(((await response.json()) as { data: Record<string, unknown> }).data).sort();
        };

        expect(await keysOf(await app.request(BASE, { headers: auth(readToken) }))).toEqual(contractKeys);
        expect(
            await keysOf(
                await app.request(BASE, {
                    method: "PUT",
                    headers: json(settingsToken),
                    body: JSON.stringify({ forecast_method: "MODEL", use_lead_time: false, sales_history_months: 3, safety_window_months: 4, warehouse_safety: WAREHOUSE_SAFETY_BODY }),
                }),
            ),
        ).toEqual(contractKeys);
        expect(
            await keysOf(
                await app.request(`${BASE}/horizon`, {
                    method: "PUT",
                    headers: json(horizonToken),
                    body: JSON.stringify({ fg_horizon_months: 5 }),
                }),
            ),
        ).toEqual(contractKeys);
    });

    test("PUT rejects an incomplete request with 422", async () => {
        const response = await app.request(BASE, { method: "PUT", headers: json(settingsToken), body: "{}" });
        expect(response.status).toBe(422);
    });

    test("Forecast FG horizon: own key, shared value, 1–12, and the global settings form never moves it", async () => {
        const horizonToken = horizonOnlyToken;
        const HORIZON = `${BASE}/horizon`;
        const put = (body: unknown, token?: string) =>
            app.request(HORIZON, { method: "PUT", headers: token ? json(token) : { "content-type": "application/json" }, body: JSON.stringify(body) });
        const stored = async () => (await prisma.forecastSetting.findUnique({ where: { id: 1 }, select: { fg_horizon_months: true } }))?.fg_horizon_months;
        await prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, fg_horizon_months: 4 }, update: { fg_horizon_months: 4 } });

        // 401 without a token; 403 for a reader, for forecast:settings alone, and for an adjuster: the horizon has its own key.
        expect((await put({ fg_horizon_months: 6 })).status).toBe(401);
        expect((await put({ fg_horizon_months: 6 }, readToken)).status).toBe(403);
        expect((await put({ fg_horizon_months: 6 }, settingsToken)).status).toBe(403);
        expect(await stored()).toBe(4);

        const saved = await put({ fg_horizon_months: 6 }, horizonToken);
        expect(saved.status).toBe(200);
        expect(successEnvelope(ResponseForecastSettingSchema).parse(await saved.json()).data).toMatchObject({ fg_horizon_months: 6, updated_by: ACTOR });
        expect((await latestActivity("UPDATE"))?.description).toBe("Forecast FG horizon settings: 6 bulan");

        // Every reader sees the saved value.
        const read = await app.request(BASE, { headers: auth(readToken) });
        expect(successEnvelope(ResponseForecastSettingSchema).parse(await read.json()).data.fg_horizon_months).toBe(6);

        for (const invalid of [0, 13, 2.5, "6", null]) expect((await put({ fg_horizon_months: invalid }, horizonToken)).status).toBe(422);
        expect((await put({ fg_horizon_months: 6, forecast_method: "MODEL" }, horizonToken)).status).toBe(422);
        expect((await put({}, horizonToken)).status).toBe(422);
        expect(await stored()).toBe(6);
        const bypassSchema = async () => prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_horizon_months: 13 } });
        await expect(bypassSchema()).rejects.toThrow();

        // The global settings form has no horizon field and leaves the saved horizon alone.
        const global = await app.request(BASE, { method: "PUT", headers: json(settingsToken), body: JSON.stringify({ forecast_method: "MODEL", use_lead_time: false, sales_history_months: 3, safety_window_months: 4, warehouse_safety: WAREHOUSE_SAFETY_BODY }) });
        expect(global.status).toBe(200);
        expect(await stored()).toBe(6);
        // The horizon write changes no other setting.
        const before = await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 } });
        expect((await put({ fg_horizon_months: 12 }, systemToken)).status).toBe(200);
        const after = await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 } });
        expect({ ...after, fg_horizon_months: 0, updated_by: null, updated_at: null }).toEqual({ ...before, fg_horizon_months: 0, updated_by: null, updated_at: null });
        expect(after.fg_horizon_months).toBe(12);

        await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_horizon_months: 4 } });
    });

    describe("warehouse safety scopes (BR2, BR10)", () => {
        // No warehouse_safety in the base body: each case states its own scopes, or none (AB3).
        const body = { forecast_method: "MODEL", use_lead_time: false, sales_history_months: 3, safety_window_months: 4 };
        const scopes =(top6: object = {}, others: object = {}) => ({
            top6: { percentage: 0, sales_window_months: 1, application_months: 6, ...top6 },
            others: { percentage: 0, sales_window_months: 1, application_months: 3, ...others },
        });
        const put = (extra: object, token: string | null = settingsOnlyToken, base: object = body) =>
            app.request(BASE, {
                method: "PUT",
                headers: token ? json(token) : { "content-type": "application/json" },
                body: JSON.stringify({ ...base, ...extra }),
            });
        const storedScopes = async () => {
            const row = await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 } });
            return {
                top6: {
                    percentage: row.warehouse_safety_top6_percentage,
                    sales_window_months: row.warehouse_safety_top6_sales_window_months,
                    application_months: row.warehouse_safety_top6_application_months,
                },
                others: {
                    percentage: row.warehouse_safety_others_percentage,
                    sales_window_months: row.warehouse_safety_others_sales_window_months,
                    application_months: row.warehouse_safety_others_application_months,
                },
            };
        };
        const setScopes = async (top6: object, others: object) =>
            prisma.forecastSetting.update({
                where: { id: 1 },
                data: {
                    warehouse_safety_top6_percentage: scopes(top6).top6.percentage,
                    warehouse_safety_top6_sales_window_months: scopes(top6).top6.sales_window_months,
                    warehouse_safety_top6_application_months: scopes(top6).top6.application_months,
                    warehouse_safety_others_percentage: scopes({}, others).others.percentage,
                    warehouse_safety_others_sales_window_months: scopes({}, others).others.sales_window_months,
                    warehouse_safety_others_application_months: scopes({}, others).others.application_months,
                },
            });
        const settingsHistory = () =>
            prisma.forecastConfigHistory.findMany({ where: { entity_type: "SETTINGS", actor_email: ACTOR }, orderBy: { id: "desc" } });
        const updateLogCount = () => prisma.loggingActivity.count({ where: { email: ACTOR, activity: "UPDATE" } });
        const warehouseSafetyOf = (snapshot: unknown) => (snapshot as { warehouse_safety?: unknown } | null)?.warehouse_safety;
        const readHistory = async () => {
            const response = await app.request(`${BASE}/history?entity_type=SETTINGS&actor=${ACTOR}`, { headers: auth(readToken) });
            expect(response.status).toBe(200);
            return paginatedEnvelope(ResponseForecastHistorySchema, QueryForecastHistorySchema).parse(await response.json()).data.items;
        };

        test("AC12: a changed Lainnya percentage writes the six columns, the activity log, and one history row with the six values", async () => {
            await setScopes({}, { percentage: 20 });
            const logs = await updateLogCount();

            const response = await put({ warehouse_safety: scopes({ percentage: 10, sales_window_months: 2, application_months: 5 }, { percentage: 30, sales_window_months: 4, application_months: 2 }) });

            expect(response.status).toBe(200);
            const sent = scopes({ percentage: 10, sales_window_months: 2, application_months: 5 }, { percentage: 30, sales_window_months: 4, application_months: 2 });
            const data = successEnvelope(ResponseForecastSettingSchema).parse(await response.json()).data;
            expect(data.warehouse_safety).toEqual(sent);
            // The old field is gone from the response (phase 3).
            expect(data).not.toHaveProperty("warehouse_safety_stock_percentage");
            expect(await storedScopes()).toEqual(sent);
            expect(await updateLogCount()).toBe(logs + 1);
            const history = await settingsHistory();
            expect(history).toHaveLength(1);
            expect(warehouseSafetyOf(history[0]?.before)).toEqual(scopes({}, { percentage: 20 }));
            expect(warehouseSafetyOf(history[0]?.after)).toEqual(sent);
        });

        test("AC12, AB1: a value outside the list or range gets 422 and nothing changes", async () => {
            const logs = await updateLogCount();
            // Each case names the field path that the 422 must report (AB1: VALIDATION_ERROR on the rejected field).
            const invalid: Array<{ warehouse_safety: ReturnType<typeof scopes>; path: string[] }> = [
                { warehouse_safety: scopes({ percentage: 35 }), path: ["warehouse_safety", "top6", "percentage"] },
                { warehouse_safety: scopes({ percentage: 75 }), path: ["warehouse_safety", "top6", "percentage"] },
                { warehouse_safety: scopes({}, { percentage: 80 }), path: ["warehouse_safety", "others", "percentage"] },
                { warehouse_safety: scopes({ sales_window_months: 0 }), path: ["warehouse_safety", "top6", "sales_window_months"] },
                { warehouse_safety: scopes({ sales_window_months: 13 }), path: ["warehouse_safety", "top6", "sales_window_months"] },
                { warehouse_safety: scopes({}, { sales_window_months: 99 }), path: ["warehouse_safety", "others", "sales_window_months"] },
                { warehouse_safety: scopes({ application_months: 13 }), path: ["warehouse_safety", "top6", "application_months"] },
                { warehouse_safety: scopes({}, { application_months: -1 }), path: ["warehouse_safety", "others", "application_months"] },
                { warehouse_safety: scopes({ application_months: 0 }), path: ["warehouse_safety", "top6", "application_months"] },
            ];

            for (const { warehouse_safety, path } of invalid) {
                const response = await put({ warehouse_safety });
                expect(response.status).toBe(422);
                const error = (await response.json()) as { code?: string; details?: Array<{ path?: unknown[] }> };
                expect(error.code).toBe("VALIDATION_ERROR");
                expect(error.details?.some((issue) => JSON.stringify(issue.path) === JSON.stringify(path))).toBe(true);
            }

            expect(await storedScopes()).toEqual(scopes());
            expect(await settingsHistory()).toHaveLength(0);
            expect(await updateLogCount()).toBe(logs);
        });

        test("AC12, AB2: no token gets 401 and a forecast:read holder gets 403, with no change and no log row", async () => {
            const logs = await updateLogCount();
            const warehouse_safety = scopes({ percentage: 50 }, { percentage: 60 });

            expect((await put({ warehouse_safety }, null)).status).toBe(401);
            expect((await put({ warehouse_safety }, readToken)).status).toBe(403);

            expect(await storedScopes()).toEqual(scopes());
            expect(await settingsHistory()).toHaveLength(0);
            expect(await updateLogCount()).toBe(logs);
        });

        test("AB1: the database refuses a direct write outside the list or range", async () => {
            // An async wrapper: a Prisma promise runs only when awaited, so `rejects` needs a real promise.
            const refuse = (data: object) =>
                expect((async () => prisma.forecastSetting.update({ where: { id: 1 }, data }))()).rejects.toThrow();

            await refuse({ warehouse_safety_top6_percentage: 35 });
            await refuse({ warehouse_safety_top6_sales_window_months: 13 });
            await refuse({ warehouse_safety_top6_application_months: 0 });
            await refuse({ warehouse_safety_others_percentage: 75 });
            await refuse({ warehouse_safety_others_sales_window_months: 0 });
            await refuse({ warehouse_safety_others_application_months: 13 });

            expect(await storedScopes()).toEqual(scopes());
        });

        test("AC21: a PUT with the stored values unchanged writes the activity log and no history row", async () => {
            const same = { warehouse_safety: scopes({ percentage: 40 }, { percentage: 20 }) };
            expect((await put(same)).status).toBe(200);
            const history = (await settingsHistory()).length;
            const logs = await updateLogCount();

            expect((await put(same)).status).toBe(200);

            expect(await updateLogCount()).toBe(logs + 1);
            expect(await settingsHistory()).toHaveLength(history);
        });

        test("AB3: an old client body with only warehouse_safety_stock_percentage gets 422 and the stored scopes never reset", async () => {
            const stored = scopes({ percentage: 30, sales_window_months: 3, application_months: 5 }, { percentage: 20, sales_window_months: 2, application_months: 4 });
            await setScopes(stored.top6, stored.others);
            const logs = await updateLogCount();

            const response = await put({ warehouse_safety_stock_percentage: 50, use_lead_time: true });

            expect(response.status).toBe(422);
            const error = (await response.json()) as { code?: string; details?: Array<{ path?: unknown[] }> };
            expect(error.code).toBe("VALIDATION_ERROR");
            expect(error.details?.some((issue) => JSON.stringify(issue.path) === JSON.stringify(["warehouse_safety"]))).toBe(true);
            expect(await storedScopes()).toEqual(stored);
            expect(await settingsHistory()).toHaveLength(0);
            expect(await updateLogCount()).toBe(logs);
        });

        test("AB3: a body with an empty or partial warehouse_safety gets 422", async () => {
            for (const warehouse_safety of [{}, { top6: scopes().top6 }, { others: scopes().others }, null]) {
                expect((await put({ warehouse_safety })).status).toBe(422);
            }
            expect(await storedScopes()).toEqual(scopes());
        });

        test("AC22: a horizon save returns the stored warehouse_safety and leaves the six columns alone", async () => {
            const stored = scopes({ percentage: 30 }, { percentage: 20 });
            await setScopes({ percentage: 30 }, { percentage: 20 });
            const horizonToken = horizonOnlyToken;

            const response = await app.request(`${BASE}/horizon`, { method: "PUT", headers: json(horizonToken), body: JSON.stringify({ fg_horizon_months: 6 }) });

            expect(response.status).toBe(200);
            const data = successEnvelope(ResponseForecastSettingSchema).parse(await response.json()).data;
            expect(data.fg_horizon_months).toBe(6);
            expect(data.warehouse_safety).toEqual(stored);
            expect(await storedScopes()).toEqual(stored);
            await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_horizon_months: 4 } });
        });

        test("AC20, AB4: two parallel PUTs serialize on the row lock and the history chains in API order", async () => {
            await setScopes({}, { percentage: 20 });
            let release = () => {};
            let ready = () => {};
            const released = new Promise<void>((resolve) => { release = resolve; });
            const locked = new Promise<void>((resolve) => { ready = resolve; });
            const barrier = prisma.$transaction(async (tx) => {
                await tx.$queryRaw`SELECT "id" FROM "forecast_settings" WHERE "id" = 1 FOR UPDATE`;
                ready();
                await released;
            }, { timeout: 15000 });
            let saves: Promise<Response[]> = Promise.resolve([]);
            try {
                await Promise.race([locked, barrier.then(() => { throw new Error("Row lock barrier ended before readiness"); })]);
                saves = Promise.all([
                    put({ warehouse_safety: scopes({}, { percentage: 30 }) }),
                    put({ warehouse_safety: scopes({}, { percentage: 40 }) }),
                ]);
                const deadline = Date.now() + 3000;
                let waiting = 0;
                while (Date.now() < deadline && waiting < 2) {
                    const rows = await prisma.$queryRaw<Array<{ count: number }>>`
                        SELECT COUNT(*)::int AS count FROM pg_stat_activity
                        WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%forecast_settings%'`;
                    waiting = rows[0]?.count ?? 0;
                    if (waiting < 2) await Bun.sleep(5);
                }
                expect(waiting).toBe(2);
            } finally {
                release();
                try {
                    await barrier;
                } finally {
                    await saves;
                }
            }

            const responses = await saves;
            expect(responses.map((response) => response.status)).toEqual([200, 200]);
            const history = await readHistory();
            expect(history).toHaveLength(2);
            const [newer, older] = history;
            // Newest first: x → y, then 20 → x. Each before equals the previous after.
            expect(warehouseSafetyOf(older?.before)).toEqual(scopes({}, { percentage: 20 }));
            expect(warehouseSafetyOf(newer?.before)).toEqual(warehouseSafetyOf(older?.after));
            expect([30, 40].sort()).toEqual([
                (warehouseSafetyOf(older?.after) as ReturnType<typeof scopes>).others.percentage,
                (warehouseSafetyOf(newer?.after) as ReturnType<typeof scopes>).others.percentage,
            ].sort());
            expect(await storedScopes()).toEqual(warehouseSafetyOf(newer?.after) as ReturnType<typeof scopes>);
        });

        test("AC28: two parallel PUTs on an empty table both succeed with one row and a defaults → x → y chain", async () => {
            await prisma.forecastSetting.deleteMany({ where: { id: 1 } });

            const responses = await Promise.all([
                put({ warehouse_safety: scopes({}, { percentage: 30 }) }),
                put({ warehouse_safety: scopes({}, { percentage: 40 }) }),
            ]);

            expect(responses.map((response) => response.status)).toEqual([200, 200]);
            expect(await prisma.forecastSetting.count()).toBe(1);
            const history = await readHistory();
            expect(history).toHaveLength(2);
            const [newer, older] = history;
            expect(warehouseSafetyOf(older?.before)).toEqual(WAREHOUSE_SAFETY_DEFAULTS);
            expect(warehouseSafetyOf(newer?.before)).toEqual(warehouseSafetyOf(older?.after));
            expect([30, 40].sort()).toEqual([
                (warehouseSafetyOf(older?.after) as ReturnType<typeof scopes>).others.percentage,
                (warehouseSafetyOf(newer?.after) as ReturnType<typeof scopes>).others.percentage,
            ].sort());
            expect(await storedScopes()).toEqual(warehouseSafetyOf(newer?.after) as ReturnType<typeof scopes>);
        });

        test("the history list orders by id, also when created_at disagrees with the insert order", async () => {
            const older = await prisma.forecastConfigHistory.create({
                data: { entity_type: "SETTINGS", entity_id: "1", action: "UPDATE", before: Prisma.JsonNull, after: Prisma.JsonNull, actor_email: ACTOR, created_at: new Date("2095-06-01T12:00:00Z") },
            });
            const newer = await prisma.forecastConfigHistory.create({
                data: { entity_type: "SETTINGS", entity_id: "1", action: "UPDATE", before: Prisma.JsonNull, after: Prisma.JsonNull, actor_email: ACTOR, created_at: new Date("2095-06-01T11:00:00Z") },
            });

            const history = await readHistory();

            expect(history.map((row) => row.id)).toEqual([newer.id, older.id]);
        });
    });

    describe("auto switch margin (BR8)", () => {
        const rmModeBody = { forecast_method: "MODEL", use_lead_time: false, sales_history_months: 3, safety_window_months: 4, fg_forecast_active: false, warehouse_safety: WAREHOUSE_SAFETY_BODY };
        const put = (extra: object, token = settingsToken) =>
            app.request(BASE, { method: "PUT", headers: json(token), body: JSON.stringify({ ...rmModeBody, ...extra }) });
        const storedMargin = async () =>
            Number((await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 }, select: { auto_switch_margin: true } })).auto_switch_margin);
        const setStoredMargin = async (value: number) => {
            await prisma.forecastSetting.update({ where: { id: 1 }, data: { auto_switch_margin: value } });
        };

        test("AC25: PUT saves and returns the margin, a body without it keeps the stored margin, and GET returns it", async () => {
            const saved = await put({ auto_switch_margin: 7 });
            expect(saved.status).toBe(200);
            expect(successEnvelope(ResponseForecastSettingSchema).parse(await saved.json()).data.auto_switch_margin).toBe(7);
            expect(await storedMargin()).toBe(7);

            const withoutMargin = await put({ use_lead_time: true });
            expect(withoutMargin.status).toBe(200);
            expect(successEnvelope(ResponseForecastSettingSchema).parse(await withoutMargin.json()).data.auto_switch_margin).toBe(7);
            expect(await storedMargin()).toBe(7);

            const read = await app.request(BASE, { headers: auth(readToken) });
            expect(read.status).toBe(200);
            expect(successEnvelope(ResponseForecastSettingSchema).parse(await read.json()).data.auto_switch_margin).toBe(7);

            // The range limits are valid: 0 turns the rule off (BR8), 100 is the maximum.
            for (const limit of [0, 100]) {
                const response = await put({ auto_switch_margin: limit });
                expect(response.status).toBe(200);
                expect(await storedMargin()).toBe(limit);
            }
        });

        test("GET and PUT leave the internal model_decisions_since out of the response", async () => {
            const saved = await put({ auto_switch_margin: 5 });
            const read = await app.request(BASE, { headers: auth(readToken) });

            expect(saved.status).toBe(200);
            expect(read.status).toBe(200);
            expect(((await saved.json()) as { data: object }).data).not.toHaveProperty("model_decisions_since");
            expect(((await read.json()) as { data: object }).data).not.toHaveProperty("model_decisions_since");
        });

        test("AC15/AB2: margin −1, above 100, or with 3 decimals answers 422 on the field and the stored margin stays", async () => {
            await setStoredMargin(7);

            for (const invalid of [-1, 100.01, 2.005, "5", null]) {
                const response = await put({ auto_switch_margin: invalid });
                expect(response.status).toBe(422);
                const body = (await response.json()) as { code?: string; details?: Array<{ path?: unknown[] }> };
                expect(body.code).toBe("VALIDATION_ERROR");
                expect(body.details?.some((issue) => issue.path?.[0] === "auto_switch_margin")).toBe(true);
            }

            expect(await storedMargin()).toBe(7);
        });

        test("AB1: PUT with a new margin without forecast:settings answers 403 and the stored margin stays", async () => {
            await setStoredMargin(7);

            for (const token of [readToken, rmReadToken, noPermToken]) {
                expect((await put({ auto_switch_margin: 9 }, token)).status).toBe(403);
            }

            expect(await storedMargin()).toBe(7);
        });
    });
});

describe("forecast settings group member cap (F2, S22)", () => {
    test("returns 422 on create and update when members exceed the cap", async () => {
        const members = Array.from({ length: 501 }, () => ({
            item_id: VALID_ID,
            role: "MAIN_BOTTLE" as const,
            reference_distribution_percentage: 100,
            distribution_percentage: 100,
            safety_percentage: 0,
        }));
        const created = await app.request(`${BASE}/groups`, {
            method: "POST", headers: json(settingsToken), body: JSON.stringify({ name: `${PREFIX}CAP`, members }),
        });
        expect(created.status).toBe(422);
        const updated = await app.request(`${BASE}/groups/${VALID_ID}`, {
            method: "PUT", headers: json(settingsToken), body: JSON.stringify({ name: `${PREFIX}CAP`, version: 1, members }),
        });
        expect(updated.status).toBe(422);
    });
});

describe("forecast settings group CRUD and field permissions", () => {
    test("creates, lists, reads, updates, and deletes a group with canonical responses", async () => {
        const fg = await createFg("CRUD", { acuan: 100 });
        const createResponse = await postGroup(settingsToken, "CRUD", fg);
        expect(createResponse.status).toBe(201);
        const created = successEnvelope(ResponseForecastGroupSchema).parse(await createResponse.json()).data;
        expect((await latestActivity("CREATE"))?.description).toContain("Forecast Group");

        const listResponse = await app.request(`${BASE}/groups?page=1&take=25`, { headers: auth(readToken) });
        expect(listResponse.status).toBe(200);
        const list = paginatedEnvelope(ResponseForecastGroupSummarySchema, QueryForecastGroupSchema).parse(await listResponse.json()).data;
        expect(list.items.some((item) => item.id === created.id)).toBe(true);

        const detailResponse = await app.request(`${BASE}/groups/${created.id}`, { headers: auth(readToken) });
        expect(detailResponse.status).toBe(200);
        successEnvelope(ResponseForecastGroupSchema).parse(await detailResponse.json());

        const updateResponse = await app.request(`${BASE}/groups/${created.id}`, {
            method: "PUT",
            headers: json(settingsToken),
            body: JSON.stringify({ name: `${PREFIX}CRUD-UPDATED`, version: created.version, members: [member(fg)] }),
        });
        expect(updateResponse.status).toBe(200);
        const updated = successEnvelope(ResponseForecastGroupSchema).parse(await updateResponse.json()).data;
        expect(updated.version).toBe(created.version + 1);
        expect((await latestActivity("UPDATE"))?.description).toContain("Forecast Group");

        const deleteResponse = await app.request(`${BASE}/groups/${created.id}`, { method: "DELETE", headers: auth(settingsToken) });
        expect(deleteResponse.status).toBe(200);
        expect(mutationEnvelope.parse(await deleteResponse.json()).data.message).toContain("berhasil");
        expect((await latestActivity("DELETE"))?.description).toContain("Forecast Group");
    });

    // Forecast Others stores safety up to 999.99 in the same param row. A grouped FG with such a
    // value must still load and save through the group endpoints.
    test("reads and updates a group whose member safety is above 200", async () => {
        const fg = await createFg("HIGH-SAFETY", { acuan: 100 });
        const created = successEnvelope(ResponseForecastGroupSchema).parse(
            await (await postGroup(settingsToken, "HIGH-SAFETY", fg)).json(),
        ).data;
        await prisma.finishGoodForecastParam.update({
            where: { item_id: fg.id, item_type: "FG" },
            data: { safety_percentage: 250 },
        });

        const detailResponse = await app.request(`${BASE}/groups/${created.id}`, { headers: auth(readToken) });
        expect(detailResponse.status).toBe(200);
        const detail = successEnvelope(ResponseForecastGroupSchema).parse(await detailResponse.json()).data;
        expect(detail.members[0]?.safety_percentage).toBe(250);

        const updateResponse = await app.request(`${BASE}/groups/${created.id}`, {
            method: "PUT",
            headers: json(settingsToken),
            body: JSON.stringify({ name: created.name, version: detail.version, members: [member(fg, 100, 100, 999.99)] }),
        });
        expect(updateResponse.status).toBe(200);
        const updated = successEnvelope(ResponseForecastGroupSchema).parse(await updateResponse.json()).data;
        expect(updated.members[0]?.safety_percentage).toBe(999.99);
    });

    test("requires ACUAN permission for first grouping and rejects the whole payload", async () => {
        const fg = await createFg("NULL-ACUAN", { edar: 80, acuan: null });
        const beforeHistory = await prisma.forecastConfigHistory.count({ where: { actor_email: ACTOR } });
        const denied = await postGroup(settingsToken, "NULL-ACUAN-DENIED", fg, 80, 80);
        expect(denied.status).toBe(403);
        expect(await prisma.forecastGroup.count({ where: { name_key: { startsWith: PREFIX } } })).toBe(0);
        const persisted = await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { item_id: fg.id } });
        expect(persisted.forecast_group_id).toBeNull();
        expect(persisted.reference_distribution_percentage).toBeNull();
        expect(await prisma.forecastConfigHistory.count({ where: { actor_email: ACTOR } })).toBe(beforeHistory);

        const allowed = await postGroup(settingsAcuanToken, "NULL-ACUAN-OK", fg, 80, 80);
        expect(allowed.status).toBe(201);
        expect(successEnvelope(ResponseForecastGroupSchema).parse(await allowed.json()).data.members[0]?.reference_distribution_percentage).toBe(80);
    });

    test("allows independent ACUAN and EDAR updates and atomically rejects a mixed unauthorized update", async () => {
        const fg = await createFg("FIELDS", { edar: 100, acuan: 100 });
        const createdResponse = await postGroup(settingsToken, "FIELDS", fg);
        const created = successEnvelope(ResponseForecastGroupSchema).parse(await createdResponse.json()).data;

        const acuanResponse = await app.request(`${BASE}/groups/${created.id}`, {
            method: "PUT",
            headers: json(acuanToken),
            body: JSON.stringify({ name: created.name, version: created.version, members: [member(fg, 90, 100)] }),
        });
        expect(acuanResponse.status).toBe(200);
        const acuanUpdated = successEnvelope(ResponseForecastGroupSchema).parse(await acuanResponse.json()).data;

        const edarResponse = await app.request(`${BASE}/groups/${created.id}`, {
            method: "PUT",
            headers: json(edarToken),
            body: JSON.stringify({ name: acuanUpdated.name, version: acuanUpdated.version, members: [member(fg, 90, 95)] }),
        });
        expect(edarResponse.status).toBe(200);
        const edarUpdated = successEnvelope(ResponseForecastGroupSchema).parse(await edarResponse.json()).data;
        const historyBefore = await prisma.forecastConfigHistory.count({ where: { actor_email: ACTOR, group_id: created.id } });

        const denied = await app.request(`${BASE}/groups/${created.id}`, {
            method: "PUT",
            headers: json(acuanToken),
            body: JSON.stringify({ name: edarUpdated.name, version: edarUpdated.version, members: [member(fg, 85, 90)] }),
        });
        expect(denied.status).toBe(403);
        const unchanged = await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { item_id: fg.id } });
        expect(Number(unchanged.reference_distribution_percentage)).toBe(90);
        expect(Number(unchanged.distribution_percentage)).toBe(95);
        expect((await prisma.forecastGroup.findUniqueOrThrow({ where: { id: created.id } })).version).toBe(edarUpdated.version);
        expect(await prisma.forecastConfigHistory.count({ where: { actor_email: ACTOR, group_id: created.id } })).toBe(historyBefore);

        const mixed = await app.request(`${BASE}/groups/${created.id}`, {
            method: "PUT",
            headers: json(acuanEdarToken),
            body: JSON.stringify({ name: edarUpdated.name, version: edarUpdated.version, members: [member(fg, 85, 90)] }),
        });
        expect(mixed.status).toBe(200);
    });

    test("rejects structural changes from field-only tokens without any write", async () => {
        const fg = await createFg("STRUCT", { edar: 100, acuan: 100 });
        const other = await createFg("STRUCT-OTHER", { edar: 100, acuan: 100 });
        const createdResponse = await postGroup(settingsToken, "STRUCT", fg);
        const created = successEnvelope(ResponseForecastGroupSchema).parse(await createdResponse.json()).data;

        const structuralPayloads = [
            { token: acuanToken, body: { name: `${PREFIX}STRUCT-RENAME`, version: created.version, members: [member(fg)] } },
            { token: edarToken, body: { name: created.name, version: created.version, members: [member(fg), member(other)] } },
            { token: acuanEdarToken, body: { name: `${PREFIX}STRUCT-BOTH`, version: created.version, members: [member(fg)] } },
        ];

        for (const payload of structuralPayloads) {
            const response = await app.request(`${BASE}/groups/${created.id}`, {
                method: "PUT",
                headers: json(payload.token),
                body: JSON.stringify(payload.body),
            });
            expect(response.status).toBe(403);
        }

        const persistedGroup = await prisma.forecastGroup.findUniqueOrThrow({ where: { id: created.id } });
        expect(persistedGroup).toMatchObject({ name: created.name, version: created.version });
        expect(await prisma.finishGoodForecastParam.count({ where: { forecast_group_id: created.id } })).toBe(1);
        expect((await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { item_id: other.id } })).forecast_group_id).toBeNull();
        expect(await prisma.forecastConfigHistory.count({ where: { actor_email: ACTOR, group_id: created.id, action: "UPDATE" } })).toBe(0);
    });

    test("rejects ACUAN/EDAR changes from a structure-only token without any write", async () => {
        const fg = await createFg("STRUCT-ONLY", { edar: 100, acuan: 100 });
        const createdResponse = await postGroup(settingsToken, "STRUCT-ONLY", fg);
        const created = successEnvelope(ResponseForecastGroupSchema).parse(await createdResponse.json()).data;

        const denied = await app.request(`${BASE}/groups/${created.id}`, {
            method: "PUT",
            headers: json(settingsToken),
            body: JSON.stringify({ name: created.name, version: created.version, members: [member(fg, 80, 70)] }),
        });
        expect(denied.status).toBe(403);
        const unchanged = await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { item_id: fg.id } });
        expect(Number(unchanged.reference_distribution_percentage)).toBe(100);
        expect(Number(unchanged.distribution_percentage)).toBe(100);
        expect((await prisma.forecastGroup.findUniqueOrThrow({ where: { id: created.id } })).version).toBe(created.version);
    });

    test("system permission context permits structure, ACUAN, and EDAR changes", async () => {
        const fg = await createFg("SYSTEM", { edar: 100, acuan: 100 });
        const createdResponse = await postGroup(allToken, "SYSTEM", fg);
        const created = successEnvelope(ResponseForecastGroupSchema).parse(await createdResponse.json()).data;
        const response = await app.request(`${BASE}/groups/${created.id}`, {
            method: "PUT",
            headers: json(systemToken),
            body: JSON.stringify({ name: `${PREFIX}SYSTEM-UPDATED`, version: created.version, members: [member(fg, 80, 90)] }),
        });
        expect(response.status).toBe(200);
        expect(successEnvelope(ResponseForecastGroupSchema).parse(await response.json()).data).toMatchObject({
            name: `${PREFIX}SYSTEM-UPDATED`,
            members: [expect.objectContaining({ reference_distribution_percentage: 80, distribution_percentage: 90 })],
        });
    });

    test("returns 422 for route variants, 404 for missing group, and 409 for stale version", async () => {
        expect((await app.request(`${BASE}/groups?page=0`, { headers: auth(readToken) })).status).toBe(422);
        expect((await app.request(`${BASE}/groups`, { method: "POST", headers: json(settingsToken), body: JSON.stringify({ name: "", members: [] }) })).status).toBe(422);
        expect((await app.request(`${BASE}/groups/not-a-guid`, { headers: auth(readToken) })).status).toBe(422);
        expect((await app.request(`${BASE}/groups/${VALID_ID}`, { headers: auth(readToken) })).status).toBe(404);

        const fg = await createFg("STALE", { acuan: 100 });
        const createdResponse = await postGroup(settingsToken, "STALE", fg);
        const created = successEnvelope(ResponseForecastGroupSchema).parse(await createdResponse.json()).data;
        expect((await app.request(`${BASE}/groups/${created.id}`, {
            method: "PUT",
            headers: json(settingsToken),
            body: JSON.stringify({ name: created.name, members: [member(fg)] }),
        })).status).toBe(422);
        expect((await app.request(`${BASE}/groups/${created.id}`, {
            method: "PUT",
            headers: json(settingsToken),
            body: JSON.stringify({ name: created.name, version: created.version + 1, members: [member(fg)] }),
        })).status).toBe(409);
    });
});

describe("forecast settings options, bootstrap, percentages, and history routes", () => {
    test("rejects excess Growth precision with 422 and preserves authorization before writes", async () => {
        const body = JSON.stringify({ year: 2095, values: [{ month: 1, value: 1.234 }] });
        const unauthorized = await app.request(`${BASE}/percentages`, {
            method: "PUT", headers: { "content-type": "application/json" }, body,
        });
        expect(unauthorized.status).toBe(401);
        const forbidden = await app.request(`${BASE}/percentages`, {
            method: "PUT", headers: json(readToken), body,
        });
        expect(forbidden.status).toBe(403);
        const invalid = await app.request(`${BASE}/percentages`, {
            method: "PUT", headers: json(settingsToken), body,
        });
        expect(invalid.status).toBe(422);
        expect(await prisma.forecastPercentage.count({ where: { year: 2095 } })).toBe(0);
        expect(await prisma.forecastConfigHistory.count({ where: { actor_email: ACTOR } })).toBe(0);
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(0);
    });
    test("lists eligible FG options and performs preview plus authorized confirmation", async () => {
        const fg = await createFg("BOOT", { edar: 100, acuan: null, size: 100 });
        await createFg("PENDING", { status: "NEW_LAUNCHING" });
        const optionResponse = await app.request(`${BASE}/item-options?search=${encodeURIComponent(fg.sku)}&page=1&take=25`, { headers: auth(readToken) });
        expect(optionResponse.status).toBe(200);
        const options = paginatedEnvelope(ResponseForecastItemOptionSchema, QueryForecastItemOptionSchema).parse(await optionResponse.json()).data;
        expect(options.items.map((item) => item.item_id)).toEqual([fg.id]);

        const previewResponse = await app.request(`${BASE}/groups/bootstrap-preview`, {
            method: "POST",
            headers: json(readToken),
            body: JSON.stringify({ search: fg.sku }),
        });
        expect(previewResponse.status).toBe(200);
        const preview = successEnvelope(ResponseForecastBootstrapSchema).parse(await previewResponse.json()).data;
        expect(preview.groups).toHaveLength(1);
        const reviewedGroups = preview.groups.map((group) =>
            RequestForecastBootstrapCandidateSchema.parse({
                name: group.name,
                members: group.members.map((item) => ({
                    item_id: item.item_id,
                    role: item.role,
                    reference_distribution_percentage: item.reference_distribution_percentage,
                    distribution_percentage: item.distribution_percentage,
                    safety_percentage: item.safety_percentage,
                })),
            }),
        );

        const denied = await app.request(`${BASE}/groups/bootstrap-confirm`, {
            method: "POST",
            headers: json(settingsToken),
            body: JSON.stringify({ groups: reviewedGroups }),
        });
        expect(denied.status).toBe(403);
        expect(await prisma.forecastGroup.count({ where: { name_key: { startsWith: PREFIX } } })).toBe(0);

        const confirmedResponse = await app.request(`${BASE}/groups/bootstrap-confirm`, {
            method: "POST",
            headers: json(settingsAcuanToken),
            body: JSON.stringify({ groups: reviewedGroups, reason: "route bootstrap" }),
        });
        expect(confirmedResponse.status).toBe(201);
        expect(successEnvelope(ResponseForecastBootstrapConfirmSchema).parse(await confirmedResponse.json()).data.groups).toHaveLength(1);
        expect((await latestActivity("CREATE"))?.description).toContain("Bootstrap");
    });

    test("returns complete percentage slots, updates growth, and lists canonical history", async () => {
        const getResponse = await app.request(`${BASE}/percentages?year=2095`, { headers: auth(readToken) });
        expect(getResponse.status).toBe(200);
        expect(percentageEnvelope.parse(await getResponse.json()).data.map((slot) => slot.month)).toEqual(Array.from({ length: 12 }, (_, index) => index + 1));

        const updateResponse = await app.request(`${BASE}/percentages`, {
            method: "PUT",
            headers: json(settingsToken),
            body: JSON.stringify({ year: 2095, values: [{ month: 1, value: 0 }], reason: "route growth" }),
        });
        expect(updateResponse.status).toBe(200);
        expect(percentageEnvelope.parse(await updateResponse.json()).data[0]?.value).toBe(0);
        expect((await latestActivity("UPDATE"))?.description).toContain("Forecast Growth");

        const historyResponse = await app.request(`${BASE}/history?entity_type=PERCENTAGE&actor=${encodeURIComponent(ACTOR)}&page=1&take=25`, { headers: auth(readToken) });
        expect(historyResponse.status).toBe(200);
        const history = paginatedEnvelope(ResponseForecastHistorySchema, QueryForecastHistorySchema).parse(await historyResponse.json()).data;
        expect(history.items[0]).toMatchObject({ entity_type: "PERCENTAGE", actor_email: ACTOR, reason: "route growth" });
    });

    test("history take: 500 is accepted, 501 is 422 VALIDATION_ERROR, and no take answers 25 (ADR 0026)", async () => {
        const take = (search: string) => app.request(`${BASE}/history${search}`, { headers: auth(readToken) });
        const max = await take("?take=500");
        expect(max.status).toBe(200);
        expect(((await max.json()) as { data: { take: number } }).data.take).toBe(500);
        const over = await take("?take=501");
        expect(over.status).toBe(422);
        expect(((await over.json()) as { code: string }).code).toBe("VALIDATION_ERROR");
        expect(((await (await take("")).json()) as { data: { take: number } }).data.take).toBe(25);
    });

    test("validates every query and mutation composition at the route boundary", async () => {
        expect((await app.request(`${BASE}/item-options?take=101`, { headers: auth(readToken) })).status).toBe(422);
        expect((await app.request(`${BASE}/groups/bootstrap-preview`, { method: "POST", headers: json(readToken), body: JSON.stringify({ search: "x".repeat(101) }) })).status).toBe(422);
        expect((await app.request(`${BASE}/groups/bootstrap-confirm`, { method: "POST", headers: json(settingsToken), body: JSON.stringify({ groups: [] }) })).status).toBe(422);
        expect((await app.request(`${BASE}/percentages`, { method: "PUT", headers: json(settingsToken), body: JSON.stringify({ year: 2095, values: [{ month: 1, value: 1 }, { month: 1, value: 2 }] }) })).status).toBe(422);
        expect((await app.request(`${BASE}/percentages?year=1999`, { headers: auth(readToken) })).status).toBe(422);
        expect((await app.request(`${BASE}/history?start_date=2026-02-01&end_date=2026-01-01`, { headers: auth(readToken) })).status).toBe(422);
    });

    test("representative settings mutations preserve Forecast result rows exactly", async () => {
        const sentinel = await createFg("RESULT-SENTINEL", { acuan: 100 });
        await prisma.forecast.create({
            data: {
                item_id: sentinel.id,
                item_type: "FG",
                month: 11,
                year: 2094,
                base_forecast: 123.45,
                final_forecast: 234.56,
                system_ratio: 12.34,
                additional_ratio: 5.67,
                need_produce: 210.12,
                forecast_for: new Date("2094-11-01T00:00:00.000Z"),
                generated_in: new Date("2094-10-01T00:00:00.000Z"),
                updated_by: "sentinel@test.local",
            },
        });
        await prisma.fGSafetyStock.create({
            data: {
                item_id: sentinel.id,
                item_type: "FG",
                month: 11,
                year: 2094,
                mean_absolute_error: 10.11,
                safety_stock_quantity: 20.22,
                safety_stock_ratio: 30.33,
                z_value_used: 1.65,
                lead_time_used: 17,
                additional_ratio: 4.44,
                avg_forecast: 50.55,
                total_forecast: 60.66,
                need_produce: 70.77,
            },
        });
        const snapshot = async () => ({
            forecastCount: await prisma.forecast.count(),
            safetyCount: await prisma.fGSafetyStock.count(),
            forecast: await prisma.forecast.findUniqueOrThrow({
                where: { item_id_month_year: { item_id: sentinel.id, month: 11, year: 2094 } },
            }),
            safety: await prisma.fGSafetyStock.findUniqueOrThrow({
                where: { item_id_month_year: { item_id: sentinel.id, month: 11, year: 2094 } },
            }),
        });
        const before = await snapshot();

        const global = await app.request(BASE, {
            method: "PUT",
            headers: json(settingsToken),
            body: JSON.stringify({ forecast_method: "MODEL", use_lead_time: true, sales_history_months: 5, safety_window_months: 6, warehouse_safety: WAREHOUSE_SAFETY_BODY }),
        });
        expect(global.status).toBe(200);
        const grouped = await createFg("RESULT-GROUP", { acuan: 100 });
        expect((await postGroup(settingsToken, "RESULT-GROUP", grouped)).status).toBe(201);
        expect((await app.request(`${BASE}/percentages`, {
            method: "PUT",
            headers: json(settingsToken),
            body: JSON.stringify({ year: 2096, values: [{ month: 2, value: 12.5 }] }),
        })).status).toBe(200);
        const bootstrapFg = await createFg("RESULT-BOOTSTRAP", { acuan: 100, size: 100 });
        const previewResponse = await app.request(`${BASE}/groups/bootstrap-preview`, {
            method: "POST",
            headers: json(readToken),
            body: JSON.stringify({ search: bootstrapFg.sku }),
        });
        const preview = successEnvelope(ResponseForecastBootstrapSchema).parse(await previewResponse.json()).data;
        const reviewedGroups = preview.groups.map((group) =>
            RequestForecastBootstrapCandidateSchema.parse({
                name: group.name,
                members: group.members.map((item) => ({
                    item_id: item.item_id,
                    role: item.role,
                    reference_distribution_percentage: item.reference_distribution_percentage,
                    distribution_percentage: item.distribution_percentage,
                    safety_percentage: item.safety_percentage,
                })),
            }),
        );
        const confirm = await app.request(`${BASE}/groups/bootstrap-confirm`, {
            method: "POST",
            headers: json(settingsAcuanToken),
            body: JSON.stringify({ groups: reviewedGroups }),
        });
        expect(confirm.status).toBe(201);

        expect(await snapshot()).toEqual(before);
    });

    test("clears history: olderThan removes stale rows, all removes the rest, both return the deleted count", async () => {
        const now = new Date();
        const old = new Date(now.getTime() - 40 * 24 * 60 * 60 * 1000);
        const recent = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
        await prisma.forecastConfigHistory.createMany({
            data: [
                { entity_type: "SETTINGS", action: "UPDATE", actor_email: ACTOR, created_at: old },
                { entity_type: "SETTINGS", action: "UPDATE", actor_email: ACTOR, created_at: old },
                { entity_type: "SETTINGS", action: "UPDATE", actor_email: ACTOR, created_at: recent },
            ],
        });

        const olderThanResponse = await app.request(`${BASE}/history/clear`, {
            method: "POST",
            headers: json(historyClearToken),
            body: JSON.stringify({ mode: "olderThan", days: 30 }),
        });
        expect(olderThanResponse.status).toBe(200);
        expect((await olderThanResponse.json()).data.count).toBe(2);
        expect(await prisma.forecastConfigHistory.count({ where: { actor_email: ACTOR } })).toBe(1);
        expect((await latestActivity("DELETE"))?.description).toContain("Cleared 2 forecast config history");

        const allResponse = await app.request(`${BASE}/history/clear`, {
            method: "POST",
            headers: json(historyClearToken),
            body: JSON.stringify({ mode: "all" }),
        });
        expect(allResponse.status).toBe(200);
        expect((await allResponse.json()).data.count).toBeGreaterThanOrEqual(1);
        expect(await prisma.forecastConfigHistory.count()).toBe(0);
    });

    test("history clear validates the request body", async () => {
        const invalidDays = await app.request(`${BASE}/history/clear`, {
            method: "POST",
            headers: json(historyClearToken),
            body: JSON.stringify({ mode: "olderThan", days: 0 }),
        });
        expect(invalidDays.status).toBe(422);

        const unknownMode = await app.request(`${BASE}/history/clear`, {
            method: "POST",
            headers: json(historyClearToken),
            body: JSON.stringify({ mode: "someday" }),
        });
        expect(unknownMode.status).toBe(422);
    });
});

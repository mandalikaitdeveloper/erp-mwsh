import { afterAll, beforeAll, describe, expect, test, spyOn } from "bun:test";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import { GENDER } from "@prisma/client";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../setup.js";
import {
    FG_ISSUANCE_CONTRACT_FIXTURES,
    fgIssuanceContractSchemas,
    fgIssuanceResponseExamples,
} from "../../../fixtures/fg-issuance-contract.js";
import {
    FGIssuanceImportRowSchema,
    RequestFGIssuanceLockSchema,
    RequestFGIssuanceSchema,
} from "../../../../modules/application/inventory/issuance/fg/issuance.schema.js";
import { RequestIssuanceChannelSchema } from "../../../../modules/application/inventory/issuance/channel/channel.schema.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import type { ResponseFGIssuanceImportPreviewDTO } from "../../../../modules/application/inventory/issuance/fg/import/import.schema.js";
import { fgIssuanceImportQueue } from "../../../../modules/application/inventory/issuance/fg/import/queue/issuance-import.queue.js";
import * as importService from "../../../../modules/application/inventory/issuance/fg/import/import.service.js";

const BASE = "/api/app/inventory/issuance/fg";
const CHANNEL_BASE = "/api/app/inventory/issuance/channels";
const ACTOR = "fg-issuance-rbac@test.local";
// The latest closed period: issuance accepts no later month.
const { year, month } = latestClosedPeriod();
const unrelatedPermission = "inventory:fg:read";

type TokenClaims = { perms: string[]; is_system: boolean; role: string };

let superToken: string;
let noPermToken: string;
let unrelatedToken: string;
let fgSlug: string;
let channelId: number;
let getPreviewSpy: ReturnType<typeof spyOn>;
let executeSpy: ReturnType<typeof spyOn>;
let getStatusSpy: ReturnType<typeof spyOn>;

const auth = (token: string): HeadersInit => ({ Authorization: `Bearer ${token}` });
const request = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => Promise.resolve(app.request(input, init));

async function token(claims: TokenClaims): Promise<string> {
    return encryptAccess({
        sub: claims.is_system ? TEST_SUPERADMIN_ID : TEST_STAFF_ID,
        role: claims.role,
        perms: claims.perms,
        is_system: claims.is_system,
        email: ACTOR,
    });
}

async function cleanup(): Promise<void> {
    await prisma.fGIssuance.deleteMany({ where: { fg: { slug: "fg-issuance-rbac-fixture" } } });
    await prisma.finishGood.deleteMany({ where: { slug: "fg-issuance-rbac-fixture" } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: "RBAC_ISS_" } } });
    await prisma.finishGoodCategory.deleteMany({ where: { slug: "fg-issuance-rbac-category" } });
    await prisma.finishGoodSize.deleteMany({ where: { size: 7878 } });
}

beforeAll(async () => {
    await cleanup();
    superToken = await token({ perms: [], is_system: true, role: "superadmin" });
    noPermToken = await token({ perms: [], is_system: false, role: "staff" });
    unrelatedToken = await token({ perms: [unrelatedPermission], is_system: false, role: "staff" });

    const channel = await prisma.issuanceChannel.create({
        data: { code: "RBAC_ISS_ONLINE", name: "RBAC Online", created_by: ACTOR, updated_by: ACTOR },
    });
    channelId = channel.id;
    const size = await prisma.finishGoodSize.create({ data: { size: 7878 } });
    const category = await prisma.finishGoodCategory.create({
        data: { slug: "fg-issuance-rbac-category", name: "FG Issuance RBAC" },
    });
    const unit = await prisma.unit.upsert({
        where: { slug: "pcs" }, update: {}, create: { slug: "pcs", name: "PCS" },
    });
    const fg = await prisma.finishGood.create({
        data: {
            code: "FG-ISSUANCE-RBAC", name: "FG Issuance RBAC", slug: "fg-issuance-rbac-fixture",
            size: { connect: { id: size.id } }, category: { connect: { id: category.id } },
            unit: { connect: { id: unit.id } }, gender: GENDER.MEN, updated_by: ACTOR,
        },
    });
    fgSlug = fg.slug;
    await prisma.fGIssuance.create({
        data: { fg_id: fg.id, channel_id: channel.id, year, month, qty: 12, created_by: ACTOR, updated_by: ACTOR },
    });

    getPreviewSpy = spyOn(importService, "getPreview").mockResolvedValue({
        import_id: crypto.randomUUID(),
        total: 1,
        valid: 1,
        invalid: 0,
        created_at: Date.now(),
        rows: [{ code: "FG-ISSUANCE-RBAC", qty: 12, errors: [] }],
    });
    executeSpy = spyOn(importService, "execute").mockResolvedValue({
        import_id: crypto.randomUUID(),
        jobId: crypto.randomUUID(),
        state: "queued",
    });
    getStatusSpy = spyOn(importService, "getStatus").mockResolvedValue({
        import_id: crypto.randomUUID(),
        state: "waiting",
        progress: 0,
    });
});

afterAll(async () => {
    await cleanup();
    for (const importId of rbacImportIds) {
        await ImportCacheService.remove(IMPORT_PREFIX, importId);
        await (await fgIssuanceImportQueue.getJob(importId))?.remove();
    }
    getPreviewSpy.mockRestore();
    executeSpy.mockRestore();
    getStatusSpy.mockRestore();
});

type Endpoint = {
    name: string;
    permission: string;
    successStatus?: number;
    request: (token: string, successCase?: boolean) => Promise<Response>;
};

let uniqueChannelSequence = 0;
const uniqueChannelCode = (action: string): string => `RBAC_ISS_${action}_${++uniqueChannelSequence}`;
const IMPORT_PREFIX = "fg:issuance:import";
const rbacImportIds = new Set<string>();

const prepareImport = async (ownerEmail: string): Promise<string> => {
    const importId = crypto.randomUUID();
    rbacImportIds.add(importId);
    const preview: ResponseFGIssuanceImportPreviewDTO = {
        import_id: importId,
        total: 1,
        valid: 1,
        invalid: 0,
        created_at: Date.now(),
        rows: [{ code: "FG-ISSUANCE-RBAC", qty: 12, errors: [] }],
    };
    await ImportCacheService.save(IMPORT_PREFIX, importId, preview, ownerEmail);
    return importId;
};

const emailForToken = (_tokenValue: string): string => ACTOR;

const json = (method: string, url: string, body: object, token: string): Promise<Response> => request(url, {
    method,
    headers: { ...auth(token), "Content-Type": "application/json" },
    body: JSON.stringify(body),
});

const endpoints = (): Endpoint[] => [
    { name: "GET /", permission: "inventory:fg-issuance:read", request: (token) => request(BASE, { headers: auth(token) }) },
    { name: "PUT /", permission: "inventory:fg-issuance:write", request: (token) => json("PUT", BASE, {
        ...FG_ISSUANCE_CONTRACT_FIXTURES.request.bulk,
        fg_slug: fgSlug,
        year,
        month,
                channels: [{ channel_code: "RBAC_ISS_ONLINE", qty: 12 }],
    }, token) },
    { name: "GET /rekap", permission: "inventory:fg-issuance:read", request: (token) => request(`${BASE}/rekap?year=${year}&month=${month}`, { headers: auth(token) }) },
    { name: "GET /export", permission: "inventory:fg-issuance:export", request: (token) => request(`${BASE}/export`, { headers: auth(token) }) },
    { name: "GET /rekap/export", permission: "inventory:fg-issuance:export", request: (token) => request(`${BASE}/rekap/export?year=${year}&month=${month}`, { headers: auth(token) }) },
    { name: "POST /lock", permission: "inventory:fg-issuance:lock", request: (token) => json("POST", `${BASE}/lock`, { ...FG_ISSUANCE_CONTRACT_FIXTURES.request.lock, fg_slug: fgSlug, year, month }, token) },
    { name: "GET /channels", permission: "inventory:fg-issuance:read", request: (token) => request(CHANNEL_BASE, { headers: auth(token) }) },
    { name: "POST /channels", permission: "inventory:issuance-channel:manage", request: (token) => json("POST", CHANNEL_BASE, { code: uniqueChannelCode("CREATE"), name: "RBAC Created" }, token) },
    { name: "GET /channels/:id", permission: "inventory:fg-issuance:read", request: (token) => request(`${CHANNEL_BASE}/${channelId}`, { headers: auth(token) }) },
    { name: "PATCH /channels/:id", permission: "inventory:issuance-channel:manage", request: (token) => json("PATCH", `${CHANNEL_BASE}/${channelId}`, { name: "RBAC Updated" }, token) },
    { name: "DELETE /channels/:id", permission: "inventory:issuance-channel:manage", request: async (token, successCase = false) => {
        if (!successCase) return request(`${CHANNEL_BASE}/999999999`, { method: "DELETE", headers: auth(token) });
        const disposable = await prisma.issuanceChannel.create({ data: { code: uniqueChannelCode("DELETE"), name: "RBAC Delete", created_by: ACTOR } });
        return request(`${CHANNEL_BASE}/${disposable.id}`, { method: "DELETE", headers: auth(token) });
    } },
    { name: "POST /import/preview", permission: "inventory:fg-issuance:import", successStatus: 201, request: async (token, successCase = false) => {
        const form = new FormData();
        form.append("file", new File([`CODE,QTY\n${successCase ? "FG-ISSUANCE-RBAC" : "UNKNOWN"},12`], "issuance.csv", { type: "text/csv" }));
        return request(`${BASE}/import/preview`, { method: "POST", headers: auth(token), body: form });
    } },
    { name: "GET /import/preview/:id", permission: "inventory:fg-issuance:import", request: async (token, successCase = false) => {
        const importId = successCase ? await prepareImport(emailForToken(token)) : crypto.randomUUID();
        return request(`${BASE}/import/preview/${importId}`, { headers: auth(token) });
    } },
    { name: "POST /import/execute", permission: "inventory:fg-issuance:import", successStatus: 202, request: async (token, successCase = false) => {
        const importId = successCase ? await prepareImport(emailForToken(token)) : crypto.randomUUID();
        return json("POST", `${BASE}/import/execute`, {
            import_id: importId, year, month, channel_code: "RBAC_ISS_ONLINE",
        }, token);
    } },
    { name: "GET /import/status/:id", permission: "inventory:fg-issuance:import", request: async (token, successCase = false) => {
        if (!successCase) return request(`${BASE}/import/status/${crypto.randomUUID()}`, { headers: auth(token) });
        const importId = await prepareImport(emailForToken(token));
        await request(`${BASE}/import/execute`, {
            method: "POST",
            headers: { ...auth(token), "Content-Type": "application/json" },
            body: JSON.stringify({ import_id: importId, year, month, channel_code: "RBAC_ISS_ONLINE" }),
        });
        return request(`${BASE}/import/status/${importId}`, { headers: auth(token) });
    } },
];

describe("FG Issuance contract fixtures", () => {
    test("valid request and response examples satisfy their shared schemas", () => {
        for (const [schema, example] of fgIssuanceContractSchemas) expect(schema.safeParse(example).success).toBe(true);
        for (const [schema, example] of fgIssuanceResponseExamples) expect(schema.safeParse(example).success).toBe(true);
        expect(FGIssuanceImportRowSchema.safeParse(FG_ISSUANCE_CONTRACT_FIXTURES.request.importRow).success).toBe(true);
    });

    test("invalid request examples fail their shared schemas", () => {
        expect(RequestFGIssuanceSchema.safeParse(FG_ISSUANCE_CONTRACT_FIXTURES.request.bulkInvalid).success).toBe(false);
        expect(RequestFGIssuanceLockSchema.safeParse(FG_ISSUANCE_CONTRACT_FIXTURES.request.lockInvalid).success).toBe(false);
        expect(RequestIssuanceChannelSchema.safeParse(FG_ISSUANCE_CONTRACT_FIXTURES.request.channelInvalid).success).toBe(false);
    });
});

describe("FG Issuance RBAC matrix", () => {
    for (const endpoint of endpoints()) {
        test(`${endpoint.name}: unauthenticated → 401`, async () => {
            expect((await endpoint.request("")).status).toBe(401);
        });

        test(`${endpoint.name}: missing exact permission → 403`, async () => {
            expect((await endpoint.request(noPermToken)).status).toBe(403);
        });

        test(`${endpoint.name}: unrelated permission → 403`, async () => {
            const tokenWithUnrelatedPermission = endpoint.permission === unrelatedPermission
                ? noPermToken
                : unrelatedToken;
            expect((await endpoint.request(tokenWithUnrelatedPermission)).status).toBe(403);
        });

        test(`${endpoint.name}: exact permission → success`, async () => {
            const exactToken = await token({ perms: [endpoint.permission], is_system: false, role: "staff" });
            const response = await endpoint.request(exactToken, true);
            expect(response.status).toBe(endpoint.successStatus ?? (endpoint.name === "POST /channels" ? 201 : 200));
        });

        test(`${endpoint.name}: system user bypasses permission → success`, async () => {
            const response = await endpoint.request(superToken, true);
            expect(response.status).toBe(endpoint.successStatus ?? (endpoint.name === "POST /channels" ? 201 : 200));
        });
    }
});

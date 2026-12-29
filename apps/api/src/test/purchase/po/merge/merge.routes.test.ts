import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { z } from "zod";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { ResponseMergePreviewSchema, ResponseMergeSchema } from "@erp/shared/purchase/po/merge/merge.schema";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../setup.js";
import { poItemFixture, type PoItemRef } from "../po-item.fixture.js";

// T29 (be-merge, BR7, BR18, AB2, AB4, AB9): the routes of the draft merge. The service rules sit in merge.service.test.ts; this file
// proves the middleware chain, the request limits, the scope answer, and the activity log.

const PREFIX = "MGR-";
const ACTOR = "merge-routes@test.local";
const fixture = poItemFixture(PREFIX);
const MERGE = "/api/app/purchase/po/merge";
const PREVIEW = `${MERGE}/preview`;
const keys: string[] = [];
let tag = 0;

const claims = { sub: TEST_STAFF_ID, email: ACTOR, role: "staff", position_id: 2, is_system: false };
let writeToken: string;
let localOnlyToken: string;
let readOnlyToken: string;
let noneToken: string;
let systemToken: string;
const auth = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
const post = (path: string, token: string | null, body: unknown) =>
    app.request(path, { method: "POST", headers: token ? auth(token) : { "Content-Type": "application/json" }, body: JSON.stringify(body) });

async function cleanup(): Promise<void> {
    await prisma.purchaseOrderActionRequest.deleteMany({ where: { idempotency_key: { in: keys } } });
    keys.length = 0;
    await prisma.purchaseOrderDeletionAudit.deleteMany({ where: { actor_email: ACTOR } });
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
    await fixture.cleanup();
    await prisma.supplier.deleteMany({ where: { code: { startsWith: `${PREFIX}S-` } } });
}
beforeAll(async () => {
    await cleanup();
    writeToken = await encryptAccess({ ...claims, perms: ["purchase:po:local:write", "purchase:po:import:write"] });
    localOnlyToken = await encryptAccess({ ...claims, perms: ["purchase:po:local:write"] });
    readOnlyToken = await encryptAccess({ ...claims, perms: ["purchase:po:local:read"] });
    noneToken = await encryptAccess({ ...claims, perms: [] });
    systemToken = await encryptAccess({ ...claims, sub: TEST_SUPERADMIN_ID, is_system: true, perms: [] });
});
afterEach(cleanup);
afterAll(cleanup);

type Seeded = { slug: string; version: number };
const nextTag = (): string => `${(tag += 1)}${crypto.randomUUID().slice(0, 5)}`;

/** One DRAFT PO of one line at a supplier of the given source. */
async function seedDraft(supplierId: number, item: PoItemRef, slug: string): Promise<Seeded> {
    const po = await prisma.purchaseOrder.create({
        data: {
            slug, supplier_id: supplierId, source: "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: 1, version: 1, po_date: new Date(),
            subtotal_amount: 1000, subtotal_amount_idr: 1000, total_amount: 1000, total_amount_idr: 1000, supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000,
            created_by: ACTOR, updated_by: ACTOR,
            items: { create: [{
                slug: `${slug}-l1`, item_id: item.id, item_type: "RM" as const, unit_id: item.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
                rm_code_snapshot: item.sku, rm_name_snapshot: "Route item", rm_uom_snapshot: "KG", ordered_qty: 10, cancelled_qty: 0, manual_qty: 0,
                unit_price: 100, unit_price_idr: 100, line_total: 1000, line_total_idr: 1000,
            }] },
        },
    });
    return { slug: po.slug, version: po.version };
}

/** `count` drafts of one new supplier, one new item each. */
async function seedDrafts(count: number, source: "LOCAL" | "IMPORT" = "LOCAL"): Promise<Seeded[]> {
    const supplier = await fixture.createSupplier(nextTag());
    if (source === "IMPORT") await prisma.supplier.update({ where: { id: supplier.id }, data: { source: "IMPORT" } });
    const drafts: Seeded[] = [];
    for (let index = 0; index < count; index += 1) {
        const item = await fixture.createItem(`${PREFIX}item-${nextTag()}`);
        drafts.push(await seedDraft(supplier.id, item, `${PREFIX}po-${nextTag()}`.toLowerCase()));
    }
    return drafts;
}

const bodyOf = (drafts: Seeded[], extra: Record<string, unknown> = {}) => {
    const key = crypto.randomUUID();
    keys.push(key);
    return { drafts: drafts.map((draft) => ({ slug: draft.slug, expected_version: draft.version })), main_slug: drafts[0]!.slug, reason: null, idempotency_key: key, ...extra };
};
const previewBodyOf = (drafts: Seeded[], extra: Record<string, unknown> = {}) => ({
    drafts: drafts.map((draft) => ({ slug: draft.slug, expected_version: draft.version })), main_slug: drafts[0]!.slug, ...extra,
});

const countState = async (slugs: string[]) => ({
    pos: await prisma.purchaseOrder.count({ where: { slug: { in: slugs } } }),
    versions: (await prisma.purchaseOrder.findMany({ where: { slug: { in: slugs } }, orderBy: { slug: "asc" }, select: { slug: true, version: true } })),
    lines: await prisma.purchaseOrderItem.count({ where: { po: { slug: { in: slugs } } } }),
    requests: await prisma.purchaseOrderActionRequest.count({ where: { idempotency_key: { in: keys } } }),
    audits: await prisma.purchaseOrderDeletionAudit.count({ where: { actor_email: ACTOR } }),
    logs: await prisma.loggingActivity.count({ where: { email: ACTOR } }),
});

describe("POST /merge and /merge/preview: auth", () => {
    for (const path of [PREVIEW, MERGE]) {
        test(`${path} answers 401 without a token`, async () => {
            const drafts = await seedDrafts(2);
            expect((await post(path, null, path === MERGE ? bodyOf(drafts) : previewBodyOf(drafts))).status).toBe(401);
        });
        test(`${path} answers 403 for a token with no write key and for a read-only token`, async () => {
            const drafts = await seedDrafts(2);
            const before = await countState(drafts.map((draft) => draft.slug));
            for (const token of [noneToken, readOnlyToken]) {
                expect((await post(path, token, path === MERGE ? bodyOf(drafts) : previewBodyOf(drafts))).status).toBe(403);
            }
            expect(await countState(drafts.map((draft) => draft.slug))).toEqual(before);
        });
    }
});

describe("AB4: scope", () => {
    for (const path of [PREVIEW, MERGE]) {
        test(`${path}: a LOCAL-only buyer who names an IMPORT draft gets 404 and nothing changes`, async () => {
            const drafts = [...(await seedDrafts(1)), ...(await seedDrafts(1, "IMPORT"))];
            const before = await countState(drafts.map((draft) => draft.slug));
            const response = await post(path, localOnlyToken, path === MERGE ? bodyOf(drafts) : previewBodyOf(drafts));
            expect(response.status).toBe(404);
            expect(await countState(drafts.map((draft) => draft.slug))).toEqual(before);
        });
    }
    test("the same drafts merge with the IMPORT write key", async () => {
        const drafts = await seedDrafts(2, "IMPORT");
        const response = await post(MERGE, writeToken, bodyOf(drafts));
        expect(response.status).toBe(200);
    });
});

describe("request limits (AB9, AB2, S22)", () => {
    for (const path of [PREVIEW, MERGE]) {
        const make = path === MERGE ? bodyOf : previewBodyOf;
        test(`${path}: 11 drafts, 1 draft, and a repeated slug answer 400`, async () => {
            const drafts = await seedDrafts(2);
            const many = Array.from({ length: 11 }, (_, index) => ({ slug: `${PREFIX}x-${index}`, version: 1 }));
            expect((await post(path, writeToken, make(many, { main_slug: many[0]!.slug }))).status).toBe(400);
            expect((await post(path, writeToken, make([drafts[0]!]))).status).toBe(400);
            expect((await post(path, writeToken, make([drafts[0]!, drafts[0]!]))).status).toBe(400);
            expect((await post(path, writeToken, make(drafts, { drafts: [] }))).status).toBe(400);
        });
        test(`${path}: a main_slug outside drafts answers 400`, async () => {
            const drafts = await seedDrafts(2);
            expect((await post(path, writeToken, make(drafts, { main_slug: `${PREFIX}other` }))).status).toBe(400);
        });
        test(`${path}: an unknown key answers 400 and nothing changes`, async () => {
            const drafts = await seedDrafts(2);
            const before = await countState(drafts.map((draft) => draft.slug));
            for (const extra of [{ recommendation_sign_off_id: crypto.randomUUID() }, { work_order_priority: "PRIORITY" }, { priority: "PRIORITY" }, { items: [] }]) {
                expect((await post(path, writeToken, make(drafts, extra))).status).toBe(400);
            }
            expect(await countState(drafts.map((draft) => draft.slug))).toEqual(before);
        });
    }
    test("a reason above 500 characters answers 400; a missing key answers 400", async () => {
        const drafts = await seedDrafts(2);
        expect((await post(MERGE, writeToken, bodyOf(drafts, { reason: "x".repeat(501) }))).status).toBe(400);
        const { idempotency_key: _omitted, ...withoutKey } = bodyOf(drafts);
        expect((await post(MERGE, writeToken, withoutKey)).status).toBe(400);
    });
});

describe("the merge and its activity log", () => {
    test("writes one UPDATE row with the api.md text; a replay writes none", async () => {
        const drafts = await seedDrafts(3);
        const body = bodyOf(drafts);
        const first = await post(MERGE, writeToken, body);
        expect(first.status).toBe(200);
        const parsed = z.object({ data: ResponseMergeSchema }).parse(await first.json()).data;
        expect(parsed).toMatchObject({ replayed: false, main: { slug: drafts[0]!.slug } });
        const expected = `Purchase Order draft digabung ke ${drafts[0]!.slug}: ${drafts[1]!.slug}, ${drafts[2]!.slug}`;
        const rows = await prisma.loggingActivity.findMany({ where: { email: ACTOR, activity: "UPDATE" } });
        expect(rows.map((row) => row.description)).toEqual([expected]);

        const replay = await post(MERGE, writeToken, body);
        expect(replay.status).toBe(200);
        expect(z.object({ data: ResponseMergeSchema }).parse(await replay.json()).data).toMatchObject({ replayed: true });
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(1);
    });
    test("another body with the same key answers 409 and writes no row", async () => {
        const drafts = await seedDrafts(3);
        const body = bodyOf(drafts);
        expect((await post(MERGE, writeToken, body)).status).toBe(200);
        const logs = await prisma.loggingActivity.count({ where: { email: ACTOR } });
        const other = await post(MERGE, writeToken, { ...body, reason: "Lain" });
        expect(other.status).toBe(409);
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(logs);
    });
    test("a refused merge (422) writes no log row", async () => {
        const first = await seedDrafts(1);
        const other = await seedDrafts(1);
        const response = await post(MERGE, systemToken, bodyOf([...first, ...other]));
        expect(response.status).toBe(422);
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(0);
    });
    test("the preview answers 200, writes nothing, and never reaches the create handler", async () => {
        const drafts = await seedDrafts(2);
        const slugs = drafts.map((draft) => draft.slug);
        const before = await countState(slugs);
        const total = await prisma.purchaseOrder.count();
        const response = await post(PREVIEW, writeToken, previewBodyOf(drafts));
        expect(response.status).toBe(200);
        expect(z.object({ data: ResponseMergePreviewSchema }).parse(await response.json()).data.drafts).toHaveLength(2);
        expect(await countState(slugs)).toEqual(before);
        expect(await prisma.purchaseOrder.count()).toBe(total);
    });
});

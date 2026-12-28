import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { poItemFixture } from "../po-item.fixture.js";

// T33 (be-split, README BR11; AC18, AB2): the routes of the draft split. 401, 403, the 400 cells of the request, and the activity log.
// The business rules are in split.service.test.ts (T32).

const PREFIX = "SPR-";
const ACTOR = "split-routes@test.local";
const fixture = poItemFixture(PREFIX);
const BASE = "/api/app/purchase/po";

let token = "";
let readOnlyToken = "";

async function cleanup(): Promise<void> {
    await prisma.purchaseOrderActionRequest.deleteMany({ where: { idempotency_scope: `po-split:${TEST_STAFF_ID}` } });
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
    await fixture.cleanup();
}
beforeAll(async () => {
    await cleanup();
    token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:write"], is_system: false, email: ACTOR });
    readOnlyToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read"], is_system: false, email: ACTOR });
});
afterEach(cleanup);
afterAll(cleanup);

/** A manual draft with one RM line of 10,000 KG (manual quantity with a reason). */
async function seedDraft() {
    const tag = crypto.randomUUID().slice(0, 8);
    const supplier = await fixture.createSupplier(tag);
    const item = await fixture.createItem(`${PREFIX}${tag}`);
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}po-${tag}`.toLowerCase(), supplier_id: supplier.id, source: "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: 1, version: 1,
            po_date: new Date(), total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0, created_by: ACTOR, updated_by: ACTOR,
        },
    });
    const line = await prisma.purchaseOrderItem.create({
        data: {
            slug: `${PREFIX}line-${tag}`.toLowerCase(), po_id: po.id, item_id: item.id, item_type: "RM", unit_id: item.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
            rm_code_snapshot: item.sku, rm_name_snapshot: `Item ${tag}`, rm_uom_snapshot: "KG", ordered_qty: 10_000, manual_qty: 10_000, manual_reason: "MOQ", unit_price: 1000,
        },
    });
    return { poId: po.id, slug: po.slug, lineSlug: line.slug };
}
type Draft = Awaited<ReturnType<typeof seedDraft>>;

const post = (path: string, body: unknown, bearer?: string) => app.request(`${BASE}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
    body: JSON.stringify(body),
});
const splitBody = (draft: Draft, parts: unknown, keep: number, extra: Record<string, unknown> = {}) => ({
    expected_version: 1, kind: "LINES", reason: null, idempotency_key: crypto.randomUUID(), parts,
    keep: [{ line_slug: draft.lineSlug, quantity: keep }], ...extra,
});
const part = (draft: Draft, quantity: number) => ({ lines: [{ line_slug: draft.lineSlug, quantity }] });
const stateOf = async (draft: Draft) => ({
    orders: await prisma.purchaseOrder.count({ where: { supplier: { code: { startsWith: "SPR-S-" } } } }),
    line: (await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { slug: draft.lineSlug }, select: { ordered_qty: true } })).ordered_qty.toString(),
    version: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: draft.poId }, select: { version: true } })).version,
    logs: await prisma.loggingActivity.count({ where: { email: ACTOR } }),
});
const issuePaths = async (res: Response): Promise<string[]> => {
    const json = (await res.json()) as { details?: Array<{ path: Array<string | number> }> };
    return (json.details ?? []).map((issue) => issue.path.join("."));
};

describe("authentication and permission (S01)", () => {
    test("401 without a token on the split and the preview", async () => {
        expect((await post("/any-slug/split", {})).status).toBe(401);
        expect((await post("/any-slug/split/preview", {})).status).toBe(401);
    });

    test("403 for a token that holds only a read key, and nothing changes", async () => {
        const draft = await seedDraft();
        const before = await stateOf(draft);

        const write = await post(`/${draft.slug}/split`, splitBody(draft, [part(draft, 4_000)], 6_000), readOnlyToken);
        const preview = await post(`/${draft.slug}/split/preview`, { expected_version: 1, kind: "LINES", parts: [part(draft, 4_000)], keep: [{ line_slug: draft.lineSlug, quantity: 6_000 }] }, readOnlyToken);

        expect([write.status, preview.status]).toEqual([403, 403]);
        expect(await stateOf(draft)).toEqual(before);
    });
});

describe("the request cells (BR11, S22; AC18, AB2)", () => {
    test("AC18: parts 10,500 and -500 of 10,000 answer 400 on the negative cell and nothing changes", async () => {
        const draft = await seedDraft();
        const before = await stateOf(draft);

        const res = await post(`/${draft.slug}/split`, splitBody(draft, [part(draft, 10_500), part(draft, -500)], 0), token);

        expect(res.status).toBe(400);
        expect(await issuePaths(res)).toContain("parts.1.lines.0.quantity");
        expect(await stateOf(draft)).toEqual(before);
    });

    test("a quantity of 0 answers 400 on that cell", async () => {
        const draft = await seedDraft();
        const res = await post(`/${draft.slug}/split`, splitBody(draft, [part(draft, 0)], 10_000), token);
        expect(res.status).toBe(400);
        expect(await issuePaths(res)).toContain("parts.0.lines.0.quantity");
    });

    test("a quantity finer than the unit precision answers 400 and nothing changes", async () => {
        const draft = await seedDraft();
        const before = await stateOf(draft);
        const res = await post(`/${draft.slug}/split`, splitBody(draft, [part(draft, 4_000.005)], 5_999.995), token);
        expect(res.status).toBe(400);
        expect(await stateOf(draft)).toEqual(before);
    });

    const seedFgDraft = async (): Promise<Draft> => {
        const tag = crypto.randomUUID().slice(0, 8);
        const supplier = await fixture.createSupplier(tag);
        const fg = await fixture.createFg({ sku: `${PREFIX}${tag}-fg` });
        const unitId = (await prisma.item.findUniqueOrThrow({ where: { id: fg.id }, select: { unit_id: true } })).unit_id;
        const po = await prisma.purchaseOrder.create({
            data: {
                slug: `${PREFIX}po-${tag}`.toLowerCase(), supplier_id: supplier.id, source: "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: 1, version: 1,
                po_date: new Date(), total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0, created_by: ACTOR, updated_by: ACTOR,
            },
        });
        const line = await prisma.purchaseOrderItem.create({
            data: {
                slug: `${PREFIX}line-${tag}`.toLowerCase(), po_id: po.id, item_id: fg.id, item_type: "FG", unit_id: unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
                rm_code_snapshot: fg.sku, rm_name_snapshot: `FG ${tag}`, rm_uom_snapshot: "PCS", ordered_qty: 10, manual_qty: 10, manual_reason: "MOQ", unit_price: 1000,
            },
        });
        return { poId: po.id, slug: po.slug, lineSlug: line.slug };
    };

    test("BR11, AC18: a fractional part quantity on an FG line answers 400 on that cell and nothing changes", async () => {
        const draft = await seedFgDraft();
        const before = await stateOf(draft);

        const res = await post(`/${draft.slug}/split`, splitBody(draft, [part(draft, 4.5)], 5), token);

        expect(res.status).toBe(400);
        expect(await issuePaths(res)).toContain("parts.0.lines.0.quantity");
        expect(await stateOf(draft)).toEqual(before);
    });

    test("BR11, AC18: a keep quantity that is not whole on an FG line answers 400 on the keep cell and nothing changes", async () => {
        const draft = await seedFgDraft();
        const before = await stateOf(draft);

        const res = await post(`/${draft.slug}/split`, splitBody(draft, [part(draft, 5)], 5.5), token);

        expect(res.status).toBe(400);
        expect(await issuePaths(res)).toContain("keep.0.quantity");
        expect(await stateOf(draft)).toEqual(before);
    });

    test("11 parts answer 400 on parts", async () => {
        const draft = await seedDraft();
        const res = await post(`/${draft.slug}/split`, splitBody(draft, Array.from({ length: 11 }, () => part(draft, 100)), 8_900), token);
        expect(res.status).toBe(400);
        expect(await issuePaths(res)).toContain("parts");
    });

    test("101 lines in one part answer 400 on that part", async () => {
        const draft = await seedDraft();
        const lines = Array.from({ length: 101 }, (_unused, index) => ({ line_slug: `${PREFIX}x-${index}`, quantity: 1 }));
        const res = await post(`/${draft.slug}/split`, splitBody(draft, [{ lines }], 0), token);
        expect(res.status).toBe(400);
        expect(await issuePaths(res)).toContain("parts.0.lines");
    });

    test("parts with kind PRIORITY answer 400", async () => {
        const draft = await seedDraft();
        const res = await post(`/${draft.slug}/split`, { expected_version: 1, kind: "PRIORITY", reason: null, idempotency_key: crypto.randomUUID(), parts: [part(draft, 4_000)] }, token);
        expect(res.status).toBe(400);
        expect(await issuePaths(res)).toContain("parts");
    });

    test("AB2: unknown keys answer 400 on the write and on the preview", async () => {
        const draft = await seedDraft();
        const before = await stateOf(draft);
        for (const key of ["recommendation_sign_off_id", "work_order_priority", "priority", "unit_price"]) {
            const write = await post(`/${draft.slug}/split`, splitBody(draft, [part(draft, 4_000)], 6_000, { [key]: "x" }), token);
            const preview = await post(`/${draft.slug}/split/preview`, { expected_version: 1, kind: "LINES", parts: [part(draft, 4_000)], keep: [{ line_slug: draft.lineSlug, quantity: 6_000 }], [key]: "x" }, token);
            expect([key, write.status, preview.status]).toEqual([key, 400, 400]);
        }
        expect(await stateOf(draft)).toEqual(before);
    });
});

describe("the activity log (flow.md; api.md → Activity log)", () => {
    test("a split writes one log row with the api.md text; a replay and a preview write none", async () => {
        const draft = await seedDraft();
        const body = splitBody(draft, [part(draft, 4_000)], 6_000);

        const preview = await post(`/${draft.slug}/split/preview`, { expected_version: 1, kind: "LINES", parts: body.parts, keep: body.keep }, token);
        expect(preview.status).toBe(200);
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(0);

        const first = await post(`/${draft.slug}/split`, body, token);
        const firstJson = (await first.json()) as { data: { replayed: boolean; created: Array<{ slug: string }> } };
        expect(first.status).toBe(200);
        expect(firstJson.data.replayed).toBe(false);
        const rows = await prisma.loggingActivity.findMany({ where: { email: ACTOR } });
        expect(rows).toHaveLength(1);
        expect([rows[0]!.activity, rows[0]!.description]).toEqual(["UPDATE", `Purchase Order draft dipisah ${draft.slug} (LINES): ${firstJson.data.created.map((created) => created.slug).join(", ")}`]);

        const replay = await post(`/${draft.slug}/split`, body, token);
        expect(replay.status).toBe(200);
        expect(((await replay.json()) as { data: { replayed: boolean } }).data.replayed).toBe(true);
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(1);
    });
});

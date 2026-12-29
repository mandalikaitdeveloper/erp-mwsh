import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { z } from "zod";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import {
    ResponsePurchaseOrderWorkOrderReturnPreviewSchema,
    ResponsePurchaseOrderWorkOrderReturnSchema,
} from "@erp/shared/purchase/po/work-order-return/work-order-return.schema";
import { TEST_STAFF_ID } from "../../../setup.js";
import { RETURN_ACTOR, cleanupReturnFixtures, seedReturnDraft } from "./work-order-return.fixture.js";

// bun run --cwd apps/api test ./src/test/purchase/po/work-order-return/work-order-return.routes.test.ts
// T41 (be-return-revise; transaction-control BR9, BR10, BR27; AC13 read, AC15, AC37 return): the routes of the WO return and the
// `allocations[]` of the draft detail. The service rules sit in work-order-return.service.test.ts; this file proves the middleware
// chain, the request limits, the status refusal, the activity log, and the detail read.

const BASE = "/api/app/purchase/po";
const keys: string[] = [];

const claims = { sub: TEST_STAFF_ID, email: RETURN_ACTOR, role: "staff", position_id: 2, is_system: false };
let fullToken: string;
let deleteOnlyToken: string;
let writeOnlyToken: string;
let readOnlyToken: string;
let noneToken: string;
const auth = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
const post = (path: string, token: string | null, body: unknown) =>
    app.request(path, { method: "POST", headers: token ? auth(token) : { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const get = (path: string, token: string) => app.request(path, { headers: auth(token) });
const returnPath = (slug: string) => `${BASE}/${slug}/work-order-returns`;
const previewPath = (slug: string) => `${returnPath(slug)}/preview`;

async function cleanup(): Promise<void> {
    await prisma.purchaseOrderActionRequest.deleteMany({ where: { idempotency_key: { in: keys } } });
    keys.length = 0;
    await prisma.loggingActivity.deleteMany({ where: { email: RETURN_ACTOR } });
    await cleanupReturnFixtures();
}

beforeAll(async () => {
    await cleanup();
    fullToken = await encryptAccess({ ...claims, perms: ["purchase:po:local:delete", "purchase:po:local:write"] });
    deleteOnlyToken = await encryptAccess({ ...claims, perms: ["purchase:po:local:delete"] });
    writeOnlyToken = await encryptAccess({ ...claims, perms: ["purchase:po:local:write"] });
    readOnlyToken = await encryptAccess({ ...claims, perms: ["purchase:po:local:read"] });
    noneToken = await encryptAccess({ ...claims, perms: [] });
});
afterEach(cleanup);
afterAll(cleanup);

const previewBody = (workOrderIds: number[], extra: Record<string, unknown> = {}) => ({ expected_version: 1, work_order_ids: workOrderIds, ...extra });
const writeBody = (workOrderIds: number[], extra: Record<string, unknown> = {}) => {
    const key = crypto.randomUUID();
    keys.push(key);
    return { expected_version: 1, work_order_ids: workOrderIds, reason: "Qty berubah", idempotency_key: key, ...extra };
};

const stateOf = async (poId: string) => ({
    po: await prisma.purchaseOrder.findUnique({ where: { id: poId }, select: { status: true, version: true } }),
    lines: await prisma.purchaseOrderItem.count({ where: { po_id: poId } }),
    allocations: await prisma.pOWorkOrderAllocation.count({ where: { po_item: { po_id: poId } } }),
    changes: await prisma.purchaseOrderChange.count({ where: { po_id: poId } }),
    requests: await prisma.purchaseOrderActionRequest.count({ where: { idempotency_key: { in: keys } } }),
    logs: await prisma.loggingActivity.count({ where: { email: RETURN_ACTOR } }),
});

describe("auth of the WO return routes", () => {
    for (const kind of ["preview", "write"] as const) {
        const pathOf = kind === "preview" ? previewPath : returnPath;
        const bodyOf = kind === "preview" ? previewBody : writeBody;
        test(`${kind}: 401 without a token`, async () => {
            const draft = await seedReturnDraft([{ qty: 10 }, { qty: 5 }]);
            expect((await post(pathOf(draft.slug), null, bodyOf([draft.lines[0]!.workOrderId]))).status).toBe(401);
        });
        test(`${kind}: 403 for a token with no delete key, and nothing changes`, async () => {
            const draft = await seedReturnDraft([{ qty: 10 }, { qty: 5 }]);
            const before = await stateOf(draft.poId);
            for (const token of [noneToken, readOnlyToken, writeOnlyToken]) {
                expect((await post(pathOf(draft.slug), token, bodyOf([draft.lines[0]!.workOrderId]))).status).toBe(403);
            }
            expect(await stateOf(draft.poId)).toEqual(before);
        });
        test(`${kind}: 403 for the delete key without the write key of the category, and nothing changes (ARC decision, N6 step 1)`, async () => {
            const draft = await seedReturnDraft([{ qty: 10 }, { qty: 5 }]);
            const before = await stateOf(draft.poId);
            expect((await post(pathOf(draft.slug), deleteOnlyToken, bodyOf([draft.lines[0]!.workOrderId]))).status).toBe(403);
            expect(await stateOf(draft.poId)).toEqual(before);
        });
    }
});

describe("request limits", () => {
    for (const kind of ["preview", "write"] as const) {
        const pathOf = kind === "preview" ? previewPath : returnPath;
        const bodyOf = kind === "preview" ? previewBody : writeBody;
        test(`${kind}: [], 101 ids, a repeated id, and an unknown key answer 400`, async () => {
            const draft = await seedReturnDraft([{ qty: 10 }, { qty: 5 }]);
            const id = draft.lines[0]!.workOrderId;
            const before = await stateOf(draft.poId);
            const many = Array.from({ length: 101 }, (_, index) => index + 1);
            for (const ids of [[], many, [id, id]]) {
                expect((await post(pathOf(draft.slug), fullToken, bodyOf(ids))).status).toBe(400);
            }
            expect((await post(pathOf(draft.slug), fullToken, bodyOf([id], { priority: "PRIORITY" }))).status).toBe(400);
            expect(await stateOf(draft.poId)).toEqual(before);
        });
        test(`${kind}: a WO without an allocation on this draft answers 400`, async () => {
            const draft = await seedReturnDraft([{ qty: 10 }, { qty: 5 }]);
            const other = await seedReturnDraft([{ qty: 7 }]);
            const before = await stateOf(draft.poId);
            expect((await post(pathOf(draft.slug), fullToken, bodyOf([other.lines[0]!.workOrderId]))).status).toBe(400);
            expect(await stateOf(draft.poId)).toEqual(before);
        });
    }
    test("write: a blank, a null, a missing, and a 501-character reason answer 400; a missing key answers 400", async () => {
        const draft = await seedReturnDraft([{ qty: 10 }, { qty: 5 }]);
        const id = draft.lines[0]!.workOrderId;
        const before = await stateOf(draft.poId);
        for (const reason of ["   ", null, "x".repeat(501)]) {
            expect((await post(returnPath(draft.slug), fullToken, writeBody([id], { reason }))).status).toBe(400);
        }
        const { reason: _reason, ...withoutReason } = writeBody([id]);
        expect((await post(returnPath(draft.slug), fullToken, withoutReason)).status).toBe(400);
        const { idempotency_key: _key, ...withoutKey } = writeBody([id]);
        expect((await post(returnPath(draft.slug), fullToken, withoutKey)).status).toBe(400);
        expect(await stateOf(draft.poId)).toEqual(before);
    });
    test("preview: takes no reason and answers 200", async () => {
        const draft = await seedReturnDraft([{ qty: 10 }, { qty: 5 }]);
        expect((await post(previewPath(draft.slug), fullToken, previewBody([draft.lines[0]!.workOrderId]))).status).toBe(200);
    });
    test("an unknown PO answers 404", async () => {
        expect((await post(returnPath(`wor-none-${crypto.randomUUID().slice(0, 6)}`), fullToken, writeBody([1]))).status).toBe(404);
    });
});

describe("AC15 and the version check", () => {
    for (const kind of ["preview", "write"] as const) {
        const pathOf = kind === "preview" ? previewPath : returnPath;
        const bodyOf = kind === "preview" ? previewBody : writeBody;
        test(`${kind}: a PENDING_APPROVAL PO answers 409 and nothing changes`, async () => {
            const draft = await seedReturnDraft([{ qty: 10 }, { qty: 5 }]);
            await prisma.purchaseOrder.update({ where: { id: draft.poId }, data: { status: "PENDING_APPROVAL" } });
            const before = await stateOf(draft.poId);
            const response = await post(pathOf(draft.slug), fullToken, bodyOf([draft.lines[0]!.workOrderId]));
            expect(response.status).toBe(409);
            expect(await stateOf(draft.poId)).toEqual(before);
        });
        test(`${kind}: a stale version answers 409 STALE_PURCHASE_ORDER_VERSION and nothing changes`, async () => {
            const draft = await seedReturnDraft([{ qty: 10 }, { qty: 5 }]);
            const before = await stateOf(draft.poId);
            const response = await post(pathOf(draft.slug), fullToken, bodyOf([draft.lines[0]!.workOrderId], { expected_version: 7 }));
            expect(response.status).toBe(409);
            expect(JSON.stringify(await response.json())).toContain("STALE_PURCHASE_ORDER_VERSION");
            expect(await stateOf(draft.poId)).toEqual(before);
        });
    }
});

describe("the preview", () => {
    test("answers the impact of AC13 with no write and no activity log row (BR10)", async () => {
        const draft = await seedReturnDraft([{ qty: 100 }, { qty: 50 }, { qty: 30 }]);
        const [l1, l2] = draft.lines as [typeof draft.lines[number], typeof draft.lines[number]];
        const before = await stateOf(draft.poId);
        const response = await post(previewPath(draft.slug), fullToken, previewBody([l1.workOrderId]));
        expect(response.status).toBe(200);
        const data = z.object({ data: ResponsePurchaseOrderWorkOrderReturnPreviewSchema }).parse(await response.json()).data;
        expect(data.draft_deleted).toBe(false);
        expect(data.work_orders.find((row) => row.work_order_id === l1.workOrderId)).toMatchObject({ outcome: "RETURNED", allocated_qty: "100" });
        expect(data.work_orders.find((row) => row.work_order_id === l2.workOrderId)).toMatchObject({ outcome: "KEPT" });
        expect(data.lines).toHaveLength(1);
        expect(data.lines[0]).toMatchObject({ line_slug: l1.slug, removed: true });
        expect(await stateOf(draft.poId)).toEqual(before);
        expect(await prisma.rMWorkOrderChange.count({ where: { created_by: RETURN_ACTOR } })).toBe(0);
    });
});

describe("AC13 and AC37: the write and its activity log", () => {
    test("writes one UPDATE row with the api.md text; a replay writes no second row", async () => {
        const draft = await seedReturnDraft([{ qty: 100 }, { qty: 50 }, { qty: 30 }]);
        const l1 = draft.lines[0]!;
        const body = writeBody([l1.workOrderId]);
        const first = await post(returnPath(draft.slug), fullToken, body);
        expect(first.status).toBe(200);
        expect(z.object({ data: ResponsePurchaseOrderWorkOrderReturnSchema }).parse(await first.json()).data)
            .toEqual({ po: { slug: draft.slug, version: 2, deleted: false }, returned_work_order_ids: [l1.workOrderId], replayed: false });
        expect(await prisma.purchaseOrderItem.count({ where: { po_id: draft.poId } })).toBe(2);
        const rows = await prisma.loggingActivity.findMany({ where: { email: RETURN_ACTOR } });
        expect(rows.map((row) => [row.activity, row.description])).toEqual([["UPDATE", `WO dikembalikan ke PPIC dari ${draft.slug}: ${l1.workOrderId}`]]);
        const history = await prisma.purchaseOrderChange.count({ where: { po_id: draft.poId, type: "WORK_ORDERS_RETURNED" } });
        expect(history).toBe(1);

        const replay = await post(returnPath(draft.slug), fullToken, body);
        expect(replay.status).toBe(200);
        expect(z.object({ data: ResponsePurchaseOrderWorkOrderReturnSchema }).parse(await replay.json()).data).toMatchObject({ replayed: true });
        expect(await prisma.loggingActivity.count({ where: { email: RETURN_ACTOR } })).toBe(1);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: draft.poId, type: "WORK_ORDERS_RETURNED" } })).toBe(1);
    });

    test("writes one DELETE row when the return deletes the draft; the replay answers deleted and logs nothing more", async () => {
        const draft = await seedReturnDraft([{ qty: 10 }]);
        const l1 = draft.lines[0]!;
        const body = writeBody([l1.workOrderId]);
        const first = await post(returnPath(draft.slug), fullToken, body);
        expect(first.status).toBe(200);
        expect(z.object({ data: ResponsePurchaseOrderWorkOrderReturnSchema }).parse(await first.json()).data.po).toEqual({ slug: draft.slug, version: null, deleted: true });
        const rows = await prisma.loggingActivity.findMany({ where: { email: RETURN_ACTOR } });
        expect(rows.map((row) => row.activity)).toEqual(["DELETE"]);
        expect(await prisma.purchaseOrder.count({ where: { id: draft.poId } })).toBe(0);

        const replay = await post(returnPath(draft.slug), fullToken, body);
        expect(replay.status).toBe(200);
        expect(z.object({ data: ResponsePurchaseOrderWorkOrderReturnSchema }).parse(await replay.json()).data).toMatchObject({ replayed: true, po: { deleted: true } });
        expect(await prisma.loggingActivity.count({ where: { email: RETURN_ACTOR } })).toBe(1);
    });

    test("another body with the same key answers 409 and writes no row", async () => {
        const draft = await seedReturnDraft([{ qty: 100 }, { qty: 50 }]);
        const body = writeBody([draft.lines[0]!.workOrderId]);
        expect((await post(returnPath(draft.slug), fullToken, body)).status).toBe(200);
        const logs = await prisma.loggingActivity.count({ where: { email: RETURN_ACTOR } });
        expect((await post(returnPath(draft.slug), fullToken, { ...body, reason: "Lain" })).status).toBe(409);
        expect(await prisma.loggingActivity.count({ where: { email: RETURN_ACTOR } })).toBe(logs);
    });

    test("a refused write (409 status) writes no log row", async () => {
        const draft = await seedReturnDraft([{ qty: 10 }, { qty: 5 }]);
        await prisma.purchaseOrder.update({ where: { id: draft.poId }, data: { status: "PENDING_APPROVAL" } });
        expect((await post(returnPath(draft.slug), fullToken, writeBody([draft.lines[0]!.workOrderId]))).status).toBe(409);
        expect(await prisma.loggingActivity.count({ where: { email: RETURN_ACTOR } })).toBe(0);
    });
});

describe("the detail read: allocations[] of a DRAFT (AC13 read, BR10, D09)", () => {
    const detailOf = async (slug: string) => {
        const response = await get(`${BASE}/${slug}`, readOnlyToken);
        expect(response.status).toBe(200);
        return (await response.json() as { data: { recommendation_lines?: Record<string, { source_units: Array<{ work_order_ids: number[]; allocations?: Array<{ work_order_id: number; allocated_qty: string }> }> }> } }).data;
    };

    test("a DRAFT returns { work_order_id, allocated_qty } per source unit, in the line unit", async () => {
        const draft = await seedReturnDraft([{ qty: 100 }, { qty: 50, ratio: [1, 2], ordered: 100 }]);
        const [l1, l2] = draft.lines as [typeof draft.lines[number], typeof draft.lines[number]];
        const lines = (await detailOf(draft.slug)).recommendation_lines!;
        expect(lines[l1.slug]!.source_units).toHaveLength(1);
        expect(lines[l1.slug]!.source_units[0]!.allocations).toEqual([{ work_order_id: l1.workOrderId, allocated_qty: "100.00" }]);
        // The frozen ratio 1:2 moves 50 item units into the line unit: 50 × 2 ÷ 1 = 100.
        expect(lines[l2.slug]!.source_units[0]!.allocations).toEqual([{ work_order_id: l2.workOrderId, allocated_qty: "100.00" }]);
    });

    test("no allocations key outside DRAFT", async () => {
        const draft = await seedReturnDraft([{ qty: 100 }]);
        await prisma.purchaseOrder.update({ where: { id: draft.poId }, data: { status: "PENDING_APPROVAL" } });
        const lines = (await detailOf(draft.slug)).recommendation_lines!;
        const unit = lines[draft.lines[0]!.slug]!.source_units[0]!;
        expect(unit.work_order_ids).toEqual([draft.lines[0]!.workOrderId]);
        expect("allocations" in unit).toBe(false);
    });
});

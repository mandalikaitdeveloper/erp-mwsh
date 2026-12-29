import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { randomUUID } from "node:crypto";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../setup.js";

// po-number-format T8 (BR17, S11): the change action replays by idempotency key. AC44 (same key, same
// body), AC45 (same key, another body), AC64 (parallel sends of one key), AC67 (the key is per actor).
// The activity log is written once, in the amend transaction (flow.md → Change action step 9).

const RUN = Date.now().toString(36).slice(-6);
const PREFIX = `arr-${RUN}-`;
const CODE = `ARR${RUN}`.slice(0, 12);
const ACTOR = "amend-replay@test.local";
const USER_A = "amend-replay-a@test.local";
const USER_B = "amend-replay-b@test.local";
const FIXED_NOW = new Date("2026-12-10T03:00:00Z");

let supplierId = 0;
let tokenA = "";
let tokenB = "";

async function cleanup(): Promise<void> {
    const poIds = (await prisma.purchaseOrder.findMany({ where: { supplier: { code: CODE } }, select: { id: true } })).map((po) => po.id);
    await prisma.purchaseOrderDecisionRequest.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseTrackingPoEta.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderRevision.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await prisma.supplier.deleteMany({ where: { code: CODE } });
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [USER_A, USER_B] } } });
    await prisma.purchaseOrderNumberSequence.deleteMany({ where: { prefix: "POL", period_key: "20261201" } });
}

beforeEach(async () => {
    setSystemTime(FIXED_NOW);
    await cleanup();
    supplierId = (await prisma.supplier.create({ data: { code: CODE, slug: `${PREFIX}sup`, name: `ARR ${RUN}`, source: "LOCAL", currency: "IDR" } })).id;
    // Two accounts: the scope of a key is the PO, the action, and the actor id (T08).
    tokenA = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:amend", "purchase:po:local:read"], is_system: false, email: USER_A });
    tokenB = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "staff", perms: ["purchase:po:local:amend", "purchase:po:local:read"], is_system: false, email: USER_B });
});
afterEach(async () => {
    await cleanup();
    setSystemTime();
});
afterAll(() => { setSystemTime(); });

/** AC17: a local PO without WO lines, number POL20261203001, PO date 2026-12-03, no POL number on 2026-12-01. */
const ac17Po = () => prisma.purchaseOrder.create({
    data: {
        slug: `${PREFIX}po-${randomUUID().slice(0, 8)}`, po_number: "POL20261203001", supplier_id: supplierId, source: "MANUAL",
        status: "ORDERED", currency: "IDR", exchange_rate: 1, po_date: new Date("2026-12-03T00:00:00.000Z"),
        total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
        created_by: ACTOR, updated_by: ACTOR,
    },
    select: { id: true, slug: true, version: true },
});
const amendRequest = (token: string, slug: string, body: Record<string, unknown>) => app.request(`/api/app/purchase/po/${slug}/amend`, {
    method: "PATCH",
    headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
});
const effects = async (po: { id: string }) => ({
    version: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { version: true } })).version,
    poNumber: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { po_number: true } })).po_number,
    amended: await prisma.purchaseOrderChange.count({ where: { po_id: po.id, type: "AMENDED" } }),
    logs: await prisma.loggingActivity.count({ where: { email: { in: [USER_A, USER_B] } } }),
    registry: await prisma.purchaseOrderNumber.count({ where: { po_number: "POL20261201001" } }),
    replays: await prisma.purchaseOrderDecisionRequest.count({ where: { po_id: po.id } }),
});

describe("PATCH /:slug/amend — replay by idempotency key (BR17)", () => {
    // PU3 T31 (N10): a change of the PO date waits for approval and leaves the version, so these tests use a change that applies at
    // once (the ETA) to keep the version, the stale check, and the one-effect meaning. The waiting request has its replay test in
    // `revision/revision.request.test.ts`.
    test("AC44: the same body with key K again returns the first response and changes nothing", async () => {
        const po = await ac17Po();
        const body = { expected_version: po.version, reason: "Salah tanggal", expected_delivery_date: "2027-01-10", idempotency_key: randomUUID() };

        const first = await amendRequest(tokenA, po.slug, body);
        const firstBody: unknown = await first.json();
        const replay = await amendRequest(tokenA, po.slug, body);

        expect(first.status).toBe(200);
        expect(replay.status).toBe(200);
        expect(await replay.json()).toEqual(firstBody);
        expect((firstBody as { data: { revision_outcome: { status: string; revision_no: number } } }).data.revision_outcome).toMatchObject({ status: "APPLIED", revision_no: 1 });
        expect(await effects(po)).toEqual({ version: po.version + 1, poNumber: "POL20261203001", amended: 1, logs: 1, registry: 0, replays: 1 });
        const scope = (await prisma.purchaseOrderDecisionRequest.findFirstOrThrow({ where: { po_id: po.id }, select: { idempotency_scope: true } })).idempotency_scope;
        expect(scope).toBe(`po:${po.id}:amend:${TEST_STAFF_ID}`);
    });

    test("AC45: key K with another reason is 409 IDEMPOTENCY_CONFLICT and changes nothing", async () => {
        const po = await ac17Po();
        const key = randomUUID();
        expect((await amendRequest(tokenA, po.slug, { expected_version: po.version, reason: "Salah tanggal", po_date: "2026-12-01", idempotency_key: key })).status).toBe(200);
        const before = await effects(po);

        const conflict = await amendRequest(tokenA, po.slug, { expected_version: po.version, reason: "Alasan lain", po_date: "2026-12-01", idempotency_key: key });

        expect(conflict.status).toBe(409);
        expect(await conflict.json()).toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
        expect(await effects(po)).toEqual(before);
    });

    test("AC64: two parallel sends of key K change the PO once and return the same response", async () => {
        const po = await ac17Po();
        const body = { expected_version: po.version, reason: "Salah tanggal", expected_delivery_date: "2027-01-10", idempotency_key: randomUUID() };

        const responses = await Promise.all([amendRequest(tokenA, po.slug, body), amendRequest(tokenA, po.slug, body)]);

        expect(responses.map((res) => res.status)).toEqual([200, 200]);
        const [left, right] = await Promise.all(responses.map((res) => res.json()));
        expect(left).toEqual(right);
        expect(await effects(po)).toEqual({ version: po.version + 1, poNumber: "POL20261203001", amended: 1, logs: 1, registry: 0, replays: 1 });
    });

    test("AC67: the same body and key from user B is a new command and gets 409 STALE_PURCHASE_ORDER_VERSION", async () => {
        const po = await ac17Po();
        const body = { expected_version: po.version, reason: "Salah tanggal", expected_delivery_date: "2027-01-10", idempotency_key: randomUUID() };
        expect((await amendRequest(tokenA, po.slug, body)).status).toBe(200);
        const before = await effects(po);

        const fromB = await amendRequest(tokenB, po.slug, body);

        expect(fromB.status).toBe(409);
        expect(await fromB.json()).toMatchObject({ code: "STALE_PURCHASE_ORDER_VERSION" });
        expect(await effects(po)).toEqual(before);
    });
});

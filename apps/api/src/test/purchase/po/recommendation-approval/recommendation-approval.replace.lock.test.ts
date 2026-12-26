import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { SUPPLIER_CATEGORY } from "../../../../lib/locks.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { discontinueUnit } from "../../../forecast/sign-off/recommendation-flow.fixtures.js";
import { codeOf, tokenFor } from "../../../forecast/sign-off/sign-off.route-helpers.js";
import { createSigner, type SignerFixture } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { cleanupDeleteFlow, makeRecommendationDraft } from "./recommendation-approval.delete.fixtures.js";
import { addItem, holdUnit, sleep } from "./recommendation-approval.fixtures.js";

// T40 (be-approve): the lock order of the Draft PO replace (flow.md → Lock order, the Draft PO replace row; PD2, S2-F16, P3-R3-F10).
// The replace takes SUPPLIER_CATEGORY shared first, reads the WO ids of the stored allocations without a lock, takes the unit locks of the
// old and the new WOs (SHARED), then the supplier and PO locks, and reads the stored allocations again. Each test holds one lock on a
// second connection and watches the replace through `pg_locks` (L153). Units are Discontinue units of 2090, far from the other files.
const YEAR = 2090;

let manager: SignerFixture;
let purchaser: SignerFixture;
let approveToken: string;
let writeToken: string;

beforeEach(async () => {
    await cleanupDeleteFlow();
    manager = await createSigner("rp-manager");
    purchaser = await createSigner("rp-purchaser");
    approveToken = await tokenFor(manager, ["forecast:rm:approve"]);
    writeToken = await tokenFor(purchaser, ["purchase:po:local:write"]);
});
afterAll(cleanupDeleteFlow);

type LockRow = { pid: number; mode: string; granted: boolean; classid: number; objid: number; objsubid: number };

/** The advisory locks of this database that another backend holds or waits for. */
const advisoryLocks = () => prisma.$queryRaw<LockRow[]>`
    SELECT l.pid, l.mode, l.granted, l.classid::int AS classid, l.objid::int AS objid, l.objsubid::int AS objsubid
    FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid
    WHERE a.datname = current_database() AND l.locktype = 'advisory' AND l.pid <> pg_backend_pid()
    ORDER BY l.pid, l.granted DESC, l.objid`;

/** Waits until the replace waits for a lock. When the replace ends first, the assertion fails: it took no lock that the held connection owns. */
async function waitsFor(pending: Promise<Response>): Promise<{ waiting: LockRow; held: LockRow[] }> {
    let finished = false;
    void pending.then(() => { finished = true; }, () => { finished = true; });
    for (let attempt = 0; attempt < 100; attempt += 1) {
        const rows = await advisoryLocks();
        const waiting = rows.find((row) => !row.granted);
        if (waiting) return { waiting, held: rows.filter((row) => row.pid === waiting.pid && row.granted) };
        expect(finished, "the replace ended without a lock wait").toBe(false);
        await sleep(50);
    }
    throw new Error("The replace never waited for a lock");
}

/** Releases the held connection also when an assertion failed, so the next test never waits for it (the hold times out after 30 s). */
async function releaseHeld(holder: { release: () => void; done: Promise<unknown> }, replacing: Promise<Response>): Promise<void> {
    holder.release();
    await holder.done.catch(() => undefined);
    await replacing.catch(() => undefined);
}

/** True when the PO row and the supplier row of the draft are free: the replace holds neither yet. */
async function rowLocksAreFree(poId: string, supplierId: number): Promise<boolean> {
    try {
        await prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM "purchase_orders" WHERE id = ${poId} FOR UPDATE NOWAIT`;
            await tx.$queryRaw`SELECT id FROM "suppliers" WHERE id = ${supplierId} FOR UPDATE NOWAIT`;
        });
        return true;
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError || (error instanceof Error && error.message.includes("55P03"))) return false;
        throw error;
    }
}

/** The stored draft as a replace request that changes nothing: the allocation is kept as it is. */
async function keepRequest(poId: string): Promise<Request> {
    const po = await prisma.purchaseOrder.findUniqueOrThrow({
        where: { id: poId },
        include: { supplier: { select: { slug: true } }, items: { include: { allocations: true }, orderBy: { created_at: "asc" } } },
    });
    const body = {
        supplier_slug: po.supplier.slug, po_date: po.po_date.toISOString().slice(0, 10), expected_version: po.version,
        items: po.items.map((line) => ({
            item_id: line.item_id, unit_id: line.unit_id, ordered_qty: line.ordered_qty.toNumber(), manual_qty: line.manual_qty.toNumber(), unit_price: line.unit_price.toNumber(),
            allocations: line.allocations.map((allocation) => ({ work_order_id: allocation.work_order_id, allocated_qty: allocation.allocated_qty.toNumber() })),
        })),
    };
    return new Request(`http://localhost/api/app/purchase/po/${po.slug}`, {
        method: "PUT", headers: { "content-type": "application/json", Authorization: `Bearer ${writeToken}` }, body: JSON.stringify(body),
    });
}

const replacing = (request: Request): Promise<Response> => Promise.resolve(app.request(request));

describe("the lock order of the Draft PO replace (PD2, S2-F16)", () => {
    useApprovalRelease();

    test("PD2: Given an exclusive unit lock that another connection holds, then the replace holds SUPPLIER_CATEGORY shared, waits for the unit lock before the supplier and PO locks, and then replaces the draft", async () => {
        const { po, supplier } = await makeRecommendationDraft({ year: YEAR, months: [1], approveToken });
        const request = await keepRequest(po.id);
        const holder = await holdUnit(discontinueUnit(1, YEAR), async () => undefined);

        const pending = replacing(request);
        try {
            const { waiting, held } = await waitsFor(pending);

            expect(waiting.objid).not.toBe(SUPPLIER_CATEGORY);
            expect(held).toMatchObject([{ classid: 0, objid: SUPPLIER_CATEGORY, mode: "ShareLock", granted: true }]);
            expect(await rowLocksAreFree(po.id, supplier.id)).toBe(true);
        } finally {
            await releaseHeld(holder, pending);
        }

        expect((await pending).status).toBe(200);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { version: true } })).version).toBe(po.version + 1);
    });

    test("S2-F16, P3-R3-F10: Given an allocation of a WO outside the locked units that is added between the first read and the locks, then the replace answers 409 STALE_PURCHASE_ORDER_VERSION and every write rolls back", async () => {
        const { po } = await makeRecommendationDraft({ year: YEAR, months: [1], approveToken });
        const line = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po_id: po.id } });
        const { workOrder } = await addItem(discontinueUnit(2, YEAR), { suffix: "RP-RACE", quantity: 3 });
        const request = await keepRequest(po.id);
        const before = {
            lines: await prisma.purchaseOrderItem.findMany({ where: { po_id: po.id }, select: { id: true, slug: true, ordered_qty: true } }),
            allocations: await prisma.pOWorkOrderAllocation.findMany({ where: { po_item_id: line.id }, select: { id: true, recommendation_sign_off_id: true } }),
        };
        const holder = await holdUnit(discontinueUnit(1, YEAR), async () => undefined);

        const pending = replacing(request);
        try {
            await waitsFor(pending);
            // The first read of the replace saw one WO. This allocation joins the draft before the replace has its locks.
            await prisma.pOWorkOrderAllocation.create({ data: { work_order_id: workOrder.id, po_item_id: line.id, allocated_qty: 1, created_by: "race@wosg.test" } });
        } finally {
            await releaseHeld(holder, pending);
        }

        const res = await pending;
        expect(res.status).toBe(409);
        expect(await codeOf(res)).toBe("STALE_PURCHASE_ORDER_VERSION");
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { version: true } })).version).toBe(po.version);
        expect(await prisma.purchaseOrderItem.findMany({ where: { po_id: po.id }, select: { id: true, slug: true, ordered_qty: true } })).toEqual(before.lines);
        const after = await prisma.pOWorkOrderAllocation.findMany({ where: { po_item_id: line.id }, select: { id: true, recommendation_sign_off_id: true, work_order_id: true } });
        expect(after).toHaveLength(2);
        expect(after.filter((row) => row.work_order_id !== workOrder.id)).toEqual(before.allocations.map((row) => ({ ...row, work_order_id: expect.any(Number) })));
    });
});

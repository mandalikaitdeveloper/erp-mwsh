import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { SUPPLIER_CATEGORY, takeDomainLock } from "../../../../lib/locks.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { discontinueUnit } from "../../../forecast/sign-off/recommendation-flow.fixtures.js";
import { codeOf, tokenFor } from "../../../forecast/sign-off/sign-off.route-helpers.js";
import { createSigner, type SignerFixture } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { cleanupDeleteFlow, deleteDraftRequest, makeRecommendationDraft } from "./recommendation-approval.delete.fixtures.js";
import { addItem, holdRows, holdUnit, sleep } from "./recommendation-approval.fixtures.js";

// T38 (be-approve): the lock order of the draft delete (flow.md → Lock order, the Draft PO delete row; PV4, PD2, S2-F16). The
// delete takes SUPPLIER_CATEGORY shared first, reads the WO ids of its allocations without a lock, takes the unit locks, then
// the supplier and PO locks, and reads the allocations again. Each test holds one lock on a second connection and watches the
// delete through `pg_locks` (L153). Units are Discontinue units of 2086, far from the periods of the other files.
const YEAR = 2086;

let manager: SignerFixture;
let purchaser: SignerFixture;
let approveToken: string;
let deleteToken: string;

beforeEach(async () => {
    await cleanupDeleteFlow();
    manager = await createSigner("rl-manager");
    purchaser = await createSigner("rl-purchaser");
    approveToken = await tokenFor(manager, ["forecast:rm:approve"]);
    deleteToken = await tokenFor(purchaser, ["purchase:po:local:delete"]);
});
afterAll(cleanupDeleteFlow);

type LockRow = { pid: number; mode: string; granted: boolean; classid: number; objid: number; objsubid: number };

/** The advisory locks of this database that another backend holds or waits for. */
const advisoryLocks = () => prisma.$queryRaw<LockRow[]>`
    SELECT l.pid, l.mode, l.granted, l.classid::int AS classid, l.objid::int AS objid, l.objsubid::int AS objsubid
    FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid
    WHERE a.datname = current_database() AND l.locktype = 'advisory' AND l.pid <> pg_backend_pid()
    ORDER BY l.pid, l.granted DESC, l.objid`;

/**
 * Waits until the delete waits for a lock. When the delete ends first, the assertion fails: it took no lock that the held
 * connection owns. Returns the lock rows of the waiting backend.
 */
async function waitsFor(pending: Promise<Response>): Promise<{ waiting: LockRow; held: LockRow[] }> {
    let finished = false;
    void pending.then(() => { finished = true; }, () => { finished = true; });
    for (let attempt = 0; attempt < 100; attempt += 1) {
        const rows = await advisoryLocks();
        const waiting = rows.find((row) => !row.granted);
        if (waiting) return { waiting, held: rows.filter((row) => row.pid === waiting.pid && row.granted) };
        expect(finished, "the delete ended without a lock wait").toBe(false);
        await sleep(50);
    }
    throw new Error("The delete never waited for a lock");
}

/** Releases the held connection also when an assertion failed, so the next test never waits for it (the hold times out after 30 s). */
async function releaseHeld(holder: { release: () => void; done: Promise<unknown> }, deleting: Promise<Response>): Promise<void> {
    holder.release();
    await holder.done.catch(() => undefined);
    await deleting.catch(() => undefined);
}

/** True when the PO row and the supplier row of the draft are free: the delete holds neither yet. */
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

describe("the lock order of the draft delete (PV4, PD2, S2-F16)", () => {
    useApprovalRelease();

    test("PV4: Given an exclusive SUPPLIER_CATEGORY lock that another connection holds, then the delete waits for it before it reads the allocations, and it holds no unit lock, PO lock, or supplier lock while it waits", async () => {
        const { po, supplier } = await makeRecommendationDraft({ year: YEAR, months: [1], approveToken });
        const line = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po_id: po.id } });
        const { workOrder } = await addItem(discontinueUnit(2, YEAR), { suffix: "WAIT", quantity: 3 });
        let holderPid = 0;
        const holder = await holdRows(async (tx) => {
            [{ pid: holderPid }] = await tx.$queryRaw<[{ pid: number }]>`SELECT pg_backend_pid() AS pid`;
            await takeDomainLock(tx, SUPPLIER_CATEGORY);
        }, async () => undefined);

        const deleting = deleteDraftRequest(po.slug, { expected_version: po.version, reason: "Salah supplier" }, deleteToken);
        try {
            const { waiting, held } = await waitsFor(deleting);

            expect(holderPid).not.toBe(0);
            expect(waiting).toMatchObject({ classid: 0, objid: SUPPLIER_CATEGORY, mode: "ShareLock" });
            expect(held).toEqual([]);
            expect(await rowLocksAreFree(po.id, supplier.id)).toBe(true);
            // The delete has read nothing yet: an allocation that joins the draft now is part of its first read, not a stale one.
            await prisma.pOWorkOrderAllocation.create({ data: { work_order_id: workOrder.id, po_item_id: line.id, allocated_qty: 1, created_by: "wait@wosg.test" } });
        } finally {
            await releaseHeld(holder, deleting);
        }
        expect((await deleting).status).toBe(200);
        expect(await prisma.purchaseOrder.count({ where: { id: po.id } })).toBe(0);
    });

    test("PD2: Given an exclusive unit lock that another connection holds, then the delete holds SUPPLIER_CATEGORY shared, waits for the unit lock before the supplier and PO locks, and then deletes", async () => {
        const { po, supplier } = await makeRecommendationDraft({ year: YEAR, months: [1], approveToken });
        const holder = await holdUnit(discontinueUnit(1, YEAR), async () => undefined);

        const deleting = deleteDraftRequest(po.slug, { expected_version: po.version, reason: "Salah supplier" }, deleteToken);
        try {
            const { waiting, held } = await waitsFor(deleting);

            expect(waiting.objid).not.toBe(SUPPLIER_CATEGORY);
            expect(held).toMatchObject([{ classid: 0, objid: SUPPLIER_CATEGORY, mode: "ShareLock", granted: true }]);
            expect(await rowLocksAreFree(po.id, supplier.id)).toBe(true);
        } finally {
            await releaseHeld(holder, deleting);
        }
        expect((await deleting).status).toBe(200);
        expect(await prisma.purchaseOrder.count({ where: { id: po.id } })).toBe(0);
    });

    test("S2-F16, PD2: Given an allocation of a WO outside the locked units that is added between the first read and the locks, then the delete answers 409 STALE_PURCHASE_ORDER_VERSION and nothing is deleted or written", async () => {
        const { po } = await makeRecommendationDraft({ year: YEAR, months: [1], approveToken });
        const line = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po_id: po.id } });
        const { workOrder } = await addItem(discontinueUnit(2, YEAR), { suffix: "RACE", quantity: 3 });
        const holder = await holdUnit(discontinueUnit(1, YEAR), async () => undefined);

        const deleting = deleteDraftRequest(po.slug, { expected_version: po.version, reason: "Salah supplier" }, deleteToken);
        try {
            await waitsFor(deleting);
            // The first read of the delete saw one WO. This allocation joins the draft before the delete has its locks.
            await prisma.pOWorkOrderAllocation.create({ data: { work_order_id: workOrder.id, po_item_id: line.id, allocated_qty: 1, created_by: "race@wosg.test" } });
        } finally {
            await releaseHeld(holder, deleting);
        }

        const res = await deleting;
        expect(res.status).toBe(409);
        expect(await codeOf(res)).toBe("STALE_PURCHASE_ORDER_VERSION");
        expect(await prisma.purchaseOrder.count({ where: { id: po.id } })).toBe(1);
        expect(await prisma.pOWorkOrderAllocation.count({ where: { po_item_id: line.id } })).toBe(2);
        expect(await prisma.purchaseOrderDeletionAudit.count({ where: { purchase_order_id: po.id } })).toBe(0);
        expect(await prisma.recommendationUnitEvent.count({ where: { event_type: "DRAFT_PO_DELETED", actor_email: { endsWith: "@wosg.test" } } })).toBe(0);
    });
});

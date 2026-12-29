import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { PURCHASE_ORDER_PERMISSIONS } from "../../../../modules/application/purchase/internal/purchase-order.shared.js";
import {
    lockOrderedPurchaseOrders,
    readPendingRevisions,
    readSplitFamily,
    revisionViewerFlags,
    writePendingRevision,
    type PendingRevisionInput,
    type RevisionLockStep,
} from "../../../../modules/application/purchase/internal/purchase-order-revision.shared.js";
import type { RequestUser } from "../../../../types/index.js";
import { holdLock, waitForLockWaiters } from "../../../fixtures/race.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { poItemFixture } from "../po-item.fixture.js";

// T11 (be-approval-doc, N6, BR19, BR21, BR29): the shared core of the PO Revision writers: the lock helper for Ordered POs,
// the pending row reader with the viewer flags, the split family reader, and the pending row writer.

const PREFIX = "RVC-";
const REQUESTER = "revision-requester@test.local";
const CREATOR = "revision-creator@test.local";
const OTHER = "revision-other@test.local";
const SYSTEM_ACTOR: RequestUser = { id: "system", role: "staff", perms: [], email: REQUESTER, is_system: true };
const fixture = poItemFixture(PREFIX);
const WO_YEAR = 2073;
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

const userWith = (email: string, perms: readonly string[], extra: Partial<RequestUser> = {}): RequestUser =>
    ({ id: email, role: "staff", perms: [...perms], email, is_system: false, ...extra });
const LOCAL = PURCHASE_ORDER_PERMISSIONS.LOCAL;
const FRAGRANCE = PURCHASE_ORDER_PERMISSIONS.FRAGRANCE;

async function cleanup(): Promise<void> {
    const mine = { po: { supplier: { code: { startsWith: `${PREFIX.toUpperCase()}S-` } } } };
    await prisma.purchaseOrderChange.deleteMany({ where: mine });
    await prisma.purchaseOrderRevision.deleteMany({ where: mine });
    await fixture.cleanup();
    await prisma.supplier.deleteMany({ where: { code: { startsWith: `${PREFIX.toUpperCase()}S-` } } });
    await cleanupUnitFixtures();
}
beforeAll(cleanup);
afterEach(cleanup);
afterAll(cleanup);

type Seeded = { poId: string; slug: string; supplierId: number; itemId: string; woId: number };

/** An Ordered PO of one line with one allocation of 10 on a new Work Order of 100. */
async function seedOrdered(options: { supplierId?: number; version?: number; split?: { base: string; suffix: string } } = {}): Promise<Seeded> {
    const tag = crypto.randomUUID().slice(0, 8);
    const supplierId = options.supplierId ?? (await fixture.createSupplier(tag)).id;
    const item = await fixture.createItem(`${PREFIX}${tag}`);
    await fixture.linkSupplier(item.id, supplierId, 1000);
    const unit = await prisma.unit.findUniqueOrThrow({ where: { id: item.unitId } });
    const wo = await prisma.rMWorkOrder.create({
        data: { item_id: item.id, item_type: "RM", month: 1, year: WO_YEAR, quantity: 100, status: "APPROVED", approved_by: REQUESTER, approved_at: new Date(), created_by: REQUESTER },
    });
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}po-${tag}`.toLowerCase(), supplier_id: supplierId, source: "MANUAL", status: "ORDERED", currency: "IDR", exchange_rate: 1,
            version: options.version ?? 1, po_date: new Date(), total_amount: 10_000, total_amount_idr: 10_000, supplier_payable_amount: 10_000, supplier_payable_amount_idr: 10_000,
            created_by: CREATOR, updated_by: CREATOR,
            ...(options.split ? { split_base_number: options.split.base, split_suffix: options.split.suffix } : {}),
            items: { create: [{
                slug: `${PREFIX}line-${tag}`.toLowerCase(), item_id: item.id, item_type: "RM", unit_id: item.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
                rm_code_snapshot: item.sku, rm_name_snapshot: `${PREFIX}${tag}`, rm_uom_snapshot: unit.name, ordered_qty: 10, cancelled_qty: 0, manual_qty: 0, unit_price: 1000,
            }] },
        },
        include: { items: { select: { id: true } } },
    });
    await prisma.pOWorkOrderAllocation.create({
        data: { work_order_id: wo.id, po_item_id: po.items[0]!.id, allocated_qty: 10, cancelled_qty: 0, cancelled_line_qty: 0, created_by: REQUESTER },
    });
    return { poId: po.id, slug: po.slug, supplierId, itemId: item.id, woId: wo.id };
}

const inTransaction = <T>(work: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<T>) =>
    prisma.$transaction(work, { timeout: 30_000, maxWait: 10_000 });

const pendingData = (poId: string, overrides: Record<string, unknown> = {}) => ({
    slug: `${PREFIX}rev-${crypto.randomUUID().slice(0, 12)}`.toLowerCase(), po_id: poId, type: "AMEND" as const, status: "PENDING" as const,
    needs_approval: true, reason: "test", request: {}, po_version_at_request: 1, requested_by: REQUESTER, ...overrides,
});

const amendInput = (reason = "Harga naik") => ({
    type: "AMEND" as const, reason, after: { exchange_rate: "16500", notes: "baru" }, before: { exchange_rate: "1", notes: null },
});

describe("the pending reader (D09)", () => {
    test("returns one PENDING row per PO with one query for a set of 25 POs", async () => {
        const first = await seedOrdered();
        const poIds = [first.poId];
        for (let index = 1; index < 25; index += 1) {
            const po = await prisma.purchaseOrder.create({
                data: {
                    slug: `${PREFIX}bulk-${index}-${crypto.randomUUID().slice(0, 6)}`.toLowerCase(), supplier_id: first.supplierId, source: "MANUAL", status: "ORDERED", currency: "IDR",
                    exchange_rate: 1, version: 1, po_date: new Date(), total_amount: 1, total_amount_idr: 1, supplier_payable_amount: 1, supplier_payable_amount_idr: 1,
                    created_by: CREATOR, updated_by: CREATOR,
                },
            });
            poIds.push(po.id);
        }
        await prisma.purchaseOrderRevision.createMany({ data: poIds.map((id) => pendingData(id)) });
        // A closed row of the first PO never shows.
        await prisma.purchaseOrderRevision.create({ data: pendingData(first.poId, { status: "WITHDRAWN", decided_by: OTHER, decided_at: new Date(), close_reason: "x" }) });

        let queries = 0;
        const counted = new Proxy(prisma, {
            get(target, property, receiver) {
                const value = Reflect.get(target, property, receiver) as unknown;
                if (property === "$queryRaw" && typeof value === "function") {
                    return (...args: unknown[]) => { queries += 1; return (value as (...rest: unknown[]) => unknown).apply(target, args); };
                }
                if (typeof property === "string" && !property.startsWith("$") && typeof value === "object") queries += 1;
                return value;
            },
        });
        const rows = await readPendingRevisions(counted, poIds, userWith(OTHER, [LOCAL.approve]));

        expect(queries).toBe(1);
        expect(rows.size).toBe(25);
        const row = rows.get(first.poId)!;
        expect(row.type).toBe("AMEND");
        expect(row.requested_by).toBe(REQUESTER);
        expect(row.viewer_can_decide).toBe(true);
    });

    test("an empty set reads nothing", async () => {
        expect((await readPendingRevisions(prisma, [], SYSTEM_ACTOR)).size).toBe(0);
    });
});

describe("viewer_can_decide (BR21, SoD)", () => {
    const row = { type: "AMEND" as const, requested_by: REQUESTER, po_created_by: CREATOR, supplier_source: "LOCAL" as const, supplier_is_fragrance: false };

    test("true for a holder of :approve of the category who is not the requester or the creator", () => {
        expect(revisionViewerFlags(userWith(OTHER, [LOCAL.approve]), row).viewer_can_decide).toBe(true);
    });
    test("false for the requester, also in another letter case", () => {
        expect(revisionViewerFlags(userWith(REQUESTER, [LOCAL.approve]), row).viewer_can_decide).toBe(false);
        expect(revisionViewerFlags(userWith(REQUESTER.toUpperCase(), [LOCAL.approve]), row).viewer_can_decide).toBe(false);
    });
    test("false for the PO creator", () => {
        expect(revisionViewerFlags(userWith(CREATOR, [LOCAL.approve]), row).viewer_can_decide).toBe(false);
    });
    test("false for an act-as session", () => {
        expect(revisionViewerFlags(userWith(OTHER, [LOCAL.approve], { act: { id: "a", email: "real@test.local", sid: "s" } }), row).viewer_can_decide).toBe(false);
    });
    test("false without :approve of the category of the PO", () => {
        expect(revisionViewerFlags(userWith(OTHER, [FRAGRANCE.approve, LOCAL.amend]), row).viewer_can_decide).toBe(false);
    });
});

describe("viewer_can_withdraw (BR29)", () => {
    const amend = { type: "AMEND" as const, requested_by: REQUESTER, po_created_by: CREATOR, supplier_source: "LOCAL" as const, supplier_is_fragrance: false };

    test("AMEND and SPLIT: true for the requester and for another holder of :amend of the category", () => {
        for (const type of ["AMEND", "SPLIT"] as const) {
            const row = { ...amend, type };
            expect(revisionViewerFlags(userWith(REQUESTER, [LOCAL.amend]), row).viewer_can_withdraw).toBe(true);
            expect(revisionViewerFlags(userWith(OTHER, [LOCAL.amend]), row).viewer_can_withdraw).toBe(true);
        }
    });
    test("CANCEL_REMAINDER: needs :order, and :amend does not help", () => {
        const row = { ...amend, type: "CANCEL_REMAINDER" as const };
        expect(revisionViewerFlags(userWith(OTHER, [LOCAL.order]), row).viewer_can_withdraw).toBe(true);
        expect(revisionViewerFlags(userWith(OTHER, [LOCAL.amend]), row).viewer_can_withdraw).toBe(false);
    });
    test("false without the key, or with the key of another category", () => {
        expect(revisionViewerFlags(userWith(OTHER, [LOCAL.approve, LOCAL.read]), amend).viewer_can_withdraw).toBe(false);
        expect(revisionViewerFlags(userWith(OTHER, [FRAGRANCE.amend]), amend).viewer_can_withdraw).toBe(false);
    });
    test("an act-as session may withdraw (api.md → Revision withdraw)", () => {
        expect(revisionViewerFlags(userWith(OTHER, [LOCAL.amend], { act: { id: "a", email: "real@test.local", sid: "s" } }), amend).viewer_can_withdraw).toBe(true);
    });
});

describe("the split family reader", () => {
    test("reads every PO of the family ordered by suffix, and null for a PO outside a split", async () => {
        const a = await seedOrdered({ split: { base: "RVCPOL1", suffix: "A" } });
        const c = await seedOrdered({ supplierId: a.supplierId, split: { base: "RVCPOL1", suffix: "C" } });
        const b = await seedOrdered({ supplierId: a.supplierId, split: { base: "RVCPOL1", suffix: "B" } });
        const plain = await seedOrdered({ supplierId: a.supplierId });

        const family = await readSplitFamily(prisma, c.poId);
        expect(family?.base_number).toBe("RVCPOL1");
        expect(family?.suffix).toBe("C");
        expect(family?.family.map((member) => member.slug)).toEqual([a.slug, b.slug, c.slug]);
        expect(await readSplitFamily(prisma, plain.poId)).toBeNull();
    });
});

describe("the lock helper for Ordered POs (N6)", () => {
    test("takes the seven steps in order and returns the locked rows with the WO sums", async () => {
        const seeded = await seedOrdered();
        const steps: RevisionLockStep[] = [];
        const locked = await inTransaction((tx) => lockOrderedPurchaseOrders(tx, {
            actor: SYSTEM_ACTOR, action: "amend", purchaseOrders: [{ slug: seeded.slug, expectedVersion: 1 }],
            onStep: (step) => { steps.push(step); },
        }));
        expect(steps).toEqual([1, 2, 3, 4, 5, 6, 7]);
        expect(locked.purchaseOrders.map((po) => po.slug)).toEqual([seeded.slug]);
        expect(locked.workOrderSums.get(seeded.woId)?.toString()).toBe("10");
    });

    test("a stale expected version gives 409 STALE_PURCHASE_ORDER_VERSION", async () => {
        const seeded = await seedOrdered({ version: 3 });
        await expect(inTransaction((tx) => lockOrderedPurchaseOrders(tx, {
            actor: SYSTEM_ACTOR, action: "amend", purchaseOrders: [{ slug: seeded.slug, expectedVersion: 2 }],
        }))).rejects.toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" });
    });

    test("the revision approve passes no version: the PO runs on during the wait (BR21)", async () => {
        const seeded = await seedOrdered({ version: 5 });
        const locked = await inTransaction((tx) => lockOrderedPurchaseOrders(tx, { actor: SYSTEM_ACTOR, action: "approve", purchaseOrders: [{ slug: seeded.slug }] }));
        expect(locked.purchaseOrders[0]?.version).toBe(5);
    });

    test("a Draft PO gives 422, an unknown slug gives 404, and a missing category key gives 403 before any lock", async () => {
        const seeded = await seedOrdered();
        await prisma.purchaseOrder.update({ where: { id: seeded.poId }, data: { status: "DRAFT" } });
        await expect(inTransaction((tx) => lockOrderedPurchaseOrders(tx, { actor: SYSTEM_ACTOR, action: "amend", purchaseOrders: [{ slug: seeded.slug, expectedVersion: 1 }] })))
            .rejects.toMatchObject({ statusCode: 422 });
        await expect(inTransaction((tx) => lockOrderedPurchaseOrders(tx, { actor: SYSTEM_ACTOR, action: "amend", purchaseOrders: [{ slug: "rvc-missing", expectedVersion: 1 }] })))
            .rejects.toMatchObject({ statusCode: 404 });
        await expect(inTransaction((tx) => lockOrderedPurchaseOrders(tx, { actor: userWith(OTHER, [FRAGRANCE.amend]), action: "amend", purchaseOrders: [{ slug: seeded.slug, expectedVersion: 1 }] })))
            .rejects.toMatchObject({ statusCode: 403 });
    });
});

describe("the pending row writer (BR21, E03)", () => {
    const write = (seeded: Seeded, input: DistributiveOmit<PendingRevisionInput, "po" | "actor"> = amendInput(), actor: RequestUser = SYSTEM_ACTOR) => inTransaction(async (tx) => {
        const locked = await lockOrderedPurchaseOrders(tx, { actor, action: "amend", purchaseOrders: [{ slug: seeded.slug, expectedVersion: 1 }] });
        return writePendingRevision(tx, { po: locked.purchaseOrders[0]!, actor, ...input });
    });

    test("stores the canonical request with the before value of each changed field, and one REVISION_REQUESTED row", async () => {
        const seeded = await seedOrdered();
        const result = await write(seeded);

        const row = await prisma.purchaseOrderRevision.findUniqueOrThrow({ where: { slug: result.slug } });
        expect(row).toMatchObject({ po_id: seeded.poId, type: "AMEND", status: "PENDING", needs_approval: true, reason: "Harga naik", revision_no: null, po_version_at_request: 1, requested_by: REQUESTER });
        expect(row.request).toEqual({ after: { exchange_rate: "16500", notes: "baru" }, before: { exchange_rate: "1", notes: null } });
        const changes = await prisma.purchaseOrderChange.findMany({ where: { po_id: seeded.poId } });
        expect(changes).toHaveLength(1);
        expect(changes[0]).toMatchObject({ type: "REVISION_REQUESTED", po_item_id: null, reason: "Harga naik", created_by: REQUESTER });
        expect(changes[0]!.after).toEqual({ revision_slug: result.slug, type: "AMEND", fields: ["exchange_rate", "notes"] });
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: seeded.poId } })).version).toBe(1);
    });

    test("an amend field without a before value is refused (S10)", async () => {
        const seeded = await seedOrdered();
        await expect(write(seeded, { type: "AMEND", reason: "x", after: { notes: "a", currency: "USD" }, before: { notes: null } })).rejects.toThrow();
        expect(await prisma.purchaseOrderRevision.count({ where: { po_id: seeded.poId } })).toBe(0);
    });

    test("a split and a cancel store their request as given, with its keys as the changed fields", async () => {
        const split = await seedOrdered();
        const splitResult = await write(split, { type: "SPLIT", reason: "bagi", request: { lines: [{ line_slug: "l1", quantity: "5" }], charges: [], terms_b: { mode: "COPY_PATTERN" } } });
        const cancel = await seedOrdered({ supplierId: split.supplierId });
        const cancelResult = await write(cancel, { type: "CANCEL_REMAINDER", reason: "batal", request: { cancellations: [{ line_slug: "l1", quantity: "5" }] } });

        const splitChange = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po_id: split.poId } });
        expect(splitChange.after).toEqual({ revision_slug: splitResult.slug, type: "SPLIT", fields: ["charges", "lines", "terms_b"] });
        const cancelChange = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po_id: cancel.poId } });
        expect(cancelChange.after).toEqual({ revision_slug: cancelResult.slug, type: "CANCEL_REMAINDER", fields: ["cancellations"] });
    });

    test("a second waiting row gives 409 PO_REVISION_PENDING and writes nothing", async () => {
        const seeded = await seedOrdered();
        await write(seeded);
        await expect(write(seeded, amendInput("lagi"))).rejects.toMatchObject({ statusCode: 409, code: "PO_REVISION_PENDING" });
        expect(await prisma.purchaseOrderRevision.count({ where: { po_id: seeded.poId } })).toBe(1);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: seeded.poId } })).toBe(1);
    });

    test("a P2002 on purchase_order_revisions_pending_key maps to the same 409 (E03)", async () => {
        const seeded = await seedOrdered();
        await prisma.purchaseOrderRevision.create({ data: pendingData(seeded.poId) });
        // The service check reads no waiting row, as a parallel request that has not committed yet: the unique index decides.
        await expect(inTransaction(async (tx) => {
            const locked = await lockOrderedPurchaseOrders(tx, { actor: SYSTEM_ACTOR, action: "amend", purchaseOrders: [{ slug: seeded.slug, expectedVersion: 1 }] });
            const blind = new Proxy(tx, {
                get(target, property, receiver) {
                    const value = Reflect.get(target, property, receiver) as unknown;
                    if (property !== "purchaseOrderRevision") return value;
                    return new Proxy(value as object, {
                        get(model, method, modelReceiver) {
                            if (method === "findMany") return async () => [];
                            const inner = Reflect.get(model, method, modelReceiver) as unknown;
                            return typeof inner === "function" ? (inner as (...args: unknown[]) => unknown).bind(model) : inner;
                        },
                    });
                },
            });
            return writePendingRevision(blind, { po: locked.purchaseOrders[0]!, actor: SYSTEM_ACTOR, ...amendInput() });
        })).rejects.toMatchObject({ statusCode: 409, code: "PO_REVISION_PENDING" });
    });

    test("the 101st row gives 422 PO_REVISION_LIMIT", async () => {
        const seeded = await seedOrdered();
        await prisma.purchaseOrderRevision.createMany({
            data: Array.from({ length: 100 }, () => pendingData(seeded.poId, { status: "WITHDRAWN", decided_by: OTHER, decided_at: new Date(), close_reason: "x" })),
        });
        await expect(write(seeded)).rejects.toMatchObject({ statusCode: 422, code: "PO_REVISION_LIMIT" });
        expect(await prisma.purchaseOrderRevision.count({ where: { po_id: seeded.poId } })).toBe(100);
    });
});

describe("two pending writes on one PO (L679, L381)", () => {
    test("the second waits on the PO row lock, then answers 409 PO_REVISION_PENDING", async () => {
        const seeded = await seedOrdered();
        const request = async (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0], reason: string) => {
            const locked = await lockOrderedPurchaseOrders(tx, { actor: SYSTEM_ACTOR, action: "amend", purchaseOrders: [{ slug: seeded.slug, expectedVersion: 1 }] });
            return writePendingRevision(tx, { po: locked.purchaseOrders[0]!, actor: SYSTEM_ACTOR, ...amendInput(reason) });
        };
        const holder = await holdLock(async (tx) => { await request(tx, "pertama"); });

        let settled = "pending";
        const second = inTransaction((tx) => request(tx, "kedua")).then(() => "written", (error: unknown) => { settled = "failed"; return error; });
        await waitForLockWaiters(1);
        expect(settled).toBe("pending");
        await holder.release();
        const outcome = await second;

        expect(outcome).toMatchObject({ statusCode: 409, code: "PO_REVISION_PENDING" });
        const rows = await prisma.purchaseOrderRevision.findMany({ where: { po_id: seeded.poId } });
        expect(rows.map((row) => row.reason)).toEqual(["pertama"]);
    });
});

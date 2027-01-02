import { Prisma } from "@prisma/client";
import type { RecommendationApproveEntryDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import prisma from "../../../../config/prisma.js";
import { loadUnitContent, type SignOffUnit } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { lockUnits, unitsOfWorkOrders } from "../../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { cleanupRecommendationStages, deleteSignOffRows, setRecommendationStage } from "../../../fixtures/recommendation-units.js";
import { cleanupActivity } from "../../../forecast/sign-off/sign-off.route-helpers.js";
import { createItemRm, createWorkOrder } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { cleanupRecommendationFlow, createFlowWorkOrder, insertSignOffRow, periodOf } from "../../../forecast/sign-off/recommendation-flow.fixtures.js";
import { SUPPLIER_PREFIX, cleanupPurchaseProdev, createCandidateItem, createPoLine } from "../../../fixtures/legacy-move.fixture.js";

// Fixtures that the approve test files of this folder share (T36, T37): a unit with items, its SIGNED entry, a snapshot of
// the exchange rate, and the second connection of a held-lock test. Each file keeps its own cleanup and its own years.

export const refOf = (unit: SignOffUnit) => {
    if (unit.scope === "RM_GROUP") return { kind: "RM_GROUP" as const, key: unit.group, month: unit.month, year: unit.year };
    if (unit.scope === "PRODEV") return { kind: "PRODEV" as const, key: unit.projectionId, month: unit.month, year: unit.year };
    return { kind: "DISCONTINUE" as const, key: "DISCONTINUE", month: unit.month, year: unit.year };
};

export type ItemSpec = {
    suffix: string; quantity: number; supplierId?: number; currency?: "IDR" | "USD"; price?: number; minBuy?: number;
    priority?: "PRIORITY" | "NON_PRIORITY"; source?: "GENERAL" | "DISCONTINUE";
};

/** An item with a preferred supplier link and its WO in the period of the unit. A General WO joins the group unit of its item. */
export async function addItem(unit: SignOffUnit, spec: ItemSpec) {
    const item = await createItemRm(spec.suffix, "NONE");
    if (spec.supplierId !== undefined) {
        await prisma.itemSupplier.create({
            data: {
                item_id: item.id, supplier_id: spec.supplierId, unit_price: spec.price ?? 10, currency: spec.currency ?? "IDR",
                min_buy: spec.minBuy === undefined ? null : new Prisma.Decimal(spec.minBuy), is_preferred: true,
            },
        });
    }
    const workOrder = await createWorkOrder(item.id, spec.quantity, { source: spec.source ?? (unit.scope === "DISCONTINUE" ? "DISCONTINUE" : "GENERAL"), period: periodOf(unit) });
    if (spec.priority) await prisma.rMWorkOrder.update({ where: { id: workOrder.id }, data: { priority: spec.priority } });
    return { item, workOrder };
}

/** The unit that holds a General WO now (its planning group), for a test that needs an RM_GROUP unit. */
export async function groupUnitOf(workOrder: { id: number; item_id: string | null; month: number; year: number }): Promise<SignOffUnit> {
    const [unit] = await unitsOfWorkOrders(prisma, [{ id: workOrder.id, rm_id: null, item_id: workOrder.item_id, month: workOrder.month, year: workOrder.year, source: "GENERAL", prodev_projection_id: null }]);
    return unit as SignOffUnit;
}

/** The SIGNED entry that the screen sends for a unit in WAITING_APPROVAL. */
export async function signedEntry(unit: SignOffUnit): Promise<{ entry: RecommendationApproveEntryDTO; makerId: string; fingerprint: string }> {
    const { maker } = await setRecommendationStage(unit, "WAITING_APPROVAL");
    const fingerprint = (await loadUnitContent(prisma, unit)).fingerprint;
    return { entry: { mode: "SIGNED", unit: refOf(unit), fingerprint, maker_sign_off_id: maker!.id }, makerId: maker!.id, fingerprint };
}

/** A WAITING_APPROVAL unit with its items. */
export async function waitingUnit(unit: SignOffUnit, specs: ItemSpec[]) {
    const items = [];
    for (const spec of specs) items.push(await addItem(unit, spec));
    return { items, ...(await signedEntry(unit)) };
}

/**
 * A revised unit whose WO holds an allocation on a PO line of `supplierId`, so the remainder is `quantity - allocated` (0 by default).
 * The unit is REVISION_REQUIRED with a new MAKER row, and the SIGNED entry matches it (the shape of AC23d).
 */
export async function coveredUnit(unit: SignOffUnit, key: string, supplierId: number, options: { quantity?: number; allocated?: number; item?: { id: string; sku: string } } = {}) {
    const item = options.item ?? await createCandidateItem(key, supplierId);
    const quantity = options.quantity ?? 100;
    const allocated = options.allocated ?? quantity;
    const itemType = (await prisma.item.findUniqueOrThrow({ where: { id: item.id }, select: { type: true } })).type;
    const workOrder = await createFlowWorkOrder({ itemId: item.id, quantity, month: unit.month, year: unit.year, status: "APPROVED", itemType });
    const { po, item: line } = await createPoLine({ key, supplierId, currency: "IDR", itemId: item.id, allocations: [], orderedQty: allocated });
    // The allocation is LINKED (PU3 BR13): its PO is submitted, so the approve keeps it and makes a line only for the remainder (BR10).
    // An allocation on a Draft PO is adjusted instead (BR16); `recommendation-approval.draft-adjust.test.ts` covers that.
    await markPoLinked(po.id);
    await setRecommendationStage(unit, "REVISION_REQUIRED", { allocations: [{ workOrderId: workOrder.id, poItemId: line.id, allocatedQty: allocated }] });
    const fingerprint = (await loadUnitContent(prisma, unit)).fingerprint;
    const maker = await insertSignOffRow(unit, { role: "MAKER", fingerprint });
    const entry: RecommendationApproveEntryDTO = { mode: "SIGNED", unit: refOf(unit), fingerprint, maker_sign_off_id: maker.id };
    return { item, wo: workOrder, line, entry };
}

/** A PO that holds a linked allocation: submitted, so a revise approve never adjusts it (transaction-control BR13, BR16). */
export const markPoLinked = (poId: string) => prisma.purchaseOrder.update({ where: { id: poId }, data: { status: "PENDING_APPROVAL" } });

/** The EMPTY entry that the screen sends for a new-flow unit without a WO above 0 and without a sign-off row. */
export async function emptyEntry(unit: SignOffUnit, lifecycleId: string | null = null): Promise<RecommendationApproveEntryDTO> {
    return { mode: "EMPTY", unit: refOf(unit), fingerprint: (await loadUnitContent(prisma, unit)).fingerprint, lifecycle_id: lifecycleId };
}

/** The rows that a submit and an approve add to a Draft PO of the approve (the Purchase clause of AC37). */
export const cleanupDecidedPos = async () => {
    const mine = { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } };
    const pos = await prisma.purchaseOrder.findMany({ where: mine, select: { id: true } });
    if (pos.length === 0) return;
    const poIds = pos.map((po) => po.id);
    await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order_id: { in: poIds } } } });
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
    await prisma.purchaseTrackingPoEta.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
    // The allocations go with the stage and approve rows; the lines and the number rows go with `cleanupPurchaseProdev`.
};

/**
 * The cleanup of the approve route tests. The rows of the approve come first: an APPROVER row restricts the MAKER row of the
 * stage fixture, and its allocations and events restrict it too. Then the cleanup of the flow fixtures.
 */
export const cleanupApproveFlow = async () => {
    await cleanupActivity();
    await prisma.recommendationActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "recommendation:approve:" } } });
    await cleanupDecidedPos();
    await deleteSignOffRows({ signer_email: { endsWith: "@wosg.test" } });
    // The stage rows restrict a Prodev Projection, and the Draft PO lines restrict the items: both go before the flow cleanup.
    await cleanupRecommendationStages();
    await cleanupPurchaseProdev();
    await cleanupRecommendationFlow();
    await prisma.exchangeRateHistory.deleteMany({ where: { work_orders: { none: {} }, purchase_orders: { none: {} } } });
};

export const createSnapshot = (usd = 16000, fetchedAt = new Date()) =>
    prisma.exchangeRateHistory.create({ data: { usd_sell: usd, cny_sell: 2200, eur_sell: 17500, jpy_sell: 100, fetched_at: fetchedAt } });

export const draftPosOf = (supplierId: number) => prisma.purchaseOrder.findMany({
    where: { supplier_id: supplierId },
    include: { items: { include: { allocations: true } } },
    orderBy: { created_at: "asc" },
});

export const only = <T>(rows: readonly T[]): T => {
    if (rows.length !== 1) throw new Error(`Expected one row, got ${rows.length}`);
    return rows[0] as T;
};

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A second transaction that takes a lock, waits for `release()`, and then runs `change`: the other connection of a held-lock test. */
export async function holdRows(
    take: (tx: Prisma.TransactionClient) => Promise<unknown>,
    change: (tx: Prisma.TransactionClient) => Promise<unknown>,
    options: { timeout?: number } = {},
) {
    let release!: () => void;
    let ready!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const locked = new Promise<void>((resolve) => { ready = resolve; });
    let pid = 0;
    // A caller that releases every holder in afterEach may pass a longer timeout (M74-4, L712).
    const done = prisma.$transaction(async (tx) => {
        // The backend of the holder, so a test can wait for a lock that THIS connection blocks (A3-R2-F2).
        [{ pid }] = await tx.$queryRaw<[{ pid: number }]>`SELECT pg_backend_pid() AS pid`;
        await take(tx);
        ready();
        await gate;
        await change(tx);
    }, { timeout: options.timeout ?? 30_000, maxWait: 10_000 });
    await Promise.race([locked, done]);
    return { release, done, pid };
}

export type LockHolder = { release: () => void; done: Promise<unknown>; pid: number };

/**
 * Runs `start` while `holder` holds its lock: waits until a backend that the holder blocks exists, releases the holder in every
 * case (also when the wait fails), and returns both outcomes after both transactions ended. A failed wait is thrown after the
 * release and the settle, so no holder stays open for the next test (A1-R2-F2, A3-R2-F2).
 */
export async function whileHeld<T>(holder: LockHolder, start: () => Promise<T>): Promise<{ result: PromiseSettledResult<T>; held: PromiseSettledResult<unknown> }> {
    // `start` runs inside a promise, so a synchronous throw is a rejection. `allSettled` is attached before the poll, so a rejection
    // that comes early is handled and the holder is released in every case (R3-F2).
    const pending = Promise.resolve().then(start);
    const settled = Promise.allSettled([pending, holder.done]);
    let waitError: unknown = null;
    try {
        await waitUntilBlocked(holder.pid);
    } catch (error) {
        waitError = error;
    } finally {
        holder.release();
    }
    const [result, held] = await settled;
    if (waitError !== null) throw waitError;
    return { result, held };
}

/** The value of a settled promise; the reason is thrown when it was rejected. */
export const valueOf = <T>(settled: PromiseSettledResult<T>): T => {
    if (settled.status === "rejected") throw settled.reason;
    return settled.value;
};

export const holdUnit = (unit: SignOffUnit, change: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
    holdRows((tx) => lockUnits(tx, [unit], "EXCLUSIVE"), change);

/**
 * Waits until a backend of this database waits for a lock: the approve has reached the lock of the other connection. With `holderPid`
 * only a wait that this backend blocks counts (`pg_blocking_pids`), so an unrelated wait cannot release the holder too early.
 */
export async function waitUntilBlocked(holderPid?: number): Promise<void> {
    for (let attempt = 0; attempt < 100; attempt += 1) {
        const [row] = holderPid === undefined
            ? await prisma.$queryRaw<Array<{ count: bigint }>>`
                SELECT count(*) AS count FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND pid <> pg_backend_pid()`
            : await prisma.$queryRaw<Array<{ count: bigint }>>`
                SELECT count(*) AS count FROM pg_stat_activity
                WHERE datname = current_database() AND wait_event_type = 'Lock' AND pid <> pg_backend_pid() AND ${holderPid}::int = ANY(pg_blocking_pids(pid))`;
        if (row && row.count > 0n) return;
        await sleep(50);
    }
    throw new Error("The approve never waited for a lock");
}

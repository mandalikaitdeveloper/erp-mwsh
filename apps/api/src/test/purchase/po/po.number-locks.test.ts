import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import prisma from "../../../config/prisma.js";
import { env } from "../../../config/env.js";
import { createDraft } from "../../../modules/application/purchase/po/po.service.js";
import { amendPurchaseOrder } from "../../../modules/application/purchase/po/amend/amend.service.js";
import { approvePurchaseOrder } from "../../../modules/application/purchase/po/approval/approval.service.js";
import { lockPurchaseOrderNumberSequence } from "../../../modules/application/purchase/internal/purchase-order.shared.js";
import { approvePurchaseOrderData, completeDraftForGate, submitPurchaseOrderData } from "./po-gate.fixture.js";
import type { RequestUser } from "../../../types/index.js";
import { cleanupUnitFixtures, releaseUnitsOf } from "../../forecast/sign-off/sign-off.fixtures.js";

// po-number-format T8 (D13, D14, T07): held-lock races of the number write (data.md → Locks).
// AB3 (manual value and approval, both orders), AB10 (amend and approve that share a work order),
// AB12 and AB13 (a direct SQL insert of a registry row during an amend). Lock waits are read from
// pg_locks on an observer connection (L153). The clock is fixed to December 2026 (plan N5).

const RUN = Date.now().toString(36).slice(-6);
const PREFIX = `pnl-${RUN}-`;
const CODE = `PNL${RUN}`.slice(0, 12);
const ACTOR = "number-locks@test.local";
const SUBMITTER = "number-locks-submitter@test.local";
const APPROVER = "number-locks-approver@test.local";
const EDITOR = "number-locks-editor@test.local";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
const approver: RequestUser = { id: randomUUID(), role: "staff", perms: [], email: APPROVER, is_system: true };
const FIXED_NOW = new Date("2026-12-10T03:00:00Z");

type SupplierKey = "MANUAL_LOCAL" | "APPROVE_LOCAL" | "FRAGRANCE_A" | "FRAGRANCE_B";
const suppliers = new Map<SupplierKey, { id: number; slug: string }>();
const workOrders = { nov: 0, dec: 0 };
let warehouseSlug = "";

const isoDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
const rmOf = (key: string): string => `${PREFIX}rm-${key}`;
const setFragrancePrefix = (prefix: string): void => {
    (env as { PURCHASE_FRAGRANCE_PO_PREFIX: string }).PURCHASE_FRAGRANCE_PO_PREFIX = prefix;
};

async function cleanup(): Promise<void> {
    const poIds = (await prisma.purchaseOrder.findMany({ where: { supplier: { code: { startsWith: CODE } } }, select: { id: true } })).map((po) => po.id);
    await prisma.rMWorkOrderChange.deleteMany({ where: { rm_id: { startsWith: PREFIX } } });
    await prisma.purchaseOrderDecisionRequest.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po_id: { in: poIds } } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { startsWith: PREFIX } } });
    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: { startsWith: PREFIX } } });
    await prisma.rawMaterial.deleteMany({ where: { id: { startsWith: PREFIX } } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: CODE } } });
    await prisma.warehouse.deleteMany({ where: { slug: `${PREFIX}wh` } });
    // CODE be r1 BC-2: the amend logs under the audit identity of the actor (ACTOR), not the actor email argument.
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [ACTOR, EDITOR] } } });
    await prisma.purchaseOrderNumberSequence.deleteMany({ where: { prefix: { in: ["POL", "FOM"] }, period_key: { in: ["20261201", "20261205", "2026"] } } });
}

beforeEach(async () => {
    setSystemTime(FIXED_NOW);
    setFragrancePrefix("FOM");
    await cleanup();
    const supplier = async (key: SupplierKey, source: "LOCAL" | "IMPORT", isFragrance: boolean, suffix: string): Promise<void> => {
        const slug = `${PREFIX}${suffix}`;
        const row = await prisma.supplier.create({ data: { code: `${CODE}${suffix.toUpperCase()}`, slug, name: `PNL ${suffix}`, source, currency: "IDR", is_fragrance: isFragrance } });
        suppliers.set(key, { id: row.id, slug });
    };
    await supplier("MANUAL_LOCAL", "LOCAL", false, "m");
    await supplier("APPROVE_LOCAL", "LOCAL", false, "a");
    await supplier("FRAGRANCE_A", "IMPORT", true, "fa");
    await supplier("FRAGRANCE_B", "IMPORT", true, "fb");
    const material = async (key: string, preferred: SupplierKey, others: SupplierKey[] = []): Promise<void> => {
        await prisma.rawMaterial.create({ data: { id: rmOf(key), slug: rmOf(key), barcode: rmOf(key), name: rmOf(key), is_others: false } });
        for (const owner of [preferred, ...others]) {
            await prisma.supplierMaterial.create({ data: { supplier_id: suppliers.get(owner)?.id ?? 0, currency: "IDR", raw_material_id: rmOf(key), unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: owner === preferred } });
        }
    };
    await material("local", "APPROVE_LOCAL");
    await material("nov", "FRAGRANCE_A");
    await material("dec", "FRAGRANCE_A", ["FRAGRANCE_B"]);
    const workOrder = async (key: string, month: number): Promise<number> => (await prisma.rMWorkOrder.create({
        data: { rm_id: rmOf(key), month, year: 2026, quantity: 100, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR },
    })).id;
    workOrders.nov = await workOrder("nov", 11);
    workOrders.dec = await workOrder("dec", 12);
    await releaseUnitsOf([workOrders.nov, workOrders.dec]);
    warehouseSlug = (await prisma.warehouse.create({ data: { slug: `${PREFIX}wh`, name: `PNL ${RUN}`, type: ["RAW_MATERIAL"], updated_by: ACTOR } })).slug;
});
afterEach(async () => {
    await cleanupUnitFixtures();
    await cleanup();
    setFragrancePrefix("");
    setSystemTime();
});
afterAll(() => {
    setFragrancePrefix("");
    setSystemTime();
});

type Line = { rm_slug: string; ordered_qty: number; manual_qty: number; manual_reason?: string; unit_price: number; allocations: Array<{ work_order_id: number; allocated_qty: number }> };
const manualLine = (key: string): Line => ({ rm_slug: rmOf(key), ordered_qty: 10, manual_qty: 10, manual_reason: "Stok cadangan", unit_price: 1000, allocations: [] });
const woLine = (key: string, workOrderId: number, qty: number): Line => ({ rm_slug: rmOf(key), ordered_qty: qty, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: qty }] });

async function pendingPo(key: SupplierKey, poDate: string, items: Line[]): Promise<{ slug: string; version: number }> {
    const draft = await createDraft({ supplier_slug: suppliers.get(key)?.slug ?? "", po_date: isoDate(poDate), destination_warehouse_slug: warehouseSlug, items } as never, system, undefined, ACTOR);
    await completeDraftForGate(draft.slug);
    const submitted = await submitPurchaseOrderData(draft.slug, { expected_version: 1 }, system, SUBMITTER);
    return { slug: draft.slug, version: submitted.version };
}

/** An ORDERED PO without lines written straight to the table, with `poNumber` as its current number. */
async function numberedPo(key: SupplierKey, poNumber: string, poDate: string): Promise<{ id: string; slug: string; version: number }> {
    return prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}po-${randomUUID().slice(0, 8)}`, po_number: poNumber, supplier_id: suppliers.get(key)?.id ?? 0, source: "MANUAL",
            status: "ORDERED", currency: "IDR", exchange_rate: 1, po_date: isoDate(poDate),
            total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
            created_by: ACTOR, updated_by: ACTOR,
        },
        select: { id: true, slug: true, version: true },
    });
}

const amend = (slug: string, body: Omit<Parameters<typeof amendPurchaseOrder>[1], "idempotency_key">) =>
    amendPurchaseOrder(slug, { ...body, idempotency_key: randomUUID() }, system, EDITOR);
const approve = (po: { slug: string; version: number }) =>
    approvePurchaseOrder(po.slug, { expected_version: po.version, idempotency_key: randomUUID() }, approver, APPROVER);

type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };
const settle = <T>(call: Promise<T>): Promise<Settled<T>> =>
    call.then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));

/** Backends of this database that wait for a row of `table`: the first holds the tuple lock and waits for the owner. */
async function rowWaiters(observer: Client, table: string): Promise<number> {
    const result = await observer.query<{ n: number }>(
        `SELECT COUNT(DISTINCT row_lock.pid)::int AS n
         FROM pg_locks row_lock
         JOIN pg_database db ON db.oid = row_lock.database
         WHERE db.datname = current_database()
           AND row_lock.locktype = 'tuple'
           AND row_lock.relation = $1::regclass
           AND EXISTS (SELECT 1 FROM pg_locks waiting WHERE waiting.pid = row_lock.pid AND NOT waiting.granted)`,
        [table],
    );
    return result.rows[0]?.n ?? 0;
}

async function waitUntil(check: () => Promise<boolean>): Promise<boolean> {
    for (let attempt = 0; attempt < 250; attempt += 1) {
        if (await check()) return true;
        await Bun.sleep(20);
    }
    return false;
}

/**
 * Hold `lockSql` in an open transaction of a separate connection, start each call after the previous
 * one waits, prove the queue length, then commit and return the outcomes (integrity.md, Pattern B).
 */
async function raceOnHeldRow<T>(lockSql: string, table: string, calls: ReadonlyArray<() => Promise<T>>): Promise<{ queued: boolean; outcomes: Settled<T>[] }> {
    const observer = new Client({ connectionString: process.env.DATABASE_URL });
    const holder = new Client({ connectionString: process.env.DATABASE_URL });
    await observer.connect();
    await holder.connect();
    const pending: Promise<Settled<T>>[] = [];
    let queued = true;
    try {
        await holder.query("BEGIN");
        await holder.query(lockSql);
        for (const [index, call] of calls.entries()) {
            pending.push(settle(call()));
            queued = queued && await waitUntil(async () => (await rowWaiters(observer, table)) >= index + 1);
        }
    } finally {
        await holder.query("COMMIT").catch(() => undefined);
        await holder.end().catch(() => undefined);
        await observer.end().catch(() => undefined);
    }
    return { queued, outcomes: await Promise.all(pending) };
}

const lockSequence = (prefix: string, periodKey: string) =>
    `SELECT last_value FROM purchase_order_number_sequences WHERE prefix = '${prefix}' AND period_key = '${periodKey}' FOR UPDATE`;
const errorCodeOf = (outcome: Settled<unknown> | undefined): unknown =>
    outcome && !outcome.ok ? (outcome.error as { code?: unknown }).code : null;

describe("AB3: a manual value and an approval race for one free value (D14)", () => {
    async function scene(): Promise<{ manual: { slug: string; version: number }; pending: { slug: string; version: number } }> {
        // 005 and 006 are free and the next automatic value is 005.
        await prisma.purchaseOrderNumberSequence.create({ data: { prefix: "POL", period_key: "20261205", last_value: 4 } });
        const manual = await numberedPo("MANUAL_LOCAL", "POL20261205001", "2026-12-05");
        const pending = await pendingPo("APPROVE_LOCAL", "2026-12-05", [manualLine("local")]);
        return { manual, pending };
    }

    test("the manual value takes the sequence row first: it gets 005 and the approval gets 006", async () => {
        const { manual, pending } = await scene();

        const { queued, outcomes } = await raceOnHeldRow(lockSequence("POL", "20261205"), "purchase_order_number_sequences", [
            () => amend(manual.slug, { expected_version: manual.version, reason: "Nomor kantor", po_number_change: { mode: "MANUAL", sequence: "005" } }).then((result) => result.data.po_number),
            () => approve(pending).then((result) => result.data.po_number),
        ]);

        expect(queued).toBe(true);
        expect(outcomes).toEqual([{ ok: true, value: "POL20261205005" }, { ok: true, value: "POL20261205006" }]);
    });

    test("the approval takes the sequence row first: it gets 005 and the manual value gets 409", async () => {
        const { manual, pending } = await scene();

        const { queued, outcomes } = await raceOnHeldRow(lockSequence("POL", "20261205"), "purchase_order_number_sequences", [
            () => approve(pending).then((result) => result.data.po_number),
            () => amend(manual.slug, { expected_version: manual.version, reason: "Nomor kantor", po_number_change: { mode: "MANUAL", sequence: "005" } }).then((result) => result.data.po_number),
        ]);

        expect(queued).toBe(true);
        expect(outcomes[0]).toEqual({ ok: true, value: "POL20261205005" });
        expect(outcomes[1]?.ok).toBe(false);
        expect(outcomes[1]?.ok === false ? outcomes[1].error : null).toMatchObject({
            statusCode: 409, code: "PURCHASE_ORDER_NUMBER_TAKEN", details: [{ path: ["po_number_change", "sequence"], message: "Nomor PO sudah dipakai" }],
        });
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: manual.slug }, select: { po_number: true } })).po_number).toBe("POL20261205001");
    });
});

describe("AB10: an amend and an approval that share a work order cannot deadlock (D14)", () => {
    test("both take the work order row before the sequence row FOM:2026, so one waits for the other", async () => {
        // PO A: ORDERED free PO with WOs of November and December, dated 2026-11-10.
        const draftA = await pendingPo("FRAGRANCE_A", "2026-11-10", [woLine("nov", workOrders.nov, 40), woLine("dec", workOrders.dec, 40)]);
        const orderedA = await approvePurchaseOrderData(draftA.slug, { expected_version: draftA.version }, approver, APPROVER);
        expect(orderedA.po_number).toBe("FOM10112026-001");
        const decemberLine = orderedA.items?.find((item) => item.rm.slug === rmOf("dec"))?.slug ?? "";
        // PO B: PENDING_APPROVAL on the December WO, dated 2026-12-03. The WO has room for both.
        const pendingB = await pendingPo("FRAGRANCE_B", "2026-12-03", [woLine("dec", workOrders.dec, 40)]);

        // B waits on the work order first; A then waits behind it. A number step before the work order
        // lock would let A hold FOM:2026 while B holds the work order: a cycle (40P01).
        const { queued, outcomes } = await raceOnHeldRow(`SELECT id FROM rm_work_orders WHERE id = ${workOrders.dec} FOR UPDATE`, "rm_work_orders", [
            () => approve(pendingB).then((result) => result.data.po_number),
            () => amend(orderedA.slug, {
                expected_version: orderedA.version, reason: "Tanggal dan qty", po_date: "2026-11-12",
                items: [{ item_slug: decemberLine, ordered_qty: 30 }],
                // The supplier payable changes, so the term schedule is sent; the last UNPAID term takes the rest.
                payment_terms: (orderedA.payment_terms ?? []).map((term) => ({ slug: term.slug, amount: 1, due_date: term.due_date.toISOString().slice(0, 10) })),
            }).then((result) => result.data.po_number),
        ]);

        expect(queued).toBe(true);
        expect(outcomes).toEqual([{ ok: true, value: "FOM03122026-002" }, { ok: true, value: "FOM12112026-001" }]);
        expect((await prisma.purchaseOrderNumberSequence.findUniqueOrThrow({ where: { prefix_period_key: { prefix: "FOM", period_key: "2026" } } })).last_value).toBe(2);
    }, 20_000);
});

describe("AB12, AB13: a direct SQL insert of a registry row during an amend (D14)", () => {
    /**
     * PO A moves from 2026-12-03 to 2026-12-01 and will register POL20261201001. A holder keeps the sequence
     * row, so the amend waits there while it holds the PO row. A SQL session then inserts `text` for A as a
     * valid retired alias row: it must wait on the PO row before it takes any advisory lock.
     */
    async function raceWithSqlInsert(text: string): Promise<{ amendNumber: string | null; insert: Settled<unknown>; waitedOnPoRow: boolean; advisoryWhileWaiting: number }> {
        await prisma.purchaseOrderNumberSequence.create({ data: { prefix: "POL", period_key: "20261201", last_value: 0 } });
        const po = await numberedPo("MANUAL_LOCAL", "POL20261203001", "2026-12-03");
        const observer = new Client({ connectionString: process.env.DATABASE_URL });
        const holder = new Client({ connectionString: process.env.DATABASE_URL });
        const sql = new Client({ connectionString: process.env.DATABASE_URL });
        await Promise.all([observer.connect(), holder.connect(), sql.connect()]);
        let amending: Promise<Settled<string | null>> | null = null;
        let inserting: Promise<Settled<unknown>> | null = null;
        let waitedOnPoRow = false;
        let advisoryWhileWaiting = -1;
        try {
            const sqlPid = (await sql.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]?.pid ?? 0;
            await holder.query("BEGIN");
            await holder.query(lockSequence("POL", "20261201"));
            amending = settle(amend(po.slug, { expected_version: po.version, reason: "Salah tanggal", po_date: "2026-12-01" }).then((result) => result.data.po_number));
            expect(await waitUntil(async () => (await rowWaiters(observer, "purchase_order_number_sequences")) >= 1)).toBe(true);
            await sql.query("BEGIN");
            inserting = settle(sql.query(
                `INSERT INTO purchase_order_numbers (po_number, po_id, current_po_id, assigned_at, assigned_by, retired_at, retired_by)
                 VALUES ($1, $2, NULL, NOW(), $3, NOW(), $3)`,
                [text, po.id, ACTOR],
            ));
            waitedOnPoRow = await waitUntil(async () => (await rowWaiters(observer, "purchase_orders")) >= 1
                && (await observer.query<{ waiting: boolean }>("SELECT EXISTS (SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted) AS waiting", [sqlPid])).rows[0]?.waiting === true);
            advisoryWhileWaiting = (await observer.query<{ n: number }>("SELECT COUNT(*)::int AS n FROM pg_locks WHERE pid = $1 AND locktype = 'advisory'", [sqlPid])).rows[0]?.n ?? -1;
        } finally {
            await holder.query("COMMIT").catch(() => undefined);
        }
        const amended = await amending;
        const insert = (await inserting) ?? { ok: false as const, error: new Error("the SQL insert never started") };
        await sql.query(insert.ok ? "COMMIT" : "ROLLBACK").catch(() => undefined);
        await Promise.all([holder.end(), sql.end(), observer.end()].map((closing) => closing.catch(() => undefined)));
        return { amendNumber: amended?.ok ? amended.value : null, insert, waitedOnPoRow, advisoryWhileWaiting };
    }

    test("AB12: the same text waits on the PO row, the amend commits, and the insert fails on the primary key", async () => {
        const result = await raceWithSqlInsert("POL20261201001");

        expect(result.waitedOnPoRow).toBe(true);
        expect(result.advisoryWhileWaiting).toBe(0);
        expect(result.amendNumber).toBe("POL20261201001");
        expect(errorCodeOf(result.insert)).toBe("23505");
        expect(await prisma.purchaseOrderNumber.count({ where: { po_number: "POL20261201001" } })).toBe(1);
    }, 20_000);

    test("AB13: another text of the same value waits on the PO row, then succeeds: one PO holds one value twice", async () => {
        const result = await raceWithSqlInsert("POL20261201001-A");

        expect(result.waitedOnPoRow).toBe(true);
        expect(result.advisoryWhileWaiting).toBe(0);
        expect(result.amendNumber).toBe("POL20261201001");
        expect(result.insert.ok).toBe(true);
        const rows = await prisma.purchaseOrderNumber.findMany({ where: { series_key: "POL:20261201", series_value: 1 }, orderBy: { po_number: "asc" }, select: { po_number: true, current_po_id: true } });
        expect(rows.map((row) => [row.po_number, row.current_po_id !== null])).toEqual([["POL20261201001", true], ["POL20261201001-A", false]]);
    }, 20_000);
});

// CODE be r1 BB-2 (D14): a missing row after FOR UPDATE holds no lock, so the lock function must not read it as 0.
describe("BB-2: the sequence lock refuses a row that disappears while it waits (D14)", () => {
    test("a sequence row deleted during the lock wait gives 409, not last_value 0", async () => {
        await prisma.purchaseOrderNumberSequence.create({ data: { prefix: "POL", period_key: "20261205", last_value: 7 } });
        const observer = new Client({ connectionString: process.env.DATABASE_URL });
        const holder = new Client({ connectionString: process.env.DATABASE_URL });
        await Promise.all([observer.connect(), holder.connect()]);
        let locking: Promise<Settled<number>> | null = null;
        let outcome: Settled<number> | null = null;
        let queued = false;
        try {
            await holder.query("BEGIN");
            await holder.query(lockSequence("POL", "20261205"));
            locking = settle(prisma.$transaction((tx) => lockPurchaseOrderNumberSequence(tx, "POL:20261205")));
            queued = await waitUntil(async () => (await rowWaiters(observer, "purchase_order_number_sequences")) >= 1);
            await holder.query(`DELETE FROM purchase_order_number_sequences WHERE prefix = 'POL' AND period_key = '20261205'`);
        } finally {
            await holder.query("COMMIT").catch(() => undefined);
            await Promise.all([holder.end(), observer.end()].map((closing) => closing.catch(() => undefined)));
            // CODE be r2 R2B-3: the lock call settles before the test leaves, also when a query or a close above failed.
            outcome = await locking;
        }

        expect(queued).toBe(true);
        expect(outcome?.ok).toBe(false);
        expect(outcome?.ok === false ? outcome.error : null).toMatchObject({ statusCode: 409 });
    });
});

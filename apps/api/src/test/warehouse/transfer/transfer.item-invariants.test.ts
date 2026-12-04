import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { processItemRetentionJob } from "../../../modules/application/item/retention/item-retention.worker.js";
import { processTransferCarryJob } from "../../../modules/application/warehouse/transfer/carry/queue/carry.worker.js";
import type { ResponseStockTransferDTO } from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import { transfers } from "../../fixtures/transfer-api.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { actorOf, cleanupTransferFixtures, itemBalance, seedItemStock, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";

// QA white box gaps of S7c1 (docs/qa/): WB12 and WB21 (BR52, SOP 42: a reservation never expires, no expiry job) and
// WB24 (SOP 45: lock order transfer row, Warehouses FOR SHARE, items FOR UPDATE, balances). These tests guard behavior that exists.

const U = {
    maker: actorOf("bbbbbbbb-0000-0000-0000-0000000011a1", "t12-maker@test.local"),
    preparer: actorOf("bbbbbbbb-0000-0000-0000-0000000011a2", "t12-preparer@test.local"),
    approver: actorOf("bbbbbbbb-0000-0000-0000-0000000011a3", "t12-approver@test.local"),
    sender: actorOf("bbbbbbbb-0000-0000-0000-0000000011a4", "t12-sender@test.local"),
};

let fx: TransferFixture;
beforeEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); fx = await seedTransferFixture(); await ensureSystemWarehouse(); });
afterEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); });

const key = () => crypto.randomUUID();
const act = (over: { expected_version?: number; reason?: string } = {}) => ({ idempotency_key: key(), ...over });
const draftOf = (qty: number) => transfers.create({
    entity_type: "RM", source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug,
    items: [{ item_id: fx.itemRm.id, qty }], idempotency_key: key(),
}, U.maker);
const reservedOfLines = async (slug: string) => (await prisma.stockTransferItem.findMany({ where: { transfer: { slug } } })).map((line) => line.reserved_qty.toNumber());

/** Takes a draft to READY_TO_SEND with one prepared quantity (the send approval switch is on). */
async function ready(qty: number, prepared: number): Promise<ResponseStockTransferDTO> {
    const packing = await transfers.submit((await draftOf(qty)).slug, act(), U.maker);
    const saved = await transfers.prepare(packing.slug, {
        items: (packing.items ?? []).map((line) => ({ line_id: line.id, prepared_qty: prepared })), expected_version: packing.version, idempotency_key: key(),
    }, U.preparer);
    const pending = await transfers.requestSend(saved.slug, act({ expected_version: saved.version }), U.preparer);
    return transfers.approveSend(pending.slug, act({ expected_version: pending.version }), U.approver);
}

// The repeatable jobs that apps/api/src/worker.ts registers: each `bootstrap<Name>()` call there. worker.ts starts workers when
// it is imported, so the test reads its text. A new bootstrap call fails the first test until it is classified here.
type RepeatableRun = () => Promise<{ skipped: boolean }>;
const LATER = () => new Date(Date.now() + 400 * 86_400_000);
// Jobs that touch items, item stock, or transfers: each one runs against the aged draft, with a clock 400 days ahead,
// so even a job with an age cut-off would find the draft old enough.
const ITEM_STOCK_REPEATABLE: Record<string, RepeatableRun> = {
    bootstrapItemRetention: () => processItemRetentionJob({ id: "wb12-retention", data: {} }, LATER()),
    bootstrapTransferCarry: () => processTransferCarryJob({ id: "wb12-carry", data: {} }),
};
// Jobs that touch none of them (checked 2026-12-04): exchange rate, activity log, sheet failure rows, FG reject attachments, refresh tokens, SSO sessions.
const UNRELATED_REPEATABLE = [
    "bootstrapExchangeRate", "bootstrapActivityLogCleanup", "bootstrapSheetFailureCleanup",
    "bootstrapStockAttachmentPurge", "bootstrapRefreshTokenCleanup", "bootstrapSsoSessionCleanup", "bootstrapSsoSessionReconcile",
];
const registeredRepeatable = async (): Promise<string[]> => {
    const source = await Bun.file(new URL("../../../worker.ts", import.meta.url)).text();
    return [...source.matchAll(/^\s*(bootstrap\w+)\(\)/gm)].map((match) => match[1] as string);
};

describe("WB12, WB21 (BR52, SOP 42): a reservation never expires and no job releases it", () => {
    test("every repeatable job that worker.ts registers is classified as touching item stock or not", async () => {
        const registered = await registeredRepeatable();

        expect(registered.length).toBeGreaterThan(0);
        expect([...registered].sort()).toEqual([...Object.keys(ITEM_STOCK_REPEATABLE), ...UNRELATED_REPEATABLE].sort());
    });

    test("a draft 400 days old keeps its Dipesan after every repeatable job of item stock and transfers has run", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const draft = await draftOf(8);
        expect(await reservedOfLines(draft.slug)).toEqual([8]);
        expect(await itemBalance(fx.itemRm.id, fx.source.id)).toEqual({ qty: 10, reserved: 8 });

        // Direct fixture write: Prisma would refresh updated_at, so the age goes in by raw SQL on the document, its lines, and the balance.
        await prisma.$executeRaw`UPDATE stock_transfers SET created_at = created_at - interval '400 days', updated_at = updated_at - interval '400 days' WHERE slug = ${draft.slug}`;
        await prisma.$executeRaw`UPDATE stock_transfer_items SET created_at = created_at - interval '400 days', updated_at = updated_at - interval '400 days' WHERE transfer_id IN (SELECT id FROM stock_transfers WHERE slug = ${draft.slug})`;
        await prisma.$executeRaw`UPDATE item_stock_balances SET updated_at = updated_at - interval '400 days' WHERE item_id = ${fx.itemRm.id}`;
        const aged = await prisma.stockTransfer.findUniqueOrThrow({ where: { slug: draft.slug } });
        expect(Date.now() - aged.created_at.getTime()).toBeGreaterThan(399 * 86_400_000);
        expect(Date.now() - aged.updated_at.getTime()).toBeGreaterThan(399 * 86_400_000);

        // Every registered repeatable job that touches item stock or transfers runs once, in the order of worker.ts.
        const touching = (await registeredRepeatable()).filter((name) => name in ITEM_STOCK_REPEATABLE);
        expect(touching.length).toBe(Object.keys(ITEM_STOCK_REPEATABLE).length);
        for (const name of touching) {
            const result = await (ITEM_STOCK_REPEATABLE[name] as RepeatableRun)();
            expect({ job: name, skipped: result.skipped }).toEqual({ job: name, skipped: false });
        }

        expect(await reservedOfLines(draft.slug)).toEqual([8]);
        expect(await itemBalance(fx.itemRm.id, fx.source.id)).toEqual({ qty: 10, reserved: 8 });
        const after = await prisma.stockTransfer.findUniqueOrThrow({ where: { slug: draft.slug } });
        expect(after.status).toBe("DRAFT");
        expect(after.version).toBe(aged.version);
        expect(after.updated_at.getTime()).toBe(aged.updated_at.getTime());
    });
});

// ─── WB24: the order of the locking statements ───────────────────────────────
type LockLevel = "TRANSFER_ROW" | "WAREHOUSE_SHARE" | "ITEMS" | "BALANCES";
// Each lock is matched by its SQL text, as the code writes it (the strings of the tagged template, values left out).
const LOCK_SQL: ReadonlyArray<readonly [LockLevel, RegExp]> = [
    ["TRANSFER_ROW", /FROM stock_transfers t[\s\S]*FOR UPDATE OF t/],
    ["WAREHOUSE_SHARE", /FROM warehouses WHERE id = [\s\S]*FOR SHARE/],
    ["ITEMS", /FROM items WHERE id IN[\s\S]*FOR UPDATE/],
    ["BALANCES", /FROM item_stock_balances[\s\S]*FOR UPDATE/],
];

const sqlTextOf = (first: unknown): string => {
    if (Array.isArray(first)) return first.join("?");
    if (typeof first === "object" && first !== null && "strings" in first && Array.isArray(first.strings)) return first.strings.join("?");
    return "";
};

/** Runs one service call and returns the locking statements of its transaction, in the order the database got them. */
async function lockOrderOf(run: () => Promise<unknown>): Promise<LockLevel[]> {
    const seen: LockLevel[] = [];
    const recording = (tx: Prisma.TransactionClient) => new Proxy(tx, {
        get(target, name, receiver) {
            const value: unknown = Reflect.get(target, name, receiver);
            if ((name !== "$queryRaw" && name !== "$executeRaw") || typeof value !== "function") return value;
            return (...args: unknown[]) => {
                const text = sqlTextOf(args[0]);
                const level = LOCK_SQL.find(([, pattern]) => pattern.test(text));
                if (level) seen.push(level[0]);
                return Reflect.apply(value, target, args);
            };
        },
    });
    // spyOn(prisma, "$transaction") does not intercept the PrismaClient 7 proxy; replace the property in this test only.
    const original = prisma.$transaction;
    const bound = prisma.$transaction.bind(prisma);
    Reflect.set(prisma, "$transaction", (fn: (tx: Prisma.TransactionClient) => Promise<unknown>, options?: Parameters<typeof bound>[1]) =>
        bound((tx) => fn(recording(tx)), options));
    try {
        await run();
    } finally {
        prisma.$transaction = original;
    }
    return seen;
}

// A level may repeat (two Warehouses, two ledger calls). The order is the sequence with each run of one level written once.
const collapse = (levels: readonly LockLevel[]): LockLevel[] => levels.filter((level, index) => level !== levels[index - 1]);

describe("WB24 (SOP 45): lock order is transfer row, Warehouses FOR SHARE, items FOR UPDATE, balances", () => {
    const ORDER: LockLevel[] = ["TRANSFER_ROW", "WAREHOUSE_SHARE", "ITEMS", "BALANCES"];

    test("Send of an ITEM document takes the four levels in that order and never goes back to an earlier level", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await ready(8, 5);

        const levels = await lockOrderOf(() => transfers.send(t.slug, act({ expected_version: t.version }), U.sender));

        expect(collapse(levels)).toEqual(ORDER);
        expect(await itemBalance(fx.itemRm.id, fx.source.id)).toEqual({ qty: 5, reserved: 0 });
    });

    test("Cancel of an ITEM document takes the four levels in that order and never goes back to an earlier level", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await transfers.submit((await draftOf(8)).slug, act(), U.maker);

        const levels = await lockOrderOf(() => transfers.cancel(t.slug, act({ reason: "Batal", expected_version: t.version }), U.maker));

        expect(collapse(levels)).toEqual(ORDER);
        expect(await itemBalance(fx.itemRm.id, fx.source.id)).toEqual({ qty: 10, reserved: 0 });
    });
});

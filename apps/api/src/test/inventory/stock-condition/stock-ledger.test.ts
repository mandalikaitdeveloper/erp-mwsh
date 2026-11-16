import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { Prisma, type StockCondition } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { postStockEntries, type StockPostingContext, type StockPostingEntry } from "../../../lib/stock-ledger.js";
import { deleteItems, seedItem } from "../fg/fg-item.fixture.js";

const ACTOR = "stock-ledger.test@test.local";
const PREFIX = "SLG-TEST-";
const month = (value: string) => new Date(`${value}-01T00:00:00.000Z`);

const ids = { rm: "", fg: "", dual: "", whA: "", whB: "", outlet: "" };

async function cleanup() {
    await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
    await prisma.itemStock.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
}

async function cleanupItems() {
    const items = await prisma.item.findMany({ where: { sku: { startsWith: PREFIX } }, select: { id: true } });
    const itemIds = items.map((item) => item.id);
    await prisma.stockMovement.deleteMany({ where: { OR: [{ item_id: { in: itemIds } }, { entity_id: { in: itemIds } }] } });
    const docs = await prisma.stockConditionDocument.findMany({ where: { OR: [{ item_id: { in: itemIds } }, { entity_id: { in: itemIds } }] }, select: { id: true } });
    const docIds = docs.map((doc) => doc.id);
    await prisma.stockDocumentAttachment.deleteMany({ where: { document_id: { in: docIds } } });
    await prisma.stockConditionDocument.deleteMany({ where: { id: { in: docIds }, reversal_of_id: { not: null } } });
    await prisma.stockConditionDocument.deleteMany({ where: { id: { in: docIds } } });
    await deleteItems({ sku: { startsWith: PREFIX } });
}

beforeAll(async () => {
    await cleanup();
    await cleanupItems();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "slg-test-" } } });
    await prisma.outlet.deleteMany({ where: { code: { startsWith: PREFIX } } });
    ids.rm = (await seedItem({ sku: `${PREFIX}RM`, slug: "slg-test-rm", name: "SLG RM", roles: ["RM"] })).id;
    ids.fg = (await seedItem({ sku: `${PREFIX}FG`, slug: "slg-test-fg", name: "SLG FG", roles: ["FG"] })).id;
    ids.dual = (await seedItem({ sku: `${PREFIX}DUAL`, slug: "slg-test-dual", name: "SLG DUAL", roles: ["FG", "RM"] })).id;
    ids.whA = (await prisma.warehouse.create({ data: { slug: "slg-test-wh-a", name: "SLG WH A", type: ["RAW_MATERIAL", "FINISH_GOODS"] } })).id;
    ids.whB = (await prisma.warehouse.create({ data: { slug: "slg-test-wh-b", name: "SLG WH B", type: ["RAW_MATERIAL", "FINISH_GOODS"] } })).id;
    ids.outlet = (await prisma.outlet.create({ data: { code: `${PREFIX}OUT`, slug: "slg-test-outlet", name: "SLG Outlet" } })).id;
});

afterEach(cleanup);

afterAll(async () => {
    await cleanup();
    await cleanupItems();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "slg-test-" } } });
    await prisma.outlet.deleteMany({ where: { code: { startsWith: PREFIX } } });
});

const fgEntry = (location_id: string, stock_condition: StockCondition, delta: number, period = "2026-10"): StockPostingEntry => ({
    entity_type: "FG", entity_id: ids.fg, location_id, stock_condition, period_month: month(period), delta,
});
const rmEntry = (location_id: string, stock_condition: StockCondition, delta: number | string, period = "2026-10"): StockPostingEntry => ({
    entity_type: "RM", entity_id: ids.rm, location_id, stock_condition, period_month: month(period), delta,
});

const context = (reason = "Ledger test") => ({ posting_group_id: crypto.randomUUID(), actor: ACTOR, reason });

const post = (entries: StockPostingEntry[], ctx: StockPostingContext = context()) =>
    prisma.$transaction((tx) => postStockEntries(tx, entries, ctx));

async function fgQty(location_id: string, stock_condition: StockCondition, period = "2026-10"): Promise<number | null> {
    const row = await prisma.itemStock.findUnique({
        where: { item_stock_period_unique: { item_id: ids.fg, location_id, stock_condition, period_month: month(period) } },
    });
    return row ? Number(row.qty) : null;
}

async function rmQty(location_id: string, stock_condition: StockCondition, period = "2026-10"): Promise<string | null> {
    const row = await prisma.itemStock.findUnique({
        where: { item_stock_period_unique: { item_id: ids.rm, location_id, stock_condition, period_month: month(period) } },
    });
    return row ? row.qty.toFixed(2) : null;
}

const seedFG = (location_id: string, stock_condition: StockCondition, qty: number, period = "2026-10") =>
    prisma.itemStock.create({ data: { item_id: ids.fg, location_id, stock_condition, period_month: month(period), qty } });

describe("postStockEntries — reclassify and transfer", () => {
    test("reclassifies GOOD 50 into GOOD 47 and REJECT 3 with one posting group", async () => {
        await seedFG(ids.whA, "GOOD", 50);
        const ctx = context("Reject FG");
        const result = await post([fgEntry(ids.whA, "GOOD", -3), fgEntry(ids.whA, "REJECT", 3)], ctx);

        expect(await fgQty(ids.whA, "GOOD")).toBe(47);
        expect(await fgQty(ids.whA, "REJECT")).toBe(3);
        expect(result.map((r) => [r.entry.stock_condition, r.qty_before.toNumber(), r.qty_after.toNumber()])).toEqual([
            ["GOOD", 50, 47],
            ["REJECT", 0, 3],
        ]);
        const movements = await prisma.stockMovement.findMany({ where: { posting_group_id: ctx.posting_group_id }, orderBy: { id: "asc" } });
        expect(movements.map((m) => [m.stock_condition, m.type, m.qty.toNumber(), m.qty_before.toNumber(), m.qty_after.toNumber()])).toEqual([
            ["GOOD", "OUT", 3, 50, 47],
            ["REJECT", "IN", 3, 0, 3],
        ]);
        expect(movements.every((m) => m.reason === "Reject FG" && m.created_by === ACTOR)).toBe(true);
        expect(result.map((r) => r.movement_id)).toEqual(movements.map((m) => m.id));
    });

    test("posts a two-sided transfer between locations atomically", async () => {
        await seedFG(ids.whA, "GOOD", 10);
        await post([fgEntry(ids.whA, "GOOD", -4), fgEntry(ids.outlet, "GOOD", 4)]);
        expect(await fgQty(ids.whA, "GOOD")).toBe(6);
        expect(await fgQty(ids.outlet, "GOOD")).toBe(4);
    });

    test("does not touch other conditions at the same location", async () => {
        await seedFG(ids.whA, "GOOD", 20);
        await seedFG(ids.whA, "REJECT", 5);
        await post([fgEntry(ids.whA, "GOOD", 7)]);
        expect(await fgQty(ids.whA, "GOOD")).toBe(27);
        expect(await fgQty(ids.whA, "REJECT")).toBe(5);
    });

    test("stores the document, correction, and idempotency references on the movement", async () => {
        await seedFG(ids.whA, "GOOD", 5);
        const original = await prisma.stockMovement.create({ data: {
            entity_type: "FG", entity_id: ids.fg, item_id: ids.fg, location_id: ids.whA, period_month: month("2026-10"),
            type: "IN", qty: 5, qty_before: 0, qty_after: 5, reason: "seed", created_by: ACTOR,
        } });
        const ctx = { ...context(), correction_of_id: original.id, idempotency: { scope: "TEST_SCOPE:actor", key: crypto.randomUUID(), request_hash: "a".repeat(64) } };
        const [posting] = await post([fgEntry(ids.whA, "GOOD", 1)], ctx);
        const movement = await prisma.stockMovement.findUniqueOrThrow({ where: { id: posting!.movement_id } });
        expect(movement.correction_of_id).toBe(original.id);
        expect(movement.idempotency_scope).toBe("TEST_SCOPE:actor");
        expect(movement.idempotency_key).toBe(ctx.idempotency.key);
        expect(movement.request_hash).toBe("a".repeat(64));
        expect(movement.posting_group_id).toBe(ctx.posting_group_id);
    });
});

describe("postStockEntries — guards and rollback", () => {
    test("rejects an OUT larger than the condition balance without any change", async () => {
        await seedFG(ids.whA, "GOOD", 2);
        await expect(post([fgEntry(ids.whA, "GOOD", -3), fgEntry(ids.whA, "REJECT", 3)])).rejects.toMatchObject({ code: "STOCK_INSUFFICIENT", statusCode: 400 });
        expect(await fgQty(ids.whA, "GOOD")).toBe(2);
        expect(await fgQty(ids.whA, "REJECT")).toBeNull();
        expect(await prisma.stockMovement.count({ where: { created_by: ACTOR } })).toBe(0);
    });

    test("rolls back the first side when the second side fails", async () => {
        await seedFG(ids.whA, "GOOD", 10);
        await expect(post([fgEntry(ids.whA, "GOOD", 5), fgEntry(ids.whB, "GOOD", -5)])).rejects.toMatchObject({ code: "STOCK_INSUFFICIENT" });
        expect(await fgQty(ids.whA, "GOOD")).toBe(10);
        expect(await fgQty(ids.whB, "GOOD")).toBeNull();
    });

    test("rolls back the posting when the caller fails later in the same transaction", async () => {
        await seedFG(ids.whA, "GOOD", 10);
        await expect(prisma.$transaction(async (tx) => {
            await postStockEntries(tx, [fgEntry(ids.whA, "GOOD", -3), fgEntry(ids.whA, "REJECT", 3)], context());
            throw new Error("caller audit failed");
        })).rejects.toThrow("caller audit failed");
        expect(await fgQty(ids.whA, "GOOD")).toBe(10);
        expect(await fgQty(ids.whA, "REJECT")).toBeNull();
        expect(await prisma.stockMovement.count({ where: { created_by: ACTOR } })).toBe(0);
    });

    // Item master: an FG-only item takes HOLD only in a QC_INCOMING warehouse (422 STOCK_HOLD_NOT_ALLOWED);
    // the FG view of an item that also has the RM role still never posts HOLD (400 STOCK_CONDITION_INVALID).
    test("rejects HOLD for FG", async () => {
        await expect(post([fgEntry(ids.whA, "HOLD", 1)])).rejects.toMatchObject({ code: "STOCK_HOLD_NOT_ALLOWED", statusCode: 422 });
        await expect(post([{ ...fgEntry(ids.whA, "HOLD", 1), entity_id: ids.dual }])).rejects.toMatchObject({ code: "STOCK_CONDITION_INVALID", statusCode: 400 });
    });

    test("rejects a zero delta, an FG fraction, and an RM delta with more than two decimals", async () => {
        await expect(post([fgEntry(ids.whA, "GOOD", 0)])).rejects.toThrow();
        await expect(post([fgEntry(ids.whA, "GOOD", 1.5)])).rejects.toMatchObject({ code: "STOCK_QTY_NOT_WHOLE", statusCode: 422 });
        await expect(post([rmEntry(ids.whA, "GOOD", "0.005")])).rejects.toThrow();
        await expect(post([])).rejects.toThrow();
        expect(await prisma.stockMovement.count({ where: { created_by: ACTOR } })).toBe(0);
    });

    test("keeps RM two-decimal precision without float drift", async () => {
        await post([rmEntry(ids.whA, "GOOD", "0.1")]);
        await post([rmEntry(ids.whA, "GOOD", "0.2")]);
        expect(await rmQty(ids.whA, "GOOD")).toBe("0.30");
        await post([rmEntry(ids.whA, "GOOD", "-0.30")]);
        expect(await rmQty(ids.whA, "GOOD")).toBe("0.00");
        await expect(post([rmEntry(ids.whA, "GOOD", "-0.01")])).rejects.toMatchObject({ code: "STOCK_INSUFFICIENT" });
    });

    test("supports RM HOLD and REJECT conditions", async () => {
        await post([rmEntry(ids.whA, "HOLD", "12.5")]);
        await post([rmEntry(ids.whA, "HOLD", "-2.5"), rmEntry(ids.whA, "REJECT", "2.5")]);
        expect(await rmQty(ids.whA, "HOLD")).toBe("10.00");
        expect(await rmQty(ids.whA, "REJECT")).toBe("2.50");
        expect(await rmQty(ids.whA, "GOOD")).toBeNull();
    });
});

describe("postStockEntries — periods", () => {
    test("opens a backdated month from the latest earlier balance and propagates to later rows", async () => {
        await seedFG(ids.whA, "GOOD", 10, "2026-08");
        await seedFG(ids.whA, "GOOD", 4, "2026-10");
        await seedFG(ids.whA, "REJECT", 9, "2026-10");

        const [posting] = await post([fgEntry(ids.whA, "GOOD", 3, "2026-09")]);
        expect(posting!.qty_before.toNumber()).toBe(10);
        expect(posting!.qty_after.toNumber()).toBe(13);
        expect(await fgQty(ids.whA, "GOOD", "2026-08")).toBe(10);
        expect(await fgQty(ids.whA, "GOOD", "2026-09")).toBe(13);
        expect(await fgQty(ids.whA, "GOOD", "2026-10")).toBe(7);
        expect(await fgQty(ids.whA, "REJECT", "2026-10")).toBe(9);
    });

    test("rejects a backdated OUT that makes a later period negative", async () => {
        await seedFG(ids.whA, "GOOD", 10, "2026-08");
        await seedFG(ids.whA, "GOOD", 2, "2026-10");
        await expect(post([fgEntry(ids.whA, "GOOD", -3, "2026-08")])).rejects.toMatchObject({ code: "STOCK_INSUFFICIENT" });
        expect(await fgQty(ids.whA, "GOOD", "2026-08")).toBe(10);
        expect(await fgQty(ids.whA, "GOOD", "2026-10")).toBe(2);
    });

    test("carries a balance forward into a month without its own row", async () => {
        await seedFG(ids.whA, "GOOD", 8, "2026-07");
        const [posting] = await post([fgEntry(ids.whA, "GOOD", -8, "2026-10")]);
        expect(posting!.qty_before.toNumber()).toBe(8);
        expect(await fgQty(ids.whA, "GOOD", "2026-10")).toBe(0);
        expect(await fgQty(ids.whA, "GOOD", "2026-07")).toBe(8);
    });
});

describe("postStockEntries — concurrency", () => {
    test("serializes two concurrent first-row postings without losing a delta", async () => {
        const results = await Promise.all([
            post([rmEntry(ids.whA, "GOOD", 5)]),
            post([rmEntry(ids.whA, "GOOD", 7)]),
        ]);
        expect(await rmQty(ids.whA, "GOOD")).toBe("12.00");
        const befores = results.map(([r]) => r!.qty_before.toNumber()).sort((a, b) => a - b);
        expect(befores[0]).toBe(0);
        expect([5, 7]).toContain(befores[1]!);
        expect(await prisma.stockMovement.count({ where: { created_by: ACTOR } })).toBe(2);
    });

    test("allows only one of two concurrent OUT postings that exceed the balance together", async () => {
        await seedFG(ids.whA, "GOOD", 50);
        const settled = await Promise.allSettled([
            post([fgEntry(ids.whA, "GOOD", -30), fgEntry(ids.whA, "REJECT", 30)]),
            post([fgEntry(ids.whA, "GOOD", -30), fgEntry(ids.whA, "REJECT", 30)]),
        ]);
        expect(settled.filter((s) => s.status === "fulfilled")).toHaveLength(1);
        const failure = settled.find((s) => s.status === "rejected");
        expect(failure?.status === "rejected" && failure.reason).toMatchObject({ code: "STOCK_INSUFFICIENT" });
        expect(await fgQty(ids.whA, "GOOD")).toBe(20);
        expect(await fgQty(ids.whA, "REJECT")).toBe(30);
    });

    test("does not deadlock on opposite transfers", async () => {
        await seedFG(ids.whA, "GOOD", 10);
        await seedFG(ids.whB, "GOOD", 10);
        await Promise.all([
            post([fgEntry(ids.whA, "GOOD", -1), fgEntry(ids.whB, "GOOD", 1)]),
            post([fgEntry(ids.whB, "GOOD", -2), fgEntry(ids.whA, "GOOD", 2)]),
        ]);
        expect(await fgQty(ids.whA, "GOOD")).toBe(11);
        expect(await fgQty(ids.whB, "GOOD")).toBe(9);
    });
});

test("Prisma.Decimal deltas are accepted", async () => {
    await post([{ ...rmEntry(ids.whA, "GOOD", 0), delta: new Prisma.Decimal("1.25") }]);
    expect(await rmQty(ids.whA, "GOOD")).toBe("1.25");
});

describe("postStockEntries — first-row conflict (SEC-BE-03)", () => {
    // Deterministic race: the competing row appears after the ledger reads the locked rows and before
    // its INSERT. A second connection cannot do this here, because its foreign-key check waits for the
    // parent lock that the ledger holds; the proxy inserts the row in the same transaction instead.
    test("a first row that appears before the insert returns 409 STOCK_POSTING_CONFLICT", async () => {
        await expect(prisma.$transaction(async (tx) => {
            const racing = new Proxy(tx, {
                get(target, prop, receiver) {
                    const value = Reflect.get(target, prop, receiver);
                    if (prop !== "$executeRaw") return value;
                    return async (...args: Parameters<typeof tx.$executeRaw>) => {
                        const [query] = args;
                        const text = Array.isArray(query) ? query.join("") : String(query);
                        if (text.includes("INSERT INTO")) {
                            await target.itemStock.create({ data: { item_id: ids.fg, location_id: ids.whA, stock_condition: "GOOD", period_month: month("2026-10"), qty: 1 } });
                        }
                        return target.$executeRaw(...args);
                    };
                },
            });
            await postStockEntries(racing, [fgEntry(ids.whA, "GOOD", 5)], context());
        })).rejects.toMatchObject({ statusCode: 409, code: "STOCK_POSTING_CONFLICT" });
        expect(await fgQty(ids.whA, "GOOD")).toBeNull();
        expect(await prisma.stockMovement.count({ where: { created_by: ACTOR } })).toBe(0);
    });
});

describe("postStockEntries — integration options (stock documents)", () => {
    const allow = (ctx = context()) => ({ ...ctx, negativeBalance: "allow" as const });
    const keyed = (entry: StockPostingEntry, key = crypto.randomUUID()): StockPostingEntry => ({ ...entry, idempotency_key: key });
    const scoped = (ctx = context()) => ({ ...ctx, idempotency_scope: "integration:stock-ledger-test" });

    // Records the stockMovement delegate calls of a real transaction client.
    function countingTx(tx: Prisma.TransactionClient, calls: string[]): Prisma.TransactionClient {
        return new Proxy(tx, {
            get(target, prop) {
                const value: unknown = Reflect.get(target, prop);
                if (prop !== "stockMovement" || typeof value !== "object" || value === null) return value;
                return new Proxy(value, {
                    get(delegate, method) {
                        const fn: unknown = Reflect.get(delegate, method);
                        if (typeof fn !== "function") return fn;
                        return (...args: unknown[]) => {
                            calls.push(String(method));
                            return (fn as (...input: unknown[]) => unknown).apply(delegate, args);
                        };
                    },
                });
            },
        });
    }

    test("lets a GOOD balance go negative only with negativeBalance allow", async () => {
        await expect(post([fgEntry(ids.outlet, "GOOD", -2)])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await fgQty(ids.outlet, "GOOD")).toBeNull();

        const [posting] = await post([fgEntry(ids.outlet, "GOOD", -2)], allow());

        expect(posting!.qty_after.toNumber()).toBe(-2);
        expect(await fgQty(ids.outlet, "GOOD")).toBe(-2);
        const movement = await prisma.stockMovement.findUniqueOrThrow({ where: { id: posting!.movement_id } });
        expect([movement.type, movement.qty.toNumber(), movement.qty_before.toNumber(), movement.qty_after.toNumber()]).toEqual(["OUT", 2, 0, -2]);
    });

    test("an ERP posting that would leave -1 still fails on a negative balance", async () => {
        await post([fgEntry(ids.outlet, "GOOD", -2)], allow());

        await expect(post([fgEntry(ids.outlet, "GOOD", 1)])).rejects.toMatchObject({ code: "STOCK_INSUFFICIENT" });
        expect(await fgQty(ids.outlet, "GOOD")).toBe(-2);
        await post([fgEntry(ids.outlet, "GOOD", 2)]);
        expect(await fgQty(ids.outlet, "GOOD")).toBe(0);
    });

    // Item master IM8/IM11: one balance per item, so "allow" lifts the guard for GOOD of any view; HOLD and REJECT stay nonnegative.
    test("allow keeps REJECT and HOLD balances nonnegative", async () => {
        await expect(post([fgEntry(ids.outlet, "REJECT", -1)], allow())).rejects.toMatchObject({ code: "STOCK_INSUFFICIENT" });
        await expect(post([rmEntry(ids.whA, "HOLD", -1)], allow())).rejects.toMatchObject({ code: "STOCK_INSUFFICIENT" });
        await expect(post([rmEntry(ids.whA, "REJECT", -1)], allow())).rejects.toMatchObject({ code: "STOCK_INSUFFICIENT" });
        expect(await fgQty(ids.outlet, "REJECT")).toBeNull();
        expect(await rmQty(ids.whA, "HOLD")).toBeNull();
        expect(await rmQty(ids.whA, "REJECT")).toBeNull();
    });

    test("allow moves a later month below zero with a backdated sale", async () => {
        await seedFG(ids.outlet, "GOOD", 2, "2026-11");

        await post([fgEntry(ids.outlet, "GOOD", -3, "2026-10")], allow());

        expect(await fgQty(ids.outlet, "GOOD", "2026-10")).toBe(-3);
        expect(await fgQty(ids.outlet, "GOOD", "2026-11")).toBe(-1);
    });

    test("stores one idempotency key per entry under the context scope", async () => {
        const entries = [keyed(fgEntry(ids.outlet, "GOOD", -1)), keyed(fgEntry(ids.outlet, "GOOD", 3))];

        const result = await post(entries, scoped(allow()));

        const movements = await prisma.stockMovement.findMany({ where: { id: { in: result.map((r) => r.movement_id) } } });
        expect(new Set(movements.map((m) => m.idempotency_key))).toEqual(new Set(entries.map((e) => e.idempotency_key!)));
        expect(movements.every((m) => m.idempotency_scope === "integration:stock-ledger-test" && m.request_hash === null)).toBe(true);
    });

    test("refuses keys without a scope, a scope without keys, and both idempotency forms", async () => {
        const single = { scope: "TEST_SCOPE:actor", key: crypto.randomUUID(), request_hash: "a".repeat(64) };
        await expect(post([keyed(fgEntry(ids.outlet, "GOOD", 1))])).rejects.toBeInstanceOf(RangeError);
        await expect(post([fgEntry(ids.outlet, "GOOD", 1)], scoped())).rejects.toBeInstanceOf(RangeError);
        await expect(post([keyed(fgEntry(ids.outlet, "GOOD", 1))], { ...scoped(), idempotency: single })).rejects.toBeInstanceOf(RangeError);
        expect(await fgQty(ids.outlet, "GOOD")).toBeNull();
    });

    test("a reused key fails the posting with a unique error and changes no balance", async () => {
        const key = crypto.randomUUID();
        await post([keyed(fgEntry(ids.outlet, "GOOD", 5), key)], scoped());

        await expect(post([keyed(fgEntry(ids.outlet, "GOOD", 1)), keyed(fgEntry(ids.outlet, "GOOD", 2), key)], scoped()))
            .rejects.toMatchObject({ code: "P2002" });
        expect(await fgQty(ids.outlet, "GOOD")).toBe(5);
    });

    test("inserts 200 movements in one call, in key order, and returns them in input order", async () => {
        const entries = Array.from({ length: 200 }, () => keyed(fgEntry(ids.outlet, "GOOD", 1)));
        const calls: string[] = [];

        const result = await prisma.$transaction((tx) => postStockEntries(countingTx(tx, calls), entries, scoped()));

        expect(calls).toEqual(["createManyAndReturn"]);
        expect(result.map((r) => r.entry)).toEqual(entries);
        expect(result.map((r) => r.qty_after.toNumber())).toEqual(entries.map((_, index) => index + 1));
        const movements = await prisma.stockMovement.findMany({ where: { id: { in: result.map((r) => r.movement_id) } }, orderBy: { id: "asc" } });
        const keys = entries.map((e) => e.idempotency_key!);
        expect(movements.map((m) => m.idempotency_key)).toEqual([...keys].sort());
        const keyById = new Map(movements.map((m) => [m.id, m.idempotency_key]));
        expect(result.map((r) => keyById.get(r.movement_id))).toEqual(keys);
        expect(await fgQty(ids.outlet, "GOOD")).toBe(200);
    }, 30_000);
});

// Item master T2/T7: fg_stocks (int4) is gone; item_stocks.qty is Decimal(18,2) (D07, IM8), so the limit is the
// largest whole Decimal(18,2) value for an FG-role item (IM9). Values pass as strings: they exceed a safe JS integer.
describe("postStockEntries — FG balance range (security review F1)", () => {
    const WHOLE_MAX = "9999999999999999";
    const outOfRange = { statusCode: 400, code: "STOCK_QTY_OUT_OF_RANGE" };
    const fgQtyText = async (stock_condition: StockCondition, period = "2026-10") => {
        const row = await prisma.itemStock.findUnique({
            where: { item_stock_period_unique: { item_id: ids.fg, location_id: ids.outlet, stock_condition, period_month: month(period) } },
        });
        return row ? new Prisma.Decimal(row.qty).toFixed(0) : null;
    };
    const fgText = (delta: string, period = "2026-10"): StockPostingEntry => ({ ...fgEntry(ids.outlet, "GOOD", 1, period), delta });

    test("refuses an FG balance above the Decimal(18,2) range and keeps the balance", async () => {
        await prisma.itemStock.create({ data: { item_id: ids.fg, location_id: ids.outlet, stock_condition: "GOOD", period_month: month("2026-10"), qty: "9999999999999998" } });

        await post([fgEntry(ids.outlet, "GOOD", 1)]);
        await expect(post([fgEntry(ids.outlet, "GOOD", 1)])).rejects.toMatchObject(outOfRange);

        expect(await fgQtyText("GOOD")).toBe(WHOLE_MAX);
    });

    test("refuses a backdated posting that moves a later month out of range", async () => {
        await prisma.itemStock.create({ data: { item_id: ids.fg, location_id: ids.outlet, stock_condition: "GOOD", period_month: month("2026-11"), qty: WHOLE_MAX } });

        await expect(post([fgEntry(ids.outlet, "GOOD", 1, "2026-10")])).rejects.toMatchObject(outOfRange);

        expect(await fgQtyText("GOOD", "2026-10")).toBeNull();
        expect(await fgQtyText("GOOD", "2026-11")).toBe(WHOLE_MAX);
    });

    test("refuses a negative GOOD balance below the Decimal(18,2) range with negativeBalance allow", async () => {
        const allow = { ...context(), negativeBalance: "allow" as const };
        await post([fgText(`-${WHOLE_MAX}`)], allow);

        await expect(post([fgEntry(ids.outlet, "GOOD", -1)], { ...context(), negativeBalance: "allow" })).rejects.toMatchObject(outOfRange);

        expect(await fgQtyText("GOOD")).toBe(`-${WHOLE_MAX}`);
    });
});

describe("postStockEntries — uppercase idempotency keys (CODE review r1 A-F1)", () => {
    const upper = () => crypto.randomUUID().toUpperCase();

    test("per-entry keys in uppercase post, are stored in lowercase, and keep input order", async () => {
        const entries = [upper(), upper(), upper()].map((key, index) => ({ ...fgEntry(ids.outlet, "GOOD", index + 1), idempotency_key: key }));

        const result = await post(entries, { ...context(), idempotency_scope: "integration:stock-ledger-test" });

        const movements = await prisma.stockMovement.findMany({ where: { id: { in: result.map((r) => r.movement_id) } } });
        const keyById = new Map(movements.map((m) => [m.id, m.idempotency_key]));
        expect(result.map((r) => keyById.get(r.movement_id))).toEqual(entries.map((e) => e.idempotency_key.toLowerCase()));
        expect(await fgQty(ids.outlet, "GOOD")).toBe(6);
    });

    test("a single-entry adjustment key in uppercase posts", async () => {
        const key = upper();

        const [posting] = await post([fgEntry(ids.outlet, "GOOD", 2)], { ...context(), idempotency: { scope: "TEST_SCOPE:actor", key, request_hash: "a".repeat(64) } });

        const movement = await prisma.stockMovement.findUniqueOrThrow({ where: { id: posting!.movement_id } });
        expect(movement.idempotency_key).toBe(key.toLowerCase());
    });
});

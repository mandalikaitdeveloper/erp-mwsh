import { afterAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { QueryItemStockConditionSchema } from "@erp/shared/warehouse/item-stock/condition/condition.schema";
import prisma from "../../../../config/prisma.js";
import { create, detail, list, reverse } from "../../../../modules/application/warehouse/item-stock/condition/condition.service.js";
import type { ItemStockSnapshotClient } from "../../../../modules/application/warehouse/item-stock/stock/stock-read.shared.js";
import {
    REJECT_ACTOR,
    cleanupRejects,
    newRejectFixture,
    postNovemberReject,
    rejectBody,
    reverseBody,
    type RejectFixture,
} from "./condition.fixture.js";

// Snapshot tests of the Riwayat Reject reads (flow.md → Reads; api.md → Behavior rules; L389). The client hooks the
// transaction the way stock.read-tx.test.ts does. Each read is one read-only RepeatableRead transaction with the
// 30 s statement timeout, and it runs a fixed number of statements (D09).

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
const LIST_OPERATIONS = 4; // 2 SET statements of beginItemStockRead, the count, and the page.
const DETAIL_OPERATIONS = 5; // 2 SET statements, the document by slug, the document with its links, and the movements.

type TxOptions = { isolationLevel?: Prisma.TransactionIsolationLevel; maxWait?: number; timeout?: number };
type Spy = (model: string, method: string) => Promise<void>;
type Counter = { transactions: number; isolation: unknown[]; operations: number };

const MODELS = new Set(["itemStockConditionDocument", "itemStockMovement", "itemStockDocumentAttachment"]);
const newCounter = (): Counter => ({ transactions: 0, isolation: [], operations: 0 });

// Counts every statement of the read: the raw statements and the model calls of the three document tables.
function countingModel(delegate: object, model: string, counter: Counter, spy?: Spy): object {
    return new Proxy(delegate, {
        get(target, method) {
            const value: unknown = Reflect.get(target, method, target);
            if (typeof value !== "function") return value;
            return async (...args: unknown[]) => {
                counter.operations += 1;
                const result = await (value as (...rest: unknown[]) => Promise<unknown>).apply(target, args);
                if (spy) await spy(model, String(method));
                return result;
            };
        },
    });
}

function countingTx(tx: Prisma.TransactionClient, counter: Counter, spy?: Spy): Prisma.TransactionClient {
    return new Proxy(tx, {
        get(target, key) {
            const value: unknown = Reflect.get(target, key, target);
            if (key === "$queryRaw" || key === "$executeRaw") {
                return (...args: unknown[]) => {
                    counter.operations += 1;
                    return (value as (...rest: unknown[]) => unknown).apply(target, args);
                };
            }
            if (typeof key === "string" && MODELS.has(key) && typeof value === "object" && value !== null) {
                return countingModel(value, key, counter, spy);
            }
            return typeof value === "function" ? (value as (...rest: unknown[]) => unknown).bind(target) : value;
        },
    }) as Prisma.TransactionClient;
}

// The read-only mark and the statement timeout of the transaction, read after the callback ran (the raw client, not counted).
async function settingsOf(tx: Prisma.TransactionClient): Promise<string[]> {
    const [readOnly] = await tx.$queryRaw<Array<{ value: string }>>`SELECT current_setting('transaction_read_only') AS value`;
    const [timeout] = await tx.$queryRaw<Array<{ value: string }>>`SELECT current_setting('statement_timeout') AS value`;
    return [readOnly!.value, timeout!.value];
}

function countingClient(counter: Counter, shown: string[] = [], spy?: Spy): ItemStockSnapshotClient {
    return {
        $transaction: (async (callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options: unknown) => {
            counter.transactions += 1;
            counter.isolation.push((options as TxOptions).isolationLevel);
            return prisma.$transaction(async (tx) => {
                const result = await callback(countingTx(tx, counter, spy));
                shown.push(...(await settingsOf(tx)));
                return result;
            }, options as TxOptions);
        }) as ItemStockSnapshotClient["$transaction"],
    };
}

let fixture: RejectFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    fixture = await newRejectFixture();
});

afterAll(async () => {
    setSystemTime();
    await cleanupRejects();
});

// Two FG reject documents for the list tests. The detail tests do not use them, so their balances stay at GOOD 10.
const twoRejects = async (): Promise<void> => {
    await create(rejectBody(fixture, { qty: 1 }), REJECT_ACTOR);
    await create(rejectBody(fixture, { qty: 2 }), REJECT_ACTOR);
};

describe("Riwayat Reject list runs in one read-only RepeatableRead snapshot (L389)", () => {
    test("the list runs in one read-only RepeatableRead transaction with a 30 s statement timeout", async () => {
        await twoRejects();
        const counter = newCounter();
        const shown: string[] = [];

        await list(QueryItemStockConditionSchema.parse({ search: "IRJ FG" }), countingClient(counter, shown));

        expect(counter.transactions).toBe(1);
        expect(counter.isolation).toEqual([Prisma.TransactionIsolationLevel.RepeatableRead]);
        expect(shown).toEqual(["on", "30s"]);
    });

    test("a document that commits while the list reads is not in the page of the same read", async () => {
        await twoRejects();
        let added = "";
        let fired = false;
        const spy: Spy = async (model, method) => {
            if (fired || model !== "itemStockConditionDocument" || method !== "count") return;
            fired = true;
            added = (await create(rejectBody(fixture, { qty: 1 }), REJECT_ACTOR)).document.document_number;
        };
        const params = QueryItemStockConditionSchema.parse({ search: "IRJ FG" });

        const result = await list(params, countingClient(newCounter(), [], spy));

        expect(added).not.toBe("");
        expect(result.total).toBe(2);
        expect(result.items).toHaveLength(2);
        expect(result.items.map((row) => row.document_number)).not.toContain(added);
        const later = await list(params);
        expect(later.total).toBe(3);
    });

    test("the statement count of the list is fixed: an empty page and a full page run the same statements", async () => {
        await twoRejects();
        const empty = newCounter();
        const full = newCounter();

        await list(QueryItemStockConditionSchema.parse({ search: "no-such-document" }), countingClient(empty));
        await list(QueryItemStockConditionSchema.parse({ search: "IRJ FG" }), countingClient(full));

        expect(empty.operations).toBe(LIST_OPERATIONS);
        expect(full.operations).toBe(LIST_OPERATIONS);
    });
});

describe("reject document page runs in one read-only RepeatableRead snapshot (L389)", () => {
    test("the detail runs in one read-only RepeatableRead transaction with a 30 s statement timeout", async () => {
        const original = await postNovemberReject(fixture, 4);
        const counter = newCounter();
        const shown: string[] = [];

        await detail(original.slug, countingClient(counter, shown));

        expect(counter.transactions).toBe(1);
        expect(counter.isolation).toEqual([Prisma.TransactionIsolationLevel.RepeatableRead]);
        expect(shown).toEqual(["on", "30s"]);
    });

    test("a reversal that commits while the detail reads is not in that read, so the page never shows REVERSED without its link", async () => {
        const original = await postNovemberReject(fixture, 4);
        let reversed = "";
        let fired = false;
        const spy: Spy = async (model, method) => {
            if (fired || model !== "itemStockConditionDocument" || method !== "findFirst") return;
            fired = true;
            reversed = (await reverse(original.slug, reverseBody(), REJECT_ACTOR)).document.document_number;
        };

        const { document } = await detail(original.slug, countingClient(newCounter(), [], spy));

        expect(reversed).not.toBe("");
        expect(document).toMatchObject({
            status: "POSTED",
            version: 1,
            reversed_by: null,
            balances: [
                { condition: "GOOD", before: 10, after: 6 },
                { condition: "REJECT", before: 0, after: 4 },
            ],
        });
        const { document: later } = await detail(original.slug);
        expect(later).toMatchObject({ status: "REVERSED", reversed_by: { document_number: reversed } });
    });

    test("the statement count of the detail is fixed", async () => {
        const original = await postNovemberReject(fixture, 4);
        const counter = newCounter();

        await detail(original.slug, countingClient(counter));

        expect(counter.operations).toBe(DETAIL_OPERATIONS);
    });
});

// The replay reads of create and reverse run before any other check (S11). Each one is one read-only RepeatableRead
// transaction (WB-F2, L389). This proves the transaction count and its isolation level. It does not prove the race itself.
// spyOn(prisma, "$transaction") does not intercept the PrismaClient 7 proxy, so the property is replaced and restored here.
// The replacement calls the original and records the options of each transaction.
async function recordTransactionOptions(run: () => Promise<unknown>): Promise<unknown[]> {
    const original = prisma.$transaction;
    const options: unknown[] = [];
    prisma.$transaction = ((fn: unknown, opts?: unknown) => {
        options.push(opts);
        return (original as (...args: unknown[]) => unknown).call(prisma, fn, opts);
    }) as typeof prisma.$transaction;
    try {
        await run();
    } finally {
        prisma.$transaction = original;
    }
    return options;
}

describe("the replay of an identical request runs in one read-only RepeatableRead transaction (WB-F2, L389)", () => {
    test("an identical create retry reads its first document in one RepeatableRead transaction", async () => {
        const body = rejectBody(fixture);
        const first = await create(body, REJECT_ACTOR);
        let again: Awaited<ReturnType<typeof create>> | undefined;

        const options = await recordTransactionOptions(async () => {
            again = await create(body, REJECT_ACTOR);
        });

        expect(again?.replayed).toBe(true);
        expect(again?.document.slug).toBe(first.document.slug);
        expect(options).toHaveLength(1);
        expect(options[0]).toMatchObject({ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    });

    test("an identical reverse retry reads its first reversal in one RepeatableRead transaction", async () => {
        const original = await postNovemberReject(fixture, 4);
        const body = reverseBody();
        const first = await reverse(original.slug, body, REJECT_ACTOR);
        let again: Awaited<ReturnType<typeof reverse>> | undefined;

        const options = await recordTransactionOptions(async () => {
            again = await reverse(original.slug, body, REJECT_ACTOR);
        });

        expect(again?.replayed).toBe(true);
        expect(again?.document.slug).toBe(first.document.slug);
        expect(options).toHaveLength(1);
        expect(options[0]).toMatchObject({ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    });
});

import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as countService from "../../../modules/application/warehouse/stock-opname/count/count.service.js";
import * as decisionService from "../../../modules/application/warehouse/stock-opname/decision/decision.service.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import { holdLock, lockWaiters, waitUntil } from "../../fixtures/race.js";
import { cleanupItemStock, newItem, newWarehouse, postStock } from "../stock/stock.fixture.js";
import { PERM, actorOf, cleanupOpnames, cleanupRbacFixtures, createItemOpnameRow, createPerson, type Person } from "./fixtures.js";

// Approve and post with extreme items (BR30, BR32; AC47, AC48, AB11, AB12). Real Postgres through the route. The approver confirms
// the number of extreme items; the server counts them again after the opname lock and refuses a different number with 422.

const PREFIX = "iosa";
const P = "iosa-";
const SBY = `${P}gfg-sby`;
const base = "/api/app/warehouse/stock-opname";
const all: WarehouseScope = { all: true };
const people = {} as Record<"pj" | "approver", Person>;
const tokens = {} as Record<"pj" | "approver", string>;
let warehouseId = "";

const tokenOf = (person: Person) => encryptAccess({ sub: person.id, role: "test", perms: person.perms, is_system: false, email: person.email });
const call = (path: string, token: string, body: unknown) =>
    app.request(path, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
type Body = ReturnType<typeof JSON.parse>;
const json = async (res: Response): Promise<Body> => res.json();
const key = () => crypto.randomUUID();

async function cleanup() {
    await cleanupOpnames(P);
    await cleanupItemStock(P);
}

beforeAll(async () => {
    await cleanupRbacFixtures(PREFIX);
    await cleanup();
    people.pj = await createPerson(PREFIX, "pj", ["warehouse:read", PERM.read, PERM.write]);
    people.approver = await createPerson(PREFIX, "approver", ["warehouse:read", PERM.read, PERM.approve]);
    tokens.pj = await tokenOf(people.pj);
    tokens.approver = await tokenOf(people.approver);
});
afterEach(cleanup);
afterAll(async () => {
    await cleanup();
    await cleanupRbacFixtures(PREFIX);
});

type Line = { key: string; system: number; counted: number };

// The balances equal the system quantity, so a post can write the differences. The header and lines are inserted directly.
async function seed(status: "COUNTED" | "WAITING_APPROVAL", tolerance: number, lines: Line[]) {
    warehouseId = await newWarehouse({ slug: SBY, name: "IOSA Gudang", types: ["FINISH_GOODS"] });
    const rows = [];
    for (const line of lines) {
        const itemId = await newItem("FG", `${P}${line.key}`, `IOSA ${line.key}`);
        await postStock(warehouseId, [{ itemId, itemType: "FG", delta: line.system }]);
        rows.push({ itemId, itemType: "FG" as const, systemQty: line.system, countedQty: line.counted, initialCountedQty: line.counted });
    }
    return createItemOpnameRow({ warehouseId, pjId: people.pj.id, status, tolerance, lines: rows, finishedAt: new Date() });
}

const statusOf = async (id: string) => (await prisma.stockOpname.findUniqueOrThrow({ where: { id } })).status;
const onHand = async () => (await prisma.itemStockBalance.findMany({ where: { warehouse_id: warehouseId }, orderBy: { item_id: "asc" } })).map((row) => Number(row.qty));
const movements = (id: string) => prisma.itemStockMovement.count({ where: { stock_opname_id: id } });

// Two extreme items (0 → 12995 is not stock-bound; 10 → 0 is −100 %) and one plain difference.
const TWO_EXTREME: Line[] = [{ key: "a", system: 10, counted: 0 }, { key: "b", system: 20, counted: 0 }, { key: "c", system: 10, counted: 9 }];

describe("POST approve with extreme items (BR32, AC47, AB11)", () => {
    test.each([["0", { extreme_confirmed_count: 0 }], ["1", { extreme_confirmed_count: 1 }], ["a guess of 99", { extreme_confirmed_count: 99 }], ["no field", {}]])(
        "AC47, AB11: confirmed count %s of 2 extreme items → 422 STOCK_OPNAME_EXTREME_UNCONFIRMED, nothing posts", async (_name, extra) => {
            const opname = await seed("WAITING_APPROVAL", 5, TWO_EXTREME);
            const before = await onHand();

            const res = await call(`${base}/${opname.slug}/approve`, tokens.approver, { idempotency_key: key(), ...extra });

            expect(res.status).toBe(422);
            expect((await json(res)).code).toBe("STOCK_OPNAME_EXTREME_UNCONFIRMED");
            expect(await statusOf(opname.id)).toBe("WAITING_APPROVAL");
            expect(await movements(opname.id)).toBe(0);
            expect(await onHand()).toEqual(before);
        });

    test("AC47: confirmed count 2 of 2 extreme items posts", async () => {
        const opname = await seed("WAITING_APPROVAL", 5, TWO_EXTREME);

        const res = await call(`${base}/${opname.slug}/approve`, tokens.approver, { idempotency_key: key(), extreme_confirmed_count: 2 });

        expect(res.status).toBe(200);
        expect((await json(res)).data).toMatchObject({ status: "POSTED", replayed: false });
        expect(await movements(opname.id)).toBe(3);
    });

    test.each([["without the field", {}], ["with 0", { extreme_confirmed_count: 0 }]])("AC48: 0 extreme items, approve %s posts", async (_name, extra) => {
        const opname = await seed("WAITING_APPROVAL", 5, [{ key: "a", system: 10, counted: 8 }]);

        const res = await call(`${base}/${opname.slug}/approve`, tokens.approver, { idempotency_key: key(), ...extra });

        expect(res.status).toBe(200);
        expect((await json(res)).data.status).toBe("POSTED");
    });

    test("a confirmed count of 1 on 0 extreme items answers 422 (the number must be equal)", async () => {
        const opname = await seed("WAITING_APPROVAL", 5, [{ key: "a", system: 10, counted: 8 }]);

        const res = await call(`${base}/${opname.slug}/approve`, tokens.approver, { idempotency_key: key(), extreme_confirmed_count: 1 });

        expect(res.status).toBe(422);
        expect(await statusOf(opname.id)).toBe("WAITING_APPROVAL");
    });

    test("S11: a replay with the same key and count answers replayed; another count answers 409 IDEMPOTENCY_CONFLICT", async () => {
        const opname = await seed("WAITING_APPROVAL", 5, TWO_EXTREME);
        const replayKey = key();
        const first = await call(`${base}/${opname.slug}/approve`, tokens.approver, { idempotency_key: replayKey, extreme_confirmed_count: 2 });

        const same = await call(`${base}/${opname.slug}/approve`, tokens.approver, { idempotency_key: replayKey, extreme_confirmed_count: 2 });
        const other = await call(`${base}/${opname.slug}/approve`, tokens.approver, { idempotency_key: replayKey, extreme_confirmed_count: 1 });
        const missing = await call(`${base}/${opname.slug}/approve`, tokens.approver, { idempotency_key: replayKey });

        expect(first.status).toBe(200);
        expect(same.status).toBe(200);
        expect((await json(same)).data.replayed).toBe(true);
        expect(other.status).toBe(409);
        expect((await json(other)).code).toBe("IDEMPOTENCY_CONFLICT");
        expect(missing.status).toBe(409);
        expect(await movements(opname.id)).toBe(3);
    });
});

describe("post of an opname with an extreme item (BR30, AB12)", () => {
    test("AB12: the PJ posts a stale COUNTED opname that holds an extreme item → 409 STOCK_OPNAME_STATUS_CONFLICT, nothing posts", async () => {
        const opname = await seed("COUNTED", 100, [{ key: "a", system: 10, counted: 0 }]);
        const before = await onHand();

        await expect(decisionService.post(opname.slug, { idempotency_key: key() }, actorOf(people.pj), all))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_STATUS_CONFLICT" });

        expect(await statusOf(opname.id)).toBe("COUNTED");
        expect(await movements(opname.id)).toBe(0);
        expect(await onHand()).toEqual(before);
    });

    test("the PJ posts a COUNTED opname with no extreme item", async () => {
        const opname = await seed("COUNTED", 100, [{ key: "a", system: 10, counted: 8 }]);

        const result = await decisionService.post(opname.slug, { idempotency_key: key() }, actorOf(people.pj), all);

        expect(result.status).toBe("POSTED");
    });
});

describe("a correction races an approve under the opname lock (rule 11, L381)", () => {
    test("the correction that makes an item extreme runs first; the approve with the old count then answers 422", async () => {
        // One item outside the tolerance, none extreme: the approver loaded the opname with 0 extreme items.
        const opname = await seed("WAITING_APPROVAL", 5, [{ key: "a", system: 10, counted: 8 }]);
        const line = await prisma.stockOpnameItem.findFirstOrThrow({ where: { stock_opname_id: opname.id } });
        const holder = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM stock_opnames WHERE id = ${opname.id}::uuid FOR UPDATE`; });
        let correctionDone = false;
        let approveDone = false;
        const settle = <T,>(promise: Promise<T>) => promise.then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));

        const correction = settle(countService.correct(
            opname.slug, { idempotency_key: key(), reason: "Hitung ulang rak A", items: [{ line_id: line.id, counted_qty: 0 }] }, actorOf(people.pj), all,
        )).then((result) => { correctionDone = true; return result; });
        let approve: Promise<unknown> = Promise.resolve(null);
        try {
            await waitUntil(async () => correctionDone || (await lockWaiters()) >= 1, "the correction waiting on the held lock");
            approve = settle(decisionService.approve(opname.slug, { idempotency_key: key(), extreme_confirmed_count: 0 }, actorOf(people.approver), all))
                .then((result) => { approveDone = true; return result; });
            await waitUntil(async () => correctionDone || approveDone || (await lockWaiters()) >= 2, "both calls waiting on the held lock");
        } finally {
            await holder.release();
        }
        const corrected = await correction;
        const approved = await approve as { ok: boolean; error?: unknown };

        expect(corrected.ok).toBe(true);
        expect(approved.ok).toBe(false);
        expect(approved.error).toMatchObject({ statusCode: 422, code: "STOCK_OPNAME_EXTREME_UNCONFIRMED" });
        expect(await statusOf(opname.id)).toBe("WAITING_APPROVAL");
        expect(await movements(opname.id)).toBe(0);
    });
});

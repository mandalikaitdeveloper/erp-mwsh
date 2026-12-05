import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import {
    ResponseItemStockOutletConditionDocumentSchema,
    ResponseItemStockOutletConditionSchema,
} from "@erp/shared/warehouse/item-stock/outlet/outlet.schema";
import prisma from "../../../../config/prisma.js";
import { jakartaToday } from "../../../../lib/outlet-safety-stock.js";
import { create as createWarehouseCondition } from "../../../../modules/application/warehouse/item-stock/condition/condition.service.js";
import {
    createCondition,
    detailCondition,
    reverseCondition,
} from "../../../../modules/application/warehouse/item-stock/outlet/outlet.service.js";
import { holdLock, waitForLockWaiters } from "../../../fixtures/race.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../setup.js";
import { cleanupItemStock, get, newItem, newWarehouse, post, postStock, tokenWith } from "../stock.fixture.js";
import { cleanupOutletStock, newOutlet, postOutletStock, setOutletReserved } from "./outlet.fixture.js";

// The condition move GOOD to RETURN at an outlet and its reversal (api.md → S7f delta; flow.md → S7f Entries per write; README BR76, BR80, BR82;
// AC153, AC154, AC155, AC160). Real Postgres and the item ledger. The document reuses item_stock_condition_documents with outlet_id set;
// the number prefixes are IRT (move) and IRR (reversal), counted by the Jakarta month of the posting.

const P = "ioc2-";
const BASE = "/api/app/warehouse/item-stock/outlet";
const READ = "outlet:item-stock:read";
const RETURN_KEY = "outlet:item-stock:return";
const ACTOR = { id: TEST_STAFF_ID, email: "outlet-condition@test.local" };
const OTHER_ACTOR = { id: TEST_SUPERADMIN_ID, email: "outlet-condition-2@test.local" };
const NUMBER = (prefix: string) => new RegExp(`^${prefix}-\\d{6}-\\d{5}$`);

let gor30: string;
let rmAlc: string;

const today = () => jakartaToday(new Date());
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

const moveBody = (outletSlug: string, over: Record<string, unknown> = {}) => ({
    item_id: gor30,
    outlet_slug: outletSlug,
    occurred_on: today(),
    qty: 2,
    reason: "Kemasan penyok",
    idempotency_key: randomUUID(),
    ...over,
});
const reverseBody = (version: number, over: Record<string, unknown> = {}) => ({
    expected_version: version,
    reason: "Salah pindah",
    idempotency_key: randomUUID(),
    ...over,
});

const balance = async (outletId: string, condition: "GOOD" | "RETURN") =>
    Number((await prisma.itemStockBalance.findFirst({ where: { item_id: gor30, outlet_id: outletId, stock_condition: condition } }))?.qty ?? 0);
const documents = (outletId: string) => prisma.itemStockConditionDocument.count({ where: { outlet_id: outletId } });
const logCount = (text: string) => prisma.loggingActivity.count({ where: { activity: "CREATE", description: { contains: text } } });

// A fresh outlet with GOOD stock per test, so a test reads no balance of another test.
async function outletWith(tag: string, good = 5, returned = 0) {
    const outlet = await newOutlet(P, `${tag}-${randomUUID().slice(0, 6)}`);
    const lines = [{ itemId: gor30, delta: good }, ...(returned > 0 ? [{ itemId: gor30, condition: "RETURN" as const, delta: returned }] : [])];
    await postOutletStock(outlet.id, lines);
    return outlet;
}

beforeAll(async () => {
    await cleanupOutletStock(P);
    await cleanupItemStock(P);
    await prisma.stockDocumentSequence.deleteMany({ where: { document_type: { in: ["IRT", "IRR"] } } });
    gor30 = await newItem("FG", `${P}gor-30`, "IOC2 GOR 30");
    rmAlc = await newItem("RM", `${P}rm-alc`, "IOC2 RM Alc");
});

afterAll(async () => {
    await cleanupOutletStock(P);
    await cleanupItemStock(P);
});

describe("createCondition (BR80)", () => {
    test("AC153: a move of 2 from GOOD 5 leaves GOOD 3 and RETURN 2, and the document is POSTED", async () => {
        const outlet = await outletWith("move");

        const { document, replayed } = await createCondition(moveBody(outlet.slug), ACTOR);

        expect(replayed).toBe(false);
        expect(ResponseItemStockOutletConditionDocumentSchema.safeParse(document).success).toBe(true);
        expect(document).toMatchObject({
            status: "POSTED",
            operation: "RECLASSIFY",
            version: 1,
            from_condition: "GOOD",
            to_condition: "RETURN",
            qty: 2,
            reason: "Kemasan penyok",
            created_by: ACTOR.email,
            occurred_on: today(),
            item: { id: gor30, sku: `${P}gor-30` },
            outlet: { slug: outlet.slug, name: outlet.name },
            reversal_of: null,
            reversed_by: null,
            balances: [{ condition: "GOOD", before: 5, after: 3 }, { condition: "RETURN", before: 0, after: 2 }],
        });
        expect(document.document_number).toMatch(NUMBER("IRT"));
        expect(await balance(outlet.id, "GOOD")).toBe(3);
        expect(await balance(outlet.id, "RETURN")).toBe(2);
    });

    test("the two movements share the document as posting group and condition document, at the outlet", async () => {
        const outlet = await outletWith("rows");

        const { document } = await createCondition(moveBody(outlet.slug, { qty: 3 }), ACTOR);

        const row = await prisma.itemStockConditionDocument.findFirstOrThrow({ where: { slug: document.slug } });
        expect(row).toMatchObject({ outlet_id: outlet.id, warehouse_id: null, item_type: "FG" });
        const movements = await prisma.itemStockMovement.findMany({ where: { condition_document_id: row.id }, orderBy: { id: "asc" } });
        expect(movements).toHaveLength(2);
        expect(movements.map((m) => `${m.stock_condition}:${m.movement_type}:${Number(m.qty)}`).sort()).toEqual(["GOOD:OUT:3", "RETURN:IN:3"]);
        for (const movement of movements) {
            expect(movement).toMatchObject({ outlet_id: outlet.id, warehouse_id: null, posting_group_id: row.id, actor: ACTOR.email });
            expect(movement.reason).toStartWith("Pindah kondisi FG IRT-");
        }
    });

    test("AC154: a move of 4 from GOOD 3 is refused and no balance, document, or movement changes", async () => {
        const outlet = await outletWith("short", 3);
        const movementsBefore = await prisma.itemStockMovement.count({ where: { outlet_id: outlet.id } });

        await expect(createCondition(moveBody(outlet.slug, { qty: 4 }), ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });

        expect(await balance(outlet.id, "GOOD")).toBe(3);
        expect(await balance(outlet.id, "RETURN")).toBe(0);
        expect(await documents(outlet.id)).toBe(0);
        expect(await prisma.itemStockMovement.count({ where: { outlet_id: outlet.id } })).toBe(movementsBefore);
    });

    test("a move of the whole GOOD balance leaves GOOD 0", async () => {
        const outlet = await outletWith("whole", 4);

        await createCondition(moveBody(outlet.slug, { qty: 4 }), ACTOR);

        expect(await balance(outlet.id, "GOOD")).toBe(0);
        expect(await balance(outlet.id, "RETURN")).toBe(4);
    });

    test("AC145: an RM item answers 400 STOCK_CONDITION_INVALID, a missing or trashed item 404, and nothing changes", async () => {
        const outlet = await outletWith("items");
        const trashed = await newItem("FG", `${P}gor-trash`, "IOC2 trash");
        await prisma.item.update({ where: { id: trashed }, data: { deleted_at: new Date() } });

        await expect(createCondition(moveBody(outlet.slug, { item_id: rmAlc }), ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_CONDITION_INVALID" });
        for (const id of [randomUUID(), trashed]) {
            await expect(createCondition(moveBody(outlet.slug, { item_id: id }), ACTOR)).rejects.toMatchObject({ statusCode: 404, code: "STOCK_ITEM_NOT_FOUND" });
        }

        expect(await documents(outlet.id)).toBe(0);
        expect(await balance(outlet.id, "GOOD")).toBe(5);
    });

    test("an unknown outlet answers 404, and an outlet in Trash answers 400 STOCK_LOCATION_INVALID", async () => {
        const trashed = await outletWith("trashed", 4);
        await prisma.outlet.update({ where: { id: trashed.id }, data: { deleted_at: new Date() } });

        await expect(createCondition(moveBody(`${P}nobody`), ACTOR)).rejects.toMatchObject({ statusCode: 404, code: "STOCK_LOCATION_NOT_FOUND" });
        await expect(createCondition(moveBody(trashed.slug), ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });
        await prisma.outlet.update({ where: { id: trashed.id }, data: { deleted_at: null } });

        expect(await documents(trashed.id)).toBe(0);
    });

    test("BR15: a date after today and a date older than 6 months answer 400 STOCK_DATE_INVALID", async () => {
        const outlet = await outletWith("dates");

        await expect(createCondition(moveBody(outlet.slug, { occurred_on: daysAgo(-3) }), ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_DATE_INVALID" });
        await expect(createCondition(moveBody(outlet.slug, { occurred_on: daysAgo(400) }), ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_DATE_INVALID" });

        expect(await documents(outlet.id)).toBe(0);
    });

    test("a document of an earlier day within 6 months keeps that date and posts now", async () => {
        const outlet = await outletWith("past");

        const { document } = await createCondition(moveBody(outlet.slug, { occurred_on: daysAgo(10) }), ACTOR);

        expect(document.occurred_on).toBe(daysAgo(10));
        expect(await balance(outlet.id, "RETURN")).toBe(2);
    });

    test("the notes are stored and an empty note is stored as null", async () => {
        const outlet = await outletWith("notes");

        const withNote = await createCondition(moveBody(outlet.slug, { notes: "Dus penyok di sudut" }), ACTOR);
        const blank = await createCondition(moveBody(outlet.slug, { notes: "" }), ACTOR);

        expect(withNote.document.notes).toBe("Dus penyok di sudut");
        expect(blank.document.notes).toBeNull();
    });
});

describe("createCondition idempotency (S11)", () => {
    test("an identical retry returns the first document with replayed true and posts nothing more", async () => {
        const outlet = await outletWith("replay");
        const request = moveBody(outlet.slug);

        const first = await createCondition(request, ACTOR);
        const second = await createCondition(request, ACTOR);

        expect(second.replayed).toBe(true);
        expect(second.document.slug).toBe(first.document.slug);
        expect(await documents(outlet.id)).toBe(1);
        expect(await balance(outlet.id, "RETURN")).toBe(2);
    });

    test("the same key with another payload answers 409 IDEMPOTENCY_CONFLICT", async () => {
        const outlet = await outletWith("conflict");
        const key = randomUUID();
        await createCondition(moveBody(outlet.slug, { idempotency_key: key }), ACTOR);

        await expect(createCondition(moveBody(outlet.slug, { idempotency_key: key, qty: 3 }), ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("the same key from another actor is a new request", async () => {
        const outlet = await outletWith("actor");
        const key = randomUUID();

        await createCondition(moveBody(outlet.slug, { idempotency_key: key }), ACTOR);
        const second = await createCondition(moveBody(outlet.slug, { idempotency_key: key }), OTHER_ACTOR);

        expect(second.replayed).toBe(false);
        expect(await balance(outlet.id, "RETURN")).toBe(4);
    });

    test("a retry still answers the first document after the outlet went to Trash", async () => {
        const outlet = await outletWith("later");
        const request = moveBody(outlet.slug);
        const first = await createCondition(request, ACTOR);
        await prisma.outlet.update({ where: { id: outlet.id }, data: { deleted_at: new Date() } });

        const retry = await createCondition(request, ACTOR);
        await prisma.outlet.update({ where: { id: outlet.id }, data: { deleted_at: null } });

        expect(retry.replayed).toBe(true);
        expect(retry.document.slug).toBe(first.document.slug);
    });

    test("two parallel identical requests post once", async () => {
        const outlet = await outletWith("parallel");
        const request = moveBody(outlet.slug, { qty: 3 });

        const results = await Promise.all([createCondition(request, ACTOR), createCondition(request, ACTOR)]);

        expect(results.map((result) => result.replayed).sort()).toEqual([false, true]);
        expect(await documents(outlet.id)).toBe(1);
        expect(await balance(outlet.id, "GOOD")).toBe(2);
        expect(await balance(outlet.id, "RETURN")).toBe(3);
    });
});

describe("detailCondition", () => {
    test("answers the document of an outlet without `replayed`", async () => {
        const outlet = await outletWith("detail");
        const { document } = await createCondition(moveBody(outlet.slug), ACTOR);

        const result = await detailCondition(document.slug);

        expect(ResponseItemStockOutletConditionSchema.safeParse(result).success).toBe(true);
        expect(result.replayed).toBeUndefined();
        expect(result.document).toEqual(document);
    });

    test("an unknown slug and the document of a Warehouse answer 404 STOCK_DOCUMENT_NOT_FOUND", async () => {
        const warehouseId = await newWarehouse({ slug: `${P}gfg`, name: "IOC2 Gudang", types: ["FINISH_GOODS"] });
        await postStock(warehouseId, [{ itemId: gor30, itemType: "FG", delta: 5 }]);
        const warehouseDocument = await createWarehouseCondition({
            item_id: gor30,
            location_slug: `${P}gfg`,
            occurred_on: today(),
            qty: 1,
            reason: "Kemasan penyok",
            from_condition: "GOOD",
            to_condition: "RETURN",
            idempotency_key: randomUUID(),
        }, { ...ACTOR, hasKey: () => true });

        await expect(detailCondition(`icd-${randomUUID()}`)).rejects.toMatchObject({ statusCode: 404, code: "STOCK_DOCUMENT_NOT_FOUND" });
        await expect(detailCondition(warehouseDocument.document.slug)).rejects.toMatchObject({ statusCode: 404, code: "STOCK_DOCUMENT_NOT_FOUND" });
        await expect(reverseCondition(warehouseDocument.document.slug, reverseBody(1), ACTOR)).rejects.toMatchObject({ statusCode: 404, code: "STOCK_DOCUMENT_NOT_FOUND" });
    });
});

describe("reverseCondition (BR80, BR82)", () => {
    test("AC155: with Dipesan 1 of RETURN 2 the reversal is refused (Sisa 1 < 2) and nothing changes", async () => {
        const outlet = await outletWith("reserved");
        const { document } = await createCondition(moveBody(outlet.slug), ACTOR);
        await setOutletReserved(gor30, outlet.id, 1);

        await expect(reverseCondition(document.slug, reverseBody(1), ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });

        expect(await balance(outlet.id, "GOOD")).toBe(3);
        expect(await balance(outlet.id, "RETURN")).toBe(2);
        expect(await documents(outlet.id)).toBe(1);
        const original = await prisma.itemStockConditionDocument.findFirstOrThrow({ where: { slug: document.slug } });
        expect(original).toMatchObject({ status: "POSTED", version: 1 });
    });

    test("AC155: with Dipesan 0 the reversal posts, GOOD rises by 2, RETURN falls by 2, and the original is REVERSED", async () => {
        const outlet = await outletWith("reverse");
        const { document } = await createCondition(moveBody(outlet.slug), ACTOR);

        const { document: reversal, replayed } = await reverseCondition(document.slug, reverseBody(1), ACTOR);

        expect(replayed).toBe(false);
        expect(ResponseItemStockOutletConditionDocumentSchema.safeParse(reversal).success).toBe(true);
        expect(reversal).toMatchObject({
            status: "POSTED",
            operation: "REVERSAL",
            version: 1,
            from_condition: "RETURN",
            to_condition: "GOOD",
            qty: 2,
            reason: "Salah pindah",
            occurred_on: today(),
            outlet: { slug: outlet.slug },
            reversal_of: { slug: document.slug, document_number: document.document_number },
            balances: [{ condition: "RETURN", before: 2, after: 0 }, { condition: "GOOD", before: 3, after: 5 }],
        });
        expect(reversal.document_number).toMatch(NUMBER("IRR"));
        expect(await balance(outlet.id, "GOOD")).toBe(5);
        expect(await balance(outlet.id, "RETURN")).toBe(0);
        const original = await detailCondition(document.slug);
        expect(original.document).toMatchObject({ status: "REVERSED", version: 2, reversed_by: { slug: reversal.slug, document_number: reversal.document_number } });
    });

    test("AC155: a second reversal is refused: 409 STOCK_DOCUMENT_REVERSED with the new version, STALE_VERSION with the old one", async () => {
        const outlet = await outletWith("twice");
        const { document } = await createCondition(moveBody(outlet.slug), ACTOR);
        await reverseCondition(document.slug, reverseBody(1), ACTOR);

        await expect(reverseCondition(document.slug, reverseBody(2), ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_DOCUMENT_REVERSED" });
        await expect(reverseCondition(document.slug, reverseBody(1), ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

        expect(await documents(outlet.id)).toBe(2);
        expect(await balance(outlet.id, "GOOD")).toBe(5);
    });

    test("a reversal document cannot be reversed again: 400 STOCK_DOCUMENT_STATE_INVALID", async () => {
        const outlet = await outletWith("chain");
        const { document } = await createCondition(moveBody(outlet.slug), ACTOR);
        const { document: reversal } = await reverseCondition(document.slug, reverseBody(1), ACTOR);

        await expect(reverseCondition(reversal.slug, reverseBody(1), ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_DOCUMENT_STATE_INVALID" });
    });

    test("an unknown slug answers 404, and a reversal of a document of a trashed outlet answers 400 STOCK_LOCATION_INVALID", async () => {
        const outlet = await outletWith("gone");
        const { document } = await createCondition(moveBody(outlet.slug), ACTOR);
        await prisma.outlet.update({ where: { id: outlet.id }, data: { deleted_at: new Date() } });

        await expect(reverseCondition(`icd-${randomUUID()}`, reverseBody(1), ACTOR)).rejects.toMatchObject({ statusCode: 404, code: "STOCK_DOCUMENT_NOT_FOUND" });
        await expect(reverseCondition(document.slug, reverseBody(1), ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });
        await prisma.outlet.update({ where: { id: outlet.id }, data: { deleted_at: null } });

        expect(await balance(outlet.id, "RETURN")).toBe(2);
    });

    test("an identical retry returns the first reversal with replayed true", async () => {
        const outlet = await outletWith("rereplay");
        const { document } = await createCondition(moveBody(outlet.slug), ACTOR);
        const request = reverseBody(1);

        const first = await reverseCondition(document.slug, request, ACTOR);
        const second = await reverseCondition(document.slug, request, ACTOR);

        expect(second.replayed).toBe(true);
        expect(second.document.slug).toBe(first.document.slug);
        expect(await documents(outlet.id)).toBe(2);
        expect(await balance(outlet.id, "GOOD")).toBe(5);
    });

    test("the same key with another payload answers 409 IDEMPOTENCY_CONFLICT", async () => {
        const outlet = await outletWith("reconflict");
        const { document } = await createCondition(moveBody(outlet.slug), ACTOR);
        const key = randomUUID();
        await reverseCondition(document.slug, reverseBody(1, { idempotency_key: key }), ACTOR);

        await expect(reverseCondition(document.slug, reverseBody(1, { idempotency_key: key, reason: "Alasan lain" }), ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("two parallel identical reversals post once", async () => {
        const outlet = await outletWith("reparallel");
        const { document } = await createCondition(moveBody(outlet.slug), ACTOR);
        const request = reverseBody(1);

        const results = await Promise.all([reverseCondition(document.slug, request, ACTOR), reverseCondition(document.slug, request, ACTOR)]);

        expect(results.map((result) => result.replayed).sort()).toEqual([false, true]);
        expect(await documents(outlet.id)).toBe(2);
        expect(await balance(outlet.id, "GOOD")).toBe(5);
    });
});

// Reversals with different keys share no idempotency lock: the document row lock and the version guard make one win (BR80, D12, T07).
// The outlet holds RETURN 4 after the move (2 seeded, 2 moved), so the ledger would cover a second reversal: only the state guard refuses it.
describe("reverseCondition races: different keys against one document (T07, D12)", () => {
    const STATE_CONFLICT = ["STALE_VERSION", "STOCK_DOCUMENT_REVERSED"];

    async function expectOneReversal(outletId: string, documentSlug: string, results: PromiseSettledResult<unknown>[]) {
        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        for (const result of results) {
            if (result.status !== "rejected") continue;
            expect(result.reason).toMatchObject({ statusCode: 409 });
            expect(STATE_CONFLICT).toContain((result.reason as { code: string }).code);
        }
        const original = await prisma.itemStockConditionDocument.findFirstOrThrow({ where: { slug: documentSlug } });
        expect(original).toMatchObject({ status: "REVERSED", version: 2 });
        expect(await prisma.itemStockConditionDocument.count({ where: { reversal_of_id: original.id } })).toBe(1);
        expect(await documents(outletId)).toBe(2);
        expect(await balance(outletId, "GOOD")).toBe(5);
        expect(await balance(outletId, "RETURN")).toBe(2);
    }

    test("two reversals with different keys, document row held: one posts, the other answers 409, and one reversal document exists", async () => {
        const outlet = await outletWith("rerace-held", 5, 2);
        const { document } = await createCondition(moveBody(outlet.slug), ACTOR);
        const holder = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM item_stock_condition_documents WHERE slug = ${document.slug} FOR UPDATE`;
        });

        const calls = Promise.allSettled([
            reverseCondition(document.slug, reverseBody(1), ACTOR),
            reverseCondition(document.slug, reverseBody(1), ACTOR),
        ]);
        await waitForLockWaiters(2);
        await holder.release();
        const results = await calls;

        await expectOneReversal(outlet.id, document.slug, results);
    });

    test("six parallel reversals with different keys: one posts, five answer 409, and the balances move once", async () => {
        const outlet = await outletWith("rerace-six", 5, 2);
        const { document } = await createCondition(moveBody(outlet.slug), ACTOR);

        const results = await Promise.allSettled(Array.from({ length: 6 }, () => reverseCondition(document.slug, reverseBody(1), ACTOR)));

        await expectOneReversal(outlet.id, document.slug, results);
    });
});

describe("routes (AC160)", () => {
    test("POST /outlet/condition: 401 without a token", async () => {
        const outlet = await outletWith("r401");

        expect((await post(`${BASE}/condition`, moveBody(outlet.slug))).status).toBe(401);
    });

    test("POST /outlet/condition: 403 with the read key only, and with the keys of the other S7f writes", async () => {
        const outlet = await outletWith("r403");

        expect((await post(`${BASE}/condition`, moveBody(outlet.slug), await tokenWith([READ]))).status).toBe(403);
        expect((await post(`${BASE}/condition`, moveBody(outlet.slug), await tokenWith([READ, "outlet:item-stock:write", "outlet:item-stock:transfer"]))).status).toBe(403);
        expect((await post(`${BASE}/condition`, moveBody(outlet.slug), await tokenWith(["warehouse:item-stock:fg:return"]))).status).toBe(403);
        expect(await documents(outlet.id)).toBe(0);
    });

    test("AC153, AC160: 201 with the return key adds one activity row; the replay answers 200 and adds none", async () => {
        const outlet = await outletWith("r201");
        const request = moveBody(outlet.slug, { reason: "Kemasan penyok unik 201" });
        const before = await logCount("Kemasan penyok unik 201");

        const first = await post(`${BASE}/condition`, request, await tokenWith([RETURN_KEY]));
        const second = await post(`${BASE}/condition`, request, await tokenWith([RETURN_KEY]));

        expect(first.status).toBe(201);
        expect(second.status).toBe(200);
        const data = (await first.json()).data;
        expect(ResponseItemStockOutletConditionSchema.safeParse(data).success).toBe(true);
        expect(data.replayed).toBe(false);
        expect((await second.json()).data.replayed).toBe(true);
        expect((await logCount("Kemasan penyok unik 201")) - before).toBe(1);
        const log = await prisma.loggingActivity.findFirstOrThrow({ where: { activity: "CREATE", description: { contains: "Kemasan penyok unik 201" } } });
        expect(log.description).toContain("GOOD → RETURN");
        expect(log.description).toContain(data.document.document_number);
    });

    test("AC154: a body with a condition field answers 422, so a move to REJECT is refused and nothing changes", async () => {
        const outlet = await outletWith("r422");
        const token = await tokenWith([RETURN_KEY]);
        const bad: Array<Record<string, unknown>> = [
            { to_condition: "REJECT" },
            { from_condition: "GOOD", to_condition: "RETURN" },
            { location_slug: "ioc2-gudang" },
            { qty: 0 },
            { qty: -1 },
            { qty: 1.5 },
            { reason: "  " },
            { occurred_on: "5 Des 2026" },
            { idempotency_key: "not-a-uuid" },
        ];

        for (const over of bad) {
            expect((await post(`${BASE}/condition`, moveBody(outlet.slug, over), token)).status).toBe(422);
        }

        expect(await documents(outlet.id)).toBe(0);
        expect(await balance(outlet.id, "GOOD")).toBe(5);
    });

    test("AC154: an over-balance move answers 400 and writes no activity row", async () => {
        const outlet = await outletWith("r400", 3);
        const before = await logCount("Gerak berlebih");

        const res = await post(`${BASE}/condition`, moveBody(outlet.slug, { qty: 4, reason: "Gerak berlebih" }), await tokenWith([RETURN_KEY]));

        expect(res.status).toBe(400);
        expect((await res.json()).code).toBe("STOCK_INSUFFICIENT");
        expect(await logCount("Gerak berlebih")).toBe(before);
    });

    test("S06: a body above 16 KB answers 413 before it is parsed", async () => {
        const outlet = await outletWith("r413");

        const res = await post(`${BASE}/condition`, moveBody(outlet.slug, { reason: "x".repeat(20 * 1024) }), await tokenWith([RETURN_KEY]));

        expect(res.status).toBe(413);
    });

    test("GET /outlet/condition/:slug: 401, 403 without the read key, 200 with it, 404 for an unknown slug", async () => {
        const outlet = await outletWith("rget");
        const { document } = await createCondition(moveBody(outlet.slug), ACTOR);
        const path = `${BASE}/condition/${document.slug}`;

        expect((await get(path)).status).toBe(401);
        expect((await get(path, await tokenWith([RETURN_KEY]))).status).toBe(403);
        const ok = await get(path, await tokenWith([READ]));
        expect(ok.status).toBe(200);
        expect(ok.headers.get("Cache-Control")).toBe("no-store");
        expect(ResponseItemStockOutletConditionSchema.safeParse((await ok.json()).data).success).toBe(true);
        expect((await get(`${BASE}/condition/icd-${randomUUID()}`, await tokenWith([READ]))).status).toBe(404);
    });

    test("POST /outlet/condition/:slug/reverse: 401, and 403 with the read key only", async () => {
        const outlet = await outletWith("rrev403");
        const { document } = await createCondition(moveBody(outlet.slug), ACTOR);
        const path = `${BASE}/condition/${document.slug}/reverse`;

        expect((await post(path, reverseBody(1))).status).toBe(401);
        expect((await post(path, reverseBody(1), await tokenWith([READ]))).status).toBe(403);
        expect((await post(path, reverseBody(1), await tokenWith([READ, "outlet:item-stock:write", "outlet:item-stock:transfer"]))).status).toBe(403);
        expect((await post(path, reverseBody(1), await tokenWith(["warehouse:item-stock:fg:reverse-reject"]))).status).toBe(403);
        expect(await balance(outlet.id, "RETURN")).toBe(2);
    });

    test("AC155, AC160: 201 with the return key adds one activity row; the replay answers 200 and adds none", async () => {
        const outlet = await outletWith("rrev201");
        const { document } = await createCondition(moveBody(outlet.slug), ACTOR);
        const request = reverseBody(1, { reason: "Salah pindah unik 201" });
        const path = `${BASE}/condition/${document.slug}/reverse`;
        const before = await logCount("Salah pindah unik 201");

        const first = await post(path, request, await tokenWith([RETURN_KEY]));
        const second = await post(path, request, await tokenWith([RETURN_KEY]));

        expect(first.status).toBe(201);
        expect(second.status).toBe(200);
        expect(ResponseItemStockOutletConditionSchema.safeParse((await first.json()).data).success).toBe(true);
        expect((await second.json()).data.replayed).toBe(true);
        expect((await logCount("Salah pindah unik 201")) - before).toBe(1);
        const log = await prisma.loggingActivity.findFirstOrThrow({ where: { activity: "CREATE", description: { contains: "Salah pindah unik 201" } } });
        expect(log.description).toContain(document.slug);
    });

    test("AC155: a reversal that Dipesan blocks answers 400 and a stale version answers 409", async () => {
        const outlet = await outletWith("rrev400");
        const { document } = await createCondition(moveBody(outlet.slug), ACTOR);
        const path = `${BASE}/condition/${document.slug}/reverse`;
        await setOutletReserved(gor30, outlet.id, 1);

        const blocked = await post(path, reverseBody(1), await tokenWith([RETURN_KEY]));
        const stale = await post(path, reverseBody(7), await tokenWith([RETURN_KEY]));

        expect(blocked.status).toBe(400);
        expect((await blocked.json()).code).toBe("STOCK_INSUFFICIENT");
        expect(stale.status).toBe(409);
        expect((await stale.json()).code).toBe("STALE_VERSION");
    });

    test("POST /outlet/condition/:slug/reverse answers 422 for a missing version, a missing reason, and an extra field", async () => {
        const outlet = await outletWith("rrev422");
        const { document } = await createCondition(moveBody(outlet.slug), ACTOR);
        const path = `${BASE}/condition/${document.slug}/reverse`;
        const token = await tokenWith([RETURN_KEY]);

        expect((await post(path, { reason: "Salah", idempotency_key: randomUUID() }, token)).status).toBe(422);
        expect((await post(path, reverseBody(1, { reason: " " }), token)).status).toBe(422);
        expect((await post(path, reverseBody(1, { qty: 1 }), token)).status).toBe(422);
        expect(await balance(outlet.id, "RETURN")).toBe(2);
    });

    test("the path /outlet/condition/card is the document route, not the Kartu Stok of an item named condition", async () => {
        const res = await get(`${BASE}/condition/card`, await tokenWith([READ]));

        expect(res.status).toBe(404);
        expect((await res.json()).code).toBe("STOCK_DOCUMENT_NOT_FOUND");
    });
});

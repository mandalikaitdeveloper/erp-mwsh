import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../../config/prisma.js";
import * as disposalService from "../../../../modules/application/warehouse/stock/disposal/disposal.service.js";
import { TEST_SUPERADMIN_ID } from "../../../setup.js";
import { createItemOpnameRow } from "../../stock-opname/fixtures.js";
import { CREATOR, APPROVER, addAttachment } from "./disposal.fixture.js";
import {
    RM_PREFIX,
    cleanupRmDisposals,
    newRmDisposalFixture,
    rejectAt,
    rmDisposalBody,
    type RmDisposalFixture,
} from "./disposal.rm.fixture.js";

// RM disposal service (S4-2c T11: api.md → RM disposal contract, validation order; README BR47, BR49, BR50, AC61).
// Real Postgres. Each assertion reads the rows back (T07).

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");

// The service takes the item type last (default FG). These wrappers put it first, so each call shows its route.
type Type = "FG" | "RM";
type Params<K extends keyof typeof disposalService> = (typeof disposalService)[K] extends (...args: infer A) => unknown ? A : never;
const create = (type: Type, body: Params<"create">[0], actor: Params<"create">[1]) => disposalService.create(body, actor, type);
const update = (type: Type, slug: string, body: Params<"update">[1], actor: Params<"update">[2]) => disposalService.update(slug, body, actor, type);
const cancel = (type: Type, slug: string, body: Params<"cancel">[1], actor: Params<"cancel">[2]) => disposalService.cancel(slug, body, actor, type);
const approve = (type: Type, slug: string, body: Params<"approve">[1], actor: Params<"approve">[2]) => disposalService.approve(slug, body, actor, type);
const list = (type: Type, query: Params<"list">[0]) => disposalService.list(query, type);
const detail = (type: Type, slug: string) => disposalService.detail(slug, type);
const listItemOptions = (type: Type, query: Params<"listItemOptions">[0]) => disposalService.listItemOptions(query, type);

let fx: RmDisposalFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    fx = await newRmDisposalFixture();
});

afterEach(async () => {
    setSystemTime();
    await prisma.warehouse.update({ where: { id: fx.qcId }, data: { deleted_at: null, stock_role: "QC_INCOMING" } });
});

afterAll(async () => {
    await cleanupRmDisposals();
});

describe("RM disposal at Q: create, reserve, approve (AC61)", () => {
    test("a draft of two RM lines holds the REJECT reservation at Q and the document is typed RM", async () => {
        const { document, replayed } = await create("RM", rmDisposalBody(fx, {
            lines: [{ item_id: fx.shrId, qty: 100 }, { item_id: fx.kaId, qty: 2.5 }],
        }), CREATOR);

        expect(replayed).toBe(false);
        expect(document).toMatchObject({ status: "WAITING_APPROVAL", version: 1, total_qty: 102.5, location: { slug: fx.qcSlug } });
        expect(await rejectAt(fx.shrId, fx.qcId)).toEqual({ qty: 100, reserved: 100 });
        expect(await rejectAt(fx.kaId, fx.qcId)).toEqual({ qty: 2.5, reserved: 2.5 });
        const row = await prisma.itemStockDisposal.findUniqueOrThrow({ where: { slug: document.slug }, include: { lines: true } });
        expect(row.item_type).toBe("RM");
        expect(row.lines.map((line) => line.item_type)).toEqual(["RM", "RM"]);
    });

    test("the approval with a proof posts REJECT − at Q for both items: REJECT 0 and Dipesan 0", async () => {
        const { document } = await create("RM", rmDisposalBody(fx, {
            lines: [{ item_id: fx.shrId, qty: 100 }, { item_id: fx.kaId, qty: 2.5 }],
        }), CREATOR);
        await addAttachment(document.slug);

        const result = await approve("RM", document.slug, { expected_version: 1 }, APPROVER);

        expect(result.document).toMatchObject({ status: "APPROVED", approved_by: APPROVER.email });
        expect(await rejectAt(fx.shrId, fx.qcId)).toEqual({ qty: 0, reserved: 0 });
        expect(await rejectAt(fx.kaId, fx.qcId)).toEqual({ qty: 0, reserved: 0 });
        const row = await prisma.itemStockDisposal.findUniqueOrThrow({ where: { slug: document.slug } });
        expect(await prisma.itemStockMovement.count({ where: { disposal_id: row.id, stock_condition: "REJECT" } })).toBe(2);
        const good = await prisma.itemStockBalance.findFirstOrThrow({ where: { item_id: fx.shrId, stock_condition: "GOOD", warehouse_id: fx.qcId } });
        expect(Number(good.qty)).toBe(3);
    });

    test("an update moves the reservation by the diff with 2 decimals, and a cancel releases it", async () => {
        const { document } = await create("RM", rmDisposalBody(fx, { lines: [{ item_id: fx.kaId, qty: 1.1 }] }), CREATOR);

        const edited = await update("RM", document.slug, {
            expected_version: 1, occurred_on: "2026-12-01", reason: "Revisi", lines: [{ item_id: fx.kaId, qty: 2.2 }],
        }, CREATOR);
        expect(edited.document.lines[0]).toMatchObject({ qty: 2.2, reserved_qty: 2.2 });
        expect(await rejectAt(fx.kaId, fx.qcId)).toEqual({ qty: 2.5, reserved: 2.2 });

        await cancel("RM", document.slug, { expected_version: 2, reason: "Salah input" }, CREATOR);
        expect(await rejectAt(fx.kaId, fx.qcId)).toEqual({ qty: 2.5, reserved: 0 });
    });

    test("an approval without a proof answers 400 STOCK_DISPOSAL_ATTACHMENT_REQUIRED and keeps the reservation", async () => {
        const { document } = await create("RM", rmDisposalBody(fx), CREATOR);

        await expect(approve("RM", document.slug, { expected_version: 1 }, APPROVER))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_DISPOSAL_ATTACHMENT_REQUIRED" });

        expect(await rejectAt(fx.shrId, fx.qcId)).toEqual({ qty: 100, reserved: 100 });
    });
});

describe("RM disposal validation order (api.md → RM disposal contract)", () => {
    test("1a: a missing slug answers 404 STOCK_LOCATION_NOT_FOUND", async () => {
        await expect(create("RM", rmDisposalBody(fx, { location_slug: `${RM_PREFIX}tidak-ada` }), CREATOR))
            .rejects.toMatchObject({ statusCode: 404, code: "STOCK_LOCATION_NOT_FOUND" });
    });

    test("1b: a STANDARD Warehouse (W1) answers 400 STOCK_LOCATION_INVALID and reserves nothing", async () => {
        await expect(create("RM", rmDisposalBody(fx, { location_slug: fx.standardSlug, lines: [{ item_id: fx.shrId, qty: 5 }] }), CREATOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });

        expect(await rejectAt(fx.shrId, fx.standardId)).toEqual({ qty: 7, reserved: 0 });
        expect(await prisma.itemStockDisposal.count({ where: { warehouse_id: fx.standardId } })).toBe(0);
    });

    test("1c: a trashed Q answers 400 STOCK_LOCATION_INVALID", async () => {
        await prisma.warehouse.update({ where: { id: fx.qcId }, data: { deleted_at: new Date() } });

        await expect(create("RM", rmDisposalBody(fx), CREATOR)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });

        expect(await rejectAt(fx.shrId, fx.qcId)).toEqual({ qty: 100, reserved: 0 });
    });

    test("2a: an FG item on the RM route answers 400 STOCK_CONDITION_INVALID", async () => {
        await expect(create("RM", rmDisposalBody(fx, { lines: [{ item_id: fx.fgId, qty: 1 }] }), CREATOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_CONDITION_INVALID" });

        expect(await rejectAt(fx.fgId, fx.qcId)).toEqual({ qty: 4, reserved: 0 });
    });

    test("2b: a missing item answers 404 STOCK_ITEM_NOT_FOUND", async () => {
        await expect(create("RM", rmDisposalBody(fx, { lines: [{ item_id: randomUUID(), qty: 1 }] }), CREATOR))
            .rejects.toMatchObject({ statusCode: 404, code: "STOCK_ITEM_NOT_FOUND" });
    });

    test("2c: an RM item on the FG route still answers 400 STOCK_CONDITION_INVALID", async () => {
        await expect(create("FG", rmDisposalBody(fx, { lines: [{ item_id: fx.shrId, qty: 1 }] }), CREATOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_CONDITION_INVALID" });
    });

    test("3: a line above the free REJECT answers 400 STOCK_INSUFFICIENT, also when the rest is reserved", async () => {
        await create("RM", rmDisposalBody(fx, { lines: [{ item_id: fx.kaId, qty: 2 }] }), CREATOR);

        await expect(create("RM", rmDisposalBody(fx, { lines: [{ item_id: fx.kaId, qty: 0.6 }] }), CREATOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });

        expect(await rejectAt(fx.kaId, fx.qcId)).toEqual({ qty: 2.5, reserved: 2 });
    });

    test("4: an active opname at Q answers 409 STOCK_WAREHOUSE_FROZEN and reserves nothing", async () => {
        await createItemOpnameRow({ warehouseId: fx.qcId, pjId: TEST_SUPERADMIN_ID, status: "COUNTING" });

        await expect(create("RM", rmDisposalBody(fx), CREATOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });

        expect(await rejectAt(fx.shrId, fx.qcId)).toEqual({ qty: 100, reserved: 0 });
        expect(await prisma.itemStockDisposal.count({ where: { warehouse_id: fx.qcId } })).toBe(0);
    });
});

describe("RM and FG documents stay apart (N2)", () => {
    test("the RM list and detail hold RM documents only; an FG slug answers 404 on the RM side", async () => {
        const rm = await create("RM", rmDisposalBody(fx), CREATOR);
        const fg = await create("FG", rmDisposalBody(fx, { lines: [{ item_id: fx.fgId, qty: 2 }] }), CREATOR);

        const rmList = await list("RM", { page: 1, take: 50 });
        const fgList = await list("FG", { page: 1, take: 50 });

        expect(rmList.items.map((row) => row.slug)).toEqual([rm.document.slug]);
        expect(fgList.items.map((row) => row.slug)).toEqual([fg.document.slug]);
        await expect(detail("RM", fg.document.slug)).rejects.toMatchObject({ statusCode: 404, code: "STOCK_DOCUMENT_NOT_FOUND" });
        await expect(detail("FG", rm.document.slug)).rejects.toMatchObject({ statusCode: 404, code: "STOCK_DOCUMENT_NOT_FOUND" });
        await expect(cancel("RM", fg.document.slug, { expected_version: 1, reason: "x" }, CREATOR))
            .rejects.toMatchObject({ statusCode: 404, code: "STOCK_DOCUMENT_NOT_FOUND" });
    });

    test("the same key on the FG and the RM route never replays the other document; the RM retry replays", async () => {
        const key = randomUUID();
        const fg = await create("FG", rmDisposalBody(fx, { idempotency_key: key, lines: [{ item_id: fx.fgId, qty: 2 }] }), CREATOR);

        const rm = await create("RM", rmDisposalBody(fx, { idempotency_key: key }), CREATOR);
        const retry = await create("RM", rmDisposalBody(fx, { idempotency_key: key }), CREATOR);

        expect(rm.replayed).toBe(false);
        expect(rm.document.slug).not.toBe(fg.document.slug);
        expect(retry).toMatchObject({ replayed: true, document: { slug: rm.document.slug } });
        expect(await prisma.itemStockDisposal.count({ where: { idempotency_key: key } })).toBe(2);
    });

    test("the same key with another payload on the RM scope answers 409 IDEMPOTENCY_CONFLICT", async () => {
        const key = randomUUID();
        await create("RM", rmDisposalBody(fx, { idempotency_key: key }), CREATOR);

        await expect(create("RM", rmDisposalBody(fx, { idempotency_key: key, lines: [{ item_id: fx.shrId, qty: 50 }] }), CREATOR))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });
});

describe("RM item options at Q", () => {
    test("list RM items with REJECT above 0 only, with 2 decimals; the reservation lowers the free quantity", async () => {
        await create("RM", rmDisposalBody(fx, { lines: [{ item_id: fx.kaId, qty: 1.25 }] }), CREATOR);

        const rows = await listItemOptions("RM", { location_slug: fx.qcSlug, take: 25 });

        expect(rows.map((row) => row.item_id).sort()).toEqual([fx.kaId, fx.shrId].sort());
        expect(rows.find((row) => row.item_id === fx.kaId)).toMatchObject({ reject_qty: 2.5, reject_reserved_qty: 1.25, reject_available_qty: 1.25 });
        expect(rows.find((row) => row.item_id === fx.fgId)).toBeUndefined();
    });

    test("the FG options at Q do not list the RM items", async () => {
        const rows = await listItemOptions("FG", { location_slug: fx.qcSlug, take: 25 });

        expect(rows.map((row) => row.item_id)).toEqual([fx.fgId]);
    });
});

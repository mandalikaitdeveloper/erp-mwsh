import { afterAll, afterEach, beforeEach, describe, expect, mock, setSystemTime, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { get, post, tokenWith } from "../stock.fixture.js";
import { PDF_BYTES, attachmentFile } from "../condition/condition.fixture.js";
import { createItemOpnameRow } from "../../stock-opname/fixtures.js";
import { TEST_SUPERADMIN_ID } from "../../../setup.js";
import {
    actAsTokenFor,
    cleanupActAsPair,
    codeOf,
    createActAsPair,
    endActAs,
} from "../../../forecast/sign-off/sign-off.route-helpers.js";
import { logRowsOf } from "./disposal.fixture.js";
import {
    RM_APPROVE_KEY,
    RM_BASE,
    RM_DISPOSE_KEY,
    RM_READ_KEY,
    cleanupRmDisposals,
    newRmDisposalFixture,
    rejectAt,
    rmDisposalBody,
    type RmDisposalBody,
    type RmDisposalFixture,
} from "./disposal.rm.fixture.js";

// Route tests of the RM disposal at Q (S4-2c T11: api.md → RM disposal contract; README BR47, AC61; L558). Real Postgres through
// app.request(). Keys come from tokens with is_system false, so each 403 is real. S3 is external IO. The rate limiter skips
// NODE_ENV=test (L190), so the limits are the same routes' middleware as FG.

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
const FG_BASE = "/api/app/warehouse/stock/fg/disposal";

const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
const presignSpy = spyOn(s3Lib, "presignUrl").mockImplementation(() => "https://storage.test/unduh/bukti-rm");

let fx: RmDisposalFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    putSpy.mockClear();
    deleteSpy.mockClear();
    presignSpy.mockClear();
    fx = await newRmDisposalFixture();
});

afterEach(async () => {
    setSystemTime();
    await prisma.warehouse.update({ where: { id: fx.qcId }, data: { deleted_at: null, stock_role: "QC_INCOMING" } });
});

afterAll(async () => {
    await cleanupRmDisposals();
    mock.restore();
});

const DISPOSE_ONLY = [RM_DISPOSE_KEY];
const APPROVE_ONLY = [RM_APPROVE_KEY];
const READ_AND_DISPOSE = [RM_READ_KEY, RM_DISPOSE_KEY];
const READ_AND_APPROVE = [RM_READ_KEY, RM_APPROVE_KEY];
const ALL_RM = [RM_READ_KEY, RM_DISPOSE_KEY, RM_APPROVE_KEY];

async function createRoute(over: Partial<RmDisposalBody> = {}) {
    const res = await post(RM_BASE, rmDisposalBody(fx, over), await tokenWith(DISPOSE_ONLY));
    const json = await res.json();
    return { res, json, slug: json.data?.document?.slug as string };
}

async function uploadRaw(slug: string, token: string | undefined, key: string = randomUUID()): Promise<Response> {
    const form = new FormData();
    form.set("title", "Berita acara RM");
    form.set("idempotency_key", key);
    form.set("file", attachmentFile("berita-acara.pdf", PDF_BYTES));
    return app.request(`${RM_BASE}/${slug}/attachments`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
    });
}

const jsonRequest = async (method: string, path: string, body: unknown, perms: string[]) =>
    app.request(path, {
        method,
        headers: { Authorization: `Bearer ${await tokenWith(perms)}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });

describe("AC61: create, upload the proof, approve through the routes", () => {
    test("REJECT 100 of SHR-10 and 2.5 of KA-0.6MM at Q end at REJECT 0 for both; one activity row per write", async () => {
        const created = await createRoute({ lines: [{ item_id: fx.shrId, qty: 100 }, { item_id: fx.kaId, qty: 2.5 }] });
        expect(created.res.status).toBe(201);
        expect(created.json.data).toMatchObject({ replayed: false, document: { status: "WAITING_APPROVAL", total_qty: 102.5 } });
        expect(await rejectAt(fx.shrId, fx.qcId)).toEqual({ qty: 100, reserved: 100 });
        expect(await rejectAt(fx.kaId, fx.qcId)).toEqual({ qty: 2.5, reserved: 2.5 });

        const uploaded = await uploadRaw(created.slug, await tokenWith(DISPOSE_ONLY));
        const approved = await post(`${RM_BASE}/${created.slug}/approve`, { expected_version: 1 }, await tokenWith(APPROVE_ONLY));

        expect(uploaded.status).toBe(201);
        expect(approved.status).toBe(200);
        expect((await approved.json()).data.document).toMatchObject({ status: "APPROVED" });
        expect(await rejectAt(fx.shrId, fx.qcId)).toEqual({ qty: 0, reserved: 0 });
        expect(await rejectAt(fx.kaId, fx.qcId)).toEqual({ qty: 0, reserved: 0 });
        expect(await logRowsOf(created.slug)).toBe(3);
    });

    test("a line of 2.555 KG answers 422 VALIDATION_ERROR at the route and reserves nothing", async () => {
        const { res, json } = await createRoute({ lines: [{ item_id: fx.kaId, qty: 2.555 }] });

        expect(res.status).toBe(422);
        expect(json.code).toBe("VALIDATION_ERROR");
        expect(await rejectAt(fx.kaId, fx.qcId)).toEqual({ qty: 2.5, reserved: 0 });
    });

    test("an RM disposal at W1 answers 400 STOCK_LOCATION_INVALID", async () => {
        const { res, json } = await createRoute({ location_slug: fx.standardSlug, lines: [{ item_id: fx.shrId, qty: 5 }] });

        expect(res.status).toBe(400);
        expect(json.code).toBe("STOCK_LOCATION_INVALID");
        expect(await rejectAt(fx.shrId, fx.standardId)).toEqual({ qty: 7, reserved: 0 });
    });
});

describe("the validation order of api.md, through the route", () => {
    test("a missing slug 404 STOCK_LOCATION_NOT_FOUND; an FG item 400 STOCK_CONDITION_INVALID; above the free REJECT 400 STOCK_INSUFFICIENT", async () => {
        const missing = await createRoute({ location_slug: "irm-tidak-ada" });
        const fgItem = await createRoute({ lines: [{ item_id: fx.fgId, qty: 1 }] });
        const above = await createRoute({ lines: [{ item_id: fx.shrId, qty: 100.5 }] });

        expect([missing.res.status, missing.json.code]).toEqual([404, "STOCK_LOCATION_NOT_FOUND"]);
        expect([fgItem.res.status, fgItem.json.code]).toEqual([400, "STOCK_CONDITION_INVALID"]);
        expect([above.res.status, above.json.code]).toEqual([400, "STOCK_INSUFFICIENT"]);
        expect(await rejectAt(fx.shrId, fx.qcId)).toEqual({ qty: 100, reserved: 0 });
    });

    test("an active opname at Q answers 409 STOCK_WAREHOUSE_FROZEN", async () => {
        await createItemOpnameRow({ warehouseId: fx.qcId, pjId: TEST_SUPERADMIN_ID, status: "COUNTING" });

        const { res, json } = await createRoute();

        expect([res.status, json.code]).toEqual([409, "STOCK_WAREHOUSE_FROZEN"]);
        expect(await rejectAt(fx.shrId, fx.qcId)).toEqual({ qty: 100, reserved: 0 });
    });
});

describe("401 and 403 per route key of the RM table", () => {
    test("POST: 401 without a token; 403 with the read key or the approve key only", async () => {
        expect((await post(RM_BASE, rmDisposalBody(fx))).status).toBe(401);
        expect((await post(RM_BASE, rmDisposalBody(fx), await tokenWith([RM_READ_KEY]))).status).toBe(403);
        expect((await post(RM_BASE, rmDisposalBody(fx), await tokenWith(APPROVE_ONLY))).status).toBe(403);
        expect((await post(RM_BASE, rmDisposalBody(fx), await tokenWith(["warehouse:item-stock:fg:dispose"]))).status).toBe(403);
        expect(await rejectAt(fx.shrId, fx.qcId)).toEqual({ qty: 100, reserved: 0 });
    });

    test("GET list and detail: 401; 403 with the read key only; 200 with the read key and either disposal key", async () => {
        const { slug } = await createRoute();

        expect((await get(RM_BASE)).status).toBe(401);
        expect((await get(RM_BASE, await tokenWith([RM_READ_KEY]))).status).toBe(403);
        expect((await get(`${RM_BASE}/${slug}`, await tokenWith([RM_READ_KEY]))).status).toBe(403);
        expect((await get(RM_BASE, await tokenWith(READ_AND_DISPOSE))).status).toBe(200);
        expect((await get(RM_BASE, await tokenWith(READ_AND_APPROVE))).status).toBe(200);
        const detail = await get(`${RM_BASE}/${slug}`, await tokenWith(READ_AND_APPROVE));
        expect(detail.status).toBe(200);
        expect((await detail.json()).data.document.lines[0]).toMatchObject({ qty: 100, reject_qty: 100, reject_reserved_qty: 100 });
    });

    test("the FG keys open no RM read, and the RM keys open no FG read", async () => {
        expect((await get(RM_BASE, await tokenWith(["warehouse:item-stock:fg:read", "warehouse:item-stock:fg:dispose"]))).status).toBe(403);
        expect((await get(FG_BASE, await tokenWith(READ_AND_DISPOSE))).status).toBe(403);
    });

    test("PUT and cancel: 401; 403 with the approve key only; 200 with the dispose key", async () => {
        const { slug } = await createRoute();
        const edit = { expected_version: 1, occurred_on: "2026-12-01", reason: "Revisi", lines: [{ item_id: fx.shrId, qty: 90.5 }] };

        const noToken = await app.request(`${RM_BASE}/${slug}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(edit) });
        const denied = await jsonRequest("PUT", `${RM_BASE}/${slug}`, edit, APPROVE_ONLY);
        const allowed = await jsonRequest("PUT", `${RM_BASE}/${slug}`, edit, DISPOSE_ONLY);

        expect([noToken.status, denied.status, allowed.status]).toEqual([401, 403, 200]);
        expect(await rejectAt(fx.shrId, fx.qcId)).toEqual({ qty: 100, reserved: 90.5 });

        const cancelBody = { expected_version: 2, reason: "Salah input" };
        expect((await post(`${RM_BASE}/${slug}/cancel`, cancelBody, await tokenWith(APPROVE_ONLY))).status).toBe(403);
        const cancelled = await post(`${RM_BASE}/${slug}/cancel`, cancelBody, await tokenWith(DISPOSE_ONLY));
        expect(cancelled.status).toBe(200);
        expect(await rejectAt(fx.shrId, fx.qcId)).toEqual({ qty: 100, reserved: 0 });
        expect(await logRowsOf(slug)).toBe(3);
    });

    test("approve: 401; 403 with the dispose key only; 200 with the approve key", async () => {
        const { slug } = await createRoute();
        await uploadRaw(slug, await tokenWith(DISPOSE_ONLY));

        expect((await post(`${RM_BASE}/${slug}/approve`, { expected_version: 1 })).status).toBe(401);
        expect((await post(`${RM_BASE}/${slug}/approve`, { expected_version: 1 }, await tokenWith(DISPOSE_ONLY))).status).toBe(403);
        expect((await post(`${RM_BASE}/${slug}/approve`, { expected_version: 1 }, await tokenWith(APPROVE_ONLY))).status).toBe(200);
        expect(await rejectAt(fx.shrId, fx.qcId)).toEqual({ qty: 0, reserved: 0 });
    });

    test("attachments: 401; 403 with the approve key only; 201 with the dispose key; a replay answers 200 with no second object", async () => {
        const { slug } = await createRoute();
        const key = randomUUID();

        const none = await uploadRaw(slug, undefined);
        const denied = await uploadRaw(slug, await tokenWith(APPROVE_ONLY));
        const first = await uploadRaw(slug, await tokenWith(DISPOSE_ONLY), key);
        const retry = await uploadRaw(slug, await tokenWith(DISPOSE_ONLY), key);

        expect([none.status, denied.status, first.status, retry.status]).toEqual([401, 403, 201, 200]);
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(await logRowsOf(slug)).toBe(2);
    });

    test("download: 403 without the read key; 200 with the read key and a disposal key; the storage key never leaves", async () => {
        const { slug } = await createRoute();
        const uploaded = await uploadRaw(slug, await tokenWith(DISPOSE_ONLY));
        const attachmentSlug = (await uploaded.json()).data.attachment.slug;
        const path = `${RM_BASE}/${slug}/attachments/${attachmentSlug}/download`;

        const denied = await get(path, await tokenWith(DISPOSE_ONLY));
        const allowed = await get(path, await tokenWith(READ_AND_DISPOSE));
        const detail = await (await get(`${RM_BASE}/${slug}`, await tokenWith(READ_AND_DISPOSE))).json();

        expect(denied.status).toBe(403);
        expect(allowed.status).toBe(200);
        expect((await allowed.json()).data.url).toBe("https://storage.test/unduh/bukti-rm");
        expect(detail.data.document.attachments[0]).not.toHaveProperty("file_key");
    });

    test("an FG document slug on the RM routes answers 404 STOCK_DOCUMENT_NOT_FOUND on detail, cancel, approve, and upload", async () => {
        const fgRes = await post(FG_BASE, rmDisposalBody(fx, { lines: [{ item_id: fx.fgId, qty: 2 }] }), await tokenWith(["warehouse:item-stock:fg:dispose"]));
        const fgSlug = (await fgRes.json()).data.document.slug as string;
        const token = await tokenWith(ALL_RM);

        const detail = await get(`${RM_BASE}/${fgSlug}`, token);
        const cancelled = await post(`${RM_BASE}/${fgSlug}/cancel`, { expected_version: 1, reason: "x" }, token);
        const approved = await post(`${RM_BASE}/${fgSlug}/approve`, { expected_version: 1 }, token);
        const upload = await uploadRaw(fgSlug, token);

        for (const res of [detail, cancelled, approved, upload]) {
            expect(res.status).toBe(404);
            expect(await codeOf(res)).toBe("STOCK_DOCUMENT_NOT_FOUND");
        }
        expect((await prisma.itemStockDisposal.findUniqueOrThrow({ where: { slug: fgSlug } })).status).toBe("WAITING_APPROVAL");
    });
});

describe("approve", () => {
    test("without a proof answers 400 STOCK_DISPOSAL_ATTACHMENT_REQUIRED and writes no activity row for the approval", async () => {
        const { slug } = await createRoute();
        const before = await logRowsOf(slug);

        const res = await post(`${RM_BASE}/${slug}/approve`, { expected_version: 1 }, await tokenWith(APPROVE_ONLY));

        expect([res.status, (await res.json()).code]).toEqual([400, "STOCK_DISPOSAL_ATTACHMENT_REQUIRED"]);
        expect(await logRowsOf(slug)).toBe(before);
        expect(await rejectAt(fx.shrId, fx.qcId)).toEqual({ qty: 100, reserved: 100 });
    });

    test("a second approval answers 409 DISPOSAL_STATUS", async () => {
        const { slug } = await createRoute();
        await uploadRaw(slug, await tokenWith(DISPOSE_ONLY));
        await post(`${RM_BASE}/${slug}/approve`, { expected_version: 1 }, await tokenWith(APPROVE_ONLY));

        const again = await post(`${RM_BASE}/${slug}/approve`, { expected_version: 2 }, await tokenWith(APPROVE_ONLY));

        expect([again.status, (await again.json()).code]).toEqual([409, "DISPOSAL_STATUS"]);
    });
});

describe("approve under act-as (S14, BR7)", () => {
    let pair: Awaited<ReturnType<typeof createActAsPair>>;

    beforeEach(async () => {
        pair = await createActAsPair(ALL_RM);
    });
    afterEach(() => endActAs(pair.actor));
    afterAll(cleanupActAsPair);

    test("403 ACT_AS_BLOCKED; the document stays WAITING_APPROVAL and the reservation stays", async () => {
        const { slug } = await createRoute();
        await uploadRaw(slug, await tokenWith(DISPOSE_ONLY));
        const actAs = await actAsTokenFor(pair.actor, pair.target, [RM_READ_KEY, RM_APPROVE_KEY]);

        const res = await post(`${RM_BASE}/${slug}/approve`, { expected_version: 1 }, actAs);

        expect(res.status).toBe(403);
        expect(await codeOf(res)).toBe("ACT_AS_BLOCKED");
        expect((await prisma.itemStockDisposal.findUniqueOrThrow({ where: { slug } })).status).toBe("WAITING_APPROVAL");
        expect(await rejectAt(fx.shrId, fx.qcId)).toEqual({ qty: 100, reserved: 100 });
    });
});

describe("GET item-options at Q", () => {
    test("403 with the approve key only; 200 with the dispose key lists RM items with REJECT above 0, not the FG item", async () => {
        const path = `${RM_BASE}/item-options?location_slug=${fx.qcSlug}`;

        const denied = await get(path, await tokenWith(APPROVE_ONLY));
        const none = await get(path);
        const allowed = await get(path, await tokenWith(DISPOSE_ONLY));

        expect([none.status, denied.status, allowed.status]).toEqual([401, 403, 200]);
        const { data } = await allowed.json();
        expect(data.map((row: { item_id: string }) => row.item_id).sort()).toEqual([fx.shrId, fx.kaId].sort());
        expect(data.find((row: { item_id: string }) => row.item_id === fx.kaId)).toMatchObject({ reject_qty: 2.5, reject_reserved_qty: 0, reject_available_qty: 2.5 });
    });
});

describe("S06: body limits answer 413 before the parser", () => {
    const oversize = (body: unknown, kb: number) => `${JSON.stringify(body)}${" ".repeat(kb * 1024)}`;
    const raw = async (method: string, path: string, payload: string) =>
        app.request(path, { method, headers: { Authorization: `Bearer ${await tokenWith(ALL_RM)}`, "Content-Type": "application/json" }, body: payload });

    test("a create over 64 KB, and a cancel or approve over 16 KB, answer 413 and change nothing", async () => {
        const { slug } = await createRoute();
        const before = await prisma.itemStockDisposal.count();

        const createRes = await raw("POST", RM_BASE, oversize(rmDisposalBody(fx), 65));
        const cancelRes = await raw("POST", `${RM_BASE}/${slug}/cancel`, oversize({ expected_version: 1, reason: "x" }, 17));
        const approveRes = await raw("POST", `${RM_BASE}/${slug}/approve`, oversize({ expected_version: 1 }, 17));

        expect([createRes.status, cancelRes.status, approveRes.status]).toEqual([413, 413, 413]);
        expect(await prisma.itemStockDisposal.count()).toBe(before);
        expect((await prisma.itemStockDisposal.findUniqueOrThrow({ where: { slug } })).status).toBe("WAITING_APPROVAL");
    });
});

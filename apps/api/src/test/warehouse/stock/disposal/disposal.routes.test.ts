import { afterAll, afterEach, beforeEach, describe, expect, mock, setSystemTime, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { get, post, tokenWith } from "../stock.fixture.js";
import { PDF_BYTES, attachmentFile } from "../condition/condition.fixture.js";
import { cleanupOpnames } from "../../stock-opname/fixtures.js";
import {
    actAsTokenFor,
    cleanupActAsPair,
    codeOf,
    createActAsPair,
    endActAs,
} from "../../../forecast/sign-off/sign-off.route-helpers.js";
import {
    APPROVE_KEY,
    CREATOR,
    DISPOSE_KEY,
    GFG_SLUG,
    IPM_PREFIX,
    READ_KEY,
    cleanupDisposals,
    disposalBody,
    disposalOf,
    logRowsOf,
    newDisposalFixture,
    rejectBalance,
    type DisposalFixture,
} from "./disposal.fixture.js";

// Route tests of the disposal (api.md → S7e delta, Keys, Endpoints; README AC134–AC136, AC140, AC141). Real Postgres through
// app.request(). Keys come from tokens with is_system false, so each 403 is real. S3 is external IO. The rate limiter skips
// NODE_ENV=test (L190).

const BASE = "/api/app/warehouse/stock/fg/disposal";
const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");

const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
const presignSpy = spyOn(s3Lib, "presignUrl").mockImplementation(() => "https://storage.test/unduh/berita-acara");

let fixture: DisposalFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    putSpy.mockClear();
    deleteSpy.mockClear();
    presignSpy.mockClear();
    await cleanupOpnames(IPM_PREFIX);
    fixture = await newDisposalFixture();
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    await cleanupOpnames(IPM_PREFIX);
    await cleanupDisposals();
    mock.restore();
});

const tokenOf = (perms: string[]) => tokenWith(perms);
const DISPOSE_ONLY = [DISPOSE_KEY];
const APPROVE_ONLY = [APPROVE_KEY];
const READ_AND_DISPOSE = [READ_KEY, DISPOSE_KEY];
const READ_AND_APPROVE = [READ_KEY, APPROVE_KEY];
// The creator of the disposal holds both keys, so a test can show that one user creates and approves (AC136).
const BOTH = [READ_KEY, DISPOSE_KEY, APPROVE_KEY];

// Creates a disposal through the route with the dispose key. Returns the parsed body and the slug.
async function createRoute(over: Partial<ReturnType<typeof disposalBody>> = {}) {
    const res = await post(BASE, disposalBody(fixture, over), await tokenOf(DISPOSE_ONLY));
    const json = await res.json();
    return { res, json, slug: json.data?.document?.slug as string };
}

// Multipart upload of one file with the dispose key. The title and key go as form fields (api.md → Attachments).
async function uploadRaw(slug: string, token: string | undefined, key: string = randomUUID()): Promise<Response> {
    const form = new FormData();
    form.set("title", "Berita acara");
    form.set("idempotency_key", key);
    form.set("file", attachmentFile("berita-acara.pdf", PDF_BYTES));
    return app.request(`${BASE}/${slug}/attachments`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
    });
}

describe("POST /fg/disposal (AC134, AC141)", () => {
    test("401 without a token and reserves nothing", async () => {
        const res = await post(BASE, disposalBody(fixture));

        expect(res.status).toBe(401);
        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 5, reserved: 0 });
    });

    test("403 with the read key only, and 403 with the approve key only", async () => {
        expect((await post(BASE, disposalBody(fixture), await tokenOf([READ_KEY]))).status).toBe(403);
        expect((await post(BASE, disposalBody(fixture), await tokenOf(APPROVE_ONLY))).status).toBe(403);
    });

    test("201 with the dispose key: the document waits and REJECT Dipesan is 4; one activity row; a replay answers 200 with none", async () => {
        const body = disposalBody(fixture);
        const first = await post(BASE, body, await tokenOf(DISPOSE_ONLY));
        const json = await first.json();
        const replay = await post(BASE, body, await tokenOf(DISPOSE_ONLY));

        expect(first.status).toBe(201);
        expect(json.data.document).toMatchObject({ status: "WAITING_APPROVAL", version: 1 });
        expect(json.data.replayed).toBe(false);
        expect(replay.status).toBe(200);
        expect((await replay.json()).data.replayed).toBe(true);
        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 5, reserved: 4 });
        expect(await logRowsOf(json.data.document.slug)).toBe(1);
    });

    test("400 STOCK_INSUFFICIENT for a quantity above Sisa, and REJECT Dipesan stays 0 (AC135)", async () => {
        const { res, json } = await createRoute({ lines: [{ item_id: fixture.fgId, qty: 6 }] });

        expect(res.status).toBe(400);
        expect(json.code).toBe("STOCK_INSUFFICIENT");
        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 5, reserved: 0 });
    });
});

describe("GET /fg/disposal and GET /fg/disposal/:slug (AC134, AC141)", () => {
    test("401 without a token, and 403 with the read key only", async () => {
        expect((await get(BASE)).status).toBe(401);
        expect((await get(BASE, await tokenOf([READ_KEY]))).status).toBe(403);
    });

    test("200 with the read key and either the dispose key or the approve key", async () => {
        const { slug } = await createRoute();

        const withDispose = await get(BASE, await tokenOf(READ_AND_DISPOSE));
        const withApprove = await get(BASE, await tokenOf(READ_AND_APPROVE));
        const detail = await get(`${BASE}/${slug}`, await tokenOf(READ_AND_APPROVE));

        expect(withDispose.status).toBe(200);
        expect((await withDispose.json()).data.items).toHaveLength(1);
        expect(withApprove.status).toBe(200);
        expect(detail.status).toBe(200);
        expect((await detail.json()).data.document.lines[0]).toMatchObject({ qty: 4, reject_qty: 5, reject_reserved_qty: 4 });
    });

    test("403 for a read key without a disposal key on the detail", async () => {
        const { slug } = await createRoute();

        expect((await get(`${BASE}/${slug}`, await tokenOf([READ_KEY]))).status).toBe(403);
    });
});

describe("GET /fg/disposal/item-options (AC134, AC139)", () => {
    test("403 with the approve key only; 200 with the dispose key lists REJECT Sisa above 0 only", async () => {
        const denied = await get(`${BASE}/item-options?location_slug=${GFG_SLUG}`, await tokenOf(APPROVE_ONLY));
        const allowed = await get(`${BASE}/item-options?location_slug=${GFG_SLUG}`, await tokenOf(DISPOSE_ONLY));

        expect(denied.status).toBe(403);
        expect(allowed.status).toBe(200);
        const { data } = await allowed.json();
        expect(data).toEqual([expect.objectContaining({ item_id: fixture.fgId, reject_qty: 5, reject_reserved_qty: 0, reject_available_qty: 5 })]);
    });

    test("an item with Sisa 0 is not listed; the reservation lowers Sisa", async () => {
        await createRoute({ lines: [{ item_id: fixture.fgId, qty: 4 }] });
        const partial = await get(`${BASE}/item-options?location_slug=${GFG_SLUG}`, await tokenOf(DISPOSE_ONLY));
        await createRoute({ lines: [{ item_id: fixture.fgId, qty: 1 }] });
        const full = await get(`${BASE}/item-options?location_slug=${GFG_SLUG}`, await tokenOf(DISPOSE_ONLY));

        expect((await partial.json()).data[0]).toMatchObject({ reject_available_qty: 1 });
        expect(await full.json()).toMatchObject({ data: [] });
    });
});

describe("PUT, cancel, approve, and attachments (AC134–AC136, AC141)", () => {
    test("PUT: 403 with the approve key only; 200 with the dispose key changes the reservation and writes one activity row", async () => {
        const { slug } = await createRoute();
        const body = { expected_version: 1, occurred_on: "2026-12-01", reason: "Revisi", lines: [{ item_id: fixture.fgId, qty: 5 }] };

        const denied = await app.request(`${BASE}/${slug}`, {
            method: "PUT", headers: { Authorization: `Bearer ${await tokenOf(APPROVE_ONLY)}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
        });
        const allowed = await app.request(`${BASE}/${slug}`, {
            method: "PUT", headers: { Authorization: `Bearer ${await tokenOf(DISPOSE_ONLY)}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
        });

        expect(denied.status).toBe(403);
        expect(allowed.status).toBe(200);
        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 5, reserved: 5 });
        expect(await logRowsOf(slug)).toBe(2);
    });

    test("cancel: 403 with the approve key only; 200 with the dispose key releases the reservation", async () => {
        const { slug } = await createRoute();
        const body = { expected_version: 1, reason: "Salah input" };

        const denied = await post(`${BASE}/${slug}/cancel`, body, await tokenOf(APPROVE_ONLY));
        const allowed = await post(`${BASE}/${slug}/cancel`, body, await tokenOf(DISPOSE_ONLY));

        expect(denied.status).toBe(403);
        expect(allowed.status).toBe(200);
        expect((await allowed.json()).data.document.status).toBe("CANCELLED");
        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 5, reserved: 0 });
    });

    test("approve: 401 without a token; 403 with the dispose key only (AC136); 200 for the creator who holds the approve key", async () => {
        const { slug } = await createRoute();
        await uploadRaw(slug, await tokenOf(DISPOSE_ONLY));
        const body = { expected_version: 1 };

        const none = await post(`${BASE}/${slug}/approve`, body);
        const disposeOnly = await post(`${BASE}/${slug}/approve`, body, await tokenOf(DISPOSE_ONLY));
        const own = await post(`${BASE}/${slug}/approve`, body, await tokenOf(BOTH));

        expect(none.status).toBe(401);
        expect(disposeOnly.status).toBe(403);
        expect(own.status).toBe(200);
        expect(await own.json()).toMatchObject({ data: { document: { status: "APPROVED" } } });
        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 1, reserved: 0 });
        expect(await logRowsOf(slug)).toBe(3);
    });

    test("approve: a second approval answers 409 DISPOSAL_STATUS and writes no activity row", async () => {
        const { slug } = await createRoute();
        await uploadRaw(slug, await tokenOf(DISPOSE_ONLY));
        await post(`${BASE}/${slug}/approve`, { expected_version: 1 }, await tokenOf(APPROVE_ONLY));
        const before = await logRowsOf(slug);

        const again = await post(`${BASE}/${slug}/approve`, { expected_version: 2 }, await tokenOf(APPROVE_ONLY));

        expect(again.status).toBe(409);
        expect((await again.json()).code).toBe("DISPOSAL_STATUS");
        expect(await logRowsOf(slug)).toBe(before);
    });

    test("approve without an attachment answers 400 STOCK_DISPOSAL_ATTACHMENT_REQUIRED", async () => {
        const { slug } = await createRoute();

        const res = await post(`${BASE}/${slug}/approve`, { expected_version: 1 }, await tokenOf(APPROVE_ONLY));

        expect(res.status).toBe(400);
        expect((await res.json()).code).toBe("STOCK_DISPOSAL_ATTACHMENT_REQUIRED");
    });

    test("attachments: 403 with the approve key only; 201 with the dispose key; a replay answers 200 with no second object", async () => {
        const { slug } = await createRoute();
        const key = randomUUID();

        const denied = await uploadRaw(slug, await tokenOf(APPROVE_ONLY));
        const first = await uploadRaw(slug, await tokenOf(DISPOSE_ONLY), key);
        const retry = await uploadRaw(slug, await tokenOf(DISPOSE_ONLY), key);

        expect(denied.status).toBe(403);
        expect(first.status).toBe(201);
        expect(retry.status).toBe(200);
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(await logRowsOf(slug)).toBe(2);
    });

    test("download: 403 without a read key; 200 with the read key and a disposal key, and a presigned link", async () => {
        const { slug } = await createRoute();
        const uploaded = await uploadRaw(slug, await tokenOf(DISPOSE_ONLY));
        const attachmentSlug = (await uploaded.json()).data.attachment.slug;
        const path = `${BASE}/${slug}/attachments/${attachmentSlug}/download`;

        const denied = await get(path, await tokenOf(DISPOSE_ONLY));
        const allowed = await get(path, await tokenOf(READ_AND_DISPOSE));

        expect(denied.status).toBe(403);
        expect(allowed.status).toBe(200);
        expect((await allowed.json()).data.url).toBe("https://storage.test/unduh/berita-acara");
    });
});

describe("the list and detail reads never show the storage key (H04)", () => {
    test("the attachment in the detail has no file key", async () => {
        const { slug } = await createRoute();
        await uploadRaw(slug, await tokenOf(DISPOSE_ONLY));

        const detail = await get(`${BASE}/${slug}`, await tokenOf(READ_AND_DISPOSE));
        const body = await detail.json();

        expect(body.data.document.attachments[0]).not.toHaveProperty("file_key");
        expect(body.data.document.attachments).toHaveLength(1);
    });
});

// S4-2c T28 (N2): the FG routes show FG documents only. An RM disposal row inserted directly (the RM routes come in T10) never
// leaks into the FG list, the FG detail, or an FG-scope replay.
describe("FG reads skip an RM disposal row (S4-2c N2)", () => {
    const RM_SLUG = `${IPM_PREFIX}rm-doc`;

    async function insertRmDisposal(): Promise<void> {
        const id = randomUUID();
        await prisma.itemStockDisposal.create({
            data: {
                id,
                slug: RM_SLUG,
                document_number: "IPM-RM-TEST-1",
                item_type: "RM",
                warehouse_id: fixture.gfgId,
                occurred_on: new Date("2026-12-01T00:00:00.000Z"),
                reason: "Uji RM",
                idempotency_scope: "ITEM_STOCK_DISPOSAL_RM:test",
                idempotency_key: randomUUID(),
                request_hash: "0".repeat(64),
                created_by: CREATOR.email,
            },
        });
        await prisma.itemStockDisposalLine.create({
            data: { disposal_id: id, item_id: fixture.rmId, item_type: "RM", qty: 2.5, reserved_qty: 0 },
        });
    }

    test("the FG list holds the FG document only, and its total ignores the RM row", async () => {
        const { slug } = await createRoute();
        await insertRmDisposal();

        const res = await get(BASE, await tokenOf(READ_AND_DISPOSE));
        const body = await res.json();

        expect(res.status).toBe(200);
        expect(body.data.total).toBe(1);
        expect(body.data.items.map((row: { slug: string }) => row.slug)).toEqual([slug]);
    });

    test("the FG detail of an RM document slug answers 404 STOCK_DOCUMENT_NOT_FOUND", async () => {
        await insertRmDisposal();

        const res = await get(`${BASE}/${RM_SLUG}`, await tokenOf(READ_AND_DISPOSE));

        expect(res.status).toBe(404);
        expect(await codeOf(res)).toBe("STOCK_DOCUMENT_NOT_FOUND");
    });
});

// S14, BR7 (T14 F1 of the BE security review): an act-as session decides no approval. The target holds both keys in the
// database, so only the act-as guard can refuse the call.
describe("approve under act-as (S14, BR7, T14 F1)", () => {
    let pair: Awaited<ReturnType<typeof createActAsPair>>;

    beforeEach(async () => {
        pair = await createActAsPair([READ_KEY, DISPOSE_KEY, APPROVE_KEY]);
    });
    afterEach(() => endActAs(pair.actor));
    afterAll(cleanupActAsPair);

    test("403 ACT_AS_BLOCKED; the document stays WAITING_APPROVAL and REJECT Dipesan stays 4", async () => {
        const { slug } = await createRoute();
        const actAs = await actAsTokenFor(pair.actor, pair.target, [READ_KEY, APPROVE_KEY]);

        const res = await post(`${BASE}/${slug}/approve`, { expected_version: 1 }, actAs);

        expect(res.status).toBe(403);
        expect(await codeOf(res)).toBe("ACT_AS_BLOCKED");
        expect((await disposalOf(slug)).status).toBe("WAITING_APPROVAL");
        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 5, reserved: 4 });
    });
});

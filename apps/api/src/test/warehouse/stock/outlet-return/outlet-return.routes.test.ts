import { afterAll, afterEach, beforeEach, describe, expect, mock, setSystemTime, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { LONG_MANDARIN_FILE_NAME, signWithRealBun } from "../../../fixtures/presign-probe.js";
import { get, post, tokenWith } from "../stock.fixture.js";
import { PDF_BYTES, attachmentFile } from "../condition/condition.fixture.js";
import {
    BDG_SLUG,
    GFG_SLUG,
    JKT_SLUG,
    OUTLET_KEY,
    READ_KEY,
    REVERSE_KEY,
    balanceQty,
    cleanupOutletReturns,
    logRows,
    newOutletReturnFixture,
    outletReturnBody,
    receiptsOf,
    seedOutletReturn,
    type OutletReturnBody,
    type OutletReturnFixture,
} from "./outlet-return.fixture.js";

// Route tests of the outlet return receipt (api.md → S7e delta, Keys, Endpoints; README AC130–AC133, AC140, AC141).
// Real Postgres through app.request(). Keys are sent as tokens with is_system false, so each 403 is real. S3 is external IO.
// The rate limiter skips NODE_ENV=test (L190).

const BASE = "/api/app/warehouse/stock/fg/outlet-return";
const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");

const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
const presignSpy = spyOn(s3Lib, "presignUrl").mockImplementation(() => "https://storage.test/unduh/lampiran");

let fixture: OutletReturnFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    putSpy.mockClear();
    deleteSpy.mockClear();
    presignSpy.mockClear();
    fixture = await newOutletReturnFixture();
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    await cleanupOutletReturns();
    mock.restore();
});

const tokenOf = (perms: string[]) => tokenWith(perms);

// Posts a receipt through the route with the outlet key. The body is built from `over`, or sent as given.
async function receiptRoute(over: Partial<OutletReturnBody> = {}, body?: OutletReturnBody) {
    const res = await post(BASE, body ?? outletReturnBody(fixture, over), await tokenOf([OUTLET_KEY]));
    const json = await res.json();
    return { res, json, data: json.data };
}

describe("GET /fg/outlet-return/outlet-options (AC132, AC133)", () => {
    test("401 without a token", async () => {
        const res = await get(`${BASE}/outlet-options?location_slug=${GFG_SLUG}`);

        expect(res.status).toBe(401);
    });

    test("403 with the read key only", async () => {
        const res = await get(`${BASE}/outlet-options?location_slug=${GFG_SLUG}`, await tokenOf([READ_KEY]));

        expect(res.status).toBe(403);
    });

    test("200 with the outlet key and lists only the supplied outlets", async () => {
        const res = await get(`${BASE}/outlet-options?location_slug=${GFG_SLUG}`, await tokenOf([OUTLET_KEY]));

        expect(res.status).toBe(200);
        const { data } = await res.json();
        expect(data.map((row: { slug: string }) => row.slug)).toEqual([BDG_SLUG]);
        expect(data.some((row: { slug: string }) => row.slug === JKT_SLUG)).toBe(false);
    });
});

describe("POST /fg/outlet-return is retired (BR83, AC158)", () => {
    test("401 without a token and posts nothing", async () => {
        const res = await post(BASE, outletReturnBody(fixture));

        expect(res.status).toBe(401);
        expect(await receiptsOf(GFG_SLUG)).toHaveLength(0);
    });

    test("403 with the reverse key only, and posts nothing", async () => {
        const res = await post(BASE, outletReturnBody(fixture), await tokenOf([REVERSE_KEY, READ_KEY]));

        expect(res.status).toBe(403);
        expect(await receiptsOf(GFG_SLUG)).toHaveLength(0);
    });

    test("422 for a quantity of 0 and for 1.5, and posts nothing", async () => {
        const zero = await receiptRoute({ lines: [{ item_id: fixture.fgId, qty: 0 }] });
        const fraction = await receiptRoute({ lines: [{ item_id: fixture.fgId, qty: 1.5 }] });

        expect(zero.res.status).toBe(422);
        expect(fraction.res.status).toBe(422);
        expect(await receiptsOf(GFG_SLUG)).toHaveLength(0);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(0);
    });

    test("409 STOCK_OUTLET_RETURN_RETIRED with the outlet key: no header, no balance, no activity row (BR83, AC158)", async () => {
        const { res, json } = await receiptRoute();

        expect(res.status).toBe(409);
        expect(json.code).toBe("STOCK_OUTLET_RETURN_RETIRED");
        expect(await receiptsOf(GFG_SLUG)).toHaveLength(0);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(0);
        expect(await logRows("Terima retur outlet", "IRO-")).toBe(0);
    });

    test("409 also for a body that the old rules refused with 400: an unsupplied outlet and an RM line", async () => {
        const unsupplied = await receiptRoute({ outlet_slug: JKT_SLUG });
        const rm = await receiptRoute({ lines: [{ item_id: fixture.rmId, qty: 1 }] });

        expect(unsupplied.res.status).toBe(409);
        expect(rm.res.status).toBe(409);
        expect(await receiptsOf(GFG_SLUG)).toHaveLength(0);
    });
});

describe("GET /fg/outlet-return and the detail (AC132)", () => {
    test("401 without a token on the list", async () => {
        expect((await get(`${BASE}`)).status).toBe(401);
    });

    test("403 on the list with the outlet key but no read key", async () => {
        expect((await get(`${BASE}`, await tokenOf([OUTLET_KEY]))).status).toBe(403);
    });

    test("200 on the list with both keys: one row with line_count 2 and total_qty 3, found by SKU and by outlet code", async () => {
        await seedOutletReturn(fixture);
        const token = await tokenOf([READ_KEY, OUTLET_KEY]);

        const all = await get(`${BASE}?take=20`, token);
        const bySku = await get(`${BASE}?search=ior-fg-a`, token);
        const byOutlet = await get(`${BASE}?search=ior-out-bdg`, token);

        expect(all.status).toBe(200);
        const row = (await all.json()).data.items[0];
        expect(row).toMatchObject({ line_count: 2, total_qty: 3, status: "POSTED", version: 1 });
        expect((await bySku.json()).data.total).toBe(1);
        expect((await byOutlet.json()).data.total).toBe(1);
    });

    test("the detail answers 403 without the outlet key, 200 with both keys, and 404 for an unknown slug", async () => {
        const { document } = await seedOutletReturn(fixture);

        expect((await get(`${BASE}/${document.slug}`, await tokenOf([READ_KEY]))).status).toBe(403);
        const ok = await get(`${BASE}/${document.slug}`, await tokenOf([READ_KEY, OUTLET_KEY]));
        expect(ok.status).toBe(200);
        const { data } = await ok.json();
        expect(data.document.lines.map((line: { return_after: number }) => line.return_after).sort()).toEqual([1, 2]);
        expect(data.replayed).toBeUndefined();
        expect((await get(`${BASE}/${randomUUID()}`, await tokenOf([READ_KEY, OUTLET_KEY]))).status).toBe(404);
    });
});

describe("POST /fg/outlet-return/:slug/reverse (AC130, AC141)", () => {
    test("401 without a token, and nothing changes", async () => {
        const { document } = await seedOutletReturn(fixture);

        const res = await post(`${BASE}/${document.slug}/reverse`, { expected_version: 1, reason: "Salah input", idempotency_key: randomUUID() });

        expect(res.status).toBe(401);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(2);
    });

    test("403 with the outlet key but no reverse key, and nothing changes", async () => {
        const { document } = await seedOutletReturn(fixture);

        const res = await post(`${BASE}/${document.slug}/reverse`,
            { expected_version: 1, reason: "Salah input", idempotency_key: randomUUID() }, await tokenOf([OUTLET_KEY]));

        expect(res.status).toBe(403);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(2);
    });

    test("200 with the reverse key, one activity row, and none on the replay", async () => {
        const { document } = await seedOutletReturn(fixture);
        const body = { expected_version: 1, reason: "Salah input", idempotency_key: randomUUID() };
        const token = await tokenOf([REVERSE_KEY]);

        const first = await post(`${BASE}/${document.slug}/reverse`, body, token);
        const retry = await post(`${BASE}/${document.slug}/reverse`, body, token);

        expect(first.status).toBe(200);
        expect((await first.json()).data.document.status).toBe("REVERSED");
        expect(retry.status).toBe(200);
        expect((await retry.json()).data.replayed).toBe(true);
        expect(await logRows("Pembalik retur outlet", document.document_number)).toBe(1);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(0);
    });
});

describe("POST and GET attachments of a receipt (AC132, AC141)", () => {
    test("401 without a token and no object is stored", async () => {
        const { document } = await seedOutletReturn(fixture);

        const res = await uploadRaw(document.slug, undefined, "Surat jalan");

        expect(res.status).toBe(401);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("403 with the read key only", async () => {
        const { document } = await seedOutletReturn(fixture);

        const res = await uploadRaw(document.slug, await tokenOf([READ_KEY]), "Surat jalan");

        expect(res.status).toBe(403);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("400 for bytes that do not match the PDF type, before S3", async () => {
        const { document } = await seedOutletReturn(fixture);
        const file = attachmentFile("surat.pdf", Buffer.from("bukan pdf"), "application/pdf");

        const res = await uploadRaw(document.slug, await tokenOf([OUTLET_KEY]), "Surat jalan", file);

        expect(res.status).toBe(400);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("201 once; the identical retry answers 200 with no second object and no second activity row", async () => {
        const { document } = await seedOutletReturn(fixture);
        const token = await tokenOf([OUTLET_KEY]);
        const key = randomUUID();
        const file = attachmentFile("surat.pdf", PDF_BYTES);

        const first = await uploadRaw(document.slug, token, "Surat jalan", file, key);
        const retry = await uploadRaw(document.slug, token, "Surat jalan", file, key);

        expect(first.status).toBe(201);
        expect(retry.status).toBe(200);
        expect((await retry.json()).data.replayed).toBe(true);
        // The replay answers before S3: the first request owns the one object.
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(deleteSpy).not.toHaveBeenCalled();
        const header = await prisma.itemStockOutletReturn.findUniqueOrThrow({ where: { slug: document.slug }, select: { id: true } });
        expect(await prisma.itemStockDocumentAttachment.count({ where: { outlet_return_id: header.id } })).toBe(1);
        expect(await logRows("Lampiran", document.slug)).toBe(1);
    });

    test("the download answers a presigned link with the outlet key and the read key, and 403 without the read key", async () => {
        const { document } = await seedOutletReturn(fixture);
        const file = attachmentFile("surat.pdf", PDF_BYTES);
        const uploaded = await uploadRaw(document.slug, await tokenOf([OUTLET_KEY]), "Surat jalan", file);
        const attachmentSlug = (await uploaded.json()).data.attachment.slug;
        const path = `${BASE}/${document.slug}/attachments/${attachmentSlug}/download`;

        const denied = await get(path, await tokenOf([OUTLET_KEY]));
        const allowed = await get(path, await tokenOf([READ_KEY, OUTLET_KEY]));

        expect(denied.status).toBe(403);
        expect(allowed.status).toBe(200);
        expect((await allowed.json()).data.url).toBe("https://storage.test/unduh/lampiran");
    });

    test("the download of a long Mandarin file name answers 200 with a header that Bun can sign", async () => {
        const { document } = await seedOutletReturn(fixture);
        const uploaded = await uploadRaw(document.slug, await tokenOf([OUTLET_KEY]), "Surat jalan", attachmentFile(LONG_MANDARIN_FILE_NAME, PDF_BYTES));
        const attachmentSlug = (await uploaded.json()).data.attachment.slug;
        presignSpy.mockClear();

        const res = await get(`${BASE}/${document.slug}/attachments/${attachmentSlug}/download`, await tokenOf([READ_KEY, OUTLET_KEY]));

        expect(res.status).toBe(200);
        const header = presignSpy.mock.calls.at(-1)![2]!.contentDisposition as string;
        expect(header).toEndWith(".pdf");
        expect(() => signWithRealBun(header)).not.toThrow();
    });
});

// Multipart upload through the route. A missing token or file is a test of its own; the file defaults to a PDF.
async function uploadRaw(slug: string, token: string | undefined, title: string, file?: File, key: string = randomUUID()): Promise<Response> {
    const form = new FormData();
    form.set("title", title);
    form.set("idempotency_key", key);
    form.set("file", file ?? attachmentFile("surat.pdf", PDF_BYTES));
    return app.request(`${BASE}/${slug}/attachments`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
    });
}

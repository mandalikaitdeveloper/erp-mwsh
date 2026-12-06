import { afterAll, afterEach, beforeEach, describe, expect, mock, setSystemTime, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { get, post, tokenWith } from "../stock.fixture.js";
import {
    GFG_SLUG,
    PDF_BYTES,
    attachmentFile,
    balanceQty,
    cleanupRejects,
    documentIdOf,
    documentsOf,
    newRejectFixture,
    rejectBody,
    reverseBody,
    type RejectFixture,
} from "./condition.fixture.js";

// Route tests of the condition moves (api.md → S7e delta, Keys, Endpoints, Request rules; README AC124, AC127–AC129,
// AC140, AC141). Real Postgres through app.request(). S3 is external IO: spies, never a bucket. The rate limiter skips
// NODE_ENV=test (L190).

const BASE = "/api/app/warehouse/item-stock/fg/condition";
const READ = "warehouse:item-stock:fg:read";
const REJECT = "warehouse:item-stock:fg:reject";
const RETURN = "warehouse:item-stock:fg:return";
const REVERSE = "warehouse:item-stock:fg:reverse-reject";
const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");

const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
const presignSpy = spyOn(s3Lib, "presignUrl").mockImplementation(() => "https://storage.test/unduh/lampiran");

let fixture: RejectFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    putSpy.mockClear();
    deleteSpy.mockClear();
    presignSpy.mockClear();
    fixture = await newRejectFixture();
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    await cleanupRejects();
    mock.restore();
});

const GOOD_TO_RETURN = { from_condition: "GOOD", to_condition: "RETURN" } as const;
const RETURN_TO_REJECT = { from_condition: "RETURN", to_condition: "REJECT" } as const;

// Activity log rows whose text starts with one prefix and names one document number (BR23, AC141).
const logRows = (prefix: string, needle: string) =>
    prisma.loggingActivity.count({ where: { description: { startsWith: prefix, contains: needle } } });

// One accepted move through the route. Returns the response body data.
async function moveRoute(over: Record<string, unknown>, perms: string[] = [RETURN, REJECT]) {
    const res = await post(BASE, rejectBody(fixture, over), await tokenWith(perms));
    return { res, data: (await res.json()).data };
}

describe("POST /fg/condition: keys and body (AC124, AC127–AC129, AC141)", () => {
    test("401 without a token and posts nothing", async () => {
        const res = await post(BASE, rejectBody(fixture, GOOD_TO_RETURN));

        expect(res.status).toBe(401);
        expect(await documentsOf(fixture.fgId)).toHaveLength(0);
    });

    test("403 with the read key only for GOOD to RETURN", async () => {
        const res = await post(BASE, rejectBody(fixture, GOOD_TO_RETURN), await tokenWith([READ]));

        expect(res.status).toBe(403);
        expect(await documentsOf(fixture.fgId)).toHaveLength(0);
    });

    test("403 for GOOD to REJECT with the return key only", async () => {
        const res = await post(BASE, rejectBody(fixture), await tokenWith([RETURN]));

        expect(res.status).toBe(403);
        expect(await documentsOf(fixture.fgId)).toHaveLength(0);
    });

    test("403 for GOOD to RETURN with the reject key only", async () => {
        const res = await post(BASE, rejectBody(fixture, GOOD_TO_RETURN), await tokenWith([REJECT]));

        expect(res.status).toBe(403);
        expect(await documentsOf(fixture.fgId)).toHaveLength(0);
    });

    test("201 for GOOD to RETURN with the return key, and balances in move order", async () => {
        const { res, data } = await moveRoute({ ...GOOD_TO_RETURN, qty: 3 }, [RETURN]);

        expect(res.status).toBe(201);
        expect(data.replayed).toBe(false);
        expect(data.document.balances.map((row: { condition: string }) => row.condition)).toEqual(["GOOD", "RETURN"]);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(3);
    });

    test("201 for RETURN to REJECT with the return key, and 403 with the reject key only (BR74)", async () => {
        await moveRoute({ ...GOOD_TO_RETURN, qty: 3 }, [RETURN]);
        const refused = await moveRoute({ ...RETURN_TO_REJECT, qty: 2 }, [REJECT]);
        expect(refused.res.status).toBe(403);

        const { res, data } = await moveRoute({ ...RETURN_TO_REJECT, qty: 2 }, [RETURN]);

        expect(res.status).toBe(201);
        expect(data.document.from_condition).toBe("RETURN");
        expect(data.document.to_condition).toBe("REJECT");
    });

    test("422 for quantity 0 and 1.5 on a RETURN move (AC128)", async () => {
        const token = await tokenWith([RETURN]);

        for (const qty of [0, 1.5]) {
            const res = await post(BASE, rejectBody(fixture, { ...GOOD_TO_RETURN, qty }), token);
            expect(res.status).toBe(422);
        }
        expect(await documentsOf(fixture.fgId)).toHaveLength(0);
    });

    test("422 for RETURN to GOOD, which is not a move (AC129)", async () => {
        const res = await post(
            BASE,
            { ...rejectBody(fixture), from_condition: "RETURN", to_condition: "GOOD" },
            await tokenWith([RETURN, REJECT]),
        );

        expect(res.status).toBe(422);
        expect(await documentsOf(fixture.fgId)).toHaveLength(0);
    });

    test("422 for HOLD as either side of a move", async () => {
        const token = await tokenWith([RETURN, REJECT]);

        for (const pair of [{ from_condition: "GOOD", to_condition: "HOLD" }, { from_condition: "HOLD", to_condition: "RETURN" }]) {
            const res = await post(BASE, { ...rejectBody(fixture), ...pair }, token);
            expect(res.status).toBe(422);
        }
    });
});

describe("POST /fg/condition: activity log and replay (AC141, BR74)", () => {
    test("one activity row names the move on the first create, and the replay writes none", async () => {
        const token = await tokenWith([RETURN]);
        const request = rejectBody(fixture, GOOD_TO_RETURN);

        const first = await post(BASE, request, token);
        const again = await post(BASE, request, token);

        expect(first.status).toBe(201);
        expect(again.status).toBe(200);
        const slug = (await first.json()).data.document.slug as string;
        expect(await logRows("Pindah kondisi FG", slug)).toBe(1);
    });

    test("the GOOD to REJECT create keeps the Reject FG log text", async () => {
        const res = await post(BASE, rejectBody(fixture), await tokenWith([REJECT]));
        const slug = (await res.json()).data.document.slug as string;

        expect(await logRows("Reject FG", slug)).toBe(1);
    });
});

describe("POST /fg/condition/:slug/reverse (AC130, AC131, AC141)", () => {
    test("403 with the reject key but no reverse key, and 401 without a token", async () => {
        const created = await moveRoute({ ...GOOD_TO_RETURN, qty: 3 }, [RETURN]);
        const slug = created.data.document.slug as string;

        expect((await post(`${BASE}/${slug}/reverse`, reverseBody({ expected_version: 1 }), await tokenWith([READ, REJECT]))).status).toBe(403);
        expect((await post(`${BASE}/${slug}/reverse`, reverseBody({ expected_version: 1 }))).status).toBe(401);
    });

    test("201 with the reverse key, one activity row, and none on a replay", async () => {
        const created = await moveRoute({ ...GOOD_TO_RETURN, qty: 3 }, [RETURN]);
        const slug = created.data.document.slug as string;
        const token = await tokenWith([READ, REVERSE]);
        const body = reverseBody({ expected_version: 1 });

        const first = await post(`${BASE}/${slug}/reverse`, body, token);
        const again = await post(`${BASE}/${slug}/reverse`, body, token);

        expect(first.status).toBe(201);
        expect(again.status).toBe(200);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        const reversal = (await first.json()).data.document;
        expect(await logRows("Pembalik", reversal.slug)).toBe(1);
    });
});

describe("GET /fg/condition: keys (AC141)", () => {
    test("403 with the reject key only and no read key, and 200 with the read key and the return key", async () => {
        expect((await get(BASE, await tokenWith([REJECT]))).status).toBe(403);
        expect((await get(BASE, await tokenWith([READ, RETURN]))).status).toBe(200);
    });

    test("filter move=GOOD_RETURN lists only GOOD to RETURN documents", async () => {
        await moveRoute({ ...GOOD_TO_RETURN, qty: 3 }, [RETURN]);
        await moveRoute({ qty: 2 }, [REJECT]);

        const res = await get(`${BASE}?move=GOOD_RETURN`, await tokenWith([READ, RETURN]));
        const items = (await res.json()).data.items as Array<{ from_condition: string; to_condition: string }>;

        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({ from_condition: "GOOD", to_condition: "RETURN" });
    });
});

// A multipart upload with one PDF, the title, and a fresh key.
function uploadForm(): FormData {
    const form = new FormData();
    form.append("file", attachmentFile("lampiran-retur.pdf", PDF_BYTES));
    form.append("title", "Foto retur");
    form.append("idempotency_key", randomUUID());
    return form;
}

const uploadPath = (slug: string) => `${BASE}/${slug}/attachments`;

describe("POST /fg/condition/:slug/attachments: key of the move (AC124, AC141)", () => {
    test("upload needs the key of the move: 403 with the reject key for a GOOD to RETURN document, 201 with the return key", async () => {
        const created = await moveRoute({ ...GOOD_TO_RETURN, qty: 3 }, [RETURN]);
        const slug = created.data.document.slug as string;
        const documentId = await documentIdOf(slug);
        expect(documentId).toBeTruthy();

        const refused = await app.request(uploadPath(slug), {
            method: "POST",
            headers: { Authorization: `Bearer ${await tokenWith([REJECT])}` },
            body: uploadForm(),
        });
        expect(refused.status).toBe(403);
        expect(putSpy).toHaveBeenCalledTimes(0);

        const accepted = await app.request(uploadPath(slug), {
            method: "POST",
            headers: { Authorization: `Bearer ${await tokenWith([RETURN])}` },
            body: uploadForm(),
        });
        expect(accepted.status).toBe(201);
        expect(putSpy).toHaveBeenCalledTimes(1);
    });

    test("one activity row for the first upload, and none for a replay with the same key (BR74)", async () => {
        const created = await moveRoute({ ...GOOD_TO_RETURN, qty: 3 }, [RETURN]);
        const slug = created.data.document.slug as string;
        const key = randomUUID();
        const form = () => {
            const body = new FormData();
            body.append("file", attachmentFile("lampiran-retur.pdf", PDF_BYTES));
            body.append("title", "Foto retur");
            body.append("idempotency_key", key);
            return body;
        };
        const headers = { Authorization: `Bearer ${await tokenWith([RETURN])}` };

        const first = await app.request(uploadPath(slug), { method: "POST", headers, body: form() });
        const again = await app.request(uploadPath(slug), { method: "POST", headers, body: form() });

        expect(first.status).toBe(201);
        expect(again.status).toBe(200);
        expect(await logRows("Lampiran", slug)).toBe(1);
    });
});

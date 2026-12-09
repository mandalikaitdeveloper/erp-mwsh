import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { z } from "zod";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../setup.js";
import { itemPlanningFixture } from "../fixtures/item-planning.fixture.js";
import { ResponseRmNoteHistoryListSchema, ResponseRmNoteSaveSchema } from "@erp/shared/forecast/rm/note.schema";

// Routes of docs/modules/forecast/rm-notes/api.md on items (S3b-1 T11, BR16, BR19). AC5, AC21, AB1, AB5, AB7.
const BASE = "/api/app/forecast/rm/notes";
const ACTOR_EMAIL = "rm-note-routes@test.local";
const PREFIX = "RMNR-";
const SKU = `${PREFIX}R1`;
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
const fixture = itemPlanningFixture(PREFIX);
// The id of the item of the test; set in beforeEach (the item id is a UUID).
let RM_ID = "";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const json = (token: string) => ({ ...auth(token), "content-type": "application/json" });

const SaveEnvelopeSchema = z.object({ status: z.literal("success"), data: ResponseRmNoteSaveSchema });
const HistoryEnvelopeSchema = z.object({ status: z.literal("success"), data: ResponseRmNoteHistoryListSchema });

let superToken: string;
let noPermToken: string;
let readToken: string;
let adjustToken: string;

async function cleanup(): Promise<void> {
    await fixture.cleanup();
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR_EMAIL } });
}

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: ACTOR_EMAIL });
    noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: ACTOR_EMAIL });
    readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:read"], is_system: false, email: ACTOR_EMAIL });
    adjustToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:adjust"], is_system: false, email: ACTOR_EMAIL });
});

beforeEach(async () => {
    await cleanup();
    RM_ID = (await fixture.createRm({ sku: SKU })).id;
});
afterEach(cleanup);

const body = (overrides: Record<string, unknown> = {}) => ({ month: 11, year: 2026, text: "Order maju", version: 0, ...overrides });
const put = (payload: unknown, token = adjustToken, slug = RM_ID) =>
    app.request(`${BASE}/${slug}`, { method: "PUT", headers: json(token), body: JSON.stringify(payload) });
const history = (query = "", token = readToken, slug = RM_ID) => app.request(`${BASE}/${slug}/history${query}`, { headers: auth(token) });

describe("RM notes: authentication and authorization", () => {
    test("both routes answer 401 without a token", async () => {
        expect((await app.request(`${BASE}/${RM_ID}`, { method: "PUT", body: JSON.stringify(body()) })).status).toBe(401);
        expect((await app.request(`${BASE}/${RM_ID}/history`)).status).toBe(401);
    });

    test("both routes answer 403 without a key (is_system: false)", async () => {
        expect((await put(body(), noPermToken)).status).toBe(403);
        expect((await history("", noPermToken)).status).toBe(403);
    });

    test("AC5: forecast:rm:read reads the history (200) and cannot save (403)", async () => {
        expect((await history("", readToken)).status).toBe(200);
        expect((await put(body(), readToken)).status).toBe(403);
        expect(await prisma.rmPlanningNote.count({ where: { item_id: RM_ID } })).toBe(0);
    });

    test("forecast:rm:adjust saves; a system token passes every check", async () => {
        expect((await put(body())).status).toBe(200);
        expect((await history("", superToken)).status).toBe(200);
        expect((await put(body({ text: "Kedua", version: 1 }), superToken)).status).toBe(200);
    });
});

describe("RM notes: save", () => {
    test("returns the note with the shared schema and writes one activity log row", async () => {
        const res = await put(body({ text: "  Order maju  " }));

        expect(res.status).toBe(200);
        const parsed = SaveEnvelopeSchema.parse(await res.json());
        expect(parsed.data).toMatchObject({ text: "Order maju", version: 1, updated_by: ACTOR_EMAIL });
        const logs = await prisma.loggingActivity.findMany({ where: { email: ACTOR_EMAIL } });
        expect(logs).toHaveLength(1);
        expect(logs[0]?.activity).toBe("UPDATE");
        // S02: the log names the SKU, not the item id.
        expect(JSON.stringify(logs[0])).toContain(SKU);
    });

    test("a clear returns null; a BR6 no-op writes no activity log", async () => {
        await put(body());
        expect((await put(body({ version: 0 }))).status).toBe(200);

        const cleared = await put(body({ text: "", version: 1 }));

        expect(cleared.status).toBe(200);
        expect(SaveEnvelopeSchema.parse(await cleared.json()).data).toBeNull();
        const logs = await prisma.loggingActivity.findMany({ where: { email: ACTOR_EMAIL } });
        expect(logs).toHaveLength(2);
    });

    test("a stale version answers 409", async () => {
        await put(body());

        const res = await put(body({ text: "Lain", version: 0 }));

        expect(res.status).toBe(409);
    });

    test("AC21: a stale version answers 409 and writes no revision row", async () => {
        await put(body());
        const before = await prisma.rmPlanningNoteRevision.count({ where: { item_id: RM_ID } });

        const res = await put(body({ text: "Lain", version: 0 }));

        expect(res.status).toBe(409);
        expect(await prisma.rmPlanningNoteRevision.count({ where: { item_id: RM_ID } })).toBe(before);
        expect(await prisma.rmPlanningNote.findFirstOrThrow({ where: { item_id: RM_ID } })).toMatchObject({ note: "Order maju", version: 1 });
    });

    test("an unknown item answers 404 and an id that is not a UUID answers 422", async () => {
        expect((await put(body(), adjustToken, UNKNOWN_ID)).status).toBe(404);
        expect((await history("", readToken, UNKNOWN_ID)).status).toBe(404);
        expect((await put(body(), adjustToken, "rmnote-route-missing")).status).toBe(422);
    });

    test("AB1: client-set and unknown fields answer 422", async () => {
        for (const extra of [{ created_by: "x@y.z" }, { updated_by: "x" }, { rm_id: RM_ID }, { unknown: 1 }, { rm_slug: SKU }, { item_id: RM_ID }]) {
            expect((await put(body(extra))).status).toBe(422);
        }
        expect(await prisma.rmPlanningNote.count({ where: { item_id: RM_ID } })).toBe(0);
    });

    test("AB5: a text over 2000 characters answers 422; a body over the limit answers 413", async () => {
        expect((await put(body({ text: "x".repeat(2001) }))).status).toBe(422);
        expect((await put(body({ text: "x".repeat(2000) }))).status).toBe(200);

        const oversized = await put({ ...body({ version: 1 }), padding: "x".repeat(20 * 1024) });

        expect(oversized.status).toBe(413);
    });

    test("month and year out of range answer 422", async () => {
        expect((await put(body({ month: 13 }))).status).toBe(422);
        expect((await put(body({ year: 1999 }))).status).toBe(422);
    });
});

describe("RM notes: history", () => {
    test("returns revisions with the shared schema, newest first", async () => {
        await put(body({ text: "A" }));
        await put(body({ text: "B", version: 1 }));

        const res = await history();

        expect(res.status).toBe(200);
        const parsed = HistoryEnvelopeSchema.parse(await res.json());
        expect(parsed.data.items.map((item) => item.text_after)).toEqual(["B", "A"]);
    });

    test("month without year and take over 100 answer 422", async () => {
        expect((await history("?month=11")).status).toBe(422);
        expect((await history("?take=101")).status).toBe(422);
        expect((await history("?month=11&year=2026&take=100")).status).toBe(200);
    });

    test("AB7: no route changes or deletes a revision", async () => {
        await put(body());
        const revision = await prisma.rmPlanningNoteRevision.findFirstOrThrow({ where: { item_id: RM_ID } });

        for (const method of ["PATCH", "DELETE", "PUT"] as const) {
            const res = await app.request(`${BASE}/${RM_ID}/history/${revision.id}`, { method, headers: json(superToken), body: JSON.stringify(body()) });
            expect(res.status).toBe(404);
        }
        expect(await prisma.rmPlanningNoteRevision.count({ where: { item_id: RM_ID } })).toBe(1);
    });

    test("the /notes paths are not caught by the /:item_id route", async () => {
        const res = await history();

        expect(HistoryEnvelopeSchema.safeParse(await res.json()).success).toBe(true);
    });
});

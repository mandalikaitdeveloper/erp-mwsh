import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { QC_PENYERAHAN_MAX_LOTS_READ, ResponseQCPenyerahanListSchema, ResponseQCPenyerahanLotListSchema, ResponseQCPenyerahanSchema } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { cleanupPenyerahan, seedDocument, seedWaitingLot, type WaitingLot } from "./penyerahan.fixture.js";

const BASE = "/api/app/qc/penyerahan";
const tokens = { none: "", otherKeys: "", reader: "", noCategory: "" };
const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });

beforeAll(async () => {
    tokens.none = await token([]);
    // The other QC read keys give no access to a Penyerahan (S01).
    tokens.otherKeys = await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.issueRead, PERMISSIONS.qc.categoryLocalRead]);
    tokens.noCategory = await token([PERMISSIONS.qc.penyerahanRead]);
    tokens.reader = await token([PERMISSIONS.qc.penyerahanRead, PERMISSIONS.qc.categoryLocalRead]);
});

let lot: WaitingLot;
let document: { slug: string };
beforeEach(async () => {
    await cleanupPenyerahan();
    lot = await seedWaitingLot({ qty: 20, good: 20 });
    document = await seedDocument([lot]);
});
afterEach(cleanupPenyerahan);

const get = (path: string, bearer?: string) => app.request(`${BASE}${path}`, bearer ? { headers: { Authorization: `Bearer ${bearer}` } } : {});

describe("GET /qc/penyerahan", () => {
    test("every read answers 401 without a token and 403 without qc:penyerahan:read", async () => {
        for (const path of ["", "/lots", `/${document.slug}`]) {
            expect((await get(path)).status).toBe(401);
            for (const bearer of [tokens.none, tokens.otherKeys]) expect((await get(path, bearer)).status).toBe(403);
        }
    });

    test("both lists and the detail answer 200 in the shape of the contract", async () => {
        const lots = await get("/lots?status=RELEASE&take=10", tokens.reader);
        expect(lots.status).toBe(200);
        // R1: the item fields, no rm, fg, or paired_fg (BR13).
        const [first] = ResponseQCPenyerahanLotListSchema.parse((await lots.json() as { data: unknown }).data).items;
        expect(first).toMatchObject({ slug: lot.lot_slug, item: { id: lot.item_id }, item_unit_qty: 20 });
        expect(first).not.toHaveProperty("rm");
        expect(first).not.toHaveProperty("fg");
        const documents = await get("?status=RECEIVED", tokens.reader);
        expect(documents.status).toBe(200);
        expect(ResponseQCPenyerahanListSchema.parse((await documents.json() as { data: unknown }).data).items[0]!.slug).toBe(document.slug);
        const detail = await get(`/${document.slug}`, tokens.reader);
        expect(detail.status).toBe(200);
        expect(ResponseQCPenyerahanSchema.parse((await detail.json() as { data: unknown }).data).items).toHaveLength(1);
    });

    test("the largest read by slug passes the query limit of the API with real slugs", async () => {
        const slugs = [lot.lot_slug,...Array.from({ length: QC_PENYERAHAN_MAX_LOTS_READ - 1 }, () => `qcl-${crypto.randomUUID()}`)];
        const answer = await get(`/lots?take=${QC_PENYERAHAN_MAX_LOTS_READ}&lots=${encodeURIComponent(slugs.join(","))}`, tokens.reader);
        expect(answer.status).toBe(200);
        expect((await answer.json() as { data: { items: { slug: string }[] } }).data.items.map(({ slug }) => slug)).toEqual([lot.lot_slug]);
    });

    test("AB4: without the PO category key the lists are empty and the detail answers 403", async () => {
        for (const path of ["", "/lots"]) expect(await (await get(path, tokens.noCategory)).json()).toMatchObject({ data: { items: [], total: 0 } });
        expect((await get(`/${document.slug}`, tokens.noCategory)).status).toBe(403);
    });

    test("an unknown document answers 404, and a wrong query answers 422", async () => {
        expect((await get("/qch-unknown", tokens.reader)).status).toBe(404);
        for (const path of ["?status=HOLD", "?status=DRAFT", "?page=0", "?take=0", "/lots?status=REJECT", "/lots?page=0", `/lots?search=${"x".repeat(101)}`]) {
            expect((await get(path, tokens.reader)).status).toBe(422);
        }
    });
});

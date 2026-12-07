import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { productionRecipeImportQueue } from "../../../../modules/application/production/recipe/import/queue/recipe-import.queue.js";
import { PREFIX, bearer, cleanup, mint, seedConvertedRm, seedFg, seedRm, seedUnitConversion } from "../recipe.fixture.js";

// Routes of the recipe import (docs/modules/production/recipe/api.md): auth, the file limit, the
// idempotent execute, the owner scope, and the activity log (BR16, BR20, BR24, S01, S06, AB3, AB6).

const IMPORT_URL = "/api/app/production/recipe/import";
const GOR = `${PREFIX}GOR-30`;
const FO = `${PREFIX}FO-AAA`;
const WRITER_EMAIL = "prd-import-route-writer@test.local";
const OTHER_EMAIL = "prd-import-route-other@test.local";
const WRITE_PERMS = ["production:recipe:write"];
const READ_PERMS = ["production:recipe:read"];

const cell = (value: string): string => (/[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);
const csvText = (rows: string[][], headers = ["FG SKU", "RM SKU", "QUANTITY", "USE SIZE CALC"]): string =>
    [headers.map(cell).join(","), ...rows.map((row) => row.map(cell).join(","))].join("\r\n");
const validCsv = (): string => csvText([[GOR, FO, "1", "FALSE"]]);

const upload = (token: string | null, text: string | Uint8Array) => {
    const form = new FormData();
    const bytes = typeof text === "string" ? new TextEncoder().encode(text) : text;
    form.append("file", new File([new Uint8Array(bytes)], "recipes.csv", { type: "text/csv" }));
    return app.request(`${IMPORT_URL}/preview`, { method: "POST", headers: token ? bearer(token) : {}, body: form });
};

const execute = (token: string | null, importId: string, mode: "replace" | "append") =>
    app.request(`${IMPORT_URL}/execute`, {
        method: "POST",
        headers: { ...(token ? bearer(token) : {}), "Content-Type": "application/json" },
        body: JSON.stringify({ import_id: importId, mode }),
    });

const statusOf = (token: string | null, importId: string) =>
    app.request(`${IMPORT_URL}/status/${importId}`, { headers: token ? bearer(token) : {} });

const previewOf = (token: string | null, importId: string) =>
    app.request(`${IMPORT_URL}/preview/${importId}`, { headers: token ? bearer(token) : {} });

// Seeds the two items of the file and uploads it. Returns the import id of the preview.
async function previewFor(token: string): Promise<string> {
    await seedFg(GOR);
    await seedRm(FO);
    const response = await upload(token, validCsv());
    expect(response.status).toBe(201);
    const body = (await response.json()) as { data: { import_id: string } };
    return body.data.import_id;
}

let writer: string;
let reader: string;
let other: string;

beforeEach(async () => {
    await cleanup();
    await productionRecipeImportQueue.drain(true);
    writer = await mint(WRITE_PERMS, WRITER_EMAIL);
    reader = await mint(READ_PERMS, WRITER_EMAIL);
    other = await mint(WRITE_PERMS, OTHER_EMAIL);
});

afterEach(async () => {
    await productionRecipeImportQueue.drain(true);
    await cleanup();
});

describe("S01: the four import routes need production:recipe:write", () => {
    test("401: no token answers 401 on the preview, the preview read, the execute, and the status", async () => {
        const importId = crypto.randomUUID();

        expect((await upload(null, validCsv())).status).toBe(401);
        expect((await previewOf(null, importId)).status).toBe(401);
        expect((await execute(null, importId, "replace")).status).toBe(401);
        expect((await statusOf(null, importId)).status).toBe(401);
    });

    test("403: a read-only token answers 403 on the four routes, before any lookup", async () => {
        const importId = crypto.randomUUID();

        expect((await upload(reader, validCsv())).status).toBe(403);
        expect((await previewOf(reader, importId)).status).toBe(403);
        expect((await execute(reader, importId, "replace")).status).toBe(403);
        expect((await statusOf(reader, importId)).status).toBe(403);
    });
});

describe("AC25: the upload limit and the header text on the route", () => {
    test("AC25: a file of 10 MiB plus 1 byte answers 413 PAYLOAD_TOO_LARGE", async () => {
        const response = await upload(writer, new Uint8Array(10 * 1024 * 1024 + 1));

        expect(response.status).toBe(413);
        expect(((await response.json()) as { code: string }).code).toBe("PAYLOAD_TOO_LARGE");
    });

    test("AC25: a file without the header QUANTITY answers 400 with the header text", async () => {
        const response = await upload(writer, csvText([[GOR, FO, "FALSE"]], ["FG SKU", "RM SKU", "USE SIZE CALC"]));

        expect(response.status).toBe(400);
        expect(((await response.json()) as { message: string }).message).toBe("Header wajib 'QUANTITY' tidak ditemukan");
    });
});

describe("AC31, AB3: one session, one job", () => {
    test("AC31: a second execute returns the same job; another mode answers 409; another user answers 404", async () => {
        const importId = await previewFor(writer);

        const first = await execute(writer, importId, "replace");
        const second = await execute(writer, importId, "replace");
        const otherMode = await execute(writer, importId, "append");
        const foreign = await execute(other, importId, "replace");

        expect(first.status).toBe(202);
        expect(((await first.json()) as { data: { import_id: string } }).data.import_id).toBe(importId);
        expect(second.status).toBe(202);
        expect(((await second.json()) as { data: { import_id: string } }).data.import_id).toBe(importId);
        expect(otherMode.status).toBe(409);
        expect(foreign.status).toBe(404);
        expect(await productionRecipeImportQueue.getJob(importId)).not.toBeNull();
    });

    test("AB3: two executes of one session at the same time give one job, and both answer with it", async () => {
        const importId = await previewFor(writer);

        const [a, b] = await Promise.all([execute(writer, importId, "replace"), execute(writer, importId, "replace")]);

        expect(a.status).toBe(202);
        expect(b.status).toBe(202);
        expect(((await a.json()) as { data: { import_id: string } }).data.import_id).toBe(importId);
        expect(((await b.json()) as { data: { import_id: string } }).data.import_id).toBe(importId);
        expect((await productionRecipeImportQueue.getJobs(["waiting", "delayed", "active"])).filter((job) => job.id === importId)).toHaveLength(1);
    });

    test("AC31: the status of the queued job answers 200 with state queued and no groups yet", async () => {
        const importId = await previewFor(writer);
        await execute(writer, importId, "replace");

        const response = await statusOf(writer, importId);

        expect(response.status).toBe(200);
        const body = (await response.json()) as { data: { state: string; progress: number; result: { groups: unknown[] } } };
        expect(body.data.state).toBe("queued");
        expect(body.data.progress).toBe(0);
        expect(body.data.result.groups).toEqual([]);
    });
});

describe("AB6: another user reads no preview and no status", () => {
    test("AB6: the preview, the execute, and the status of another user answer 404", async () => {
        const importId = await previewFor(writer);
        await execute(writer, importId, "replace");

        expect((await previewOf(other, importId)).status).toBe(404);
        expect((await statusOf(other, importId)).status).toBe(404);
    });
});

describe("AC39: the preview and the execute write one activity row each", () => {
    test("AC39: a preview and one execute give two CREATE rows for the actor", async () => {
        const logger = await mint(WRITE_PERMS, "prd-import-log@test.local");
        await seedFg(GOR);
        await seedRm(FO);
        const uploaded = await upload(logger, validCsv());
        const importId = ((await uploaded.json()) as { data: { import_id: string } }).data.import_id;

        await execute(logger, importId, "replace");

        const rows = await prisma.loggingActivity.findMany({ where: { email: "prd-import-log@test.local", activity: "CREATE" } });
        expect(rows).toHaveLength(2);
    });
});

describe("BR45, AC100, AC101: the preview route carries the UNIT column", () => {
    const KA = `${PREFIX}KA-0.6MM`;
    const KTP_GOR = `${PREFIX}KTP-GOR`;
    const headers = ["FG SKU", "RM SKU", "QUANTITY", "USE SIZE CALC", "UNIT"];

    type PreviewBody = { data: { valid_fg: number; rows: Array<{ unit_text?: string; errors: Array<{ message: string }> }>; groups: Array<{ items: Array<{ unit_id?: number | null }> }> } };

    test("AC100: a file with a UNIT cell answers 201 with the resolved unit_id and the unit text of the row", async () => {
        const conversion = await seedUnitConversion();
        await seedConvertedRm(KA, conversion);
        await seedFg(KTP_GOR);

        const response = await upload(writer, csvText([[KTP_GOR, KA, "1", "FALSE", `${PREFIX}PCS KTP`]], headers));

        expect(response.status).toBe(201);
        const body = (await response.json()) as PreviewBody;
        expect(body.data.valid_fg).toBe(1);
        expect(body.data.groups[0]?.items[0]?.unit_id).toBe(conversion.ktp);
        expect(body.data.rows[0]?.unit_text).toBe(`${PREFIX}PCS KTP`);
    });

    test("AC101: a unit outside the conversion answers 201 with a row error that names the cell", async () => {
        const conversion = await seedUnitConversion();
        await seedConvertedRm(KA, conversion);
        await seedFg(KTP_GOR);

        const response = await upload(writer, csvText([[KTP_GOR, KA, "1", "FALSE", "LUSIN"]], headers));

        expect(response.status).toBe(201);
        const body = (await response.json()) as PreviewBody;
        expect(body.data.valid_fg).toBe(0);
        expect(body.data.rows[0]?.errors[0]?.message).toBe(`Satuan 'LUSIN' tidak ada di konversi ${KA}`);
    });
});

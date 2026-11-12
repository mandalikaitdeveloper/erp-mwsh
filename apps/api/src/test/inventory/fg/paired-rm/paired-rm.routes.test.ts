import { describe, test, expect, beforeAll, beforeEach, afterEach, afterAll, spyOn } from "bun:test";
import { FG_ALREADY_PAIRED, PAIR_UNIT_MISMATCH, RM_BARCODE_TAKEN, RMBarcodeTakenDetailsSchema, ResponseFGSchema } from "@erp/shared/inventory/fg/fg.schema";
import app from "../../../../app.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import prisma from "../../../../config/prisma.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import * as rmSheetQueue from "../../../../modules/application/inventory/rm/sheet/sheet.queue.js";
import { pairTestUnitId } from "../../../fixtures/pair-unit.js";

const EMAIL = "staff@test.local";
const ALL = ["inventory:fg:write", "inventory:rm:write", "forecast:recipe:write", "inventory:rm:read"];
const rmSheetSpy = spyOn(rmSheetQueue, "enqueueRMSheetSync");
const tokens: Record<string, string> = {};

const mint = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: EMAIL });

beforeAll(async () => {
    tokens.all = await mint(ALL);
    tokens.noReadRm = await mint(ALL.filter((perm) => perm !== "inventory:rm:read"));
    for (const missing of ALL) tokens[`without:${missing}`] = await mint(ALL.filter((perm) => perm !== missing));
});

async function cleanup(): Promise<void> {
    await prisma.loggingActivity.deleteMany({ where: { email: EMAIL } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { code: { startsWith: "FPRT-" } } } });
    await prisma.rawMaterialForecastParam.deleteMany({ where: { rm: { OR: [{ slug: { startsWith: "fprt-" } }, { barcode: { startsWith: "FPRT-" } }] } } });
    await prisma.rawMaterial.deleteMany({ where: { OR: [{ slug: { startsWith: "fprt-" } }, { barcode: { startsWith: "FPRT-" } }] } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "FPRT-" } } });
    await prisma.unit.deleteMany({ where: { slug: "fprt-other-unit" } });
}

beforeEach(async () => {
    await cleanup();
    rmSheetSpy.mockClear();
    rmSheetSpy.mockImplementation(async () => {});
});
afterEach(cleanup);
afterAll(() => rmSheetSpy.mockRestore());

async function createFG(code: string) {
    return prisma.finishGood.create({ data: { code, slug: code.toLowerCase(), name: `FG ${code}`, unit_id: await pairTestUnitId() }, select: { id: true, slug: true } });
}

async function createRM(slug: string, options: { barcode?: string; unitId?: number } = {}) {
    return prisma.rawMaterial.create({
        data: { slug, name: `RM ${slug}`, barcode: options.barcode ?? null, unit_id: options.unitId ?? await pairTestUnitId() },
        select: { id: true, slug: true },
    });
}

const post = (slug: string, body: unknown, token?: string) =>
    app.request(`/api/app/inventory/fg/${slug}/paired-rm`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: typeof body === "string" ? body : JSON.stringify(body),
    });

const lastLog = async () =>
    (await prisma.loggingActivity.findFirst({ where: { email: EMAIL }, orderBy: { created_at: "desc" } }))?.description;

describe("POST /api/app/inventory/fg/:slug/paired-rm", () => {
    test("401 without a token", async () => {
        const res = await post("fprt-any", { mode: "NEW" });
        expect(res.status).toBe(401);
    });

    for (const missing of ALL) {
        const body = { mode: "EXISTING", rm_slug: "fprt-rm" };
        test(`403 without ${missing} in mode EXISTING, and nothing is written`, async () => {
            const fg = await createFG(`FPRT-403-${missing.replaceAll(":", "-").toUpperCase()}`);
            await createRM("fprt-rm");

            const res = await post(fg.slug, body, tokens[`without:${missing}`]);

            expect(res.status).toBe(403);
            expect(await prisma.rawMaterial.count({ where: { paired_fg_id: fg.id } })).toBe(0);
        });
    }

    test("mode NEW does not need inventory:rm:read", async () => {
        const fg = await createFG("FPRT-NEW-NOREAD");

        const res = await post(fg.slug, { mode: "NEW" }, tokens.noReadRm);

        expect(res.status).toBe(200);
    });

    test("413 for a body over 4 KiB, before validation", async () => {
        const fg = await createFG("FPRT-413");

        const res = await post(fg.slug, JSON.stringify({ mode: "EXISTING", rm_slug: "x".repeat(5000) }), tokens.all);

        expect(res.status).toBe(413);
    });

    test("422 for an extra field, an unknown mode, and an RM slug in mode NEW", async () => {
        const fg = await createFG("FPRT-422");
        for (const body of [{ mode: "NEW", rm_slug: "x" }, { mode: "REPLACE" }, { mode: "EXISTING", rm_slug: "x", updated_by: "a@b.c" }]) {
            const res = await post(fg.slug, body, tokens.all);
            expect(res.status).toBe(422);
        }
    });

    test("404 for a missing FG", async () => {
        const res = await post("fprt-missing", { mode: "NEW" }, tokens.all);
        expect(res.status).toBe(404);
    });

    test("200 links the RM, returns the FG with paired_rm, and logs the pair", async () => {
        const fg = await createFG("FPRT-OK");
        const rm = await createRM("fprt-rm-ok", { barcode: "FPRT-OK" });

        const res = await post(fg.slug, { mode: "EXISTING", rm_slug: rm.slug }, tokens.all);

        expect(res.status).toBe(200);
        const parsed = ResponseFGSchema.safeParse((await res.json()).data);
        expect(parsed.success).toBe(true);
        expect(parsed.data?.paired_rm).toEqual({ slug: rm.slug, barcode: "FPRT-OK", name: "RM fprt-rm-ok", is_deleted: false });
        expect(await lastLog()).toBe(`Paired FG FPRT-OK with RM ${rm.id} (FPRT-OK); added to recipe`);
    });

    test("409 FG_ALREADY_PAIRED on a repeat", async () => {
        const fg = await createFG("FPRT-TWICE");

        expect((await post(fg.slug, { mode: "NEW" }, tokens.all)).status).toBe(200);
        const res = await post(fg.slug, { mode: "NEW" }, tokens.all);

        expect(res.status).toBe(409);
        expect((await res.json()).code).toBe(FG_ALREADY_PAIRED);
        expect(await prisma.rawMaterial.count({ where: { paired_fg_id: fg.id } })).toBe(1);
    });

    test("409 RM_BARCODE_TAKEN names the RM only to an RM reader", async () => {
        const fg = await createFG("FPRT-TAKEN");
        const taken = await createRM("fprt-rm-taken", { barcode: "FPRT-TAKEN" });

        const withRead = await post(fg.slug, { mode: "NEW" }, tokens.all);
        const withoutRead = await post(fg.slug, { mode: "NEW" }, tokens.noReadRm);

        expect(withRead.status).toBe(409);
        const withBody = await withRead.json();
        expect(withBody.code).toBe(RM_BARCODE_TAKEN);
        expect(RMBarcodeTakenDetailsSchema.parse(withBody.details)).toEqual({ rm_slug: taken.slug, rm_name: "RM fprt-rm-taken", is_deleted: false });
        expect(withoutRead.status).toBe(409);
        const withoutBody = await withoutRead.json();
        expect(withoutBody.code).toBe(RM_BARCODE_TAKEN);
        expect(withoutBody.details).toBeUndefined();
    });

    test("422 PAIR_UNIT_MISMATCH for an RM of another unit", async () => {
        const fg = await createFG("FPRT-UNIT");
        const kg = (await prisma.unit.create({ data: { slug: "fprt-other-unit", name: "FPRT Other" } })).id;
        const rm = await createRM("fprt-rm-kg", { unitId: kg });

        const res = await post(fg.slug, { mode: "EXISTING", rm_slug: rm.slug }, tokens.all);

        expect(res.status).toBe(422);
        expect((await res.json()).code).toBe(PAIR_UNIT_MISMATCH);
    });

    test("the activity log has no control character from the FG code (S26)", async () => {
        const fg = await prisma.finishGood.create({
            data: { code: "FPRT-CR\r\nFAKE ENTRY", slug: "fprt-crlf", name: "FG CRLF", unit_id: await pairTestUnitId() },
        });
        const rm = await createRM("fprt-rm-crlf");

        const res = await post(fg.slug, { mode: "EXISTING", rm_slug: rm.slug }, tokens.all);

        expect(res.status).toBe(200);
        const log = await lastLog();
        expect(log).toBeDefined();
        expect(log).not.toMatch(/[\u0000-\u001f\u007f]/);
        expect(log).toContain(`Paired FG FPRT-CRFAKE ENTRY with RM ${rm.id}`);
    });
});

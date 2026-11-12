import { describe, test, expect, beforeAll, beforeEach, afterEach, afterAll, spyOn } from "bun:test";
import { ResponseFGDeleteSchema, ResponseFGSchema } from "@erp/shared/inventory/fg/fg.schema";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import prisma from "../../../config/prisma.js";
import { TEST_STAFF_ID } from "../../setup.js";
import * as fgSheetQueue from "../../../queues/fg-sheet.queue.js";
import * as rmSheetQueue from "../../../modules/application/inventory/rm/sheet/sheet.queue.js";
import { pairTestUnitId } from "../../fixtures/pair-unit.js";

// FG README PC1, PC3, TD1, TD4, AB23, AB24, AB26.
const EMAIL = "staff@test.local";
const PAIR = ["inventory:fg:write", "inventory:rm:write", "forecast:recipe:write", "inventory:rm:read"];
const fgSheetSpy = spyOn(fgSheetQueue, "enqueueFGSheetSync");
const rmSheetSpy = spyOn(rmSheetQueue, "enqueueRMSheetSync");
const tokens: Record<string, string> = {};
const token = (name: string): string => {
    const value = tokens[name];
    if (!value) throw new Error(`token ${name} not minted`);
    return value;
};
const mint = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: EMAIL });

beforeAll(async () => {
    tokens.pair = await mint(PAIR);
    for (const missing of PAIR.slice(1)) tokens[`without:${missing}`] = await mint(PAIR.filter((perm) => perm !== missing));
    tokens.fgWriteOnly = await mint(["inventory:fg:write"]);
    tokens.delete = await mint(["inventory:fg:delete"]);
    tokens.builder = await mint(["inventory:fg:write", "inventory:rm:write", "forecast:recipe:write"]);
});

async function cleanup(): Promise<void> {
    await prisma.loggingActivity.deleteMany({ where: { email: EMAIL } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { code: { startsWith: "FPCD-" } } } });
    await prisma.rawMaterialForecastParam.deleteMany({ where: { rm: { OR: [{ slug: { startsWith: "fpcd-" } }, { barcode: { startsWith: "FPCD-" } }] } } });
    await prisma.rawMaterial.deleteMany({ where: { OR: [{ slug: { startsWith: "fpcd-" } }, { barcode: { startsWith: "FPCD-" } }] } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: "FPCD-" } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "FPCD-" } } });
}

beforeEach(async () => {
    await cleanup();
    for (const spy of [fgSheetSpy, rmSheetSpy]) {
        spy.mockClear();
        spy.mockImplementation(async () => {});
    }
});
afterEach(cleanup);
afterAll(() => {
    fgSheetSpy.mockRestore();
    rmSheetSpy.mockRestore();
});

const request = (method: string, path: string, token: string, body?: unknown) =>
    app.request(`/api/app/inventory/fg${path}`, {
        method,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

const fgBody = (code: string, extra: Record<string, unknown> = {}) => ({ code, name: `FG ${code}`, size: 30, unit: "Test Pair Unit", ...extra });

const lastLog = async () =>
    (await prisma.loggingActivity.findFirst({ where: { email: EMAIL }, orderBy: { id: "desc" } }))?.description;

async function pairedFg(code: string) {
    const unit_id = await pairTestUnitId();
    const fg = await prisma.finishGood.create({ data: { code, slug: code.toLowerCase(), name: `FG ${code}`, unit_id }, select: { id: true, slug: true } });
    const rm = await prisma.rawMaterial.create({
        data: { slug: `fpcd-rm-${code.toLowerCase()}`, barcode: code, name: `RM ${code}`, unit_id, paired_fg_id: fg.id },
        select: { id: true, slug: true },
    });
    return { fg, rm };
}

describe("POST /api/app/inventory/fg with paired_rm (PC1)", () => {
    test("201 creates the FG and its RM, and logs the pair", async () => {
        const res = await request("POST", "", token("pair"), fgBody("FPCD-C1", { paired_rm: { mode: "NEW" } }));

        expect(res.status).toBe(201);
        const fg = ResponseFGSchema.parse((await res.json()).data);
        expect(fg.paired_rm).toMatchObject({ barcode: "FPCD-C1", is_deleted: false });
        const rm = await prisma.rawMaterial.findFirstOrThrow({ where: { barcode: "FPCD-C1" } });
        expect(await lastLog()).toBe(`Created FG FPCD-C1, count_fg_stock_in_rm_planning=false; paired RM ${rm.id} (FPCD-C1); created RM; added to recipe`);
    });

    for (const missing of PAIR.slice(1)) {
        test(`403 without ${missing} when the body links an RM, and no FG is created (AB23)`, async () => {
            const res = await request("POST", "", token(`without:${missing}`), fgBody("FPCD-C2", { paired_rm: { mode: "EXISTING", rm_slug: "fpcd-any" } }));

            expect(res.status).toBe(403);
            expect(await prisma.finishGood.count({ where: { code: "FPCD-C2" } })).toBe(0);
        });
    }

    test("inventory:fg:write alone still creates an FG without a pair", async () => {
        const res = await request("POST", "", token("fgWriteOnly"), fgBody("FPCD-C3"));

        expect(res.status).toBe(201);
    });
});

describe("the pair field outside the create (PC3, AB24)", () => {
    test("PATCH /:slug with paired_rm answers 422 and changes nothing", async () => {
        const { fg } = await pairedFg("FPCD-U1");

        const res = await request("PATCH", `/${fg.slug}`, token("pair"), { name: "Renamed", paired_rm: { mode: "NEW" } });

        expect(res.status).toBe(422);
        expect((await prisma.finishGood.findUniqueOrThrow({ where: { id: fg.id } })).name).toBe("FG FPCD-U1");
    });

    test("POST /builder with fg.paired_rm answers 422", async () => {
        const res = await request("POST", "/builder", token("builder"), { fg: { ...fgBody("FPCD-B1"), gender: "UNISEX", status: "ACTIVE", paired_rm: { mode: "NEW" } }, create_paired_rm: false });

        expect(res.status).toBe(422);
        expect(await prisma.finishGood.count({ where: { code: "FPCD-B1" } })).toBe(0);
    });
});

describe("DELETE /api/app/inventory/fg/:slug?trash_paired_rm (TD1, TD4)", () => {
    test("false keeps the RM live, releases the pair, answers released_rm, and logs it", async () => {
        const { fg, rm } = await pairedFg("FPCD-D1");

        const res = await request("DELETE", `/${fg.slug}?trash_paired_rm=false`, token("delete"));

        expect(res.status).toBe(200);
        const body = ResponseFGDeleteSchema.parse((await res.json()).data);
        expect(body).toEqual({ slug: fg.slug, paired_rm: null, released_rm: { slug: rm.slug, barcode: "FPCD-D1", name: "RM FPCD-D1" } });
        expect(await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } })).toMatchObject({ deleted_at: null, paired_fg_id: null });
        expect(await lastLog()).toBe(`Soft deleted FG FPCD-D1; released paired RM ${rm.id} (FPCD-D1)`);
    });

    test("the delete log keeps no control character from the FG code or the RM barcode (S26)", async () => {
        const unit_id = await pairTestUnitId();
        const fg = await prisma.finishGood.create({ data: { code: "FPCD-D4\r\nFAKE", slug: "fpcd-d4", name: "FG D4", unit_id } });
        const rm = await prisma.rawMaterial.create({ data: { slug: "fpcd-rm-d4", barcode: "FPCD-D4\nX", name: "RM D4", unit_id, paired_fg_id: fg.id } });

        const res = await request("DELETE", `/${fg.slug}?trash_paired_rm=false`, token("delete"));

        expect(res.status).toBe(200);
        const log = await lastLog();
        expect(log).not.toMatch(/[\u0000-\u001f\u007f]/);
        expect(log).toBe(`Soft deleted FG FPCD-D4FAKE; released paired RM ${rm.id} (FPCD-D4X)`);
    });

    test("no query keeps T1: the RM goes to trash with the FG", async () => {
        const { fg, rm } = await pairedFg("FPCD-D2");

        const res = await request("DELETE", `/${fg.slug}`, token("delete"));

        expect(res.status).toBe(200);
        expect(ResponseFGDeleteSchema.parse((await res.json()).data)).toMatchObject({ paired_rm: { slug: rm.slug }, released_rm: null });
        expect((await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } })).deleted_at).not.toBeNull();
    });

    test("422 for a value that is not true or false, and nothing is written (AB26)", async () => {
        const { fg } = await pairedFg("FPCD-D3");

        const res = await request("DELETE", `/${fg.slug}?trash_paired_rm=maybe`, token("delete"));

        expect(res.status).toBe(422);
        expect((await prisma.finishGood.findUniqueOrThrow({ where: { id: fg.id } })).deleted_at).toBeNull();
    });
});

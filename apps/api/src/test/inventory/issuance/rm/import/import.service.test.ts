import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import { redisClient } from "../../../../../config/redis.js";
import prisma from "../../../../../config/prisma.js";
import * as importService from "../../../../../modules/application/inventory/issuance/rm/import/import.service.js";
import { setFgForecastActive } from "../rm-issuance.fixture.js";

// The real BullMQ queue runs here. A module mock would leak into import.queue.test.ts in the same process.

const ACTOR = "import-svc@test.local";
const HEADERS = "BARCODE,QTY\n";

async function createRM(suffix: string, isOthers = true) {
    const cat = await prisma.rawMatCategories.upsert({
        where: { slug: "imp-svc-cat" }, update: {}, create: { slug: "imp-svc-cat", name: "Imp Svc Cat" },
    });
    const unit = await prisma.unit.upsert({
        where: { slug: "imp-svc-unit" }, update: {}, create: { slug: "imp-svc-unit", name: "Imp Svc Unit" },
    });
    return prisma.rawMaterial.create({
        data: {
            slug: `imp-svc-rm-${suffix}`, barcode: `IMP-RM-${suffix}`,
            name: `Import RM ${suffix}`, is_others: isOthers,
            raw_mat_categories_id: cat.id, unit_id: unit.id, updated_by: ACTOR,
        },
    });
}

beforeEach(async () => {
    // Default for this file: FG Forecast inactive, so RM Issuance import accepts writes (BR2).
    await setFgForecastActive(false);
    await prisma.rMIssuance.deleteMany({ where: { rm: { slug: { startsWith: "imp-svc-rm-" } } } });
    await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: "imp-svc-rm-" } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: "IMP-" } } });
});

afterEach(async () => {
    await prisma.rMIssuance.deleteMany({ where: { rm: { slug: { startsWith: "imp-svc-rm-" } } } });
    await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: "imp-svc-rm-" } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: "IMP-" } } });
    await setFgForecastActive(true);
});

describe("rmIssuanceImport.preview", () => {
    test("returns 201 payload with parsed BARCODE,QTY rows", async () => {
        await createRM("Prev");
        const csv = Buffer.from(`${HEADERS}IMP-RM-Prev,1.25`, "utf8");
        const result = await importService.preview(csv, ACTOR);
        expect(result.total).toBe(1);
        expect(result.valid).toBe(1);
        expect(result.invalid).toBe(0);
        expect(result.import_id).toBeTruthy();
        expect(result.rows[0]?.barcode).toBe("IMP-RM-Prev");
        expect(result.rows[0]?.qty).toBe(1.25);
    });

    test("accepts a regular RM with is_others false while FG Forecast is inactive (AC4)", async () => {
        await createRM("Regular", false);
        const result = await importService.preview(Buffer.from(`${HEADERS}IMP-RM-Regular,50`, "utf8"), ACTOR);
        expect(result).toMatchObject({ total: 1, valid: 1, invalid: 0 });
        expect(result.rows[0]).toMatchObject({ barcode: "IMP-RM-Regular", qty: 50, errors: [] });
    });

    test("answers 409 RM_ISSUANCE_DISABLED while FG Forecast is active and keeps no preview (AC8)", async () => {
        await createRM("ModeOn");
        await setFgForecastActive(true);
        const csv = Buffer.from(`${HEADERS}IMP-RM-ModeOn,1`, "utf8");
        await expect(importService.preview(csv, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "RM_ISSUANCE_DISABLED" });
    });

    test("skips rows whose QTY cell is empty", async () => {
        await createRM("Empty");
        await createRM("Full");
        const result = await importService.preview(Buffer.from(`${HEADERS}IMP-RM-Empty,\nIMP-RM-Full,2`, "utf8"), ACTOR);
        expect(result.total).toBe(1);
        expect(result.rows[0]).toMatchObject({ barcode: "IMP-RM-Full", qty: 2, errors: [] });
    });

    test("rejects invalid barcodes and missing headers", async () => {
        const csvNoBarcode = Buffer.from("BARCODE,QTY\n,1", "utf8");
        const noBarcode = await importService.preview(csvNoBarcode, ACTOR);
        expect(noBarcode.invalid).toBe(1);
        expect(noBarcode.rows[0]?.errors).not.toEqual([]);

        const csvBadCode = Buffer.from("BARCODE,QTY\n=FORMULA,1", "utf8");
        const formula = await importService.preview(csvBadCode, ACTOR);
        expect(formula.invalid).toBe(1);
    });

    test("rejects unknown barcodes", async () => {
        const csv = Buffer.from(`${HEADERS}UNKNOWN-RM,1`, "utf8");
        const result = await importService.preview(csv, ACTOR);
        expect(result.invalid).toBe(1);
        expect(result.rows[0]?.errors[0]).toContain("tidak ditemukan");
    });

    test("rejects duplicate barcodes in file", async () => {
        await createRM("Dup");
        const csv = Buffer.from(`${HEADERS}IMP-RM-Dup,1\nIMP-RM-Dup,2`, "utf8");
        const result = await importService.preview(csv, ACTOR);
        expect(result.valid).toBe(0);
        expect(result.invalid).toBe(2);
    });

    test("rejects empty file", async () => {
        const csv = Buffer.from("BARCODE,QTY", "utf8");
        await expect(importService.preview(csv, ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    });

    test("rejects too large file", async () => {
        const rows = Array.from({ length: 6000 }, (_, i) => `RM-${i},1`).join("\n");
        const csv = Buffer.from(`${HEADERS}${rows}`, "utf8");
        await expect(importService.preview(csv, ACTOR)).rejects.toMatchObject({ statusCode: 413 });
    });
});

describe("rmIssuanceImport.execute", () => {
    test("enqueues import job after successful preview", async () => {
        await createRM("Exec");
        const csv = Buffer.from(`${HEADERS}IMP-RM-Exec,2.5`, "utf8");
        const preview = await importService.preview(csv, ACTOR);
        const ch = await prisma.issuanceChannel.create({
            data: { code: "IMP-EXEC-CH", name: "Imp Exec Ch", created_by: ACTOR, updated_by: ACTOR },
        });
        const result = await importService.execute(preview.import_id, ACTOR, 2026, 7, ch.code);
        expect(result.state).toBe("queued");
    });

    test("rejects concurrent execute with 409", async () => {
        await createRM("Conc");
        const csv = Buffer.from(`${HEADERS}IMP-RM-Conc,1`, "utf8");
        const preview = await importService.preview(csv, ACTOR);
        const ch = await prisma.issuanceChannel.create({
            data: { code: "IMP-CONC-CH", name: "Imp Conc Ch", created_by: ACTOR, updated_by: ACTOR },
        });
        await importService.execute(preview.import_id, ACTOR, 2026, 7, ch.code);
        await expect(importService.execute(preview.import_id, ACTOR, 2026, 7, ch.code)).rejects.toMatchObject({ statusCode: 409 });
    });

    test("rejects execute for the current month and later before acquiring lock", async () => {
        const latest = latestClosedPeriod();
        for (const offset of [1, 2]) {
            const index = latest.year * 12 + latest.month - 1 + offset;
            const importId = crypto.randomUUID();
            await expect(importService.execute(importId, ACTOR, Math.floor(index / 12), (index % 12) + 1, "X"))
                .rejects.toMatchObject({ statusCode: 400, code: "PERIOD_NOT_CLOSED" });
            expect(await redisClient.exists(`rm:issuance:import:lock:${importId}`)).toBe(0);
        }
    });

    test("rejects execute without preview cache", async () => {
        await expect(importService.execute(crypto.randomUUID(), ACTOR, 2026, 7, "X"))
            .rejects.toMatchObject({ statusCode: 400 });
    });

    test("rejects inactive channel", async () => {
        await createRM("Inact");
        const csv = Buffer.from(`${HEADERS}IMP-RM-Inact,1`, "utf8");
        const preview = await importService.preview(csv, ACTOR);
        const ch = await prisma.issuanceChannel.create({
            data: { code: "IMP-INACT-CH", name: "Imp Inact Ch", is_active: false, created_by: ACTOR, updated_by: ACTOR },
        });
        await expect(importService.execute(preview.import_id, ACTOR, 2026, 7, ch.code)).rejects.toMatchObject({ statusCode: 400 });
    });

    test("answers 409 RM_ISSUANCE_DISABLED with a closed period and takes no lock while FG Forecast is active (AC8)", async () => {
        await createRM("ModeExec");
        const preview = await importService.preview(Buffer.from(`${HEADERS}IMP-RM-ModeExec,1`, "utf8"), ACTOR);
        await setFgForecastActive(true);
        await expect(importService.execute(preview.import_id, ACTOR, 2026, 7, "X"))
            .rejects.toMatchObject({ statusCode: 409, code: "RM_ISSUANCE_DISABLED" });
        expect(await redisClient.exists(`rm:issuance:import:lock:${preview.import_id}`)).toBe(0);
    });

    test("the mode reason wins over the open period while FG Forecast is active (AC8, mode priority)", async () => {
        const latest = latestClosedPeriod();
        const index = latest.year * 12 + latest.month;
        await setFgForecastActive(true);
        await expect(importService.execute(crypto.randomUUID(), ACTOR, Math.floor(index / 12), (index % 12) + 1, "X"))
            .rejects.toMatchObject({ statusCode: 409, code: "RM_ISSUANCE_DISABLED" });
    });
});

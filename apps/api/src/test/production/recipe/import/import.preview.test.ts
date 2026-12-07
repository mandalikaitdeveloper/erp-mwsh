import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import pg from "pg";
import { parseProductionRecipeCsv } from "../../../../modules/application/production/recipe/import/import-parse.shared.js";
import { getPreview, preview } from "../../../../modules/application/production/recipe/import/import.service.js";
import { PREFIX, cleanup, seedConvertedRm, seedFg, seedRm, seedUnitConversion, setItem } from "../recipe.fixture.js";

// Preview of the recipe CSV (docs/modules/production/recipe: BR16–BR21, BR29, BR34, AC25–AC48, AC67).
// Real Postgres and Redis. The preview reads the rows and writes only the Redis snapshot (flow.md → Import).

const ACTOR = "prd-import-preview@test.local";
const HEADERS = ["FG SKU", "RM SKU", "QUANTITY", "USE SIZE CALC"];
const GOR = `${PREFIX}GOR-30`;
const MYS = `${PREFIX}MYS-50`;
const FO = `${PREFIX}FO-AAA`;

const cell = (value: string): string => (/[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);
const csv = (rows: string[][], headers: string[] = HEADERS): Buffer =>
    Buffer.from([headers.map(cell).join(","), ...rows.map((row) => row.map(cell).join(","))].join("\r\n"), "utf8");

beforeEach(async () => {
    await cleanup();
});

describe("AC25: the file limits and the required headers", () => {
    test("AC25: a file without the header QUANTITY answers 400 with the header text", async () => {
        await seedFg(GOR);
        const file = csv([[GOR, FO, "FALSE"]], ["FG SKU", "RM SKU", "USE SIZE CALC"]);

        await expect(preview(file, ACTOR)).rejects.toMatchObject({
            statusCode: 400,
            message: "Header wajib 'QUANTITY' tidak ditemukan",
        });
    });

    test("AC25: a file of 10 MiB plus 1 byte answers 413", async () => {
        const file = Buffer.alloc(10 * 1024 * 1024 + 1, 0x41);

        await expect(preview(file, ACTOR)).rejects.toMatchObject({ statusCode: 413 });
    });

    test("AC25: a file with 50,001 data rows answers 413", async () => {
        const rows = Array.from({ length: 50_001 }, () => [GOR, FO, "1", "FALSE"]);

        await expect(preview(csv(rows), ACTOR)).rejects.toMatchObject({ statusCode: 413 });
    });
});

describe("S06: the row cap stops the parse at the cap", () => {
    const dataRows = (count: number): string[][] => Array.from({ length: count }, () => [GOR, FO, "1", "FALSE"]);

    test("S06: a file of exactly 50,000 data rows parses", () => {
        const parsed = parseProductionRecipeCsv(csv(dataRows(50_000)));

        expect(parsed.rows).toHaveLength(50_000);
    });

    test("S06: a file over the cap answers 413 even when its tail is not valid CSV", async () => {
        // The parse must stop at the first row over the cap. Reading the unclosed quote would answer 400 instead.
        const text = `${HEADERS.join(",")}\r\n${dataRows(50_001).map((row) => row.join(",")).join("\r\n")}\r\n"unclosed\r\n`;

        await expect(preview(Buffer.from(text, "utf8"), ACTOR)).rejects.toMatchObject({ statusCode: 413 });
    });

    test("S06: blank lines between rows do not hide rows over the cap", async () => {
        // A line-based stop would count the blank lines and read fewer rows, so an over-cap file would pass short.
        const text = `${HEADERS.join(",")}\r\n${dataRows(50_001).map((row) => `${row.join(",")}\r\n\r\n`).join("")}`;

        await expect(preview(Buffer.from(text, "utf8"), ACTOR)).rejects.toMatchObject({ statusCode: 413 });
    });
});

describe("AC32, AC26: the headers of the new contract", () => {
    test("AC32: the old headers FG CODE and RM BARCODE refuse the whole file and name FG SKU", async () => {
        await seedFg(GOR);
        const file = csv([[GOR, FO, "1", "FALSE"]], ["FG CODE", "RM BARCODE", "QUANTITY", "USE SIZE CALC"]);

        await expect(preview(file, ACTOR)).rejects.toMatchObject({
            statusCode: 400,
            message: "Header wajib 'FG SKU' tidak ditemukan",
        });
    });

    test("AC26: the DESCRIPTION cells are ignored, so two different descriptions give a valid group", async () => {
        await seedFg(GOR);
        await seedRm(FO);
        await seedRm(`${PREFIX}BTL-30`);
        const file = csv(
            [[GOR, "Lama", FO, "1", "FALSE"], [GOR, "Baru", `${PREFIX}BTL-30`, "2", "FALSE"]],
            ["FG SKU", "DESCRIPTION", "RM SKU", "QUANTITY", "USE SIZE CALC"],
        );

        const result = await preview(file, ACTOR);

        expect(result.groups).toHaveLength(1);
        expect(result.groups[0]?.errors).toEqual([]);
        expect(result.valid_fg).toBe(1);
    });
});

describe("AC27, AC28: row errors and the whole-group skip", () => {
    test("AC27: a bad row skips its group as a whole and the other group stays valid", async () => {
        await seedFg(GOR);
        const mys = await seedFg(MYS);
        await setItem(mys.id, { status: "DISCONTINUE" });
        await seedRm(FO);
        const file = csv([
            [GOR, FO, "1", "FALSE"],
            [GOR, FO, "1.5.5", "FALSE"],
            [MYS, FO, "1", "FALSE"],
        ]);

        const result = await preview(file, ACTOR);

        expect(result.valid_fg).toBe(1);
        expect(result.invalid_fg).toBe(1);
        expect(result.rows.filter((row) => row.fg_sku === GOR).map((row) => row.status)).toEqual(["skipped", "skipped"]);
        expect(result.rows.find((row) => row.fg_sku === MYS)?.status).toBe("valid");
    });

    test("AC28: seven bad rows each carry their own row error", async () => {
        await seedFg(GOR);
        const trash = await seedFg(`${PREFIX}TRASH-FG`);
        await setItem(trash.id, { deleted_at: new Date() });
        await seedRm(FO);
        const others = await seedRm(`${PREFIX}ATM-10`);
        await setItem(others.id, { is_others: true });
        const file = csv([
            [`${PREFIX}NOPE-FG`, FO, "1", "FALSE"],
            [FO, FO, "1", "FALSE"],
            [`${PREFIX}TRASH-FG`, FO, "1", "FALSE"],
            [GOR, `${PREFIX}X-99`, "1", "FALSE"],
            [GOR, `${PREFIX}ATM-10`, "1", "FALSE"],
            [GOR, FO, "1,5", "FALSE"],
            [GOR, FO, "1", "YA"],
        ]);

        const result = await preview(file, ACTOR);

        const rowsWithErrors = result.rows.filter((row) => row.errors.length > 0);
        expect(rowsWithErrors.map((row) => row.row_number)).toEqual([2, 3, 4, 5, 6, 7, 8]);
        expect(result.rows.every((row) => row.status === "skipped")).toBe(true);
        expect(result.valid_fg).toBe(0);
    });
});

describe("AC35, AC36, AC43: warnings and item eligibility", () => {
    test("AC35: a pair line with the setting on gives a warning that names the SKU and the group stays valid", async () => {
        const kek = await seedFg(`${PREFIX}KTB-GOR`);
        await setItem(kek.id, { plan_purchase: true });
        await seedRm(`${PREFIX}KA-0.4MM`);
        const file = csv([
            [`${PREFIX}KTB-GOR`, `${PREFIX}KTB-GOR`, "1", "FALSE"],
            [`${PREFIX}KTB-GOR`, `${PREFIX}KA-0.4MM`, "0.006944", "TRUE"],
        ]);

        const result = await preview(file, ACTOR);

        expect(result.rows[0]?.status).toBe("warning");
        expect(result.rows[0]?.warnings[0]?.message).toContain(`${PREFIX}KTB-GOR`);
        expect(result.groups[0]?.errors).toEqual([]);
        expect(result.warning_rows).toBe(1);
        expect(result.valid_fg).toBe(1);
    });

    test("AC36: a bought FG with the setting off cannot be a component: the row is an error", async () => {
        await seedFg(GOR);
        await seedFg(`${PREFIX}A10M-GOR`);
        const file = csv([[GOR, `${PREFIX}A10M-GOR`, "1", "FALSE"]]);

        const result = await preview(file, ACTOR);

        expect(result.rows[0]?.status).toBe("skipped");
        expect(result.rows[0]?.errors[0]?.message).toContain(`${PREFIX}A10M-GOR`);
    });

    test("AC43: a NEW_LAUNCHING FG is a row error and names the status", async () => {
        const newFg = await seedFg(`${PREFIX}NEW-01`);
        await setItem(newFg.id, { status: "NEW_LAUNCHING" });
        await seedRm(FO);
        const file = csv([[`${PREFIX}NEW-01`, FO, "1", "FALSE"]]);

        const result = await preview(file, ACTOR);

        expect(result.rows[0]?.status).toBe("skipped");
        expect(result.rows[0]?.errors[0]?.message).toContain("NEW_LAUNCHING");
        expect(result.valid_fg).toBe(0);
    });
});

describe("AB9, AB11, AC48: wrong components and the collision line", () => {
    test("AB9: a component in Trash is a row error", async () => {
        await seedFg(GOR);
        const old = await seedRm(`${PREFIX}OLD-01`);
        await setItem(old.id, { deleted_at: new Date() });
        const file = csv([[GOR, `${PREFIX}OLD-01`, "1", "FALSE"]]);

        const result = await preview(file, ACTOR);

        expect(result.rows[0]?.status).toBe("skipped");
    });

    test("AC48: an own-item line of an FG with the setting off is an error that skips the whole group", async () => {
        await seedFg(`${PREFIX}A10M-GOR`);
        await seedRm(FO);
        const file = csv([
            [`${PREFIX}A10M-GOR`, `${PREFIX}A10M-GOR`, "1", "FALSE"],
            [`${PREFIX}A10M-GOR`, FO, "1", "FALSE"],
        ]);

        const result = await preview(file, ACTOR);

        expect(result.groups[0]?.errors.some((error) => error.message.includes(`${PREFIX}A10M-GOR`))).toBe(true);
        expect(result.rows.map((row) => row.status)).toEqual(["skipped", "skipped"]);
        expect(result.valid_fg).toBe(0);
    });

    test("AB11, AC48: the same own-item line with the setting on is skipped with a warning and the rest imports", async () => {
        const fg = await seedFg(`${PREFIX}A10M-GOR`);
        await setItem(fg.id, { plan_purchase: true });
        await seedRm(FO);
        const file = csv([
            [`${PREFIX}A10M-GOR`, `${PREFIX}A10M-GOR`, "1", "FALSE"],
            [`${PREFIX}A10M-GOR`, FO, "1", "FALSE"],
        ]);

        const result = await preview(file, ACTOR);

        expect(result.rows.map((row) => row.status)).toEqual(["warning", "valid"]);
        expect(result.groups[0]?.errors).toEqual([]);
        expect(result.valid_fg).toBe(1);
    });
});

describe("AC67, AB16: the loop check of the file", () => {
    test("AC67: two groups that close a loop are row errors that name the chain; the third group stays valid", async () => {
        const kem = await seedFg(`${PREFIX}KEM-GIF`);
        await setItem(kem.id, { plan_purchase: true });
        const ktb = await seedFg(`${PREFIX}KTB-GOR`);
        await setItem(ktb.id, { plan_purchase: true });
        const mys = await seedFg(MYS);
        await setItem(mys.id, { status: "DISCONTINUE" });
        await seedRm(FO);
        const file = csv([
            [`${PREFIX}KEM-GIF`, `${PREFIX}KTB-GOR`, "1", "FALSE"],
            [`${PREFIX}KTB-GOR`, `${PREFIX}KEM-GIF`, "1", "FALSE"],
            [MYS, FO, "1", "FALSE"],
        ]);

        const result = await preview(file, ACTOR);

        expect(result.rows.map((row) => row.status)).toEqual(["skipped", "skipped", "valid"]);
        expect(result.rows[0]?.errors[0]?.message).toBe(`Resep berputar: ${PREFIX}KEM-GIF → ${PREFIX}KTB-GOR → ${PREFIX}KEM-GIF`);
        expect(result.rows[1]?.errors[0]?.message).toContain("Resep berputar");
        expect(result.valid_fg).toBe(1);
    });
});

describe("AB6, D09: the snapshot owner and the fixed query count", () => {
    test("AB6: another user does not read the preview; the owner does", async () => {
        await seedFg(GOR);
        await seedRm(FO);
        const saved = await preview(csv([[GOR, FO, "1", "FALSE"]]), ACTOR);

        expect((await getPreview(saved.import_id, ACTOR)).import_id).toBe(saved.import_id);
        await expect(getPreview(saved.import_id, "prd-other@test.local")).rejects.toMatchObject({ statusCode: 404 });
    });

    test("D09: the preview sends the same number of SQL statements for 2 rows and for 200 rows", async () => {
        await seedFg(GOR);
        await seedFg(MYS);
        await seedRm(FO);
        // Every statement of the adapter goes through the driver's Client.query (the pool calls it too).
        const statements = spyOn(pg.Client.prototype, "query");
        try {
            await preview(csv([[GOR, FO, "1", "FALSE"], [MYS, FO, "1", "FALSE"]]), ACTOR);
            const small = statements.mock.calls.length;
            statements.mockClear();

            // 100 lines per group: a group over the line limit (F2) is refused before the loop check, so it changes the statements.
            const many = Array.from({ length: 100 }, () => [[GOR, FO, "1", "FALSE"], [MYS, FO, "2", "FALSE"]]).flat();
            await preview(csv(many), ACTOR);
            const large = statements.mock.calls.length;

            expect(small).toBeGreaterThan(0);
            expect(large).toBe(small);
        } finally {
            statements.mockRestore();
        }
    });
});

describe("AC100, AC101, BR45: the UNIT column", () => {
    const UNIT_HEADERS = [...HEADERS, "UNIT"];
    const KA = `${PREFIX}KA-0.6MM`;
    const KTP_NAME = `${PREFIX}PCS KTP`;
    const unitCsv = (rows: string[][]): Buffer => csv(rows, UNIT_HEADERS);

    // KTP-GOR uses the converted RM KA-0.6MM (item unit KG); GOR-30 uses the RM FO-AAA without a conversion.
    async function seedUnits() {
        const conversion = await seedUnitConversion();
        await seedConvertedRm(KA, conversion);
        await seedFg(`${PREFIX}KTP-GOR`);
        await seedFg(GOR);
        await seedRm(FO);
        return conversion;
    }

    test("AC100: a file without the UNIT column keeps the item unit on every line", async () => {
        await seedUnits();

        const result = await preview(csv([[`${PREFIX}KTP-GOR`, KA, "1", "FALSE"], [GOR, FO, "2", "TRUE"]]), ACTOR);

        expect(result.valid_fg).toBe(2);
        expect(result.groups.flatMap((group) => group.items.map((line) => line.unit_id))).toEqual([null, null]);
        expect(result.rows.map((row) => row.unit_text ?? "")).toEqual(["", ""]);
    });

    test("AC100: a UNIT cell matches the unit name trimmed and case-insensitive; an empty cell and the item unit give null", async () => {
        const conversion = await seedUnits();
        await seedFg(`${PREFIX}KTP-AAA`);
        await seedFg(`${PREFIX}KTP-BBB`);

        const result = await preview(unitCsv([
            [`${PREFIX}KTP-GOR`, KA, "1", "FALSE", ` ${KTP_NAME.toLowerCase()} `],
            [`${PREFIX}KTP-AAA`, KA, "1", "FALSE", ""],
            [`${PREFIX}KTP-BBB`, KA, "1", "FALSE", `${PREFIX}kg`],
            [GOR, FO, "2", "TRUE", ""],
        ]), ACTOR);

        expect(result.valid_fg).toBe(4);
        expect(result.groups.map((group) => group.items[0]?.unit_id)).toEqual([conversion.ktp, null, null, null]);
        expect(result.rows[0]?.unit_text).toBe(KTP_NAME.toLowerCase());
        expect(result.rows[0]?.status).toBe("valid");
    });

    test("AC101: a unit outside the conversion and a unit for an RM without a conversion are row errors that name the cell; both groups are skipped", async () => {
        await seedUnits();

        const result = await preview(unitCsv([
            [`${PREFIX}KTP-GOR`, KA, "1", "FALSE", `${PREFIX}PCS KTB`],
            [GOR, FO, "1", "FALSE", "LUSIN"],
        ]), ACTOR);

        expect(result.rows.map((row) => row.status)).toEqual(["skipped", "skipped"]);
        expect(result.rows[0]?.errors[0]?.message).toBe(`Satuan '${PREFIX}PCS KTB' tidak ada di konversi ${KA}`);
        expect(result.rows[1]?.errors[0]?.message).toBe(`Satuan 'LUSIN' tidak ada di konversi ${FO}`);
        expect(result.valid_fg).toBe(0);
        expect(result.invalid_fg).toBe(2);
    });

    test("F3 (H03): a 300-character UNIT cell is cut to 60 characters with an ellipsis in the row message", async () => {
        await seedUnits();
        const longCell = "X".repeat(300);

        const result = await preview(unitCsv([[`${PREFIX}KTP-GOR`, KA, "1", "FALSE", longCell]]), ACTOR);

        expect(result.rows[0]?.status).toBe("skipped");
        expect(result.rows[0]?.errors[0]?.message).toBe(`Satuan '${"X".repeat(60)}…' tidak ada di konversi ${KA}`);
    });

    test("F3 (H03): a cell of exactly 60 characters is echoed whole, without an ellipsis", async () => {
        await seedUnits();
        const cellOf60 = "Y".repeat(60);

        const result = await preview(unitCsv([[`${PREFIX}KTP-GOR`, KA, "1", "FALSE", cellOf60]]), ACTOR);

        expect(result.rows[0]?.errors[0]?.message).toBe(`Satuan '${cellOf60}' tidak ada di konversi ${KA}`);
    });

    test("BR45: a bad UNIT cell skips only its group; the group of another FG stays valid", async () => {
        await seedUnits();

        const result = await preview(unitCsv([
            [`${PREFIX}KTP-GOR`, KA, "1", "FALSE", "LUSIN"],
            [GOR, FO, "1", "FALSE", ""],
        ]), ACTOR);

        expect(result.rows.map((row) => row.status)).toEqual(["skipped", "valid"]);
        expect(result.valid_fg).toBe(1);
    });

    test("BR45: the column QUANTITY RM UNIT is accepted and ignored", async () => {
        const conversion = await seedUnits();

        const result = await preview(csv(
            [[`${PREFIX}KTP-GOR`, KA, "1", "FALSE", KTP_NAME, "0.001437"]],
            [...HEADERS, "UNIT", "QUANTITY RM UNIT"],
        ), ACTOR);

        expect(result.valid_fg).toBe(1);
        expect(result.groups[0]?.items[0]).toMatchObject({ quantity: 1, unit_id: conversion.ktp });
    });

    test("BR45: a UNIT edit that resolves to another unit changes the payload hash; two spellings of one unit do not", async () => {
        await seedUnits();
        const hashOf = async (unit: string): Promise<string> =>
            (await preview(unitCsv([[`${PREFIX}KTP-GOR`, KA, "1", "FALSE", unit]]), ACTOR)).payload_hash;

        const ktp = await hashOf(KTP_NAME);
        const ktpLower = await hashOf(KTP_NAME.toLowerCase());
        const pack = await hashOf(`${PREFIX}PACK`);
        const itemUnit = await hashOf("");

        expect(ktpLower).toBe(ktp);
        expect(pack).not.toBe(ktp);
        expect(itemUnit).not.toBe(ktp);
        expect(itemUnit).not.toBe(pack);
    });

    test("D09: the preview sends the same number of SQL statements for 2 rows and for 200 rows with units", async () => {
        await seedUnits();
        await seedFg(MYS);
        const statements = spyOn(pg.Client.prototype, "query");
        try {
            await preview(unitCsv([[`${PREFIX}KTP-GOR`, KA, "1", "FALSE", KTP_NAME], [MYS, KA, "1", "FALSE", `${PREFIX}PACK`]]), ACTOR);
            const small = statements.mock.calls.length;
            statements.mockClear();

            const many = Array.from({ length: 100 }, () => [
                [`${PREFIX}KTP-GOR`, KA, "1", "FALSE", KTP_NAME],
                [MYS, KA, "2", "FALSE", `${PREFIX}PACK`],
            ]).flat();
            await preview(unitCsv(many), ACTOR);
            const large = statements.mock.calls.length;

            expect(small).toBeGreaterThan(0);
            expect(large).toBe(small);
        } finally {
            statements.mockRestore();
        }
    });
});

import { describe, test, expect, beforeAll } from "bun:test";
import ExcelJS from "exceljs";
import app from "../../../../app.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../lib/permissions.js";
import { TEST_SUPERADMIN_ID } from "../../../setup.js";

// Route cases for the Excel and Sheets CSV rules (ADR 0024). No service is mocked here:
// the preview values come from the real parser, the real number rule, and the real database.

const BASE = "/api/app/inventory/fg/import";
const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS,
        is_system: true, email: "superadmin@test.local",
    });
});

const auth = () => ({ Authorization: `Bearer ${superToken}` });

type FgPreviewBody = {
    data: {
        valid: number;
        invalid: number;
        rows: Array<{ code: string; name: string; gender: string; size: number; errors: string[] }>;
    };
};

async function previewFile(content: string | Uint8Array<ArrayBuffer>, fileName: string) {
    const form = new FormData();
    form.append("file", new File([content], fileName, { type: "text/csv" }));
    return app.request(`${BASE}/preview`, { method: "POST", headers: auth(), body: form });
}

describe("FG import CSV delimiter and number routes (BR1, AC1-AC3)", () => {
    test("AC1: a semicolon file previews one valid row with CODE A001 and SIZE 100", async () => {
        const res = await previewFile("CODE;NAME;GENDER;SIZE\nA001;Kopi;UNISEX;100", "fg.csv");

        expect(res.status).toBe(201);
        const body = await res.json() as FgPreviewBody;
        expect(body.data.valid).toBe(1);
        expect(body.data.invalid).toBe(0);
        expect(body.data.rows[0]).toMatchObject({ code: "A001", size: 100, errors: [] });
    });

    test("AC2: a comma file with the same data previews the same rows as AC1", async () => {
        const semicolon = await (await previewFile("CODE;NAME;GENDER;SIZE\nA001;Kopi;UNISEX;100", "fg-semi.csv")).json() as FgPreviewBody;
        const comma = await (await previewFile("CODE,NAME,GENDER,SIZE\nA001,Kopi,UNISEX,100", "fg-comma.csv")).json() as FgPreviewBody;

        expect(comma.data.valid).toBe(semicolon.data.valid);
        expect(comma.data.invalid).toBe(semicolon.data.invalid);
        expect(comma.data.rows).toEqual(semicolon.data.rows);
    });

    test("AC3: a comma inside an unquoted NAME cell of a semicolon file stays text", async () => {
        const res = await previewFile("CODE;NAME;GENDER;SIZE\nA002;Kopi, Susu;UNISEX;100", "fg-name.csv");

        expect(res.status).toBe(201);
        const body = await res.json() as FgPreviewBody;
        expect(body.data.rows[0]?.name).toBe("Kopi, Susu");
        expect(body.data.rows[0]?.errors).toEqual([]);
    });
});

describe("FG import refuses an Excel file renamed to CSV (BR9, AC17)", () => {
    test("AC17: an .xlsx body named stock.csv gets 400 with the Indonesian Excel message", async () => {
        const workbook = new ExcelJS.Workbook();
        workbook.addWorksheet("Sheet1").addRow(["CODE", "NAME", "GENDER", "SIZE"]);
        const written: unknown = await workbook.xlsx.writeBuffer();
        if (!(written instanceof Uint8Array)) throw new Error("ExcelJS tidak mengembalikan byte");
        const xlsx = new Uint8Array(new ArrayBuffer(written.byteLength));
        xlsx.set(written);

        const res = await previewFile(xlsx, "stock.csv");

        expect(res.status).toBe(400);
        const body = await res.json() as { message: string; code: string };
        expect(body.message).toBe("File Excel (.xlsx) tidak didukung. Simpan sebagai CSV.");
        expect(body.code).toBe("XLSX_NOT_SUPPORTED");
    });
});

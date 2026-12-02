import { beforeAll, beforeEach, afterEach, describe, expect, test } from "bun:test";
import app from "../../../../../app.js";
import { encryptAccess } from "../../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../../lib/permissions.js";
import { TEST_SUPERADMIN_ID } from "../../../../setup.js";
import { setFgForecastActive } from "../rm-issuance.fixture.js";

// Route cases for the RM issuance QTY number rule (BR4, BR5, BR8). No service is mocked here.
// The FG Forecast switch is off so the preview accepts the request (BR2).

const BASE = "/api/app/inventory/issuance/rm/import";
let superToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin",
        perms: getAllPermissions().map((p) => p.key), is_system: true, email: "super@test.local",
    });
});

beforeEach(async () => {
    await setFgForecastActive(false);
});

afterEach(async () => {
    await setFgForecastActive(true);
});

type IssuancePreviewBody = {
    data: {
        valid: number;
        invalid: number;
        rows: Array<{ barcode: string; qty: number; errors: string[] }>;
    };
};

async function previewSemicolonFile(qtyCell: string) {
    const form = new FormData();
    form.append("file", new File([`BARCODE;QTY\nRM-QTY-001;${qtyCell}`], "issuance.csv", { type: "text/csv" }));
    const res = await app.request(`${BASE}/preview`, {
        method: "POST",
        headers: { Authorization: `Bearer ${superToken}` },
        body: form,
    });
    return { res, body: await res.clone().json() as IssuancePreviewBody };
}

describe("RM issuance QTY number rule through the preview route", () => {
    test("AC8: QTY 1,5 previews as 1.5", async () => {
        const { res, body } = await previewSemicolonFile("1,5");

        expect(res.status).toBe(201);
        expect(body.data.rows[0]?.qty).toBe(1.5);
        expect(body.data.rows[0]?.errors.some((e) => e.includes("Angka"))).toBe(false);
    });

    test("AC9: QTY 1.5 previews as 1.5", async () => {
        const { res, body } = await previewSemicolonFile("1.5");

        expect(res.status).toBe(201);
        expect(body.data.rows[0]?.qty).toBe(1.5);
    });

    test("AC11b: QTY 1,500 is refused as ambiguous with the reading 1500 or 1,5", async () => {
        const { res, body } = await previewSemicolonFile("1,500");

        expect(res.status).toBe(201);
        expect(body.data.invalid).toBe(1);
        expect(body.data.rows[0]?.qty).toBe(0);
        expect(body.data.rows[0]?.errors).toEqual(["Angka '1,500' ambigu. Tulis 1500 atau 1,5."]);
    });

    test("AC11c: QTY 1000,500 previews as 1000.5", async () => {
        const { res, body } = await previewSemicolonFile("1000,500");

        expect(res.status).toBe(201);
        expect(body.data.rows[0]?.qty).toBe(1000.5);
    });

    test("AC12: QTY 1.500,25 is refused with the BR4 message (plain number, no thousands separator)", async () => {
        const { res, body } = await previewSemicolonFile("1.500,25");

        expect(res.status).toBe(201);
        expect(body.data.invalid).toBe(1);
        expect(body.data.rows[0]?.errors).toEqual([
            "Angka '1.500,25' tidak valid. Pakai koma atau titik untuk desimal, tanpa pemisah ribuan (contoh: 10000 atau 1,5).",
        ]);
    });

    test("AC12c: QTY with spaces around, ' 2,5 ', previews as 2.5", async () => {
        const { res, body } = await previewSemicolonFile(" 2,5 ");

        expect(res.status).toBe(201);
        expect(body.data.rows[0]?.qty).toBe(2.5);
    });
});

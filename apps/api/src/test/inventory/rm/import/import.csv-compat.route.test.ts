import { describe, test, expect, beforeAll } from "bun:test";
import app from "../../../../app.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../lib/permissions.js";
import { TEST_SUPERADMIN_ID } from "../../../setup.js";

// Route cases for the RM number rule (BR4, BR5, BR8) on PRICE and MOQ. No service is mocked here.

const BASE = "/api/app/inventory/rm/import";
const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS,
        is_system: true, email: "superadmin@test.local",
    });
});

type RmPreviewBody = {
    data: {
        valid: number;
        invalid: number;
        rows: Array<{ barcode: string; price: number; errors: string[] }>;
    };
};

const RM_HEADER = "BARCODE,MATERIAL NAME,CATEGORY,UOM,MOQ,PRICE";

async function previewRmRow(row: string) {
    const form = new FormData();
    form.append("file", new File([`${RM_HEADER}\n${row}`], "rm.csv", { type: "text/csv" }));
    const res = await app.request(`${BASE}/preview`, {
        method: "POST",
        headers: { Authorization: `Bearer ${superToken}` },
        body: form,
    });
    return { res, body: await res.clone().json() as RmPreviewBody };
}

describe("RM import number rule on PRICE and MOQ through the preview route", () => {
    test("AC10: PRICE 10000 previews as 10000", async () => {
        const { res, body } = await previewRmRow("RM-PRICE-001,Minyak Kelapa,BASE,KG,1000,10000");

        expect(res.status).toBe(201);
        expect(body.data.rows[0]?.price).toBe(10000);
        expect(body.data.rows[0]?.errors.some((e) => e.includes("Angka"))).toBe(false);
    });

    test("AC11: PRICE 10.000 is refused as ambiguous, naming 10000 and 10", async () => {
        const { res, body } = await previewRmRow("RM-PRICE-002,Minyak Kelapa,BASE,KG,1000,10.000");

        expect(res.status).toBe(201);
        expect(body.data.invalid).toBe(1);
        expect(body.data.rows[0]?.errors).toContain("Angka '10.000' ambigu. Tulis 10000 atau 10.");
    });

    test("AC12b: MOQ '1 000' is refused as invalid with the BR4 message", async () => {
        const { res, body } = await previewRmRow("RM-MOQ-001,Minyak Kelapa,BASE,KG,1 000,10000");

        expect(res.status).toBe(201);
        expect(body.data.invalid).toBe(1);
        expect(body.data.rows[0]?.errors).toContain(
            "Angka '1 000' tidak valid. Pakai koma atau titik untuk desimal, tanpa pemisah ribuan (contoh: 10000 atau 1,5).",
        );
    });
});

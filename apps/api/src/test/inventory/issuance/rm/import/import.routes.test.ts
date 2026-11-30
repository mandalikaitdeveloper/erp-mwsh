import { beforeAll, beforeEach, afterEach, describe, expect, test } from "bun:test";
import app from "../../../../../app.js";
import { encryptAccess } from "../../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../../../setup.js";
import { setFgForecastActive } from "../rm-issuance.fixture.js";

const BASE = "/api/app/inventory/issuance/rm/import";
let superToken: string;
let importToken: string;
let noPermToken: string;

const json = (token: string) => ({
    Authorization: `Bearer ${token}`,
});

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin",
        perms: getAllPermissions().map((p) => p.key), is_system: true, email: "super@test.local",
    });
    importToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff",
        perms: ["inventory:rm-issuance:import"], is_system: false, email: "import@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff",
        perms: [], is_system: false, email: "staff@test.local",
    });
});

beforeEach(async () => {
    // Default for this file: FG Forecast inactive, so the import routes accept requests (BR2).
    await setFgForecastActive(false);
});

afterEach(async () => {
    await setFgForecastActive(true);
});

describe("RM issuance import routes", () => {
    test("preview requires auth and import permission", async () => {
        const form = new FormData();
        form.append("file", new File(["BARCODE,QTY\nRM-001,1"], "import.csv", { type: "text/csv" }));
        const res = await app.request(`${BASE}/preview`, { method: "POST", body: form });
        expect(res.status).toBe(401);

        const denied = new FormData();
        denied.append("file", new File(["BARCODE,QTY\nRM-001,1"], "import.csv", { type: "text/csv" }));
        const res2 = await app.request(`${BASE}/preview`, { method: "POST", headers: { Authorization: `Bearer ${noPermToken}` }, body: denied });
        expect(res2.status).toBe(403);
    });

    test("preview rejects oversized file", async () => {
        const bigCsv = "BARCODE,QTY\n" + "RM-001,1\n".repeat(100_000);
        const form = new FormData();
        form.append("file", new File([bigCsv], "big.csv", { type: "text/csv" }));
        const res = await app.request(`${BASE}/preview`, {
            method: "POST",
            headers: { Authorization: `Bearer ${importToken}` },
            body: form,
        });
        expect(res.status).toBe(413);
    });

    test("execute rejects without import permission", async () => {
        const res = await app.request(`${BASE}/execute`, {
            method: "POST", headers: { ...json(noPermToken), "Content-Type": "application/json" },
            body: JSON.stringify({ import_id: "00000000-0000-4000-8000-000000000000", year: 2026, month: 7, channel_code: "ONLINE" }),
        });
        expect(res.status).toBe(403);
    });

    test("status requires auth", async () => {
        const res = await app.request(`${BASE}/status/00000000-0000-4000-8000-000000000000`);
        expect(res.status).toBe(401);
    });
});

describe("RM issuance import routes while FG Forecast is active", () => {
    beforeEach(async () => {
        await setFgForecastActive(true);
    });

    test("preview answers 409 RM_ISSUANCE_DISABLED (AC8)", async () => {
        const form = new FormData();
        form.append("file", new File(["BARCODE,QTY\nRM-001,1"], "import.csv", { type: "text/csv" }));
        const res = await app.request(`${BASE}/preview`, {
            method: "POST",
            headers: { Authorization: `Bearer ${importToken}` },
            body: form,
        });
        expect(res.status).toBe(409);
        expect((await res.json()).code).toBe("RM_ISSUANCE_DISABLED");
    });

    test("execute answers 409 RM_ISSUANCE_DISABLED (AC8)", async () => {
        const res = await app.request(`${BASE}/execute`, {
            method: "POST", headers: { ...json(importToken), "Content-Type": "application/json" },
            body: JSON.stringify({ import_id: "00000000-0000-4000-8000-000000000000", year: 2026, month: 7, channel_code: "ONLINE" }),
        });
        expect(res.status).toBe(409);
        expect((await res.json()).code).toBe("RM_ISSUANCE_DISABLED");
    });
});

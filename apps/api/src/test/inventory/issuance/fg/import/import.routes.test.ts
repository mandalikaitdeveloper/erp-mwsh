import { beforeAll, afterEach, describe, expect, mock, test } from "bun:test";
import app from "../../../../../app.js";
import { encryptAccess } from "../../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../../lib/permissions.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../../setup.js";

const BASE = "/api/app/inventory/issuance/fg/import";
const ALL_PERMS = getAllPermissions().map((permission) => permission.key);
let superToken: string;
let noPermToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS,
        is_system: true, email: "superadmin@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: [],
        is_system: false, email: "staff@test.local",
    });
});

afterEach(() => mock.restore());

const auth = (token: string): HeadersInit => ({ Authorization: `Bearer ${token}` });

describe("FG issuance import routes", () => {
    test("preview requires auth and import permission", async () => {
        const form = new FormData();
        form.append("file", new File(["CODE,QTY\nFG-001,1"], "import.csv", { type: "text/csv" }));
        expect((await app.request(`${BASE}/preview`, { method: "POST", body: form })).status).toBe(401);
        const denied = new FormData();
        denied.append("file", new File(["CODE,QTY\nFG-001,1"], "import.csv", { type: "text/csv" }));
        expect((await app.request(`${BASE}/preview`, { method: "POST", headers: auth(noPermToken), body: denied })).status).toBe(403);
    });

    test("execute validates payload before handler", async () => {
        const response = await app.request(`${BASE}/execute`, {
            method: "POST",
            headers: { ...auth(superToken), "content-type": "application/json" },
            body: JSON.stringify({ import_id: "not-a-uuid", year: 2026, month: 7 }),
        });
        expect(response.status).toBe(400);
    });

    test("preview route returns 201 with valid fixture", async () => {
        const form = new FormData();
        form.append("file", new File(["CODE,QTY\nUNKNOWN-FG,1"], "import.csv", { type: "text/csv" }));
        const response = await app.request(`${BASE}/preview`, {
            method: "POST", headers: auth(superToken), body: form,
        });
        expect(response.status).toBe(201);
        expect((await response.json()).data.total).toBe(1);
    });

    test("preview rejects invalid MIME type", async () => {
        const form = new FormData();
        form.append("file", new File(["CODE,QTY\nFG-001,1"], "import.json", { type: "application/json" }));
        const response = await app.request(`${BASE}/preview`, {
            method: "POST", headers: auth(superToken), body: form,
        });
        expect(response.status).toBe(400);
    });

    test("preview returns 400 for malformed CSV", async () => {
        const form = new FormData();
        form.append("file", new File(['CODE,QTY\n"unterminated,1\n'], "import.csv", { type: "text/csv" }));
        const response = await app.request(`${BASE}/preview`, {
            method: "POST", headers: auth(superToken), body: form,
        });

        expect(response.status).toBe(400);
        const body = await response.json();
        expect(body).toMatchObject({
            success: false,
            error: "BadRequestError",
            message: "Format CSV tidak valid",
        });
        expect(JSON.stringify(body)).not.toContain("CsvError");
        expect(JSON.stringify(body)).not.toContain("CSV_QUOTE_NOT_CLOSED");
    });

    test("preview rejects oversized multipart before parsing", async () => {
        const response = await app.request(`${BASE}/preview`, {
            method: "POST",
            headers: {
                ...auth(superToken),
                "content-type": "multipart/form-data; boundary=test",
                "content-length": String(12 * 1024 * 1024),
            },
            body: "--test--",
        });
        expect(response.status).toBe(413);
    });
});

import { beforeAll, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";

// AC22 (docs/modules/forecast/fg-items/README.md, BR16): the old FG recipe API under Forecast is removed.
// A system token passes every permission check, so a 404 proves the route does not exist.
let token: string;
let readToken: string;
let noPermToken: string;

beforeAll(async () => {
    readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:read"], is_system: false, email: "staff@test.local" });
    noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "staff@test.local" });
    token = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local",
    });
});

const REMOVED_ROUTES: Array<[string, string]> = [
    ["GET", "/api/app/forecast/recipe"],
    ["GET", "/api/app/forecast/recipe/some-fg"],
    ["PUT", "/api/app/forecast/recipe/some-fg"],
    ["GET", "/api/app/forecast/recipe/lookup/materials"],
    ["GET", "/api/app/forecast/recipe/materials"],
    ["GET", "/api/app/forecast/recipe/materials/some-rm?start_month=10&start_year=2026&horizon=1"],
    ["GET", "/api/app/forecast/recipe/export/csv"],
    ["POST", "/api/app/forecast/recipe/import/preview"],
    ["GET", "/api/app/forecast/recipe/import/status"],
];

describe("removed forecast recipe API (AC22, BR16)", () => {
    for (const [method, path] of REMOVED_ROUTES) {
        test(`${method} ${path} returns 404`, async () => {
            const res = await app.request(path, { method, headers: { Authorization: `Bearer ${token}` } });
            expect(res.status).toBe(404);
        });
    }

    test("GET /api/app/forecast/recipe returns 404 for a token with forecast:read", async () => {
        const res = await app.request("/api/app/forecast/recipe", { headers: { Authorization: `Bearer ${readToken}` } });
        expect(res.status).toBe(404);
    });

    test("GET /api/app/forecast/recipe returns 403 for a token without forecast:read", async () => {
        const res = await app.request("/api/app/forecast/recipe", { headers: { Authorization: `Bearer ${noPermToken}` } });
        expect(res.status).toBe(403);
    });
});

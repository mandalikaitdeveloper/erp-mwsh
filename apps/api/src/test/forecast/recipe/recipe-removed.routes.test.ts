import { beforeAll, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";

// AC22 (docs/modules/forecast/fg-items/README.md, BR16): the old FG recipe API under Forecast is removed.
// A system token passes every permission check, so a 404 proves the route does not exist.
let token: string;

beforeAll(async () => {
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
});

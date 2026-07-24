import { describe, test, expect, beforeAll } from "bun:test";
import app from "../../app.js";
import { encryptAccess } from "../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../setup.js";

let superToken: string;
let noPermToken: string;
let readToken: string;
let runToken: string;
let adjustToken: string;

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
    noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "staff@test.local" });
    readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:read"], is_system: false, email: "staff@test.local" });
    runToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:run"], is_system: false, email: "staff@test.local" });
    adjustToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:adjust"], is_system: false, email: "staff@test.local" });
});

describe("GET /api/app/forecast", () => {
    test("401 without a token", async () => {
        const res = await app.request("/api/app/forecast");
        expect(res.status).toBe(401);
    });

    test("403 for a staff account without forecast:read (is_system: false)", async () => {
        const res = await app.request("/api/app/forecast", { headers: auth(noPermToken) });
        expect(res.status).toBe(403);
    });

    test("200 for an account holding forecast:read", async () => {
        const res = await app.request("/api/app/forecast", { headers: auth(readToken) });
        expect(res.status).toBe(200);
    });

    test("200 for a superadmin (is_system bypass)", async () => {
        const res = await app.request("/api/app/forecast", { headers: auth(superToken) });
        expect(res.status).toBe(200);
    });
});

describe("POST /api/app/forecast/run", () => {
    test("403 without forecast:run", async () => {
        const res = await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(readToken),
            body: JSON.stringify({ start_month: 1, start_year: 2026 }),
        });
        expect(res.status).toBe(403);
    });

    test("422 on invalid horizon", async () => {
        const res = await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(runToken),
            body: JSON.stringify({ start_month: 1, start_year: 2026, horizon: 13 }),
        });
        expect(res.status).toBe(422);
    });
});

describe("PATCH /api/app/forecast/manual-update", () => {
    test("404 when no forecast exists for the period", async () => {
        const res = await app.request("/api/app/forecast/manual-update", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_id: "a0000000-0000-4000-8000-000000000000", month: 1, year: 2000, additional_ratio: 5 }),
        });
        expect(res.status).toBe(404);
    });
});

describe("PUT /api/app/forecast/settings", () => {
    test("403 without forecast:settings even with forecast:adjust", async () => {
        const res = await app.request("/api/app/forecast/settings", {
            method: "PUT", headers: json(adjustToken),
            body: JSON.stringify({ use_lead_time: true }),
        });
        expect(res.status).toBe(403);
    });
});

import { beforeAll, expect, test } from "bun:test";
import app from "../../app.js";
import { encryptAccess } from "../../lib/paseto.js";
import { TEST_STAFF_ID } from "../setup.js";
let token: string;
let noPerm: string;
beforeAll(async () => {
    const claims = { sub: TEST_STAFF_ID, role: "staff", is_system: false, email: "report-c@test.local" };
    token = await encryptAccess({ ...claims, perms: ["forecast:read", "forecast:rm:read", "forecast:recipe:read"] });
    noPerm = await encryptAccess({ ...claims, perms: [] });
});
for (const base of ["forecast", "forecast/others", "forecast/rm", "forecast/recipe"]) {
    test(`${base} report auth and typed response`, async () => {
        const path = `/api/app/${base}/report/print`;
        const request = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scope: "ALL" }) };
        expect((await app.request(path, request)).status).toBe(401);
        expect((await app.request(path, { ...request, headers: { ...request.headers, Authorization: `Bearer ${noPerm}` } })).status).toBe(403);
        const response = await app.request(path, { ...request, headers: { ...request.headers, Authorization: `Bearer ${token}` } });
        expect(response.status).toBe(200);
        expect((await app.request(path, { ...request, body: JSON.stringify({ scope: "ALL", selected_ids: [] }), headers: { ...request.headers, Authorization: `Bearer ${token}` } })).status).toBe(422);
    });
}
test("forecast report body cap precedes JSON validation", async () => {
    const response = await app.request("/api/app/forecast/report/print", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: "x".repeat(16 * 1024 * 1024 + 1) });
    expect(response.status).toBe(413);
});

test("FG forecast model selector is available only to the main FG print route", async () => {
    const request = {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ scope: "ALL", query: { search: "REPORT-MODEL-NO-MATCH" }, columns: ["fg_name", "model_used"] }),
    };
    expect((await app.request("/api/app/forecast/report/print", request)).status).toBe(200);
    for (const path of ["report/csv", "others/report/print", "others/report/csv"]) {
        expect((await app.request(`/api/app/forecast/${path}`, request)).status).toBe(422);
    }
});

test("forecast group columns are available only to the main FG print route", async () => {
    const columns = ["fg_name", "forecast_group_id", "forecast_group_name", "forecast_group_rank"];
    const request = {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ scope: "ALL", query: { search: "REPORT-GROUP-NO-MATCH" }, columns }),
    };
    expect((await app.request("/api/app/forecast/report/print", request)).status).toBe(200);
    for (const path of ["report/csv", "others/report/print", "others/report/csv"]) {
        expect((await app.request(`/api/app/forecast/${path}`, request)).status).toBe(422);
    }
    const rankOnly = { ...request, body: JSON.stringify({ scope: "ALL", query: { search: "REPORT-GROUP-NO-MATCH" }, columns: ["forecast_group_rank"] }) };
    expect((await app.request("/api/app/forecast/report/print", rankOnly)).status).toBe(422);
});

test("RM forecast model selector is limited to print", async () => {
    const request = {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ scope: "ALL", query: { search: "REPORT-MODEL-NO-MATCH" }, columns: ["rm_name", "model_used"] }),
    };
    expect((await app.request("/api/app/forecast/rm/report/print", request)).status).toBe(200);
    expect((await app.request("/api/app/forecast/rm/report/csv", request)).status).toBe(422);
});

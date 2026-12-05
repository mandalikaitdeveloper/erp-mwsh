import { beforeAll, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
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

test("forecast group print route returns the group id, name, and rank of each row", async () => {
    const runId = crypto.randomUUID().slice(0, 8).toUpperCase();
    const prefix = `FC-RT-${runId}-`;
    const channelCode = `FC_RT_${runId}`;
    const groupKey = `TEST-GROUP-RT-${runId}`;
    const columns = ["fg_name", "forecast_group_id", "forecast_group_name", "forecast_group_rank"];
    try {
        const channel = await prisma.issuanceChannel.create({
            data: { code: channelCode, name: `Forecast route ${runId}`, created_by: "report-c@test.local" },
        });
        const specs = [
            { name: `RT-${runId} Alpha`, key: "ALPHA", sales: 900 },
            { name: `RT-${runId} Beta`, key: "BETA", sales: 300 },
        ];
        const groups = [];
        for (const [index, spec] of specs.entries()) {
            const group = await prisma.forecastGroup.create({
                data: { name: spec.name, name_key: `${groupKey}-${spec.key}` },
            });
            const fg = await prisma.finishGood.create({
                data: {
                    code: `${prefix}${index}`,
                    slug: `${prefix}${index}`.toLowerCase(),
                    name: `Forecast route ${spec.key}`,
                    updated_by: "report-c@test.local",
                },
            });
            await prisma.finishGoodForecastParam.create({
                data: { fg_id: fg.id, z_value: 1.65, lead_time: 30, forecast_group_id: group.id, forecast_role: "SINGLE" },
            });
            await prisma.fGIssuance.create({
                data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: 12, qty: spec.sales, created_by: "report-c@test.local" },
            });
            groups.push({ id: group.id, name: spec.name });
        }

        const response = await app.request("/api/app/forecast/report/print", {
            method: "POST",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({
                scope: "ALL",
                query: { search: prefix, start_month: 1, start_year: 2026, horizon: 1 },
                columns,
            }),
        });
        expect(response.status).toBe(200);
        const { data } = (await response.json()) as {
            data: { columns: Array<{ key: string }>; rows: Array<Record<string, unknown>> };
        };
        expect(data.columns.map((column) => column.key)).toEqual(columns);
        expect(data.rows).toHaveLength(2);
        const byName = Object.fromEntries(data.rows.map((row) => [row.forecast_group_name, row]));
        expect(byName[groups[0]!.name]).toMatchObject({ forecast_group_id: groups[0]!.id, forecast_group_name: groups[0]!.name, forecast_group_rank: 1 });
        expect(byName[groups[1]!.name]).toMatchObject({ forecast_group_id: groups[1]!.id, forecast_group_name: groups[1]!.name, forecast_group_rank: 2 });
    } finally {
        await prisma.fGIssuance.deleteMany({ where: { fg: { code: { startsWith: prefix } } } });
        await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: prefix } } } });
        await prisma.finishGood.deleteMany({ where: { code: { startsWith: prefix } } });
        await prisma.forecastGroup.deleteMany({ where: { name_key: { startsWith: groupKey } } });
        await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: channelCode } } });
    }
});

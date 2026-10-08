import { beforeAll, describe, expect, test } from "bun:test";
import app from "../../app.js";
import { encryptAccess } from "../../lib/paseto.js";
import { TEST_STAFF_ID } from "../setup.js";
let readToken: string;
let noPermToken: string;
beforeAll(async () => {
    const claims = { sub: TEST_STAFF_ID, role: "staff", is_system: false, email: "reports@test.local" };
    readToken = await encryptAccess({ ...claims, perms: ["inventory:fg-issuance:read", "inventory:rm-issuance:read"] });
    noPermToken = await encryptAccess({ ...claims, perms: [] });
});
const bases = ["inventory/issuance/fg", "inventory/issuance/rm", "inventory/issuance/fg/rekap", "inventory/issuance/rm/rekap"];
const bodyFor = (base: string) => base.endsWith("rekap") ? { scope: "ALL", query: { year: 2026, month: 1 } } : { scope: "ALL" };
describe("issuance report endpoints", () => {
    for (const base of bases) {
        test(`${base} enforces auth and accepts typed print`, async () => {
            const path = `/api/app/${base}/report/print`;
            const init = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(bodyFor(base)) };
            expect((await app.request(path, init)).status).toBe(401);
            expect((await app.request(path, { ...init, headers: { ...init.headers, Authorization: `Bearer ${noPermToken}` } })).status).toBe(403);
            expect((await app.request(path, { ...init, headers: { ...init.headers, Authorization: `Bearer ${readToken}` } })).status).toBe(200);
            expect((await app.request(path, { ...init, body: JSON.stringify({ ...bodyFor(base), page: 1 }), headers: { ...init.headers, Authorization: `Bearer ${readToken}` } })).status).toBe(422);
        });
    }
    test("issuance CSV preserves export permission", async () => {
        const res = await app.request("/api/app/inventory/issuance/fg/report/csv", { method: "POST", headers: { Authorization: `Bearer ${readToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ scope: "ALL" }) });
        expect(res.status).toBe(403);
    });
    test("body limit rejects before JSON validation", async () => {
        const res = await app.request("/api/app/inventory/issuance/fg/report/print", { method: "POST", headers: { Authorization: `Bearer ${readToken}`, "Content-Type": "application/json" }, body: "x".repeat(16 * 1024 * 1024 + 1) });
        expect(res.status).toBe(413);
    });
});

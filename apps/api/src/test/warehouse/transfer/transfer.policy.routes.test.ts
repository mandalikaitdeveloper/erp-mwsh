import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { forbidActAs } from "../../../middleware/act-as.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { ResponseStockTransferPolicySchema } from "../../../modules/application/warehouse/transfer/policy/policy.schema.js";
import { resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";

const URL = "/api/app/warehouse/transfer/settings/approval-policy";
let system: string;
const manager = () => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [PERMISSIONS.system.settingsManage], is_system: false, email: "staff@test.local" });
const noKey = () => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [...Object.values(PERMISSIONS.warehouse)], is_system: false, email: "staff@test.local" });

beforeAll(async () => { system = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: getAllPermissions().map((p) => p.key), is_system: true, email: "superadmin@test.local" }); });
afterEach(resetTransferPolicy);

const put = (token: string | null, body: unknown) => app.request(URL, { method: "PUT", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
const change = (over: Record<string, unknown> = {}) => ({ send_approval_enabled: false, receive_approval_enabled: true, reason: "Uji", expected_revision: 1, idempotency_key: crypto.randomUUID(), ...over });

describe("approval policy routes (AC28, AC39, BR21)", () => {
    test("AC39: GET shows both switches on for a manager; 401 without a token; 403 without system:settings:manage", async () => {
        const res = await app.request(URL, { headers: { Authorization: `Bearer ${await manager()}` } });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: unknown };
        expect(ResponseStockTransferPolicySchema.safeParse(body.data).success).toBe(true);
        expect(body.data).toMatchObject({ send_approval_enabled: true, receive_approval_enabled: true, revision: 1 });
        expect((await app.request(URL)).status).toBe(401);
        expect((await app.request(URL, { headers: { Authorization: `Bearer ${await noKey()}` } })).status).toBe(403);
    });

    test("AC28: PUT without the key is 403 and without a token 401, and nothing changes", async () => {
        expect((await put(await noKey(), change())).status).toBe(403);
        expect((await put(null, change())).status).toBe(401);
        expect((await prisma.stockTransferApprovalPolicy.findUniqueOrThrow({ where: { id: 1 } })).revision).toBe(1);
    });

    test("AC39: an empty reason answers 422; a stale revision answers 409 STOCK_TRANSFER_POLICY_STALE", async () => {
        const token = await manager();
        expect((await put(token, change({ reason: "" }))).status).toBe(422);
        expect((await put(token, change({ reason: "   " }))).status).toBe(422);
        expect((await put(token, change({ expected_revision: 7 }))).status).toBe(409);
        const stale = await put(token, change({ expected_revision: 7 }));
        expect(((await stale.json()) as { code: string }).code).toBe("STOCK_TRANSFER_POLICY_STALE");
        expect((await put(token, { ...change(), extra: 1 })).status).toBe(422);
    });

    test("PUT changes the switches, writes one activity row, and a replay answers 200 with replayed true and no second row", async () => {
        const token = await manager();
        const logsBefore = await prisma.loggingActivity.count({ where: { email: "staff@test.local", activity: "UPDATE", description: { contains: "Approval transfer stok" } } });
        const body = change();
        const res = await put(token, body);
        expect(res.status).toBe(200);
        const data = ((await res.json()) as { data: { revision: number; send_approval_enabled: boolean; history: unknown[] } }).data;
        expect(data).toMatchObject({ revision: 2, send_approval_enabled: false });
        expect(ResponseStockTransferPolicySchema.safeParse(data).success).toBe(true);
        const replay = await put(token, body);
        expect(replay.status).toBe(200);
        expect(((await replay.json()) as { data: { replayed: boolean } }).data.replayed).toBe(true);
        const logs = await prisma.loggingActivity.findMany({ where: { email: "staff@test.local", activity: "UPDATE", description: { contains: "Approval transfer stok" } }, orderBy: { id: "desc" } });
        expect(logs).toHaveLength(logsBefore + 1);
        expect(logs[0]?.description).not.toContain("Uji");
    });

    test("a system token changes the switches too, and the route carries forbidActAs after requirePerm", async () => {
        expect((await put(system, change())).status).toBe(200);
        const guarded = app.routes.filter((route) => route.handler === forbidActAs).map((route) => `${route.method} ${route.path}`);
        expect(guarded).toContain("PUT /api/app/warehouse/transfer/settings/approval-policy");
        expect(guarded).not.toContain("GET /api/app/warehouse/transfer/settings/approval-policy");
    });
});

import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { z } from "zod";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { env } from "../../../../config/env.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import {
    PURCHASE_APPROVAL_POLICY_CONFLICT_CODE,
    ResponsePurchaseApprovalPolicySchema,
    ResponsePurchaseSettingsSchema,
} from "@erp/shared/purchase/po/settings.schema";

// T7: approval policy read and write (BR16, BR17, BR22). AC20-AC22, AC28, AC33, AC34, AB5.

const RUN = Date.now().toString(36).slice(-6);
const MANAGER_EMAIL = `policy-manager-${RUN}@test.local`;
const policyPath = "/api/app/purchase/po/settings/approval-policy";
const legacyPath = "/api/app/purchase/po/settings";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const envelope = z.object({ data: ResponsePurchaseApprovalPolicySchema });
const claims = { sub: TEST_STAFF_ID, email: MANAGER_EMAIL, role: "staff", position_id: 2, is_system: false };
const setFlag = (enabled: boolean): void => {
    (env as { PURCHASE_PO_APPROVAL_ENABLED: boolean }).PURCHASE_PO_APPROVAL_ENABLED = enabled;
};
const setWrites = (enabled: boolean): void => {
    (env as { PURCHASE_PO_APPROVAL_POLICY_WRITES_ENABLED: boolean }).PURCHASE_PO_APPROVAL_POLICY_WRITES_ENABLED = enabled;
};
let managerToken: string;
let readerToken: string;
let buyerToken: string;
let noneToken: string;

const put = (token: string | null, body: unknown) =>
    app.request(policyPath, {
        method: "PUT",
        headers: { ...(token ? auth(token) : {}), "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
const get = (token: string | null) => app.request(policyPath, { headers: token ? auth(token) : {} });
const change = (revision: string, enabled: boolean, reason = "  Alasan uji  ") =>
    ({ po_approval_enabled: enabled, expected_revision: revision, reason });

async function cleanup(): Promise<void> {
    await prisma.purchaseOrderApprovalPolicyChange.deleteMany();
    await prisma.purchaseOrderApprovalPolicy.deleteMany();
    await prisma.purchaseOrder.deleteMany({ where: { slug: `pol-pending-${RUN}` } });
    await prisma.supplier.deleteMany({ where: { code: `POL${RUN}` } });
    await prisma.loggingActivity.deleteMany({ where: { email: MANAGER_EMAIL } });
}

beforeAll(async () => {
    managerToken = await encryptAccess({ ...claims, perms: ["system:settings:manage"] });
    readerToken = await encryptAccess({ ...claims, perms: ["purchase:po:import:read"] });
    buyerToken = await encryptAccess({ ...claims, perms: ["purchase:po:local:read", "purchase:po:local:order"] });
    noneToken = await encryptAccess({ ...claims, perms: ["purchase:po:local:write"] });
});
beforeEach(async () => {
    await cleanup();
    setFlag(true);
    setWrites(true);
});
afterEach(async () => {
    setFlag(true);
    setWrites(false);
    await cleanup();
});

describe("GET /po/settings/approval-policy", () => {
    test("returns 401 without a token", async () => {
        expect((await get(null)).status).toBe(401);
    });

    test("returns 403 without a category read key or the settings key", async () => {
        expect((await get(noneToken)).status).toBe(403);
    });

    test("returns the inherited mode and revision to a category reader and to a settings manager", async () => {
        for (const token of [readerToken, managerToken]) {
            const response = await get(token);
            expect(response.status).toBe(200);
            expect(envelope.parse(await response.json()).data).toEqual({ po_approval_enabled: true, revision: "inherited:enabled" });
        }
        setFlag(false);
        const off = envelope.parse(await (await get(readerToken)).json());
        expect(off.data).toEqual({ po_approval_enabled: false, revision: "inherited:disabled" });
    });
});

describe("PUT /po/settings/approval-policy", () => {
    test("returns 401 without a token", async () => {
        expect((await put(null, change("inherited:enabled", false))).status).toBe(401);
    });

    // AB5, AC21: a buyer, even with category order keys, cannot write; the mode and history stay.
    test("returns 403 without the settings key and preserves the mode", async () => {
        for (const token of [readerToken, buyerToken, noneToken]) {
            expect((await put(token, change("inherited:enabled", false))).status).toBe(403);
        }
        expect(await prisma.purchaseOrderApprovalPolicy.count()).toBe(0);
        expect(await prisma.purchaseOrderApprovalPolicyChange.count()).toBe(0);
        expect(envelope.parse(await (await get(readerToken)).json()).data.po_approval_enabled).toBe(true);
    });

    test("rejects the write while the rollout flag is off and keeps policy reads working", async () => {
        setWrites(false);
        const response = await put(managerToken, change("inherited:enabled", false));

        expect(response.status).toBe(503);
        expect(((await response.json()) as { code: string }).code).toBe("PURCHASE_APPROVAL_POLICY_WRITES_DISABLED");
        expect(await prisma.purchaseOrderApprovalPolicy.count()).toBe(0);
        expect(await prisma.purchaseOrderApprovalPolicyChange.count()).toBe(0);
        expect((await get(managerToken)).status).toBe(200);
    });

    test("defaults the rollout flag to off when the variable is not set", () => {
        const childEnv: Record<string, string> = {};
        for (const [key, value] of Object.entries(process.env)) {
            if (value !== undefined && key !== "PURCHASE_PO_APPROVAL_POLICY_WRITES_ENABLED") childEnv[key] = value;
        }
        const result = Bun.spawnSync({
            cmd: [process.execPath, "--no-env-file", "-e", "const { env } = await import('./src/config/env.ts'); console.log(JSON.stringify(env.PURCHASE_PO_APPROVAL_POLICY_WRITES_ENABLED));"],
            cwd: `${import.meta.dir}/../../../../..`,
            env: childEnv,
        });

        expect(result.exitCode).toBe(0);
        expect(result.stdout.toString().trim()).toBe("false");
    });

    // AC20, AC28: the committed mode, the immutable history row, and the operational log.
    test("saves the mode, writes one history row, and logs the activity after success", async () => {
        const response = await put(managerToken, change("inherited:enabled", false));

        expect(response.status).toBe(200);
        expect(envelope.parse(await response.json()).data).toEqual({ po_approval_enabled: false, revision: "persisted:1" });
        const history = await prisma.purchaseOrderApprovalPolicyChange.findMany();
        expect(history).toHaveLength(1);
        expect(history[0]).toMatchObject({
            policy_id: 1, revision: 1, before_enabled: true, after_enabled: false,
            actor_id: TEST_STAFF_ID, actor_email: MANAGER_EMAIL, reason: "Alasan uji",
        });
        const logs = await prisma.loggingActivity.findMany({ where: { email: MANAGER_EMAIL } });
        expect(logs).toHaveLength(1);
        expect(logs[0]?.activity).toBe("UPDATE");
        expect(logs[0]?.description).not.toContain("Alasan uji");
        // The saved mode reads back, also through the legacy response (AC20).
        expect(envelope.parse(await (await get(readerToken)).json()).data).toEqual({ po_approval_enabled: false, revision: "persisted:1" });
        const legacy = ResponsePurchaseSettingsSchema.parse(((await (await app.request(legacyPath, { headers: auth(readerToken) })).json()) as { data: unknown }).data);
        expect(legacy).toEqual({ po_approval_enabled: false });
    });

    test("a persisted mode wins over the deployment flag", async () => {
        await put(managerToken, change("inherited:enabled", false));
        setFlag(true);

        expect(envelope.parse(await (await get(readerToken)).json()).data.po_approval_enabled).toBe(false);
    });

    test("advances the revision and appends history on the next change", async () => {
        await put(managerToken, change("inherited:enabled", false));
        const second = await put(managerToken, change("persisted:1", true, "Aktifkan lagi"));

        expect(envelope.parse(await second.json()).data).toEqual({ po_approval_enabled: true, revision: "persisted:2" });
        const history = await prisma.purchaseOrderApprovalPolicyChange.findMany({ orderBy: { revision: "asc" } });
        expect(history.map((row) => [row.revision, row.before_enabled, row.after_enabled, row.reason])).toEqual([
            [1, true, false, "Alasan uji"],
            [2, false, true, "Aktifkan lagi"],
        ]);
    });

    // AC33: the second manager saved against an old revision.
    test("returns 409 on a stale revision and changes nothing", async () => {
        await put(managerToken, change("inherited:enabled", false));
        const stale = await put(managerToken, change("inherited:enabled", true, "Basi"));

        expect(stale.status).toBe(409);
        expect(((await stale.json()) as { code: string }).code).toBe(PURCHASE_APPROVAL_POLICY_CONFLICT_CODE);
        expect(await prisma.purchaseOrderApprovalPolicyChange.count()).toBe(1);
        expect(envelope.parse(await (await get(managerToken)).json()).data).toEqual({ po_approval_enabled: false, revision: "persisted:1" });
    });

    test("serializes two writes on one revision: one wins and one conflicts", async () => {
        const [a, b] = await Promise.all([
            put(managerToken, change("inherited:enabled", false, "Satu")),
            put(managerToken, change("inherited:enabled", false, "Dua")),
        ]);

        expect([a.status, b.status].sort()).toEqual([200, 409]);
        expect(await prisma.purchaseOrderApprovalPolicyChange.count()).toBe(1);
        expect(await prisma.purchaseOrderApprovalPolicy.count()).toBe(1);
    });

    // AC34: the server refuses a blank or too long reason before any write.
    test("rejects a blank, missing, or over-long reason and writes no history", async () => {
        for (const reason of ["", "   \n\t"]) {
            expect((await put(managerToken, change("inherited:enabled", false, reason))).status).toBe(400);
        }
        expect((await put(managerToken, change("inherited:enabled", false, "x".repeat(501)))).status).toBe(400);
        expect((await put(managerToken, { po_approval_enabled: false, expected_revision: "inherited:enabled" })).status).toBe(400);
        expect(await prisma.purchaseOrderApprovalPolicyChange.count()).toBe(0);
        expect(await prisma.purchaseOrderApprovalPolicy.count()).toBe(0);
    });

    test("rejects a malformed revision and unknown fields", async () => {
        expect((await put(managerToken, change("persisted:0", false))).status).toBe(400);
        expect((await put(managerToken, change("latest", false))).status).toBe(400);
        expect((await put(managerToken, { ...change("inherited:enabled", false), extra: 1 })).status).toBe(400);
    });

    test("a save with the same mode has no history, revision, or activity effect", async () => {
        const first = await put(managerToken, change("inherited:enabled", true, "Tetap aktif"));

        expect(first.status).toBe(200);
        expect(envelope.parse(await first.json()).data).toEqual({ po_approval_enabled: true, revision: "inherited:enabled" });
        expect(await prisma.purchaseOrderApprovalPolicy.count()).toBe(0);
        expect(await prisma.purchaseOrderApprovalPolicyChange.count()).toBe(0);
        expect(await prisma.loggingActivity.count({ where: { email: MANAGER_EMAIL } })).toBe(0);
        await put(managerToken, change("inherited:enabled", false));
        const again = await put(managerToken, change("persisted:1", false, "Sama saja"));
        expect(envelope.parse(await again.json()).data.revision).toBe("persisted:1");
        expect(await prisma.purchaseOrderApprovalPolicyChange.count()).toBe(1);
    });

    // AC22, BR17: a mode change never rewrites a pending PO.
    test("keeps the status and version of a pending PO", async () => {
        const supplier = await prisma.supplier.create({ data: { code: `POL${RUN}`, slug: `pol-${RUN}`, name: `POL ${RUN}`, source: "LOCAL", currency: "IDR" } });
        const po = await prisma.purchaseOrder.create({
            data: {
                slug: `pol-pending-${RUN}`, supplier_id: supplier.id, source: "MANUAL", status: "PENDING_APPROVAL", currency: "IDR",
                exchange_rate: 1, po_date: new Date(), total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0,
                supplier_payable_amount_idr: 0, created_by: "pol-creator@test.local", updated_by: "pol-creator@test.local", version: 3,
            },
        });

        expect((await put(managerToken, change("inherited:enabled", false))).status).toBe(200);

        const after = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { status: true, version: true } });
        expect(after).toEqual({ status: "PENDING_APPROVAL", version: 3 });
    });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import type { RecommendationApproveEntryDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import { ResponseRecommendationPurchaseEstimateSchema, type ResponseRecommendationPurchaseEstimateDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { runLegacyMove } from "../../../../scripts/recommendation-legacy-move.js";
import { loadUnitContent, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { createPoLine, createSupplier } from "../../fixtures/legacy-move.fixture.js";
import { cleanupRbacFixtures, createRoleFixture } from "../../fixtures/rbac.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupDeleteFlow } from "../../purchase/po/recommendation-approval/recommendation-approval.delete.fixtures.js";
import { addItem, refOf } from "../../purchase/po/recommendation-approval/recommendation-approval.fixtures.js";
import { createSigner, releaseUnitsOf, type SignerFixture } from "../sign-off/sign-off.fixtures.js";
import { dataOf, postJson, tokenFor } from "../sign-off/sign-off.route-helpers.js";
import { fingerprintNow, lifecycleNow, stageNow, unitBody } from "./recommendation.action.fixtures.js";
import { BASE, cleanupT27, get } from "./recommendation.fixtures.js";
import { cleanupRates } from "./recommendation.purchase-estimate.fixtures.js";

// T39 (be-integration): the Estimasi Pembelian read across the tracks (purchase-estimate README BR6, BR7, BR11, BR12, BR15; AC10, AC21, AB6).
// A legacy unit moved by `runLegacyMove` reads as RECOMMENDATION / DRAFT / NOT_APPROVED, then AVAILABLE with both signers after the real
// submit and approve. A finished legacy unit stays LEGACY and AVAILABLE. The role save and the removed endpoints follow the removed keys.
// Every unit sits in 2099 (a year no other file uses).
const YEAR = 2099;
const ACTOR = "t39.cross-track@wosg.test";
const ESTIMATE_KEY = "forecast:rm:purchase-estimate:read";
const SUBMIT_URL = "/api/app/forecast/recommendation/submit";
const APPROVE_URL = "/api/app/purchase/po/recommendation-approval/approve";
const ROLE_PREFIX = `t39-${Date.now()}`;

// The six removed candidate keys, as literal strings: the registry no longer holds them (BR15).
const CANDIDATE_KEYS = [
    "purchase:po:fragrance:candidate-approve", "purchase:po:fragrance:candidate-correction",
    "purchase:po:import:candidate-approve", "purchase:po:import:candidate-correction",
    "purchase:po:local:candidate-approve", "purchase:po:local:candidate-correction",
] as const;

let mover: SignerFixture;
let ppic: SignerFixture;
let manager: SignerFixture;
let ppicToken: string;
let approveToken: string;
let estimateToken: string;

async function cleanup() {
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { created_by: ACTOR } });
    await prisma.recommendationActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "recommendation:" } } });
    await prisma.recommendationUnitEvent.deleteMany({ where: { year: YEAR } });
    await cleanupDeleteFlow();
    await cleanupT27();
    await cleanupRates();
}
beforeEach(async () => {
    await cleanup();
    mover = await createSigner("t39-mover");
    ppic = await createSigner("t39-ppic");
    manager = await createSigner("t39-manager");
    ppicToken = await tokenFor(ppic, ["forecast:rm:submit", "forecast:rm:workorder-write"]);
    approveToken = await tokenFor(manager, ["forecast:rm:approve"]);
    estimateToken = await tokenFor(ppic, [ESTIMATE_KEY]);
});
afterAll(async () => {
    await cleanup();
    await cleanupRbacFixtures(ROLE_PREFIX);
});

const unitOf = (month: number): SignOffUnit => ({ scope: "RM_GROUP", group: "FP_LOCAL", month, year: YEAR });
const estimateUrl = (unit: SignOffUnit): string =>
    `${BASE}/unit/purchase-estimate?${new URLSearchParams({ kind: "RM_GROUP", key: "FP_LOCAL", month: String(unit.month), year: String(unit.year) }).toString()}`;
const estimateOf = async (unit: SignOffUnit): Promise<ResponseRecommendationPurchaseEstimateDTO> => {
    const res = await get(estimateUrl(unit), estimateToken);
    expect(res.status).toBe(200);
    return ResponseRecommendationPurchaseEstimateSchema.parse(await dataOf(res));
};

/** The old flow: the WO is APPROVED, and the unit is released (old maker and approver sign-offs). */
async function approveInOldFlow(workOrderIds: number[]): Promise<void> {
    await prisma.rMWorkOrder.updateMany({ where: { id: { in: workOrderIds } }, data: { status: "APPROVED", approved_by: "t39.old@wosg.test", approved_at: new Date("2026-12-01T00:00:00Z"), approved_by_name: "T39 Old" } });
    await releaseUnitsOf(workOrderIds);
}

const moveUnits = async () => {
    const run = await runLegacyMove(prisma, { actor: mover.email, apply: true });
    expect(run.outcome).toBe("MOVED");
    return run;
};

async function submitUnit(unit: SignOffUnit): Promise<string> {
    const res = await postJson(SUBMIT_URL, {
        idempotency_key: crypto.randomUUID(), unit: unitBody(unit), fingerprint: await fingerprintNow(unit), lifecycle_id: await lifecycleNow(unit),
    }, ppicToken);
    expect(res.status).toBe(201);
    return (await dataOf<{ maker_sign_off_id: string }>(res)).maker_sign_off_id;
}

async function approveUnit(unit: SignOffUnit, makerId: string): Promise<Response> {
    const entry: RecommendationApproveEntryDTO = { mode: "SIGNED", unit: refOf(unit), fingerprint: (await loadUnitContent(prisma, unit)).fingerprint, maker_sign_off_id: makerId };
    return postJson(APPROVE_URL, { idempotency_key: crypto.randomUUID(), units: [entry] }, approveToken);
}

describe("the legacy move and the estimate (BR6, BR7, BR11, BR12; AC10)", () => {
    useApprovalRelease();

    test("BR11, BR6: a moved unfinished unit reads RECOMMENDATION / DRAFT / NOT_APPROVED, then AVAILABLE with both signers after the submit and the approve", async () => {
        const supplier = await createSupplier("t39a", "LOCAL");
        const unit = unitOf(1);
        const a = await addItem(unit, { suffix: "T39A", quantity: 1000, supplierId: supplier.id, price: 10 });
        await createPoLine({ key: "t39-a", supplierId: supplier.id, currency: "IDR", itemId: a.item.id, allocations: [{ workOrderId: a.workOrder.id, qty: 400 }] });
        await approveInOldFlow([a.workOrder.id]);

        // Before the move the unit is an unfinished legacy unit: no rows.
        const before = await estimateOf(unit);
        expect(before).toMatchObject({ flow: "LEGACY", legacy_finished: false, rows_state: "LEGACY_OPEN", rows: [] });

        await moveUnits();

        const moved = await estimateOf(unit);
        expect(moved.flow).toBe("RECOMMENDATION");
        expect(moved.stage).toBe("DRAFT");
        expect(moved.rows_state).toBe("NOT_APPROVED");
        expect(moved.rows).toEqual([]);
        expect(moved.maker).toBeNull();
        expect(moved.approver).toBeNull();

        const makerId = await submitUnit(unit);
        const approved = await approveUnit(unit, makerId);
        expect(approved.status).toBe(200);
        expect(await stageNow(unit)).toBe("APPROVED");

        const after = await estimateOf(unit);
        expect(after.flow).toBe("RECOMMENDATION");
        expect(after.stage).toBe("APPROVED");
        expect(after.rows_state).toBe("AVAILABLE");
        expect(after.rows.map((row) => row.work_order_id)).toEqual([a.workOrder.id]);
        expect(after.maker?.signer_email).toBe(ppic.email);
        expect(after.approver?.signer_email).toBe(manager.email);
        expect(after.approver?.is_empty_confirmation).toBe(false);
    }, 90_000);

    test("AC10, BR12, BR7: a finished legacy unit stays LEGACY and AVAILABLE after the move, with its APPROVED WO as a row and no signers", async () => {
        const supplier = await createSupplier("t39b", "LOCAL");
        const unit = unitOf(2);
        const finished = await addItem(unit, { suffix: "T39F", quantity: 10, supplierId: supplier.id, price: 10 });
        await createPoLine({ key: "t39-fin", supplierId: supplier.id, currency: "IDR", itemId: finished.item.id, allocations: [{ workOrderId: finished.workOrder.id, qty: 10 }] });
        await approveInOldFlow([finished.workOrder.id]);
        // A second, unfinished unit so the move has work to do and the finished one is kept.
        const open = await addItem(unitOf(3), { suffix: "T39O", quantity: 1000, supplierId: supplier.id, price: 10 });
        await createPoLine({ key: "t39-open", supplierId: supplier.id, currency: "IDR", itemId: open.item.id, allocations: [{ workOrderId: open.workOrder.id, qty: 100 }] });
        await approveInOldFlow([open.workOrder.id]);

        const run = await moveUnits();
        expect(run.finished_kept).toBeGreaterThanOrEqual(1);

        const data = await estimateOf(unit);
        expect(data.flow).toBe("LEGACY");
        expect(data.legacy_finished).toBe(true);
        expect(data.stage).toBeNull();
        expect(data.rows_state).toBe("AVAILABLE");
        expect(data.rows.map((row) => row.work_order_id)).toEqual([finished.workOrder.id]);
        expect(data.maker).toBeNull();
        expect(data.approver).toBeNull();
        expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: finished.workOrder.id } })).status).toBe("APPROVED");
        expect((await estimateOf(unitOf(3))).flow).toBe("RECOMMENDATION");
    }, 90_000);
});

describe("the removed candidate keys (BR15; AC21, AB6)", () => {
    test("AC21: a role with purchase:po:local:read and purchase:po:local:write saves through the RBAC role route (200)", async () => {
        const superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
        const role = await createRoleFixture(ROLE_PREFIX, "save", { permissions: ["purchase:po:local:read"] });

        const res = await app.request(`/api/app/rbac/roles/${role.roleId}/permissions`, {
            method: "PUT",
            headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({ permissions: ["purchase:po:local:read", "purchase:po:local:write"] }),
        });

        expect(res.status).toBe(200);
        expect((await prisma.role.findUniqueOrThrow({ where: { id: role.roleId } })).permissions).toEqual(["purchase:po:local:read", "purchase:po:local:write"]);
    });

    test("AC21: a save that sends a removed key is refused and nothing is saved", async () => {
        const superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
        const role = await createRoleFixture(ROLE_PREFIX, "refuse", { permissions: ["purchase:po:local:read"] });

        for (const key of CANDIDATE_KEYS) {
            const res = await app.request(`/api/app/rbac/roles/${role.roleId}/permissions`, {
                method: "PUT",
                headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" },
                body: JSON.stringify({ permissions: ["purchase:po:local:read", key] }),
            });
            // The role route answers an unknown key with 422 (role.route.test.ts, AC17); the plan text names 400.
            expect(res.status).toBe(422);
            expect(((await res.json()) as { message: string }).message).toContain(`Permission key tidak valid: ${key}`);
        }
        expect((await prisma.role.findUniqueOrThrow({ where: { id: role.roleId } })).permissions).toEqual(["purchase:po:local:read"]);
    });

    test("AB6, AC21: the data migration leaves no role with a candidate key, keeps the order of the other keys, and is safe to run twice", async () => {
        // The test database seeds its roles after `migrate deploy`, so the migration SQL runs again on a role that holds the old keys.
        const role = await createRoleFixture(ROLE_PREFIX, "migrate", {
            permissions: ["purchase:po:local:read", "purchase:po:local:candidate-approve", "purchase:po:local:write", "purchase:po:fragrance:candidate-correction"],
        });
        const sql = readFileSync(join(import.meta.dir, "../../../../prisma/migrations/20261231080300_remove_candidate_role_permissions/migration.sql"), "utf8");

        await prisma.$executeRawUnsafe(sql);
        const once = (await prisma.role.findUniqueOrThrow({ where: { id: role.roleId } })).permissions;
        await prisma.$executeRawUnsafe(sql);
        const twice = (await prisma.role.findUniqueOrThrow({ where: { id: role.roleId } })).permissions;

        expect(once).toEqual(["purchase:po:local:read", "purchase:po:local:write"]);
        expect(twice).toEqual(once);
        const holders = await prisma.role.findMany({ where: { permissions: { hasSome: [...CANDIDATE_KEYS] } }, select: { slug: true } });
        expect(holders).toEqual([]);
    });

    test("AB6: an old endpoint called with a token that names a candidate key answers 404", async () => {
        const token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [...CANDIDATE_KEYS], is_system: false, email: ACTOR });

        for (const path of ["fragrance", "general/local", "general/import"]) {
            const res = await app.request(`/api/app/purchase/po/candidates/${path}`, { headers: { Authorization: `Bearer ${token}` } });
            expect(res.status).toBe(404);
        }
    });
});

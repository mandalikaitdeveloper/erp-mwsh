import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { DIVISION_TREE } from "../../../lib/rbac/locks.js";
import { requestPurchaseOrderCorrection } from "../../../modules/application/purchase/po/approval/approval.service.js";
import { approvePurchaseOrderData as approvePurchaseOrder, submitCompleteDraft as submitPurchaseOrder } from "./po-gate.fixture.js";
import { createDraft, detail, listApprovals } from "../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../types/index.js";
import { cleanupRbacFixtures } from "../../fixtures/rbac.js";
import { rmItems } from "../purchase-item.fixture.js";

// #110: PO decisions follow the Position hierarchy (docs/modules/purchase/README.md BR1-BR7, AC1-AC10, AB1-AB3).
const P = `pah-${Date.now().toString(36)}`;
const SUP = `PAH${Date.now().toString(36).slice(-6)}`;
const email = (key: string) => `${P}-${key}@test.local`;
const ids: Record<string, string> = {};
const APPROVE = "purchase:po:local:approve";
const created = { po: [] as string[], supplier: [] as number[], rm: [] as string[], wh: [] as string[] };

async function division(key: string, parentKey?: string) {
    ids[`div:${key}`] = (await prisma.division.create({ data: { name: `${P} ${key}`, slug: `${P}-${key}`, parent_id: parentKey ? ids[`div:${parentKey}`]! : null }, select: { id: true } })).id;
}
async function position(key: string, rank: number | null, crossDivision = false, isSystem = false) {
    ids[`pos:${key}`] = (await prisma.position.create({ data: { name: `${P} ${key}`, slug: `${P}-${key}`, rank, is_cross_division: crossDivision, is_system: isSystem }, select: { id: true } })).id;
}
async function account(key: string, divisionKey: string, positionKey: string) {
    const division_id = ids[`div:${divisionKey}`]!;
    const position_id = ids[`pos:${positionKey}`]!;
    const role = await prisma.role.upsert({
        where: { division_id_position_id: { division_id, position_id } },
        create: { slug: `${P}-${divisionKey}-${positionKey}`, division_id, position_id, permissions: [APPROVE] },
        update: {},
        select: { id: true },
    });
    ids[`acc:${key}`] = (await prisma.account.create({ data: { email: email(key), password: "x", status: "ACTIVE", role_id: role.id, user: { create: { first_name: key } } }, select: { id: true } })).id;
}
const approver = (key: string, isSystem = false): RequestUser => ({ id: ids[`acc:${key}`] ?? key, role: "staff", perms: [APPROVE, "purchase:po:local:read"], email: email(key), is_system: isSystem });
const system = (key: string): RequestUser => ({ id: ids[`acc:${key}`] ?? key, role: "superadmin", perms: [], email: email(key), is_system: true });

beforeAll(async () => {
    await division("ops");
    await division("purchasing", "ops");
    await division("lokal", "purchasing");
    await division("finance");
    await position("clevel", 2_000_001, true);
    await position("manager", 2_000_002);
    await position("head", 2_000_003);
    await position("staff", 2_000_004);
    await position("sys", null, false, true);
    await account("staff-lokal", "lokal", "staff");
    await account("head-lokal", "lokal", "head");
    await account("mgr-purchasing", "purchasing", "manager");
    await account("mgr-ops", "ops", "manager");
    await account("mgr-finance", "finance", "manager");
    await account("clevel-finance", "finance", "clevel");
    await account("mgr2-purchasing", "purchasing", "manager");
    await account("sys", "finance", "sys");
    await account("sys2", "finance", "sys");
});

async function cleanupPurchase() {
    const suppliers = await prisma.supplier.findMany({ where: { code: { startsWith: SUP } }, select: { id: true } });
    const supplierIds = suppliers.map((s) => s.id);
    const pos = await prisma.purchaseOrder.findMany({ where: { supplier_id: { in: supplierIds } }, select: { id: true } });
    const poIds = pos.map((po) => po.id);
    if (poIds.length > 0) {
        await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order_id: { in: poIds } } } });
        await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
        await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    }
    await prisma.supplierMaterial.deleteMany({ where: { supplier_id: { in: supplierIds } } });
    await prisma.supplier.deleteMany({ where: { id: { in: supplierIds } } });
    await rmItems.deleteMany({ where: { id: { in: created.rm } } });
    await prisma.warehouse.deleteMany({ where: { id: { in: created.wh } } });
    created.rm.length = 0;
    created.wh.length = 0;
}
afterEach(cleanupPurchase);
afterAll(async () => { await cleanupPurchase(); await cleanupRbacFixtures(P); });

let seq = 0;
/** A LOCAL PO in PENDING_APPROVAL, created by `creator` and submitted by `submitter` (account keys or raw emails). */
async function pendingPo(submitterKey: string, creatorKey = submitterKey): Promise<string> {
    seq += 1;
    const code = `${SUP}${seq}`;
    const creatorEmail = ids[`acc:${creatorKey}`] ? email(creatorKey) : creatorKey;
    const submitterEmail = ids[`acc:${submitterKey}`] ? email(submitterKey) : submitterKey;
    const supplier = await prisma.supplier.create({ data: { code, slug: code.toLowerCase(), name: code, source: "LOCAL", currency: "IDR", updated_by: creatorEmail } });
    const rmId = `${code}-RM`;
    await rmItems.create({ data: { id: rmId, slug: rmId.toLowerCase(), barcode: rmId, name: rmId, is_others: false, updated_by: creatorEmail } });
    created.rm.push(rmId);
    await prisma.supplierMaterial.create({ data: { supplier_id: supplier.id, currency: supplier.currency, raw_material_id: rmId, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true } });
    const maker: RequestUser = { id: "seed", role: "staff", perms: [], email: creatorEmail, is_system: true };
    const draft = await createDraft({
        supplier_slug: supplier.slug, po_date: new Date(),
        items: [{ rm_slug: rmId.toLowerCase(), ordered_qty: 1, manual_qty: 1, manual_reason: "Hierarchy fixture", unit_price: 1000, allocations: [] }],
    }, maker, undefined, creatorEmail);
    const wh = await prisma.warehouse.create({ data: { slug: `${code}-wh`.toLowerCase(), name: `${code} wh`, type: ["RAW_MATERIAL"], updated_by: creatorEmail } });
    created.wh.push(wh.id);
    await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { destination_warehouse_id: wh.id, created_by: creatorEmail } });
    await submitPurchaseOrder(draft.slug, { expected_version: 1 }, { ...maker, email: submitterEmail }, submitterEmail);
    return draft.slug;
}

const approve = (slug: string, actor: RequestUser) => approvePurchaseOrder(slug, { expected_version: 2, expected_exchange_rate_history_id: null }, actor, actor.email);
const correct = (slug: string, actor: RequestUser) => requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "Perlu revisi" }, actor, actor.email);
const HIERARCHY = { statusCode: 403, code: "PURCHASE_APPROVAL_HIERARCHY" };
const unchanged = async (slug: string) => {
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { status: true, version: true, po_number: true } });
    expect(po).toEqual({ status: "PENDING_APPROVAL", version: 2, po_number: null });
};

describe("approve and request correction follow the hierarchy (#110)", () => {
    test("AC1, AC2, AC4: a higher Position in the Division line or a cross-division Position approves", async () => {
        for (const key of ["mgr-purchasing", "mgr-ops", "clevel-finance", "head-lokal"]) {
            const slug = await pendingPo("staff-lokal");
            expect((await approve(slug, approver(key))).status).toBe("ORDERED");
        }
    });

    test("AC3, AC5: another Division line or the same rank is refused and nothing changes", async () => {
        const slug = await pendingPo("staff-lokal");
        await expect(approve(slug, approver("mgr-finance"))).rejects.toMatchObject(HIERARCHY);
        await unchanged(slug);
        const peer = await pendingPo("mgr-purchasing");
        await expect(approve(peer, approver("mgr2-purchasing"))).rejects.toMatchObject(HIERARCHY);
        await expect(approve(peer, approver("head-lokal"))).rejects.toMatchObject(HIERARCHY);
        await unchanged(peer);
    });

    test("AC6, AC7: a system account approves any submitter; a submitter without a ranked account needs a system account", async () => {
        const slug = await pendingPo("staff-lokal");
        expect((await approve(slug, system("sys"))).status).toBe("ORDERED");
        const ghost = await pendingPo("ghost-submitter@test.local", "staff-lokal");
        await expect(approve(ghost, approver("clevel-finance"))).rejects.toMatchObject(HIERARCHY);
        expect((await approve(ghost, system("sys"))).status).toBe("ORDERED");
        const bySystem = await pendingPo("sys");
        await expect(approve(bySystem, approver("clevel-finance"))).rejects.toMatchObject(HIERARCHY);
        expect((await approve(bySystem, system("sys2"))).status).toBe("ORDERED");
    });

    test("BR2, AB2: a system account that created or submitted the PO is refused and nothing changes", async () => {
        const submitted = await pendingPo("sys", "staff-lokal");
        await expect(approve(submitted, system("sys"))).rejects.toMatchObject({ statusCode: 403, message: "Pembuat atau pengaju PO tidak dapat menyetujui PO yang sama" });
        await unchanged(submitted);
        const createdBy = await pendingPo("staff-lokal", "sys");
        await expect(correct(createdBy, system("sys"))).rejects.toMatchObject({ statusCode: 403 });
        await unchanged(createdBy);
    });

    test("AC8: request correction follows the same rule", async () => {
        const slug = await pendingPo("staff-lokal");
        await expect(correct(slug, approver("mgr-finance"))).rejects.toMatchObject(HIERARCHY);
        await unchanged(slug);
        expect((await correct(slug, approver("mgr-purchasing"))).status).toBe("DRAFT");
    });
});

describe("decision races (BR5, BR7, N7, L036)", () => {
    async function blocked(): Promise<number> {
        const [row] = await prisma.$queryRaw<Array<{ n: number }>>`SELECT COUNT(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`;
        return row?.n ?? 0;
    }
    async function waitForBlocked() {
        for (let attempt = 0; attempt < 250; attempt += 1) {
            if ((await blocked()) > 0) return;
            await Bun.sleep(20);
        }
        throw new Error("race setup timed out");
    }
    function hold(work: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<void>) {
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let ready!: () => void;
        const taken = new Promise<void>((resolve) => { ready = resolve; });
        const holder = prisma.$transaction(async (tx) => { await work(tx); ready(); await released; }, { timeout: 20_000 });
        return { taken, release: async () => { release(); await holder; } };
    }

    test("AB3: a Role change of the approver that holds the account row makes the decision wait, then refuse", async () => {
        const slug = await pendingPo("staff-lokal");
        const financeRole = await prisma.role.findFirstOrThrow({ where: { division_id: ids["div:finance"]!, position_id: ids["pos:manager"]! }, select: { id: true } });
        const originalRole = await prisma.account.findUniqueOrThrow({ where: { id: ids["acc:mgr-purchasing"]! }, select: { role_id: true } });
        const change = hold(async (tx) => {
            await tx.$queryRaw`SELECT id FROM accounts WHERE id = ${ids["acc:mgr-purchasing"]!} FOR UPDATE`;
            await tx.account.update({ where: { id: ids["acc:mgr-purchasing"]! }, data: { role_id: financeRole.id } });
        });
        await change.taken;
        const decision = approve(slug, approver("mgr-purchasing"));
        await waitForBlocked();
        await change.release();
        await expect(decision).rejects.toMatchObject(HIERARCHY);
        await unchanged(slug);
        await prisma.account.update({ where: { id: ids["acc:mgr-purchasing"]! }, data: { role_id: originalRole.role_id } });
    });

    test("BR7: a Division move that holds DIVISION_TREE makes the decision wait, then refuse", async () => {
        const slug = await pendingPo("staff-lokal");
        const move = hold(async (tx) => {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(${DIVISION_TREE}::bigint)`;
            await tx.division.update({ where: { id: ids["div:lokal"]! }, data: { parent_id: ids["div:finance"]! } });
        });
        await move.taken;
        const decision = approve(slug, approver("mgr-ops"));
        await waitForBlocked();
        await move.release();
        await expect(decision).rejects.toMatchObject(HIERARCHY);
        await unchanged(slug);
        await prisma.division.update({ where: { id: ids["div:lokal"]! }, data: { parent_id: ids["div:purchasing"]! } });
    });
});

describe("inbox and detail flag (AC9, AC10)", () => {
    test("the inbox lists only the PO the actor may decide; a system actor sees all", async () => {
        const mine = await pendingPo("staff-lokal");
        const other = await pendingPo("mgr-finance", "staff-lokal");
        const query = { page: 1, take: 50, sort_by: "submitted_at" as const, sort_order: "desc" as const };
        const list = await listApprovals(query, approver("mgr-purchasing"));
        const slugs = list.items.map((po) => po.slug);
        expect(slugs).toContain(mine);
        expect(slugs).not.toContain(other);
        const all = (await listApprovals(query, system("sys"))).items.map((po) => po.slug);
        expect(all).toContain(mine);
        expect(all).toContain(other);
    });

    test("the detail flag is true only for an eligible approver while PENDING_APPROVAL", async () => {
        const slug = await pendingPo("staff-lokal");
        expect((await detail(slug, approver("mgr-purchasing"))).viewer_can_decide).toBe(true);
        expect((await detail(slug, approver("mgr-finance"))).viewer_can_decide).toBe(false);
        expect((await detail(slug, approver("staff-lokal"))).viewer_can_decide).toBe(false);
        await approve(slug, approver("mgr-purchasing"));
        expect((await detail(slug, approver("mgr-ops"))).viewer_can_decide).toBe(false);
    });
});

describe("a stale system claim in the token (code review §B r1 F1)", () => {
    test("the inbox and the detail flag use the Position in the database, not the token is_system", async () => {
        const slug = await pendingPo("mgr-finance", "staff-lokal");
        // mgr-purchasing holds a ranked Position in the database; the token still claims is_system.
        const staleSystem: RequestUser = { ...approver("mgr-purchasing"), is_system: true };
        const query = { page: 1, take: 50, sort_by: "submitted_at" as const, sort_order: "desc" as const };
        const slugs = (await listApprovals(query, staleSystem)).items.map((po) => po.slug);
        expect(slugs).not.toContain(slug);
        expect((await detail(slug, staleSystem)).viewer_can_decide).toBe(false);
    });
});

describe("routes (AC3)", () => {
    test("approve and request-correction by a non-eligible approver return 403 PURCHASE_APPROVAL_HIERARCHY", async () => {
        const slug = await pendingPo("staff-lokal");
        const token = await encryptAccess({ sub: ids["acc:mgr-finance"]!, role: "staff", perms: [APPROVE, "purchase:po:local:read"], is_system: false, email: email("mgr-finance") });
        const send = (path: string, body: object) => app.request(`/api/app/purchase/po/${slug}${path}`, {
            method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
        });
        const approveRes = await send("/approve", { expected_version: 2, expected_exchange_rate_history_id: null, idempotency_key: crypto.randomUUID() });
        expect(approveRes.status).toBe(403);
        expect(((await approveRes.json()) as { code: string }).code).toBe("PURCHASE_APPROVAL_HIERARCHY");
        const correctRes = await send("/request-correction", { expected_version: 2, reason: "Perlu revisi" });
        expect(correctRes.status).toBe(403);
        expect(((await correctRes.json()) as { code: string }).code).toBe("PURCHASE_APPROVAL_HIERARCHY");
        await unchanged(slug);
    });
});

import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { approveForm, approvePurchaseOrderData as approvePurchaseOrder, requestCorrectionData as requestPurchaseOrderCorrection, submitCompleteDraft as submitPurchaseOrder } from "./po-gate.fixture.js";
import { createDraft, detail, listApprovals } from "../../../modules/application/purchase/po/po.service.js";
import { poItemFixture } from "./po-item.fixture.js";
import type { RequestUser } from "../../../types/index.js";
import { cleanupRbacFixtures } from "../../fixtures/rbac.js";

// F1: a PO decision needs the approve key and refuses the creator and the submitter; rank and Division do
// not matter (docs/modules/purchase/receipt-flow/README.md BR11, AC16). The file name keeps the #110 history.
const P = `pah-${Date.now().toString(36)}`;
const SUP = `PAH${Date.now().toString(36).slice(-6)}`;
const email = (key: string) => `${P}-${key}@test.local`;
const ids: Record<string, string> = {};
const APPROVE = "purchase:po:local:approve";
const created = { po: [] as string[], supplier: [] as number[], rm: [] as string[], wh: [] as string[] };
const items = poItemFixture(SUP);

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
        await prisma.purchaseOrderSignedDocument.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
        await prisma.purchaseTrackingPoEta.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    }
    await items.cleanup();
    await prisma.supplier.deleteMany({ where: { id: { in: supplierIds } } });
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
    const rm = await items.createItem(`${code}-RM`);
    await items.linkSupplier(rm.id, supplier.id, 1000);
    const maker: RequestUser = { id: "seed", role: "staff", perms: [], email: creatorEmail, is_system: true };
    const draft = await createDraft({
        supplier_slug: supplier.slug, po_date: new Date(),
        items: [items.itemLine(rm, { ordered_qty: 1, manual_qty: 1, manual_reason: "Hierarchy fixture", unit_price: 1000, allocations: [] })],
    }, maker, undefined, creatorEmail);
    const wh = await prisma.warehouse.create({ data: { slug: `${code}-wh`.toLowerCase(), name: `${code} wh`, type: ["RAW_MATERIAL"], updated_by: creatorEmail } });
    created.wh.push(wh.id);
    await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { destination_warehouse_id: wh.id, created_by: creatorEmail } });
    await submitPurchaseOrder(draft.slug, { expected_version: 1 }, { ...maker, email: submitterEmail }, submitterEmail);
    return draft.slug;
}

const approve = (slug: string, actor: RequestUser) => approvePurchaseOrder(slug, { expected_version: 2, expected_exchange_rate_history_id: null }, actor, actor.email);
const correct = (slug: string, actor: RequestUser) => requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "Perlu revisi" }, actor, actor.email);
const unchanged = async (slug: string) => {
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { status: true, version: true, po_number: true } });
    expect(po).toEqual({ status: "PENDING_APPROVAL", version: 2, po_number: null });
};

const SOD = { statusCode: 403, message: "Pembuat atau pengaju PO tidak dapat menyetujui PO yang sama" };

describe("approve and request correction decide by the approve key and SoD (F1, BR11)", () => {
    test("AC16: a PO submitted by a system account is approved by a lower-rank approve-key holder and issued", async () => {
        const slug = await pendingPo("sys");
        expect((await approve(slug, approver("mgr-finance"))).status).toBe("ORDERED");
    });

    test("BR11: rank and division do not matter: peer, higher rank, other division all decide", async () => {
        for (const key of ["mgr-purchasing", "mgr-finance", "head-lokal", "clevel-finance", "staff-lokal"]) {
            const slug = await pendingPo("mgr2-purchasing", "mgr2-purchasing");
            expect((await approve(slug, approver(key))).status).toBe("ORDERED");
        }
    });

    test("BR11: a submitter without an account can be decided by any approve-key holder", async () => {
        const ghost = await pendingPo("ghost-submitter@test.local", "mgr2-purchasing");
        expect((await approve(ghost, approver("mgr-finance"))).status).toBe("ORDERED");
    });

    test("BR2, AB2: the creator and the submitter are refused (a system account too) and nothing changes", async () => {
        const submitted = await pendingPo("sys", "staff-lokal");
        await expect(approve(submitted, system("sys"))).rejects.toMatchObject(SOD);
        await expect(approve(submitted, approver("staff-lokal"))).rejects.toMatchObject(SOD);
        await unchanged(submitted);
        const createdBy = await pendingPo("staff-lokal", "sys");
        await expect(correct(createdBy, system("sys"))).rejects.toMatchObject({ statusCode: 403 });
        await expect(correct(createdBy, approver("staff-lokal"))).rejects.toMatchObject({ statusCode: 403 });
        await unchanged(createdBy);
    });

    test("AC16: request correction follows the same rule", async () => {
        const slug = await pendingPo("sys");
        expect((await correct(slug, approver("mgr-finance"))).status).toBe("DRAFT");
    });
});

describe("inbox and detail flag (AC16)", () => {
    test("the inbox lists every pending PO of the approvable category except the viewer's own", async () => {
        const bySystem = await pendingPo("sys");
        const byHigher = await pendingPo("clevel-finance", "staff-lokal");
        const own = await pendingPo("mgr-finance");
        const created = await pendingPo("staff-lokal", "mgr-finance");
        const query = { page: 1, take: 50, sort_by: "submitted_at" as const, sort_order: "desc" as const };
        const slugs = (await listApprovals(query, approver("mgr-finance"))).items.map((po) => po.slug);
        expect(slugs).toContain(bySystem);
        expect(slugs).toContain(byHigher);
        expect(slugs).not.toContain(own);
        expect(slugs).not.toContain(created);
    });

    test("the detail flag is true for an approve-key holder who is not creator or submitter, whatever the rank", async () => {
        const slug = await pendingPo("sys");
        expect((await detail(slug, approver("mgr-finance"))).viewer_can_decide).toBe(true);
        expect((await detail(slug, approver("staff-lokal"))).viewer_can_decide).toBe(true);
        expect((await detail(slug, system("sys"))).viewer_can_decide).toBe(false);
        await approve(slug, approver("mgr-finance"));
        expect((await detail(slug, approver("mgr-ops"))).viewer_can_decide).toBe(false);
    });
});

describe("routes (AC16)", () => {
    test("approve by a lower-rank approve-key holder returns 200; the submitter gets 403 on approve and request-correction", async () => {
        const slug = await pendingPo("sys");
        const tokenOf = (key: string) => encryptAccess({ sub: ids[`acc:${key}`]!, role: "staff", perms: [APPROVE, "purchase:po:local:read"], is_system: false, email: email(key) });
        // PU3 BR2: the approve is multipart with the fixture document.
        const send = async (key: string, path: string, body: Record<string, unknown>, target = slug) => app.request(`/api/app/purchase/po/${target}${path}`, path === "/approve"
            ? { method: "POST", headers: { Authorization: `Bearer ${await tokenOf(key)}` }, body: approveForm(body) }
            : { method: "POST", headers: { Authorization: `Bearer ${await tokenOf(key)}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
        const mine = await pendingPo("mgr-finance");
        const approveRes = await send("mgr-finance", "/approve", { expected_version: 2, expected_exchange_rate_history_id: null, idempotency_key: crypto.randomUUID() }, mine);
        expect(approveRes.status).toBe(403);
        const correctRes = await send("mgr-finance", "/request-correction", { expected_version: 2, reason: "Perlu revisi", idempotency_key: crypto.randomUUID() }, mine);
        expect(correctRes.status).toBe(403);
        await unchanged(mine);
        const ok = await send("mgr-finance", "/approve", { expected_version: 2, expected_exchange_rate_history_id: null, idempotency_key: crypto.randomUUID() });
        expect(ok.status).toBe(200);
    });
});

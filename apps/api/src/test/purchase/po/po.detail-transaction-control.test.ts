import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { PURCHASE_ORDER_PERMISSIONS } from "../../../modules/application/purchase/internal/purchase-order.shared.js";
import { resolveDetail } from "../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../types/index.js";
import { statementsOf } from "../../fixtures/statements.js";
import { cleanupUnitFixtures } from "../../forecast/sign-off/sign-off.fixtures.js";
import { poItemFixture } from "./po-item.fixture.js";

// T26 (BR4, BR8, BR19, BR21, BR26; AC12, AC27, AC28, AC34 read side): the PO detail carries `revision_no`, the active
// `signed_document`, the `pending_revision` with the viewer flags, and the `split` family. The reads add a fixed number of queries (D09).

const PREFIX = "PDT-";
const REQUESTER = "detail-tc-requester@test.local";
const CREATOR = "detail-tc-creator@test.local";
const OTHER = "detail-tc-other@test.local";
const LOCAL = PURCHASE_ORDER_PERMISSIONS.LOCAL;
const SYSTEM_ACTOR: RequestUser = { id: "system", role: "staff", perms: [], email: OTHER, is_system: true };
const fixture = poItemFixture(PREFIX);
const WO_YEAR = 2074;
const userWith = (email: string, perms: readonly string[]): RequestUser => ({ id: email, role: "staff", perms: [...perms], email, is_system: false });

async function cleanup(): Promise<void> {
    const mine = { po: { supplier: { code: { startsWith: `${PREFIX.toUpperCase()}S-` } } } };
    await prisma.purchaseOrderSignedDocument.deleteMany({ where: mine });
    await prisma.purchaseOrderRevision.deleteMany({ where: mine });
    await prisma.purchaseOrderChange.deleteMany({ where: mine });
    await fixture.cleanup();
    await prisma.supplier.deleteMany({ where: { code: { startsWith: `${PREFIX.toUpperCase()}S-` } } });
    await cleanupUnitFixtures();
}
beforeAll(cleanup);
afterEach(cleanup);
afterAll(cleanup);

type Seeded = { poId: string; slug: string; supplierId: number };

/** An Ordered PO of one line with one allocation of 10 on a new Work Order. */
async function seedOrdered(options: { supplierId?: number; status?: "ORDERED" | "PENDING_APPROVAL"; split?: { base: string; suffix: string }; revisionNo?: number; version?: number } = {}): Promise<Seeded> {
    const tag = crypto.randomUUID().slice(0, 8);
    const supplierId = options.supplierId ?? (await fixture.createSupplier(tag)).id;
    const item = await fixture.createItem(`${PREFIX}${tag}`);
    await fixture.linkSupplier(item.id, supplierId, 1000);
    const unit = await prisma.unit.findUniqueOrThrow({ where: { id: item.unitId } });
    const wo = await prisma.rMWorkOrder.create({
        data: { item_id: item.id, item_type: "RM", month: 1, year: WO_YEAR, quantity: 100, status: "APPROVED", approved_by: REQUESTER, approved_at: new Date(), created_by: REQUESTER },
    });
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}po-${tag}`.toLowerCase(), supplier_id: supplierId, source: "MANUAL", status: options.status ?? "ORDERED", currency: "IDR", exchange_rate: 1,
            version: options.version ?? 3, revision_no: options.revisionNo ?? 0, po_date: new Date(), total_amount: 10_000, total_amount_idr: 10_000,
            supplier_payable_amount: 10_000, supplier_payable_amount_idr: 10_000, created_by: CREATOR, updated_by: CREATOR,
            ...(options.split ? { split_base_number: options.split.base, split_suffix: options.split.suffix } : {}),
            items: { create: [{
                slug: `${PREFIX}line-${tag}`.toLowerCase(), item_id: item.id, item_type: "RM", unit_id: item.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
                rm_code_snapshot: item.sku, rm_name_snapshot: `${PREFIX}${tag}`, rm_uom_snapshot: unit.name, ordered_qty: 10, cancelled_qty: 0, manual_qty: 0, unit_price: 1000,
            }] },
        },
        include: { items: { select: { id: true } } },
    });
    await prisma.pOWorkOrderAllocation.create({
        data: { work_order_id: wo.id, po_item_id: po.items[0]!.id, allocated_qty: 10, cancelled_qty: 0, cancelled_line_qty: 0, created_by: REQUESTER },
    });
    return { poId: po.id, slug: po.slug, supplierId };
}

const documentData = (poId: string, overrides: Record<string, unknown> = {}) => {
    const tag = crypto.randomUUID().slice(0, 10);
    const row = {
        slug: `${PREFIX}doc-${tag}`.toLowerCase(), po_id: poId, revision_no: 0, source: "APPROVE" as const, file_key: `purchase-signed-documents/${poId}/${tag}.pdf`,
        original_name: `po-${tag}.pdf`, mime_type: "application/pdf", size_bytes: 64, sha256: "a".repeat(64), uploaded_by: REQUESTER, is_active: true, ...overrides,
    };
    // CHECK _active_check: is_active = (deactivated_at IS NULL).
    return { ...row, deactivated_at: row.is_active ? null : new Date() };
};
const pendingData = (poId: string, overrides: Record<string, unknown> = {}) => ({
    slug: `${PREFIX}rev-${crypto.randomUUID().slice(0, 12)}`.toLowerCase(), po_id: poId, type: "AMEND" as const, status: "PENDING" as const,
    needs_approval: true, reason: "Harga naik", request: {}, po_version_at_request: 3, requested_by: REQUESTER, ...overrides,
});

describe("signed_document and revision_no (BR4, BR8, BR19; AC12)", () => {
    test("AC12: a PO that was Ordered before the release has signed_document null, revision_no 0, and no blocker", async () => {
        const po = await seedOrdered();
        const detail = await resolveDetail(po.slug, SYSTEM_ACTOR);
        expect(detail.signed_document).toBeNull();
        expect(detail.revision_no).toBe(0);
        expect(detail.pending_revision).toBeNull();
        expect(detail.split).toBeNull();
        expect(detail.blockers ?? []).toEqual([]);
    });

    test("BR4: the detail returns the active row only and never the file key or the hash (H04)", async () => {
        const po = await seedOrdered({ revisionNo: 1 });
        await prisma.purchaseOrderSignedDocument.create({ data: documentData(po.poId, { is_active: false, original_name: "lama.pdf", uploaded_at: new Date("2027-01-01T00:00:00Z") }) });
        await prisma.purchaseOrderSignedDocument.create({ data: documentData(po.poId, { revision_no: 1, original_name: "baru.pdf", uploaded_by: OTHER }) });
        const detail = await resolveDetail(po.slug, SYSTEM_ACTOR);
        expect(detail.revision_no).toBe(1);
        expect(detail.signed_document).toMatchObject({ revision_no: 1, original_name: "baru.pdf", mime_type: "application/pdf", size_bytes: 64, uploaded_by: OTHER, uploaded_by_name: null });
        expect(Object.keys(detail.signed_document ?? {}).sort()).toEqual(["mime_type", "original_name", "revision_no", "size_bytes", "slug", "uploaded_at", "uploaded_by", "uploaded_by_name"]);
    });

    test("S10: `version` stays the lock counter and does not follow revision_no", async () => {
        const po = await seedOrdered({ version: 7, revisionNo: 2 });
        const detail = await resolveDetail(po.slug, SYSTEM_ACTOR);
        expect(detail.version).toBe(7);
        expect(detail.revision_no).toBe(2);
    });
});

describe("pending_revision (BR21; AC28)", () => {
    test("AC28: the waiting row shows with the viewer flags of the actor, and the PO keeps its current values", async () => {
        const po = await seedOrdered();
        const row = await prisma.purchaseOrderRevision.create({ data: pendingData(po.poId) });
        const approver = await resolveDetail(po.slug, userWith(OTHER, [LOCAL.read, LOCAL.approve]));
        expect(approver.pending_revision).toMatchObject({
            slug: row.slug, type: "AMEND", reason: "Harga naik", requested_by: REQUESTER, requested_by_name: null, viewer_can_decide: true, viewer_can_withdraw: false,
        });
        expect(approver.total_amount).toBe(10_000);
        const requester = await resolveDetail(po.slug, userWith(REQUESTER, [LOCAL.read, LOCAL.approve, LOCAL.amend]));
        expect(requester.pending_revision).toMatchObject({ viewer_can_decide: false, viewer_can_withdraw: true });
    });

    test("a closed row never shows", async () => {
        const po = await seedOrdered();
        await prisma.purchaseOrderRevision.create({ data: pendingData(po.poId, { status: "WITHDRAWN", decided_by: OTHER, decided_at: new Date(), close_reason: "x" }) });
        expect((await resolveDetail(po.slug, SYSTEM_ACTOR)).pending_revision).toBeNull();
    });
});

describe("split (BR26; AC34)", () => {
    test("AC34: the family is ordered by suffix and holds this PO", async () => {
        const base = `POL${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
        const a = await seedOrdered({ split: { base, suffix: "A" } });
        const c = await seedOrdered({ supplierId: a.supplierId, split: { base, suffix: "C" } });
        const b = await seedOrdered({ supplierId: a.supplierId, split: { base, suffix: "B" } });
        await prisma.purchaseOrder.update({ where: { id: a.poId }, data: { po_number: `${base}-A` } });
        await prisma.purchaseOrder.update({ where: { id: b.poId }, data: { po_number: `${base}-B` } });
        await prisma.purchaseOrder.update({ where: { id: c.poId }, data: { po_number: `${base}-C` } });
        const detail = await resolveDetail(b.slug, SYSTEM_ACTOR);
        expect(detail.split?.base_number).toBe(base);
        expect(detail.split?.suffix).toBe("B");
        expect(detail.split?.family.map((member) => member.po_number)).toEqual([`${base}-A`, `${base}-B`, `${base}-C`]);
        expect(detail.split?.family.map((member) => member.slug)).toEqual([a.slug, b.slug, c.slug]);
    });
});

describe("the reads add a fixed number of queries (D09)", () => {
    test("one document or six, one family member or four: the same statement count", async () => {
        const plain = await seedOrdered();
        const rich = await seedOrdered({ split: { base: `POL${crypto.randomUUID().slice(0, 8).toUpperCase()}`, suffix: "A" } });
        const richPo = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: rich.poId }, select: { split_base_number: true } });
        for (let index = 0; index < 5; index += 1) {
            await prisma.purchaseOrderSignedDocument.create({ data: documentData(rich.poId, { is_active: index === 4, uploaded_at: new Date(2027, 0, index + 1) }) });
        }
        await prisma.purchaseOrderRevision.create({ data: pendingData(rich.poId) });
        await resolveDetail(plain.slug, SYSTEM_ACTOR);
        const withFamily = await Promise.all(["B", "C", "D"].map((suffix) => seedOrdered({ supplierId: rich.supplierId, split: { base: richPo.split_base_number!, suffix } })));
        expect(withFamily).toHaveLength(3);
        const plainCount = await statementsOf(() => resolveDetail(plain.slug, SYSTEM_ACTOR));
        const richCount = await statementsOf(() => resolveDetail(rich.slug, SYSTEM_ACTOR));
        // The rich PO reads the active document, the waiting row, its two accounts, and the family: at most 6 more, whatever the row counts.
        expect(richCount - plainCount).toBeLessThanOrEqual(6);
        await prisma.purchaseOrderSignedDocument.createMany({ data: [1, 2, 3, 4].map(() => documentData(rich.poId, { is_active: false })) });
        expect(await statementsOf(() => resolveDetail(rich.slug, SYSTEM_ACTOR))).toBe(richCount);
    });
});

import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../../config/prisma.js";
import { PURCHASE_ORDER_PERMISSIONS } from "../../../../modules/application/purchase/internal/purchase-order.shared.js";
import {
    changeSupplier,
    previewSupplierChange,
    supplierOptions,
} from "../../../../modules/application/purchase/po/supplier-change/supplier-change.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { completeDraftForGate, submitPurchaseOrderData } from "../po-gate.fixture.js";
import { poItemFixture } from "../po-item.fixture.js";

// T22 (be-supplier, N5, N6; README BR1, BR3–BR6, BR15–BR18, BR21; AC1–AC3, AC6–AC8, AC31, AB7): the whole-draft supplier change,
// the supplier options, and the preview. A scene is DPO-A of HELICONIA with Botol 30 ml 10,000 at Rp1,500, allocated to a
// Recommendation unit with PRIORITY (AC1), plus the suppliers that each AC names.

const PREFIX = "SCH-";
const ACTOR = "supplier-change@test.local";
const SIGNER = "supplier-change-signer@test.local";
const YEAR = 2075;
const SYSTEM_ACTOR: RequestUser = { id: "sch-system", role: "staff", perms: [], email: ACTOR, is_system: true };
const fixture = poItemFixture(PREFIX);
const NOTE = "Harga lebih murah";

async function cleanup(): Promise<void> {
    await prisma.purchaseOrderActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "po-supplier-change:sch-" } } });
    await prisma.recommendationUnitEvent.deleteMany({ where: { OR: [{ actor_email: ACTOR }, { sign_off: { signer_email: SIGNER } }] } });
    await fixture.cleanup();
    await prisma.recommendationSignOff.deleteMany({ where: { signer_email: SIGNER } });
    await prisma.rMWorkOrder.deleteMany({ where: { created_by: ACTOR } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: `${PREFIX}S-` } } });
}
beforeAll(cleanup);
afterEach(cleanup);
afterAll(cleanup);

type Scene = {
    heliconia: { id: number; slug: string };
    sinar: { id: number; slug: string };
    item: { id: string; sku: string; unitId: number };
    poId: string;
    slug: string;
    lineSlug: string;
    woId: number;
    signOffId: string;
};

let signOffMonth = 0;

/** DPO-A: HELICONIA (IDR, LOCAL), one line Botol 30 ml 10,000 at 1,500 allocated 10,000 to a WO with PRIORITY; SINAR links at 1,400. */
async function seedScene(options: { manual?: boolean } = {}): Promise<Scene> {
    const heliconia = await fixture.createSupplier("heliconia");
    const sinar = await fixture.createSupplier("sinar");
    const item = await fixture.createItem(`${PREFIX}botol`);
    await fixture.linkSupplier(item.id, heliconia.id, 1500);
    await fixture.linkSupplier(item.id, sinar.id, 1400);
    const unit = await prisma.unit.findUniqueOrThrow({ where: { id: item.unitId } });
    const tag = randomUUID().slice(0, 8);
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}dpo-a-${tag}`.toLowerCase(), supplier_id: heliconia.id, source: options.manual ? "MANUAL" : "FORECAST_WORK_ORDER", status: "DRAFT", currency: "IDR", exchange_rate: 1,
            version: 1, po_date: new Date(), subtotal_amount: 15_000_000, subtotal_amount_idr: 15_000_000, total_amount: 15_000_000, total_amount_idr: 15_000_000,
            supplier_payable_amount: 15_000_000, supplier_payable_amount_idr: 15_000_000, created_by: ACTOR, updated_by: ACTOR,
            items: { create: [{
                slug: `${PREFIX}line-${tag}`.toLowerCase(), item_id: item.id, item_type: "RM", unit_id: item.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
                rm_code_snapshot: item.sku, rm_name_snapshot: "Botol 30 ml", rm_uom_snapshot: unit.name, ordered_qty: 10_000, cancelled_qty: 0,
                manual_qty: options.manual ? 10_000 : 0, manual_reason: options.manual ? "Stok" : null, unit_price: 1500, unit_price_idr: 1500, line_total: 15_000_000, line_total_idr: 15_000_000,
            }] },
        },
        include: { items: { select: { id: true, slug: true } } },
    });
    const line = po.items[0]!;
    signOffMonth = (signOffMonth % 12) + 1;
    const wo = await prisma.rMWorkOrder.create({
        data: { item_id: item.id, item_type: "RM", month: signOffMonth, year: YEAR, quantity: 10_000, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR },
    });
    const signOff = await prisma.recommendationSignOff.create({
        data: {
            scope: "RM_GROUP", planning_group: "FFO", month: signOffMonth, year: YEAR, fingerprint: "f".repeat(64), signer_account_id: "sch-signer", signer_email: SIGNER, signer_name: "SCH signer",
            role: "APPROVER", ended_at: new Date(), ended_by: SIGNER, end_reason: "REVOKED",
        },
    });
    if (!options.manual) {
        await prisma.pOWorkOrderAllocation.create({
            data: { work_order_id: wo.id, po_item_id: line.id, allocated_qty: 10_000, created_by: ACTOR, recommendation_sign_off_id: signOff.id, work_order_priority: "PRIORITY" },
        });
    }
    return { heliconia, sinar, item, poId: po.id, slug: po.slug, lineSlug: line.slug, woId: wo.id, signOffId: signOff.id };
}

const bodyOf = (scene: Scene, supplierSlug: string, extra: Record<string, unknown> = {}) => ({
    expected_version: 1, supplier_slug: supplierSlug, line_slugs: null, note: NOTE, idempotency_key: randomUUID() as string, ...extra,
});
const previewBodyOf = (supplierSlug: string, extra: Record<string, unknown> = {}) => ({ expected_version: 1, supplier_slug: supplierSlug, line_slugs: null, ...extra });
const change = (scene: Scene, body: ReturnType<typeof bodyOf>, actor: RequestUser = SYSTEM_ACTOR) => changeSupplier(scene.slug, body as never, actor, ACTOR);

const counts = async (poId: string) => ({
    changes: await prisma.purchaseOrderChange.count({ where: { po_id: poId } }),
    events: await prisma.recommendationUnitEvent.count({ where: { actor_email: ACTOR } }),
    keys: await prisma.purchaseOrderActionRequest.count({ where: { idempotency_scope: { startsWith: "po-supplier-change:sch-" } } }),
    links: await prisma.itemSupplier.count({ where: { supplier: { code: { startsWith: `${PREFIX}S-` } } } }),
});
const unchanged = async (scene: Scene, before: Awaited<ReturnType<typeof counts>>) => {
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: scene.poId }, include: { items: true } });
    expect(po.supplier_id).toBe(scene.heliconia.id);
    expect(po.version).toBe(1);
    expect(po.items[0]!.unit_price.toString()).toBe("1500");
    expect(await counts(scene.poId)).toEqual(before);
};

describe("supplier options (BR3)", () => {
    test("lists active linked suppliers only: the preferred supplier of a named line first, then by name, without the current supplier", async () => {
        const scene = await seedScene();
        const lid = await fixture.createItem(`${PREFIX}tutup`);
        const unit = await prisma.unit.findUniqueOrThrow({ where: { id: lid.unitId } });
        const zeta = await fixture.createSupplier("zeta");
        const alpha = await fixture.createSupplier("alpha");
        const gone = await fixture.createSupplier("gone");
        await fixture.createSupplier("unlinked");
        // Zeta is the preferred supplier of Tutup (the first link); HELICONIA is the second.
        await fixture.linkSupplier(lid.id, zeta.id, 300);
        await fixture.linkSupplier(lid.id, scene.heliconia.id, 310);
        await fixture.linkSupplier(scene.item.id, alpha.id, 0);
        await fixture.linkSupplier(scene.item.id, gone.id, 100);
        await prisma.supplier.update({ where: { id: gone.id }, data: { deleted_at: new Date() } });
        const tutup = await prisma.purchaseOrderItem.create({
            data: {
                slug: `${PREFIX}line-tutup`.toLowerCase(), po_id: scene.poId, item_id: lid.id, item_type: "RM", unit_id: lid.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
                rm_code_snapshot: lid.sku, rm_name_snapshot: "Tutup", rm_uom_snapshot: unit.name, ordered_qty: 5, unit_price: 310,
            },
        });

        const all = await supplierOptions(scene.slug, {}, SYSTEM_ACTOR);
        const named = await supplierOptions(scene.slug, { line_slugs: [scene.lineSlug] }, SYSTEM_ACTOR);

        expect(all.line_count).toBe(2);
        expect(all.suppliers.map((row) => row.slug)).toEqual([zeta.slug, alpha.slug, scene.sinar.slug]);
        expect(all.suppliers[0]).toMatchObject({ covered_line_count: 1, is_preferred_for: [tutup.slug], links: [{ line_slug: tutup.slug, unit_price: 300, currency: "IDR" }] });
        expect(all.suppliers[1]).toMatchObject({ category: "LOCAL", currency: "IDR", is_preferred_for: [], links: [{ line_slug: scene.lineSlug, unit_price: null, currency: "IDR" }] });
        expect(named.line_count).toBe(1);
        expect(named.suppliers.map((row) => row.slug)).toEqual([alpha.slug, scene.sinar.slug]);
    });

    test("an unknown line slug answers 400 and a draft of another category answers 403", async () => {
        const scene = await seedScene();
        const none: RequestUser = { id: "sch-none", role: "staff", perms: [], email: ACTOR, is_system: false };

        await expect(supplierOptions(scene.slug, { line_slugs: ["no-such-line"] }, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 400 });
        await expect(supplierOptions(scene.slug, {}, none)).rejects.toMatchObject({ statusCode: 403 });
        await expect(supplierOptions("no-such-draft", {}, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("whole-draft supplier change (BR1, BR3, BR4)", () => {
    test("AC1: the draft keeps its slug, the allocation, and PRIORITY; the price is 1,400 and the line total 14,000,000", async () => {
        const scene = await seedScene();

        const result = await change(scene, bodyOf(scene, scene.sinar.slug));

        expect(result).toMatchObject({ origin: { slug: scene.slug, version: 2, line_count: 1 }, target: null, replayed: false });
        const po = await prisma.purchaseOrder.findUniqueOrThrow({
            where: { slug: scene.slug }, include: { items: { include: { allocations: true } } },
        });
        expect(po).toMatchObject({ supplier_id: scene.sinar.id, currency: "IDR", version: 2, updated_by: ACTOR });
        expect(po.total_amount.toString()).toBe("14000000");
        expect(po.items[0]!.slug).toBe(scene.lineSlug);
        expect(po.items[0]!.unit_price.toString()).toBe("1400");
        expect(po.items[0]!.line_total?.toString()).toBe("14000000");
        expect(po.items[0]!.allocations).toHaveLength(1);
        expect(po.items[0]!.allocations[0]).toMatchObject({ work_order_id: scene.woId, recommendation_sign_off_id: scene.signOffId, work_order_priority: "PRIORITY" });
        expect(po.items[0]!.allocations[0]!.allocated_qty.toString()).toBe("10000");
    });

    test("AC2: a supplier without a link refuses with every cause and nothing changes", async () => {
        const scene = await seedScene();
        const mekar = await fixture.createSupplier("mekar");
        const before = await counts(scene.poId);

        const error = await change(scene, bodyOf(scene, mekar.slug)).then(() => null, (caught: unknown) => caught as { statusCode: number; code: string; message: string; details: { blockers: Array<{ cause: string; item_slugs: string[]; owners: string[]; action: string }> } });

        expect(error).toMatchObject({ statusCode: 422, code: "PO_ACTION_BLOCKED", message: "Supplier tidak mendukung RM: Botol 30 ml" });
        expect(error!.details.blockers).toEqual([expect.objectContaining({
            cause: "SUPPLIER_NOT_LINKED", item_slugs: [scene.lineSlug], owners: ["PURCHASE_STAFF"], action: "ADD_SUPPLIER_LINK", details: { item_name: "Botol 30 ml" },
        })]);
        await unchanged(scene, before);
    });

    test("AC3: a link in another currency gives price 0, the draft currency of the supplier, a warning in the preview, and a submit that lists items", async () => {
        const scene = await seedScene({ manual: true });
        const surya = await fixture.createSupplier("surya");
        await fixture.linkSupplier(scene.item.id, surya.id, 0.09, "USD");

        const preview = await previewSupplierChange(scene.slug, previewBodyOf(surya.slug) as never, SYSTEM_ACTOR);
        const result = await change(scene, bodyOf(scene, surya.slug));

        expect(preview.blockers).toEqual([]);
        expect(preview.warnings).toEqual([expect.objectContaining({
            cause: "CURRENCY_ADJUSTMENT_NEEDED", item_slugs: [scene.lineSlug], action: "FILL_PRICE_IN_DRAFT_CURRENCY",
            details: { item_name: "Botol 30 ml", link_currency: "USD", draft_currency: "IDR" },
        })]);
        expect(preview.lines[0]).toMatchObject({ unit_price_before: 1500, unit_price_after: null, line_total_after: 0 });
        expect(result.origin.version).toBe(2);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: scene.slug }, include: { items: true } });
        expect(po.currency).toBe("IDR");
        expect(po.items[0]!.unit_price.toString()).toBe("0");
        await completeDraftForGate(scene.slug);
        const submit = await submitPurchaseOrderData(scene.slug, { expected_version: 2 }, SYSTEM_ACTOR, ACTOR).then(() => null, (caught: unknown) => caught as { statusCode: number; code: string; details: { missing: string[] } });
        expect(submit).toMatchObject({ statusCode: 422, code: "PO_INCOMPLETE" });
        expect(submit!.details.missing).toContain("items");
    });

    test("a link at price 0 in the draft currency keeps price 0 and warns SUPPLIER_PRICE_MISSING", async () => {
        const scene = await seedScene({ manual: true });
        const free = await fixture.createSupplier("free");
        await fixture.linkSupplier(scene.item.id, free.id, 0);

        const preview = await previewSupplierChange(scene.slug, previewBodyOf(free.slug) as never, SYSTEM_ACTOR);

        expect(preview.warnings).toEqual([expect.objectContaining({
            cause: "SUPPLIER_PRICE_MISSING", item_slugs: [scene.lineSlug], action: "FILL_PRICE", details: { item_name: "Botol 30 ml" },
        })]);
        expect(preview.lines[0]!.unit_price_after).toBeNull();
    });

    test("AC6: item_suppliers keeps the preferred flag and the price", async () => {
        const scene = await seedScene();
        const linksBefore = await prisma.itemSupplier.findMany({ where: { item_id: scene.item.id }, orderBy: { supplier_id: "asc" }, select: { supplier_id: true, unit_price: true, is_preferred: true, currency: true } });

        await change(scene, bodyOf(scene, scene.sinar.slug));

        const linksAfter = await prisma.itemSupplier.findMany({ where: { item_id: scene.item.id }, orderBy: { supplier_id: "asc" }, select: { supplier_id: true, unit_price: true, is_preferred: true, currency: true } });
        expect(linksAfter).toEqual(linksBefore);
        expect(linksAfter.find((link) => link.supplier_id === scene.heliconia.id)).toMatchObject({ is_preferred: true });
        expect(linksAfter.find((link) => link.supplier_id === scene.sinar.id)!.unit_price.toString()).toBe("1400");
    });
});

describe("refusals (BR5, BR6, BR17)", () => {
    test("AC7: a deleted supplier refuses with SUPPLIER_INACTIVE and nothing changes", async () => {
        const scene = await seedScene();
        await prisma.supplier.update({ where: { id: scene.sinar.id }, data: { deleted_at: new Date() } });
        const before = await counts(scene.poId);

        const error = await change(scene, bodyOf(scene, scene.sinar.slug)).then(() => null, (caught: unknown) => caught as { statusCode: number; code: string; message: string; details: { blockers: Array<{ cause: string }> } });

        expect(error).toMatchObject({ statusCode: 422, code: "PO_ACTION_BLOCKED", message: "Supplier tidak aktif" });
        expect(error!.details.blockers.map((row) => row.cause)).toEqual(["SUPPLIER_INACTIVE"]);
        await unchanged(scene, before);
    });

    test("AC8: a PENDING_APPROVAL draft refuses with IN_APPROVAL and nothing changes", async () => {
        const scene = await seedScene();
        await prisma.purchaseOrder.update({ where: { id: scene.poId }, data: { status: "PENDING_APPROVAL" } });
        const before = await counts(scene.poId);

        const error = await change(scene, bodyOf(scene, scene.sinar.slug)).then(() => null, (caught: unknown) => caught as { statusCode: number; code: string; message: string; details: { blockers: Array<{ cause: string }> } });

        expect(error).toMatchObject({ statusCode: 422, code: "PO_ACTION_BLOCKED", message: "PO sedang dalam proses Approval" });
        expect(error!.details.blockers.map((row) => row.cause)).toEqual(["IN_APPROVAL"]);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: scene.poId } });
        expect(po).toMatchObject({ supplier_id: scene.heliconia.id, version: 1, status: "PENDING_APPROVAL" });
        expect(await counts(scene.poId)).toEqual(before);
    });

    test("a draft that is not DRAFT answers the existing refusal", async () => {
        const scene = await seedScene();
        await prisma.purchaseOrder.update({ where: { id: scene.poId }, data: { status: "CANCELLED" } });

        await expect(change(scene, bodyOf(scene, scene.sinar.slug))).rejects.toMatchObject({ statusCode: 422, message: "Hanya draft yang dapat diganti" });
    });

    test("a stale expected_version answers 409 STALE_PURCHASE_ORDER_VERSION and nothing changes", async () => {
        const scene = await seedScene();
        const before = await counts(scene.poId);

        await expect(change(scene, bodyOf(scene, scene.sinar.slug, { expected_version: 7 }))).rejects.toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" });
        await unchanged(scene, before);
    });

    test("the same supplier answers 400, an unknown supplier 404, and an unknown line slug 400", async () => {
        const scene = await seedScene();

        await expect(change(scene, bodyOf(scene, scene.heliconia.slug))).rejects.toMatchObject({ statusCode: 400, message: "Pilih supplier lain" });
        await expect(change(scene, bodyOf(scene, "no-such-supplier"))).rejects.toMatchObject({ statusCode: 404 });
        await expect(change(scene, bodyOf(scene, scene.sinar.slug, { line_slugs: ["no-such-line"] }))).rejects.toMatchObject({ statusCode: 400 });
    });

    test("BR6: a new category needs :write of the old and the new category (403)", async () => {
        const scene = await seedScene();
        const importer = await prisma.supplier.create({
            data: { code: `${PREFIX}S-import`, slug: `${PREFIX}import`.toLowerCase(), name: `${PREFIX}S import`, source: "IMPORT", currency: "IDR", updated_by: ACTOR },
        });
        await fixture.linkSupplier(scene.item.id, importer.id, 1300);
        const localOnly: RequestUser = { id: "sch-local", role: "staff", perms: [PURCHASE_ORDER_PERMISSIONS.LOCAL.write], email: ACTOR, is_system: false };
        const both: RequestUser = { id: "sch-both", role: "staff", perms: [PURCHASE_ORDER_PERMISSIONS.LOCAL.write, PURCHASE_ORDER_PERMISSIONS.IMPORT.write], email: ACTOR, is_system: false };
        const before = await counts(scene.poId);

        await expect(change(scene, bodyOf(scene, importer.slug), localOnly)).rejects.toMatchObject({ statusCode: 403 });
        await unchanged(scene, before);
        const result = await change(scene, bodyOf(scene, importer.slug), both);

        expect(result.origin.version).toBe(2);
        const preview = await previewSupplierChange(scene.slug, { ...previewBodyOf(scene.sinar.slug), expected_version: 2 } as never, both);
        expect(preview.drafts[0]).toMatchObject({ category_before: "IMPORT", category_after: "LOCAL" });
    });

    test("BR21: an empty note refuses with 400 before any write", async () => {
        const scene = await seedScene();
        const before = await counts(scene.poId);

        await expect(change(scene, bodyOf(scene, scene.sinar.slug, { note: "   " }))).rejects.toMatchObject({ statusCode: 400 });
        await unchanged(scene, before);
    });
});

describe("history and unit events (BR15, BR16, BR21; AC31, AB7)", () => {
    test("AC31: the SUPPLIER_CHANGED row holds the suppliers, the price before and after, the note, and the actor; one event per unit", async () => {
        const scene = await seedScene();

        await change(scene, bodyOf(scene, scene.sinar.slug));

        const rows = await prisma.purchaseOrderChange.findMany({ where: { po_id: scene.poId, type: "SUPPLIER_CHANGED" } });
        expect(rows).toHaveLength(1);
        const [row] = rows;
        expect(row).toMatchObject({ reason: NOTE, created_by: ACTOR, po_item_id: null });
        const before = row!.before as { version: number; header: { supplier: { slug: string; name: string } }; lines: Record<string, { unit_price: string }> };
        const after = row!.after as { version: number; header: { supplier: { slug: string; name: string } }; lines: Record<string, { unit_price: string }> };
        expect(before.version).toBe(1);
        expect(after.version).toBe(2);
        expect(before.header.supplier).toMatchObject({ slug: scene.heliconia.slug, name: `${PREFIX}S heliconia` });
        expect(after.header.supplier).toMatchObject({ slug: scene.sinar.slug });
        expect(before.lines[scene.lineSlug]).toEqual({ unit_price: "1500.0000" });
        expect(after.lines[scene.lineSlug]).toEqual({ unit_price: "1400.0000" });

        const events = await prisma.recommendationUnitEvent.findMany({ where: { actor_email: ACTOR } });
        expect(events).toHaveLength(1);
        expect(events[0]).toMatchObject({ event_type: "DRAFT_PO_SUPPLIER_CHANGED", sign_off_id: scene.signOffId, po_slug: scene.slug, supplier_name: `${PREFIX}S sinar`, work_order_id: null });
        expect(events[0]!.note).toStartWith("Dari ");
    });

    test("a manual draft without an allocation writes the history row and no unit event", async () => {
        const scene = await seedScene({ manual: true });

        await change(scene, bodyOf(scene, scene.sinar.slug));

        expect(await prisma.purchaseOrderChange.count({ where: { po_id: scene.poId, type: "SUPPLIER_CHANGED" } })).toBe(1);
        expect(await prisma.recommendationUnitEvent.count({ where: { actor_email: ACTOR } })).toBe(0);
    });
});

describe("preview (README BR20, flow.md → Idempotency)", () => {
    test("AC1: shows the lines and the totals it would write, and writes nothing", async () => {
        const scene = await seedScene();
        const before = await counts(scene.poId);

        const preview = await previewSupplierChange(scene.slug, previewBodyOf(scene.sinar.slug) as never, SYSTEM_ACTOR);

        expect(preview.blockers).toEqual([]);
        expect(preview.warnings).toEqual([]);
        expect(preview.targets).toEqual([]);
        expect(preview.drafts).toEqual([expect.objectContaining({ slug: scene.slug, version: 1, total_before: 15_000_000, total_after: 14_000_000, category_before: "LOCAL", category_after: "LOCAL", currency_after: "IDR" })]);
        expect(preview.lines).toEqual([{
            line_slug: scene.lineSlug, item_name: "Botol 30 ml", ordered_qty: 10_000, unit_price_before: 1500, unit_price_after: 1400, line_total_after: 14_000_000,
            work_order_ids: [scene.woId], priority: "PRIORITY",
        }]);
        await unchanged(scene, before);
    });

    test("AC2, AC7, AC8: the preview lists the refusing causes with a 200 answer instead of throwing", async () => {
        const scene = await seedScene();
        const mekar = await fixture.createSupplier("mekar");
        await prisma.supplier.update({ where: { id: scene.sinar.id }, data: { deleted_at: new Date() } });
        await prisma.purchaseOrder.update({ where: { id: scene.poId }, data: { status: "PENDING_APPROVAL" } });

        const notLinked = await previewSupplierChange(scene.slug, previewBodyOf(mekar.slug) as never, SYSTEM_ACTOR);
        const inactive = await previewSupplierChange(scene.slug, previewBodyOf(scene.sinar.slug) as never, SYSTEM_ACTOR);

        expect(notLinked.blockers.map((row) => row.cause)).toEqual(["SUPPLIER_NOT_LINKED", "IN_APPROVAL"]);
        expect(inactive.blockers.map((row) => row.cause)).toEqual(["SUPPLIER_INACTIVE", "IN_APPROVAL"]);
    });

    test("a stale expected_version answers 409 in the preview too", async () => {
        const scene = await seedScene();

        await expect(previewSupplierChange(scene.slug, previewBodyOf(scene.sinar.slug, { expected_version: 4 }) as never, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" });
    });
});

describe("idempotency (BR18, S11)", () => {
    test("a replay with the same key and body returns the first result and writes nothing more", async () => {
        const scene = await seedScene();
        const body = bodyOf(scene, scene.sinar.slug);

        const first = await change(scene, body);
        const replay = await change(scene, { ...body, idempotency_key: body.idempotency_key.toUpperCase() });

        expect(first.replayed).toBe(false);
        expect(replay).toEqual({ ...first, replayed: true });
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: scene.poId } });
        expect(po.version).toBe(2);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: scene.poId, type: "SUPPLIER_CHANGED" } })).toBe(1);
        expect(await prisma.recommendationUnitEvent.count({ where: { actor_email: ACTOR } })).toBe(1);
        const keys = await prisma.purchaseOrderActionRequest.findMany({ where: { idempotency_scope: `po-supplier-change:${SYSTEM_ACTOR.id}` } });
        expect(keys).toHaveLength(1);
        expect(keys[0]!.idempotency_key).toBe(body.idempotency_key.toLowerCase());
        expect(keys[0]!.response).not.toBeNull();
    });

    test("the same key with another body answers 409 IDEMPOTENCY_CONFLICT and changes nothing", async () => {
        const scene = await seedScene();
        const body = bodyOf(scene, scene.sinar.slug);
        await change(scene, body);

        await expect(change(scene, { ...body, note: "Alasan lain" })).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: scene.poId } })).version).toBe(2);
    });

    test("the key belongs to the actor: another actor with the same key runs as a first request", async () => {
        const scene = await seedScene();
        const body = bodyOf(scene, scene.sinar.slug);
        const other: RequestUser = { ...SYSTEM_ACTOR, id: "sch-other" };
        await change(scene, body);

        // The draft is at version 2 now, so the other actor's first request meets the stale check, not a replay.
        await expect(change(scene, body, other)).rejects.toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" });
    });
});

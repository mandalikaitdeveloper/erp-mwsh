import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { legacyRm } from "../../fixtures/legacy-rows.js";
import { NotFoundError } from "../../../lib/errors.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { createDraft, detail, list, replaceDraft } from "../../../modules/application/purchase/po/po.service.js";
import { listSuppliersForItemWithClient } from "../../../modules/application/purchase/po/suppliers/suppliers.service.js";
import { requestCorrectionData, submitCompleteDraft } from "./po-gate.fixture.js";
import { PO_ITEM_ACTOR, poItemFixture } from "./po-item.fixture.js";
import type { RequestUser } from "../../../types/index.js";

// S4-1 plan T10: the PO read paths on items (README BR3, BR18, BR21; AC4, AC19, AC22; api.md → Changed endpoints).
const PREFIX = "POR-";
const fixture = poItemFixture(PREFIX);
const system: RequestUser = { id: "po-read-system", role: "staff", perms: [], email: PO_ITEM_ACTOR, is_system: true };
const creatorEmail = "po-read-creator@test.local";
const approverEmail = "po-read-approver@test.local";
const approver: RequestUser = { id: "po-read-approver", role: "staff", perms: ["purchase:po:local:approve", "purchase:po:local:read"], email: approverEmail, is_system: false };
const submitter: RequestUser = { id: "po-read-submitter", role: "staff", perms: [], email: creatorEmail, is_system: true };

let supplierS = { id: 0, slug: "", name: "" };
let shr = { id: "", sku: "", pcs: 0, roll: 0 };
let alc = { id: "", sku: "", unitId: 0 };

const lineBody = (itemId: string, unitId: number, qty: number, price: number) =>
    ({ item_id: itemId, unit_id: unitId, ordered_qty: qty, manual_qty: qty, manual_reason: "Read fixture", unit_price: price, allocations: [] });
const draftOf = (items: unknown[], poDate = new Date()) =>
    createDraft({ supplier_slug: supplierS.slug, po_date: poDate, items } as unknown as Parameters<typeof createDraft>[0], system, undefined, creatorEmail);
const unitName = async (id: number): Promise<string> => (await prisma.unit.findUniqueOrThrow({ where: { id } })).name;

/** An old PO as production holds it: a line with an `rm_id` and no item key. Written directly (BR2, BR3). OLD-ROW guard (legacy-rows.ts). */
async function seedOldPo(): Promise<{ id: string; slug: string }> {
    const rm = await legacyRm.create({ data: { id: `${PREFIX}old-rm`, slug: `${PREFIX}old-rm`.toLowerCase(), barcode: `${PREFIX}OLD`, name: "Old RM", is_others: false, updated_by: PO_ITEM_ACTOR } });
    const po = await prisma.purchaseOrder.create({ data: {
        slug: `${PREFIX}old-po`.toLowerCase(), po_number: `${PREFIX}OLD-0001`, supplier_id: supplierS.id, source: "MANUAL", status: "ORDERED",
        currency: "IDR", exchange_rate: 1, po_date: new Date(), total_amount: 10, total_amount_idr: 10, supplier_payable_amount: 10, supplier_payable_amount_idr: 10,
        created_by: creatorEmail, updated_by: creatorEmail,
    } });
    await prisma.purchaseOrderItem.create({ data: {
        slug: `${PREFIX}old-poi`.toLowerCase(), po_id: po.id, rm_id: rm.id, rm_code_snapshot: rm.barcode, rm_name_snapshot: rm.name,
        ordered_qty: 1, manual_qty: 0, unit_price: 10,
    } });
    return po;
}

beforeEach(async () => {
    await fixture.cleanup();
    await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: `${PREFIX}old`.toLowerCase() } } });
    supplierS = await fixture.createSupplier("S");
    // SHR-10: item unit PCS, 1 ROLL = 500 PCS.
    const conversion = await fixture.createConversion("SHR", "PCS", [["PCS", 500, "ROLL", 1]]);
    const shrItem = await fixture.createRm({ sku: `${PREFIX}SHR-10`, unit: "PCS", conversionId: conversion.conversionId });
    shr = { id: shrItem.id, sku: shrItem.sku, pcs: conversion.units.PCS!, roll: conversion.units.ROLL! };
    const alcItem = await fixture.createItem(`${PREFIX}ALC-96`);
    alc = { id: alcItem.id, sku: alcItem.sku, unitId: alcItem.unitId };
    await fixture.linkSupplier(shr.id, supplierS.id, 250);
    await fixture.linkSupplier(alc.id, supplierS.id, 250);
});
afterEach(async () => {
    await fixture.cleanup();
    await prisma.purchaseOrderItem.deleteMany({ where: { po: { slug: { startsWith: `${PREFIX}old`.toLowerCase() } } } });
    await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: `${PREFIX}old`.toLowerCase() } } });
    await legacyRm.deleteMany({ where: { id: { startsWith: PREFIX } } });
});

describe("PO list and detail hide old rows (BR3, AC4)", () => {
    test("AC4: the list shows the item PO only; the old PO of the same supplier is absent and its detail is 404", async () => {
        const itemPo = await draftOf([lineBody(shr.id, shr.roll, 3, 100_000)]);
        const oldPo = await seedOldPo();
        const query = { scope: "all", supplier_slug: supplierS.slug, page: 1, take: 25 } as const;

        const listed = await list(query, system);
        expect(listed.items.map((row) => row.slug)).toEqual([itemPo.slug]);
        expect(listed.total).toBe(1);
        // The search path is raw SQL: the old PO matches the text and is still absent.
        const searched = await list({ ...query, search: "old" }, system);
        expect(searched).toMatchObject({ items: [], total: 0 });
        await expect(detail(oldPo.slug, system)).rejects.toBeInstanceOf(NotFoundError);
        const token = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
        const response = await app.request(`/api/app/purchase/po/${oldPo.slug}`, { headers: { Authorization: `Bearer ${token}` } });
        expect(response.status).toBe(404);
    });

    test("the item filter keeps the POs that hold the item, in the Prisma path and in the search path", async () => {
        const withShr = await draftOf([lineBody(shr.id, shr.roll, 3, 100_000)]);
        const withAlc = await draftOf([lineBody(alc.id, alc.unitId, 2, 250)]);
        const base = { scope: "all", supplier_slug: supplierS.slug, page: 1, take: 25 } as const;

        expect((await list(base, system)).total).toBe(2);
        expect((await list({ ...base, item_id: shr.id }, system)).items.map((row) => row.slug)).toEqual([withShr.slug]);
        expect((await list({ ...base, item_id: alc.id }, system)).items.map((row) => row.slug)).toEqual([withAlc.slug]);
        // The supplier name carries the suite prefix, so the search takes the SQL path with the item filter on.
        expect((await list({ ...base, search: PREFIX, item_id: alc.id }, system)).items.map((row) => row.slug)).toEqual([withAlc.slug]);
    });
});

describe("PO detail and change history carry the item fields (BR18, AC19)", () => {
    test("AC19: the PO detail line shows the item, ROLL, 500/1, PCS, and 1500; no RM field is sent", async () => {
        const created = await draftOf([lineBody(shr.id, shr.roll, 3, 100_000)]);

        const line = (await detail(created.slug, system)).items?.[0]!;

        expect(line).toMatchObject({
            item: { id: shr.id, sku: shr.sku, type: "RM" },
            unit: { id: shr.roll, name: await unitName(shr.roll) },
            item_unit_ratio: { n: "500", d: "1" },
            item_unit: { id: shr.pcs, name: await unitName(shr.pcs) },
            item_unit_qty: 1500,
        });
        for (const key of ["rm", "rm_slug", "rm_code", "rm_name", "uom", "paired_fg"]) expect(Object.keys(line)).not.toContain(key);
    });

    test("BE1-b2-F1, BR24: every unlocked item line sends unit_locked: false (the key is present), in the service, the create answer, and the route", async () => {
        const created = await draftOf([lineBody(shr.id, shr.roll, 3, 100_000), lineBody(alc.id, alc.unitId, 2, 500)]);
        const token = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });

        const response = await app.request(`/api/app/purchase/po/${created.slug}`, { headers: { Authorization: `Bearer ${token}` } });
        const routeItems = ((await response.json()) as { data: { items: Array<Record<string, unknown>> } }).data.items;

        for (const lines of [created.items ?? [], (await detail(created.slug, system)).items ?? [], routeItems]) {
            expect(lines).toHaveLength(2);
            for (const line of lines) expect(line).toHaveProperty("unit_locked", false);
        }
    });

    test("AC19: an amend audit line shows the SKU, the item name, and the line unit, and no rm_name", async () => {
        const created = await draftOf([lineBody(shr.id, shr.roll, 3, 100_000)]);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: created.slug }, select: { id: true, items: { select: { slug: true } } } });
        const audit = (orderedQty: number) => ({
            version: 2, expected_delivery_date: null,
            items: [{ item_slug: po.items[0]!.slug, sku: shr.sku, item_name: "SHR 10", unit_name: "ROLL", unit_price: 100_000, ordered_qty: orderedQty }],
        });
        await prisma.purchaseOrderChange.create({ data: { po_id: po.id, type: "AMENDED", reason: "Naik qty", before: audit(3), after: audit(4), created_by: creatorEmail } });

        const amended = (await detail(created.slug, system)).timeline?.find((entry) => entry.type === "AMENDED");

        expect(amended?.type === "AMENDED" && amended.after.items?.[0]).toEqual({
            item_slug: po.items[0]!.slug, sku: shr.sku, item_name: "SHR 10", unit_name: "ROLL", unit_price: 100_000, ordered_qty: 4,
        });
    });
});

describe("approval correction on an item line (BR21, AC22)", () => {
    const pendingPo = async () => {
        const draft = await draftOf([lineBody(shr.id, shr.roll, 3, 100_000)]);
        const submitted = await submitCompleteDraft(draft.slug, { expected_version: 1 }, submitter, creatorEmail);
        const line = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po: { slug: draft.slug } } });
        return { slug: draft.slug, version: submitted.version, line };
    };

    test("AC22: the correction row has no anchor_rm_id; the response names the line and shows the item fields", async () => {
        const { slug, version, line } = await pendingPo();

        await requestCorrectionData(slug, {
            expected_version: version, reason: "Qty",
            corrections: [{ scope: "PO_ITEM", po_item_slug: line.slug, field: "ordered_qty", suggested_value: 2 }],
        }, approver, approverEmail);

        const row = await prisma.purchaseApprovalCorrection.findFirstOrThrow({ where: { approval: { purchase_order: { slug } } } });
        expect(row).toMatchObject({ anchor_rm_id: null, target_id: line.slug, previous_value: 3, suggested_value: 2 });
        const shown = (await detail(slug, system)).approvals?.at(-1)?.corrections[0]!;
        expect(shown).toMatchObject({
            is_legacy: false, anchor_po_item_slug: line.slug, anchor_label: `${shr.sku} · ${line.rm_name_snapshot}`,
            item: { id: shr.id, sku: shr.sku, type: "RM" }, item_unit_ratio: { n: "500", d: "1" }, item_unit_qty: 1500,
        });
        expect(Object.keys(shown)).not.toContain("anchor_rm_slug");
    });

    test("a save of the draft keeps the slug of a line with the same item and unit, so the correction still finds it", async () => {
        const { slug, version, line } = await pendingPo();
        await requestCorrectionData(slug, {
            expected_version: version, reason: "Qty",
            corrections: [{ scope: "PO_ITEM", po_item_slug: line.slug, field: "ordered_qty", suggested_value: 2 }],
        }, approver, approverEmail);
        const draft = await detail(slug, system);

        await replaceDraft(slug, {
            expected_version: draft.version, supplier_slug: supplierS.slug, po_date: draft.po_date,
            items: [lineBody(shr.id, shr.roll, 2, 100_000)],
        } as unknown as Parameters<typeof replaceDraft>[1], system, undefined, creatorEmail);

        const replaced = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po: { slug } } });
        expect(replaced.slug).toBe(line.slug);
        expect((await detail(slug, system)).approvals?.at(-1)?.corrections[0]).toMatchObject({ anchor_po_item_slug: line.slug, item: { id: shr.id } });
    });
});

describe("supplier comparison reads item_suppliers (suppliers/**)", () => {
    test("the comparison lists the supplier with the master price per item unit and no RM field", async () => {
        const result = await listSuppliersForItemWithClient(prisma, shr.id);

        expect(result).toMatchObject({
            item: { id: shr.id, sku: shr.sku, type: "RM" },
            item_unit: { id: shr.pcs },
            suppliers: [{ supplier_slug: supplierS.slug, unit_price: 250, currency: "IDR", is_preferred: true, merge_draft: null }],
        });
        for (const key of ["rm_slug", "rm_code", "rm_name", "uom"]) expect(Object.keys(result)).not.toContain(key);
    });

    test("an unknown item is 404 and a draft that holds the item is the merge target", async () => {
        const held = await draftOf([lineBody(shr.id, shr.roll, 3, 100_000)]);

        await expect(listSuppliersForItemWithClient(prisma, crypto.randomUUID())).rejects.toBeInstanceOf(NotFoundError);
        expect((await listSuppliersForItemWithClient(prisma, shr.id)).suppliers[0]?.merge_draft).toMatchObject({ slug: held.slug });
    });
});

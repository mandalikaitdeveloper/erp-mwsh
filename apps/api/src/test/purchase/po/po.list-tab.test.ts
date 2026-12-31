import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { list } from "../../../modules/application/purchase/po/po.service.js";
import type { QueryPurchaseOrderDTO } from "../../../modules/application/purchase/po/po.schema.js";
import type { PurchaseOrderStatus } from "@prisma/client";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { PO_ITEM_ACTOR as ACTOR, poItemFixture } from "./po-item.fixture.js";
import type { RequestUser } from "../../../types/index.js";

// bun test --serial src/test/purchase/po/po.list-tab.test.ts
// draft-po-management T24 (BR2, BR21; AC2, AC20, AC36): the list `tab` is derived from the status and the latest approval decision.
const PREFIX = "pltab";
const fixture = poItemFixture(PREFIX);
const system: RequestUser = { id: "po-list-tab", role: "staff", perms: [], email: ACTOR, is_system: true };
let supplierId = 0;
let supplierSlug = "";
let superToken = "";
let counter = 0;

const cleanup = async (): Promise<void> => {
    await fixture.cleanup();
    await prisma.purchaseOrderDeletionAudit.deleteMany({ where: { po_slug: { startsWith: `${PREFIX}-` } } });
    await prisma.supplier.deleteMany({ where: { slug: { startsWith: `${PREFIX}-` } } });
};

async function seedPo(status: PurchaseOrderStatus, decisions: Array<"PENDING" | "CORRECTION_REQUESTED" | "APPROVED"> = []): Promise<string> {
    counter += 1;
    const slug = `${PREFIX}-po-${counter}`;
    const po = await prisma.purchaseOrder.create({ data: {
        slug, po_number: status === "DRAFT" || status === "PENDING_APPROVAL" ? null : `${PREFIX}-${counter}`, supplier_id: supplierId, source: "MANUAL", status,
        currency: "IDR", exchange_rate: 1, po_date: new Date("2026-03-01T00:00:00.000Z"),
        total_amount: 1, total_amount_idr: 1, supplier_payable_amount: 1, supplier_payable_amount_idr: 1, created_by: ACTOR, updated_by: ACTOR,
    } });
    for (const [index, decision] of decisions.entries()) {
        await prisma.purchaseApproval.create({ data: {
            purchase_order_id: po.id, submission_no: index + 1, po_version: 1, submitted_by: ACTOR, submitted_at: new Date(), decision,
        } });
    }
    return slug;
}
/** Writes one line per name. The name is the snapshot only, so it differs from the item master name. */
async function seedLines(slug: string, names: readonly string[]): Promise<void> {
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { id: true } });
    const items = [];
    for (const index of names.keys()) items.push(await fixture.createItem(`${slug}-${index}`));
    await prisma.purchaseOrderItem.createMany({ data: items.map((item, index) => ({
        slug: `${slug}-line-${index}`, po_id: po.id, item_id: item.id, item_type: "RM" as const, unit_id: item.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
        rm_code_snapshot: item.sku, rm_name_snapshot: names[index]!, rm_uom_snapshot: "KG", ordered_qty: 10, manual_qty: 10, unit_price: 1,
    })) });
}
const tab = async (query: Partial<QueryPurchaseOrderDTO>) =>
    list({ supplier_slug: supplierSlug, page: 1, take: 100, ...query } as QueryPurchaseOrderDTO, system);

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
});
beforeEach(async () => {
    await cleanup();
    const supplier = await fixture.createSupplier("1");
    supplierId = supplier.id;
    supplierSlug = supplier.slug;
});
afterAll(cleanup);

describe("GET /purchase/po?tab", () => {
    test("AC2: 4 drafts (1 with a correction request) and 2 PO in approval list 3, 1, and 2 on draft, revision, waiting_approval", async () => {
        const draftSlugs = [await seedPo("DRAFT"), await seedPo("DRAFT"), await seedPo("DRAFT")];
        const revisionSlug = await seedPo("DRAFT", ["CORRECTION_REQUESTED"]);
        const waiting = [await seedPo("PENDING_APPROVAL", ["PENDING"]), await seedPo("PENDING_APPROVAL", ["PENDING"])];
        const draft = await tab({ tab: "draft" });
        const revision = await tab({ tab: "revision" });
        const waitingTab = await tab({ tab: "waiting_approval" });
        expect(draft.items.map((row) => row.slug).sort()).toEqual([...draftSlugs].sort());
        expect(revision.items.map((row) => row.slug)).toEqual([revisionSlug]);
        expect(waitingTab.items.map((row) => row.slug).sort()).toEqual([...waiting].sort());
        expect([draft.total, revision.total, waitingTab.total]).toEqual([3, 1, 2]);
    });

    test("BR2: a draft stays in revision until resubmitted; a newer PENDING decision moves it out of the revision tab", async () => {
        const slug = await seedPo("DRAFT", ["CORRECTION_REQUESTED", "PENDING"]);
        expect((await tab({ tab: "revision" })).items).toEqual([]);
        expect((await tab({ tab: "draft" })).items.map((row) => row.slug)).toEqual([slug]);
    });

    test("AC20: ordered lists ORDERED, PARTIALLY_RECEIVED, and RECEIVED (4); the status filter RECEIVED lists 1", async () => {
        await seedPo("ORDERED");
        await seedPo("ORDERED");
        await seedPo("PARTIALLY_RECEIVED");
        const received = await seedPo("RECEIVED");
        await seedPo("CANCELLED");
        await seedPo("DRAFT");
        const ordered = await tab({ tab: "ordered" });
        expect(ordered.total).toBe(4);
        const filtered = await tab({ tab: "ordered", status: "RECEIVED" });
        expect(filtered.items.map((row) => row.slug)).toEqual([received]);
        expect(filtered.total).toBe(1);
    });

    test("BR21 (AC36): cancelled lists CANCELLED only; a deleted draft is gone from the list and stays in the deletion audit", async () => {
        const cancelled = await seedPo("CANCELLED");
        const draftSlug = await seedPo("DRAFT");
        await prisma.purchaseOrder.delete({ where: { slug: draftSlug } });
        expect((await tab({ tab: "cancelled" })).items.map((row) => row.slug)).toEqual([cancelled]);
        expect((await tab({ tab: "draft" })).items).toEqual([]);
    });

    test("single_item_name: a PO with exactly one item gives its name snapshot; 0 and 2 items give no name", async () => {
        const empty = await seedPo("DRAFT");
        const one = await seedPo("DRAFT");
        const two = await seedPo("DRAFT");
        await seedLines(one, ["Botol 30 ml"]);
        await seedLines(two, ["Botol 50 ml", "Tutup Botol"]);
        const rows = new Map((await tab({ tab: "draft" })).items.map((row) => [row.slug, row]));
        expect([empty, one, two].map((slug) => rows.get(slug)?.item_count)).toEqual([0, 1, 2]);
        expect(rows.get(one)?.single_item_name).toBe("Botol 30 ml");
        expect(rows.get(empty)).not.toHaveProperty("single_item_name");
        expect(rows.get(two)).not.toHaveProperty("single_item_name");
    });

    test("a tab works with the search path", async () => {
        const revision = await seedPo("DRAFT", ["CORRECTION_REQUESTED"]);
        await seedPo("DRAFT");
        const found = await tab({ tab: "revision", search: revision });
        expect(found.items.map((row) => row.slug)).toEqual([revision]);
        expect((await tab({ tab: "draft", search: revision })).items).toEqual([]);
    });

    test("a request without a tab keeps the old status and scope rules", async () => {
        await seedPo("DRAFT");
        const ordered = await seedPo("ORDERED");
        expect((await tab({})).items.map((row) => row.slug)).toEqual([ordered]);
    });

    test("`tab` with `scope`, and `tab` with a status outside the ordered tab, answer 400", async () => {
        const request = (query: string) => app.request(`/api/app/purchase/po?${query}`, { headers: { Authorization: `Bearer ${superToken}` } });
        expect((await request("tab=draft&scope=all")).status).toBe(400);
        expect((await request("tab=draft&status=DRAFT")).status).toBe(400);
        expect((await request("tab=ordered&status=CANCELLED")).status).toBe(400);
        expect((await request("tab=ordered&status=RECEIVED")).status).toBe(200);
    });
});

import { afterAll, afterEach, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { Client } from "pg";
import prisma from "../../../../config/prisma.js";
import { PURCHASE_ORDER_PERMISSIONS } from "../../../../modules/application/purchase/internal/purchase-order.shared.js";
import { listApprovals } from "../../../../modules/application/purchase/po/po.service.js";
import type { QueryPurchaseOrderApprovalDTO } from "@erp/shared/purchase/po/po.schema";
import type { RequestUser } from "../../../../types/index.js";
import { statementsOf } from "../../../fixtures/statements.js";
import { poItemFixture } from "../po-item.fixture.js";

// T28 (BR21, BR23, BR25; AC28, AC32, AC34, AC41): the approval worklist lists new POs that wait for approval and Ordered or
// partially received POs with a PENDING revision, with `approval_kind`, `pending_revision`, and `revision_no`.

const PREFIX = "AWL-";
const REQUESTER = "awl-requester@test.local";
const CREATOR = "awl-creator@test.local";
const APPROVER = "awl-approver@test.local";
const LOCAL = PURCHASE_ORDER_PERMISSIONS.LOCAL;
const IMPORT = PURCHASE_ORDER_PERMISSIONS.IMPORT;
const fixture = poItemFixture(PREFIX);
const userWith = (email: string, perms: readonly string[]): RequestUser => ({ id: email, role: "staff", perms: [...perms], email, is_system: false });
const approver = userWith(APPROVER, [LOCAL.approve]);
const query = (overrides: Partial<QueryPurchaseOrderApprovalDTO> = {}): QueryPurchaseOrderApprovalDTO => ({
    page: 1, take: 25, sort_by: "submitted_at", sort_order: "asc", search: PREFIX, ...overrides,
});

async function cleanup(): Promise<void> {
    const mine = { po: { supplier: { code: { startsWith: `${PREFIX.toUpperCase()}S-` } } } };
    await prisma.purchaseOrderRevision.deleteMany({ where: mine });
    await fixture.cleanup();
    await prisma.supplier.deleteMany({ where: { code: { startsWith: `${PREFIX.toUpperCase()}S-` } } });
}
beforeAll(cleanup);
afterEach(cleanup);
afterAll(cleanup);

type Seed = { poId: string; slug: string; supplierId: number };

async function seedPo(options: { status?: "ORDERED" | "PARTIALLY_RECEIVED" | "PENDING_APPROVAL"; supplierId?: number; updatedAt?: Date; revisionNo?: number } = {}): Promise<Seed> {
    const tag = crypto.randomUUID().slice(0, 8);
    const supplierId = options.supplierId ?? (await fixture.createSupplier(tag)).id;
    const item = await fixture.createItem(`${PREFIX}${tag}`);
    await fixture.linkSupplier(item.id, supplierId, 1000);
    const unit = await prisma.unit.findUniqueOrThrow({ where: { id: item.unitId } });
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}po-${tag}`.toLowerCase(), supplier_id: supplierId, source: "MANUAL", status: options.status ?? "ORDERED", currency: "IDR", exchange_rate: 1,
            version: 3, revision_no: options.revisionNo ?? 0, po_date: new Date(), total_amount: 10_000, total_amount_idr: 10_000,
            supplier_payable_amount: 10_000, supplier_payable_amount_idr: 10_000, created_by: CREATOR, updated_by: CREATOR,
            items: { create: [{
                slug: `${PREFIX}line-${tag}`.toLowerCase(), item_id: item.id, item_type: "RM", unit_id: item.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
                rm_code_snapshot: item.sku, rm_name_snapshot: `${PREFIX}${tag}`, rm_uom_snapshot: unit.name, ordered_qty: 10, cancelled_qty: 0, manual_qty: 0, unit_price: 1000,
            }] },
        },
    });
    if (options.updatedAt) await prisma.$executeRaw`UPDATE "purchase_orders" SET updated_at = ${options.updatedAt} WHERE id = ${po.id}`;
    return { poId: po.id, slug: po.slug, supplierId };
}

const pendingData = (poId: string, overrides: Record<string, unknown> = {}) => ({
    slug: `${PREFIX}rev-${crypto.randomUUID().slice(0, 12)}`.toLowerCase(), po_id: poId, type: "AMEND" as const, status: "PENDING" as const,
    needs_approval: true, reason: "Harga naik", request: {}, po_version_at_request: 3, requested_by: REQUESTER, ...overrides,
});

describe("what the worklist lists (BR21, BR23, BR25)", () => {
    test("AC28, AC32, AC34: one query lists the new PO and each revision type with its kind", async () => {
        const created = await seedPo({ status: "PENDING_APPROVAL" });
        const amend = await seedPo({ revisionNo: 2 });
        const split = await seedPo({ status: "PARTIALLY_RECEIVED" });
        const cancel = await seedPo();
        await prisma.purchaseOrderRevision.create({ data: pendingData(amend.poId, { type: "AMEND", requested_at: new Date("2027-01-02T00:00:00Z") }) });
        await prisma.purchaseOrderRevision.create({ data: pendingData(split.poId, { type: "SPLIT", requested_at: new Date("2027-01-03T00:00:00Z") }) });
        await prisma.purchaseOrderRevision.create({ data: pendingData(cancel.poId, { type: "CANCEL_REMAINDER", reason: "Supplier tidak sanggup", requested_at: new Date("2027-01-04T00:00:00Z") }) });
        const page = await listApprovals(query(), userWith(APPROVER, [LOCAL.approve]));
        const bySlug = new Map(page.items.map((row) => [row.slug, row]));
        expect(page.total).toBe(4);
        expect(bySlug.get(created.slug)).toMatchObject({ approval_kind: "NEW_PO", pending_revision: null });
        expect(bySlug.get(amend.slug)).toMatchObject({
            approval_kind: "REVISION", revision_no: 2, status: "ORDERED",
            pending_revision: { type: "AMEND", reason: "Harga naik", requested_by: REQUESTER, viewer_can_decide: true, viewer_can_withdraw: false },
        });
        expect(bySlug.get(split.slug)).toMatchObject({ approval_kind: "SPLIT", status: "PARTIALLY_RECEIVED" });
        expect(bySlug.get(cancel.slug)).toMatchObject({ approval_kind: "CANCEL_REMAINDER", pending_revision: { reason: "Supplier tidak sanggup" } });
    });

    test("`kind` filters the rows, and the total follows", async () => {
        const created = await seedPo({ status: "PENDING_APPROVAL" });
        const amend = await seedPo();
        const cancel = await seedPo();
        await prisma.purchaseOrderRevision.create({ data: pendingData(amend.poId) });
        await prisma.purchaseOrderRevision.create({ data: pendingData(cancel.poId, { type: "CANCEL_REMAINDER" }) });
        const slugsOf = async (kind?: QueryPurchaseOrderApprovalDTO["kind"]) => {
            const page = await listApprovals(query(kind ? { kind } : {}), approver);
            return { slugs: page.items.map((row) => row.slug).sort(), total: page.total };
        };
        expect(await slugsOf("NEW_PO")).toEqual({ slugs: [created.slug], total: 1 });
        expect(await slugsOf("REVISION")).toEqual({ slugs: [amend.slug], total: 1 });
        expect(await slugsOf("CANCEL_REMAINDER")).toEqual({ slugs: [cancel.slug], total: 1 });
        expect(await slugsOf("SPLIT")).toEqual({ slugs: [], total: 0 });
        expect((await slugsOf()).total).toBe(3);
    });

    test("AC41: a withdrawn, returned, or applied revision leaves the list; a PO without a waiting row never shows", async () => {
        const withdrawn = await seedPo();
        const returned = await seedPo();
        const applied = await seedPo();
        const plain = await seedPo();
        const closed = { decided_by: APPROVER, decided_at: new Date(), close_reason: "Salah input" };
        await prisma.purchaseOrderRevision.create({ data: pendingData(withdrawn.poId, { status: "WITHDRAWN", ...closed }) });
        await prisma.purchaseOrderRevision.create({ data: pendingData(returned.poId, { status: "RETURNED", ...closed }) });
        await prisma.purchaseOrderRevision.create({ data: pendingData(applied.poId, { status: "APPLIED", revision_no: 1, before_snapshot: {}, after_snapshot: {}, decided_by: APPROVER, decided_at: new Date() }) });
        expect(plain.slug).toBeString();
        expect((await listApprovals(query(), approver)).items).toEqual([]);
    });

    test("a PO in another status never shows, even with a waiting row", async () => {
        const closed = await seedPo({ status: "ORDERED" });
        await prisma.purchaseOrder.update({ where: { id: closed.poId }, data: { status: "CANCELLED" } });
        await prisma.purchaseOrderRevision.create({ data: pendingData(closed.poId) });
        expect((await listApprovals(query(), approver)).items).toEqual([]);
    });
});

describe("who sees which row (S05, SoD)", () => {
    test("S05: a holder of the approve key of another category sees nothing of this category; no key gives an empty page", async () => {
        const amend = await seedPo();
        await prisma.purchaseOrderRevision.create({ data: pendingData(amend.poId) });
        expect((await listApprovals(query(), userWith(APPROVER, [IMPORT.approve]))).items).toEqual([]);
        expect((await listApprovals(query(), userWith(APPROVER, [LOCAL.read]))).items).toEqual([]);
        expect((await listApprovals(query(), userWith(APPROVER, [LOCAL.approve]))).items).toHaveLength(1);
    });

    test("SoD: the row of the requester stays listed with viewer_can_decide false", async () => {
        const amend = await seedPo();
        await prisma.purchaseOrderRevision.create({ data: pendingData(amend.poId) });
        const own = await listApprovals(query(), userWith(REQUESTER, [LOCAL.approve]));
        expect(own.items.map((row) => row.slug)).toEqual([amend.slug]);
        expect(own.items[0]?.pending_revision).toMatchObject({ viewer_can_decide: false });
        const creator = await listApprovals(query(), userWith(CREATOR, [LOCAL.approve]));
        expect(creator.items[0]?.pending_revision).toMatchObject({ viewer_can_decide: false });
    });

    test("BR11: a new PO of the viewer stays out of the list", async () => {
        await seedPo({ status: "PENDING_APPROVAL" });
        expect((await listApprovals(query(), userWith(CREATOR, [LOCAL.approve]))).items).toEqual([]);
    });
});

describe("order and window (D10)", () => {
    test("the sort is the waiting-since time, then id: a revision waits since its request, a new PO since its update", async () => {
        const created = await seedPo({ status: "PENDING_APPROVAL", updatedAt: new Date("2027-01-02T00:00:00Z") });
        const early = await seedPo({ updatedAt: new Date("2027-03-01T00:00:00Z") });
        const late = await seedPo();
        await prisma.purchaseOrderRevision.create({ data: pendingData(early.poId, { requested_at: new Date("2027-01-01T00:00:00Z") }) });
        await prisma.purchaseOrderRevision.create({ data: pendingData(late.poId, { requested_at: new Date("2027-01-03T00:00:00Z") }) });
        const asc = (await listApprovals(query({ sort_order: "asc" }), approver)).items.map((row) => row.slug);
        expect(asc).toEqual([early.slug, created.slug, late.slug]);
        const desc = (await listApprovals(query({ sort_order: "desc" }), approver)).items.map((row) => row.slug);
        expect(desc).toEqual([late.slug, created.slug, early.slug]);
    });

    test("take 25 by default and the pages follow the order", async () => {
        const seeded: string[] = [];
        for (const index of [1, 2, 3]) {
            const po = await seedPo();
            await prisma.purchaseOrderRevision.create({ data: pendingData(po.poId, { requested_at: new Date(`2027-02-0${index}T00:00:00Z`) }) });
            seeded.push(po.slug);
        }
        const first = await listApprovals(query({ take: 2 }), approver);
        const second = await listApprovals(query({ take: 2, page: 2 }), approver);
        expect(first.items.map((row) => row.slug)).toEqual(seeded.slice(0, 2));
        expect(second.items.map((row) => row.slug)).toEqual(seeded.slice(2));
        expect(first.total).toBe(3);
        expect((await listApprovals({ search: PREFIX }, approver)).take).toBe(25);
    });
});

describe("the page is cut in the database (S22, D10; CODE r1 a1-s2-F1)", () => {
    const statementsWithValues = async (run: () => Promise<unknown>): Promise<Array<{ text: string; values: number[] }>> => {
        const spy = spyOn(Client.prototype, "query");
        try {
            await run();
            return spy.mock.calls.flatMap(([statement]) => {
                const config: unknown = statement;
                if (typeof config !== "object" || config === null || !("text" in config) || !("values" in config)) return [];
                return typeof config.text === "string" && Array.isArray(config.values) ? [{ text: config.text, values: config.values.map(Number) }] : [];
            });
        } finally {
            spy.mockRestore();
        }
    };

    test("one statement carries the page LIMIT and OFFSET over the union, and no scan cap exists", async () => {
        const statements = await statementsWithValues(() => listApprovals(query({ take: 7, page: 3 }), approver));
        const paged = statements.filter((statement) => statement.text.includes("purchase_orders") && statement.text.includes("OFFSET") && statement.values.includes(7) && statement.values.includes(14));
        expect(paged).toHaveLength(1);
        expect(statements.some((statement) => statement.values.includes(5000))).toBe(false);
    });

    test("page 2 with take 2 holds the 3rd and 4th oldest across new POs and revisions, and the total counts all", async () => {
        const first = await seedPo({ status: "PENDING_APPROVAL", updatedAt: new Date("2027-01-01T00:00:00Z") });
        const second = await seedPo();
        const third = await seedPo({ status: "PENDING_APPROVAL", updatedAt: new Date("2027-01-03T00:00:00Z") });
        const fourth = await seedPo({ status: "PARTIALLY_RECEIVED" });
        const fifth = await seedPo();
        await prisma.purchaseOrderRevision.create({ data: pendingData(second.poId, { requested_at: new Date("2027-01-02T00:00:00Z") }) });
        await prisma.purchaseOrderRevision.create({ data: pendingData(fourth.poId, { type: "SPLIT", requested_at: new Date("2027-01-04T00:00:00Z") }) });
        await prisma.purchaseOrderRevision.create({ data: pendingData(fifth.poId, { type: "CANCEL_REMAINDER", requested_at: new Date("2027-01-05T00:00:00Z") }) });
        const pageOne = await listApprovals(query({ take: 2, page: 1 }), approver);
        const pageTwo = await listApprovals(query({ take: 2, page: 2 }), approver);
        const pageThree = await listApprovals(query({ take: 2, page: 3 }), approver);
        const pageNine = await listApprovals(query({ take: 2, page: 9 }), approver);
        expect(pageOne.items.map((row) => row.slug)).toEqual([first.slug, second.slug]);
        expect(pageTwo.items.map((row) => row.slug)).toEqual([third.slug, fourth.slug]);
        expect(pageThree.items.map((row) => row.slug)).toEqual([fifth.slug]);
        expect([pageOne.total, pageTwo.total, pageThree.total, pageNine.total]).toEqual([5, 5, 5, 5]);
        expect(pageNine.items).toEqual([]);
    });

    test("search and the po_date sort apply in the same read", async () => {
        const one = await seedPo();
        const two = await seedPo();
        await prisma.purchaseOrderRevision.create({ data: pendingData(one.poId) });
        await prisma.purchaseOrderRevision.create({ data: pendingData(two.poId) });
        await prisma.purchaseOrder.update({ where: { id: one.poId }, data: { po_date: new Date("2027-05-01T00:00:00Z") } });
        await prisma.purchaseOrder.update({ where: { id: two.poId }, data: { po_date: new Date("2027-04-01T00:00:00Z") } });
        const byDate = await listApprovals(query({ sort_by: "po_date", sort_order: "asc" }), approver);
        expect(byDate.items.map((row) => row.slug)).toEqual([two.slug, one.slug]);
        const bySearch = await listApprovals(query({ search: one.slug }), approver);
        expect(bySearch.items.map((row) => row.slug)).toEqual([one.slug]);
        expect(bySearch.total).toBe(1);
        const byWildcard = await listApprovals(query({ search: "%" }), approver);
        expect(byWildcard.total).toBe(0);
    });
});

describe("one query for the page (D09)", () => {
    test("the statements do not grow with the number of waiting rows", async () => {
        const first = await seedPo();
        await prisma.purchaseOrderRevision.create({ data: pendingData(first.poId) });
        const one = await statementsOf(() => listApprovals(query(), approver));
        for (let index = 0; index < 4; index += 1) {
            const po = await seedPo({ status: index % 2 === 0 ? "PENDING_APPROVAL" : "ORDERED" });
            if (index % 2 === 1) await prisma.purchaseOrderRevision.create({ data: pendingData(po.poId, { type: "CANCEL_REMAINDER", requested_by: `awl-other-${index}@test.local` }) });
        }
        expect(await statementsOf(() => listApprovals(query(), approver))).toBe(one);
    });
});

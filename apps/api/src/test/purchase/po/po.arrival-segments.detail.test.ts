import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ResponsePurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { detail, list, resolveDetail } from "../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../types/index.js";
import { statementsOf } from "../../fixtures/statements.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { poItemFixture, type PoItemRef } from "./po-item.fixture.js";

// po-eta-lead-time T8 (N3): the segments of the PO detail read on the test database. Rows are written directly, so each
// case controls the creation day, the history, and the shipments.
const RUN = Date.now().toString(36).slice(-6);
const PREFIX = `ELT${RUN}-`;
const ACTOR = "elt@test.local";
const system: RequestUser = { id: "system", role: "superadmin", perms: [], email: ACTOR, is_system: true };
const fixture = poItemFixture(PREFIX);
const day = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
const plusDays = (value: string, days: number): Date => new Date(day(value).getTime() + days * 86_400_000);

let supplierId = 0;
let otherSupplierId = 0;
let items: PoItemRef[] = [];
let sequence = 0;

async function cleanup(): Promise<void> {
    const pos = await prisma.purchaseOrder.findMany({ where: { supplier: { code: { startsWith: `${PREFIX.toUpperCase()}S-` } } }, select: { id: true } });
    const where = { po_id: { in: pos.map((po) => po.id) } };
    await prisma.purchaseTrackingShipmentItem.deleteMany({ where });
    await prisma.purchaseTrackingShipment.deleteMany({ where });
    await fixture.cleanup();
}

beforeEach(async () => {
    await cleanup();
    sequence = 0;
    supplierId = (await fixture.createSupplier("A")).id;
    otherSupplierId = (await fixture.createSupplier("B")).id;
    items = [];
    for (const index of [0, 1, 2, 3, 4]) {
        const item = await fixture.createItem(`${PREFIX}${index}`);
        items.push(item);
        await fixture.linkSupplier(item.id, supplierId, 1000);
        await prisma.itemSupplier.updateMany({ where: { item_id: item.id, supplier_id: supplierId }, data: { lead_time: 45 } });
    }
});
afterAll(cleanup);

type PoOptions = { supplier?: number; status?: "DRAFT" | "ORDERED" | "RECEIVED"; ordered_at?: Date; lines?: PoItemRef[] };

/** One PO dated and created on 2027-01-05 (10:00 WIB) with one line per item. */
async function seedPo(options: PoOptions = {}) {
    sequence += 1;
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}po-${sequence}`.toLowerCase(), supplier_id: options.supplier ?? supplierId, source: "MANUAL", status: options.status ?? "DRAFT",
            currency: "IDR", exchange_rate: 1, po_date: day("2027-01-05"), created_at: new Date("2027-01-05T10:00:00+07:00"),
            ordered_at: options.ordered_at ?? null, total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0,
            supplier_payable_amount_idr: 0, created_by: ACTOR, updated_by: ACTOR,
        },
    });
    const lines = [];
    for (const [index, item] of (options.lines ?? [items[0]!]).entries()) {
        lines.push(await prisma.purchaseOrderItem.create({
            data: {
                slug: `${po.slug}-line-${index}`, po_id: po.id, item_id: item.id, item_type: "RM", unit_id: item.unitId,
                item_unit_ratio_n: 1, item_unit_ratio_d: 1, rm_code_snapshot: item.sku, rm_name_snapshot: item.sku,
                ordered_qty: 10, manual_qty: 10, unit_price: 1000,
            },
        }));
    }
    return { po, lines };
}

type Seeded = Awaited<ReturnType<typeof seedPo>>;

const addProduction = (seeded: Seeded, line: number, fields: { actual_start_date?: Date; actual_finish_date?: Date }) =>
    prisma.purchaseTrackingProduction.create({
        data: { po_id: seeded.po.id, po_item_id: seeded.lines[line]!.id, stage: "IN_PRODUCTION", created_by: ACTOR, updated_by: ACTOR, ...fields },
    });

const addShipment = (seeded: Seeded, lineIndexes: number[], dates: { shipped_on?: Date; transit_days?: number; arrived_on?: Date }) =>
    prisma.purchaseTrackingShipment.create({
        data: {
            slug: `${PREFIX}ship-${randomUUID()}`, po_id: seeded.po.id, transport_method: "SEA", created_by: ACTOR, updated_by: ACTOR,
            shipped_on: dates.shipped_on ?? null, transit_days: dates.transit_days ?? null, arrived_on: dates.arrived_on ?? null,
            eta_date: dates.shipped_on === undefined || dates.transit_days === undefined ? null : new Date(dates.shipped_on.getTime() + dates.transit_days * 86_400_000),
            items: { create: lineIndexes.map((index) => ({ po_item_id: seeded.lines[index]!.id, quantity: 1 })) },
        },
    });

/** A finished production of `days` days for an item of a supplier (the BR5 history). */
const productionHistory = async (item: PoItemRef, days: number, supplier = supplierId) =>
    addProduction(await seedPo({ supplier, status: "RECEIVED", lines: [item] }), 0, {
        actual_start_date: day("2026-01-01"), actual_finish_date: plusDays("2026-01-01", days),
    });

/** An arrived shipment of `days` days for a supplier (the BR6 history). */
const shippingHistory = async (days: number, supplier = supplierId) =>
    addShipment(await seedPo({ supplier, status: "RECEIVED", lines: [items[4]!] }), [0], {
        shipped_on: day("2026-01-01"), arrived_on: plusDays("2026-01-01", days),
    });

const lineOf = async (slug: string, index = 0) => {
    const response = ResponsePurchaseOrderSchema.parse(await detail(slug, system));
    return response.items!.find((item) => item.slug === `${slug}-line-${index}`)!;
};

describe("PO detail lead time segments (BR1–BR8)", () => {
    test("AC1: the line keeps the master lead time 45 days and the global estimate 19 Feb", async () => {
        const { po } = await seedPo();

        const line = await lineOf(po.slug);

        expect(line.lead_time_days).toBe(45);
        expect(line.estimated_arrival_date).toEqual(day("2027-02-19"));
    });

    test("a PO supplier without a lead time gives null lead_time_days", async () => {
        const { po } = await seedPo();
        await prisma.itemSupplier.updateMany({ where: { item_id: items[0]!.id, supplier_id: supplierId }, data: { lead_time: null } });

        const line = await lineOf(po.slug);

        expect(line.lead_time_days).toBeNull();
        expect(line.estimated_arrival_date).toBeNull();
        expect(line.arrival_segments).not.toBeNull();
    });

    test("AC8: production history 20 and 25 days gives 23 days HISTORY", async () => {
        await productionHistory(items[0]!, 20);
        await productionHistory(items[0]!, 25);
        const { po } = await seedPo();

        const line = await lineOf(po.slug);

        expect(line.arrival_segments!.production).toEqual({ days: 23, source: "HISTORY" });
    });

    test("AC9: an item without production history has empty production, total, and date", async () => {
        await productionHistory(items[1]!, 20);
        await shippingHistory(16);
        const { po } = await seedPo();

        const line = await lineOf(po.slug);

        expect(line.arrival_segments!.production).toEqual({ days: null, source: null });
        expect(line.arrival_segments!.total_days).toBeNull();
        expect(line.arrival_segments!.estimated_arrival_date).toBeNull();
    });

    test("AC12: shipping history 14 and 17 days gives 16 days HISTORY and skips a span above 365 days", async () => {
        await productionHistory(items[0]!, 23);
        await shippingHistory(14);
        await shippingHistory(17);
        await shippingHistory(400);
        const { po } = await seedPo();

        const line = await lineOf(po.slug);

        expect(line.arrival_segments!.shipping).toEqual({ days: 16, source: "HISTORY" });
    });

    test("AC15: the first term by sort_order, both histories, and a Draft PO give 49 days and 23 Feb", async () => {
        await productionHistory(items[0]!, 23);
        await shippingHistory(16);
        const { po } = await seedPo();
        const term = (sort_order: number, due: string) => prisma.purchaseOrderPaymentTerm.create({
            data: {
                slug: `${po.slug}-term-${sort_order}`, po_id: po.id, percent_of_total: 50, due_date: day(due), sort_order,
                amount: 0, amount_idr: 0,
            },
        });
        // The later sort_order has the earlier due date: only sort_order 0 counts (BR4).
        await term(1, "2027-01-13");
        await term(0, "2027-01-15");

        const line = await lineOf(po.slug);

        expect(line.arrival_segments).toEqual({
            approval: { days: 7, source: "ORDER_DEADLINE" },
            payment_wait: { days: 3, source: "TERM_DUE" },
            production: { days: 23, source: "HISTORY" },
            shipping: { days: 16, source: "HISTORY" },
            total_days: 49,
            estimated_arrival_date: day("2027-02-23"),
        });
    });

    test("AC16: without shipping history shipping is empty and the global estimate stays", async () => {
        await productionHistory(items[0]!, 23);
        const { po } = await seedPo();

        const line = await lineOf(po.slug);

        expect(line.arrival_segments!.shipping).toEqual({ days: null, source: null });
        expect(line.arrival_segments!.estimated_arrival_date).toBeNull();
        expect(line.estimated_arrival_date).toEqual(day("2027-02-19"));
    });

    test("the production row and the shipments of each line feed only that line", async () => {
        const seeded = await seedPo({ status: "ORDERED", ordered_at: new Date("2027-01-08T14:00:00+07:00"), lines: [items[0]!, items[1]!] });
        await addProduction(seeded, 0, { actual_start_date: day("2027-01-12"), actual_finish_date: day("2027-02-05") });
        await addShipment(seeded, [0], { shipped_on: day("2027-02-06"), transit_days: 21 });

        const first = await lineOf(seeded.po.slug, 0);
        const second = await lineOf(seeded.po.slug, 1);

        expect(first.arrival_segments).toEqual({
            approval: { days: 3, source: "ACTUAL" },
            payment_wait: { days: 4, source: "ACTUAL" },
            production: { days: 24, source: "ACTUAL" },
            shipping: { days: 22, source: "PURCHASE_INPUT" },
            total_days: 53,
            estimated_arrival_date: day("2027-02-27"),
        });
        expect(second.arrival_segments!.payment_wait).toEqual({ days: 0, source: "NO_TERM" });
        expect(second.arrival_segments!.production).toEqual({ days: null, source: null });
        expect(second.arrival_segments!.estimated_arrival_date).toBeNull();
    });

    test("AB2: the history of another supplier is not read", async () => {
        await productionHistory(items[0]!, 100, otherSupplierId);
        await shippingHistory(100, otherSupplierId);
        const { po } = await seedPo();

        const empty = await lineOf(po.slug);

        expect(empty.arrival_segments!.production).toEqual({ days: null, source: null });

        await productionHistory(items[0]!, 23);
        const own = await lineOf(po.slug);

        expect(own.arrival_segments!.production).toEqual({ days: 23, source: "HISTORY" });
        expect(own.arrival_segments!.shipping).toEqual({ days: null, source: null });
    });

    test("AB3: a PO with 5 items sends the same number of statements as a PO with 1 item", async () => {
        const seedFull = async (lines: PoItemRef[]) => {
            const seeded = await seedPo({ status: "ORDERED", ordered_at: new Date("2027-01-08T14:00:00+07:00"), lines });
            for (const [index] of lines.entries()) await addProduction(seeded, index, { actual_start_date: day("2027-01-12") });
            await addShipment(seeded, [...lines.keys()], { shipped_on: day("2027-02-06"), transit_days: 21 });
            return seeded.po.slug;
        };
        const one = await seedFull([items[0]!]);
        const five = await seedFull(items);
        await detail(one, system);

        const oneCount = await statementsOf(() => detail(one, system));
        const fiveCount = await statementsOf(() => detail(five, system));

        expect(fiveCount).toBe(oneCount);
    });

    test("a list row and an action response have no segment fields (api.md)", async () => {
        const { po } = await seedPo();

        const rows = await list({ supplier_slug: `${PREFIX}supplier-a`.toLowerCase(), scope: "all" } as never, system);
        const action = await resolveDetail(po.slug, system, false);

        const row = rows.items.find((item) => item.slug === po.slug)!;
        for (const line of [...(row.items ?? []), ...action.items!]) {
            expect(line).not.toHaveProperty("arrival_segments");
            expect(line).not.toHaveProperty("lead_time_days");
        }
        expect(action.items).toHaveLength(1);
    });
});

describe("GET /api/app/purchase/po/:slug", () => {
    const envelope = z.object({ status: z.literal("success"), data: ResponsePurchaseOrderSchema });
    const get = async (slug: string, perms: string[]) =>
        app.request(`/api/app/purchase/po/${slug}`, {
            headers: { Authorization: `Bearer ${await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: ACTOR })}` },
        });

    test("answers the segment fields to a reader of the category, and 401/403 without it (AB1)", async () => {
        const { po } = await seedPo();

        const ok = await get(po.slug, ["purchase:po:local:read"]);
        const forbidden = await get(po.slug, ["purchase:po:import:read"]);

        expect((await app.request(`/api/app/purchase/po/${po.slug}`)).status).toBe(401);
        expect(forbidden.status).toBe(403);
        expect(await forbidden.text()).not.toContain("arrival_segments");
        expect(ok.status).toBe(200);
        const body = envelope.parse(await ok.json()).data;
        expect(body.items![0]!.lead_time_days).toBe(45);
        expect(body.items![0]!.arrival_segments!.approval).toEqual({ days: 7, source: "ORDER_DEADLINE" });
    });
});

import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import {
    ResponsePurchaseTrackingEtaHistoryListSchema,
    ResponsePurchaseTrackingListSchema,
} from "../../../modules/application/purchase/tracking/tracking.schema.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import { pdfFile } from "../../qc/incoming/incoming.fixture.js";
import { TEST_STAFF_ID } from "../../setup.js";
import {
    cleanupTracking,
    day,
    seedItemTrackingPo,
    seedShipment,
    TRACKING_READER,
    type ItemTrackingPoFixture,
} from "./tracking.fixture.js";
import { cleanupShipping, createShipmentDoc, destinationFor, SHIPPER, updateShipmentDoc } from "./tracking.shipping.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.pu4-integration.test.ts
// PU4 T24: cross-track cases on the merged branch. Each case crosses two tracks (ETA write, monitor read, shipment save, detail):
//   AC11 → AC12 (PUT ETA, then list and cards)        AC27 (can_revise of the detail equals the PUT outcome)
//   AC24 → AC12 (shipment ETA revision, history, latest ETA)        AC18 (legacy SJ-only shipment, then a save with a Packing List)
const BASE = "/api/app/purchase/tracking";
const P = PERMISSIONS.purchase;
const CATEGORY_READ = [P.importRead, P.localRead, P.fragranceRead];
const tokens = { writer: "", shipper: "" };
const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });

beforeAll(async () => {
    tokens.writer = await token([P.trackingRead, P.trackingWrite, ...CATEGORY_READ]);
    tokens.shipper = await token(SHIPPER.perms);
});
beforeEach(cleanupTracking);
afterEach(cleanupTracking);
afterEach(cleanupShipping);

const key = (): string => crypto.randomUUID();
const text = (value: Date | null | undefined) => value?.toISOString().slice(0, 10) ?? null;
/** The list and the detail read "today" from this clock: 20 January 2027, 12:00 in Asia/Jakarta (AC12). */
const JAN_20 = new Date("2027-01-20T05:00:00.000Z");

const putEta = (poSlug: string, payload: Record<string, unknown>) =>
    app.request(`${BASE}/${poSlug}/eta`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${tokens.writer}`, "content-type": "application/json" },
        body: JSON.stringify(payload),
    });
// The seeded PO date is 2026-12-01: 45 days = 2027-01-15, 48 = 01-18, 52 = 01-22.
const etaBody = (over: Record<string, unknown> = {}) => ({ idempotency_key: key(), expected_version: 1, lead_time_days: 45, reason: "Kendala produksi", ...over });
const historyOf = async (poSlug: string) => {
    const response = await app.request(`${BASE}/${poSlug}/eta-history`, { headers: { Authorization: `Bearer ${tokens.writer}` } });
    return ResponsePurchaseTrackingEtaHistoryListSchema.parse((await response.json() as { data: unknown }).data).items;
};

type ListQuery = Parameters<typeof trackingService.list>[0];
/** The list of the PO tab with the search of one PO number: it isolates the PO and its cards from the other rows of the database. */
const listOf = async (po: ItemTrackingPoFixture, overrides: Partial<ListQuery> = {}, now = JAN_20) =>
    ResponsePurchaseTrackingListSchema.parse(await trackingService.list({ tab: "active", page: 1, take: 50, search: po.po_number, ...overrides }, TRACKING_READER, now));
const rowOf = async (po: ItemTrackingPoFixture, now = JAN_20) => (await listOf(po, {}, now)).items.find((item) => item.slug === po.po_slug);
const detailOf = (po: ItemTrackingPoFixture, now = JAN_20, actor = SHIPPER) => trackingService.detail(po.po_slug, actor, now);

/** An ordered PO whose first ETA is 2027-01-10 (the row and the PO ETA), as right after approval. */
const seedWithEta = async (input: Parameters<typeof seedItemTrackingPo>[0] = { quantities: [10000] }): Promise<ItemTrackingPoFixture> => {
    const po = await seedItemTrackingPo({ po_date: day("2026-12-01"), ...input });
    await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { expected_delivery_date: day("2027-01-10") } });
    await prisma.purchaseTrackingPoEta.create({ data: { po_id: po.po_id, initial_eta_date: day("2027-01-10"), eta_date: day("2027-01-10"), version: 1, updated_by: "seed@test.local" } });
    return po;
};

describe("AC11 → AC12: a PO ETA revision reaches the list, the cards, and the detail", () => {
    test("two revisions (01-15, 01-18) put the PO in Overdue 2 days on 01-20; shipments of 9,000 and 1,000 then move the latest ETA", async () => {
        const po = await seedWithEta();

        const first = await putEta(po.po_slug, etaBody({ expected_version: 1, lead_time_days: 45, reason: "Kendala produksi" }));
        const second = await putEta(po.po_slug, etaBody({ expected_version: 2, lead_time_days: 48, reason: "Keterlambatan pengiriman" }));

        expect([first.status, second.status]).toEqual([200, 200]);
        const history = await historyOf(po.po_slug);
        expect(history.map((entry) => [entry.kind, entry.revision_no, text(entry.eta_date), entry.reason])).toEqual([
            ["INITIAL", null, "2027-01-10", null],
            ["PO_REVISION", 1, "2027-01-15", "Kendala produksi"],
            ["PO_REVISION", 2, "2027-01-18", "Keterlambatan pengiriman"],
        ]);
        expect(history[2]!.actor_email).toBe("staff@test.local");
        // The list opens on 01-20: Overdue 2 days against the latest ETA 01-18, in the row, the card, and the Terlambat filter.
        const found = await rowOf(po);
        expect(found).toMatchObject({ overdue_days: 2, latest_eta_date: day("2027-01-18") });
        expect(found?.indicators).toContain("OVERDUE");
        const overdueOnly = await listOf(po, { indicator: "OVERDUE" });
        expect(overdueOnly.items.map((item) => item.slug)).toEqual([po.po_slug]);
        expect(overdueOnly.summary?.cards).toMatchObject({ open: 1, overdue: 1 });
        const detail = await detailOf(po);
        expect(detail.eta).toMatchObject({ initial_eta_date: day("2027-01-10"), po_eta_date: day("2027-01-18"), latest_eta_date: day("2027-01-18"), initial_delay_days: 8, version: 3 });

        // S1 of 9,000 with ETA 01-25: "Belum dikirim" 1,000, the latest ETA stays 01-18, Overdue stays.
        await seedShipment(po, { shipped_on: day("2027-01-12"), eta_date: day("2027-01-25"), items: [{ index: 0, qty: 9000 }] });
        expect(await rowOf(po)).toMatchObject({ overdue_days: 2, latest_eta_date: day("2027-01-18") });

        // S2 of 1,000 with ETA 01-27: "Belum dikirim" 0, the latest ETA is 01-25, Overdue is gone, Upcoming ETA shows.
        await seedShipment(po, { shipped_on: day("2027-01-13"), eta_date: day("2027-01-27"), items: [{ index: 0, qty: 1000 }] });
        const after = await rowOf(po);
        expect(after?.latest_eta_date).toEqual(day("2027-01-25"));
        expect(after?.indicators).not.toContain("OVERDUE");
        expect(after?.indicators).toContain("UPCOMING_ETA");
        expect((await listOf(po)).summary?.cards).toMatchObject({ overdue: 0, upcoming_eta: 1 });
        expect((await detailOf(po)).eta).toMatchObject({ latest_eta_date: day("2027-01-25"), po_eta_date: day("2027-01-18"), can_revise: false });
    });
});

describe("AC27: can_revise of the detail equals the answer of the PUT", () => {
    const states: Array<{ name: string; revisable: boolean; seed: () => Promise<ItemTrackingPoFixture> }> = [
        { name: "ordered, nothing shipped", revisable: true, seed: () => seedWithEta({ quantities: [10000] }) },
        {
            name: "9,000 of 10,000 shipped", revisable: true,
            seed: async () => {
                const po = await seedWithEta({ quantities: [10000] });
                await seedShipment(po, { shipped_on: day("2027-01-05"), eta_date: day("2027-01-15"), items: [{ index: 0, qty: 9000 }] });
                return po;
            },
        },
        {
            name: "the full 10,000 shipped", revisable: false,
            seed: async () => {
                const po = await seedWithEta({ quantities: [10000] });
                await seedShipment(po, { shipped_on: day("2027-01-05"), eta_date: day("2027-01-15"), items: [{ index: 0, qty: 10000 }] });
                return po;
            },
        },
        { name: "cancelled", revisable: false, seed: () => seedWithEta({ quantities: [10000], status: "CANCELLED" }) },
        { name: "received", revisable: false, seed: () => seedWithEta({ quantities: [100], status: "RECEIVED" }) },
    ];

    for (const state of states) {
        test(`${state.name}: can_revise ${state.revisable} and the PUT answers ${state.revisable ? 200 : 409}`, async () => {
            const po = await state.seed();

            const canRevise = (await detailOf(po, JAN_20, SHIPPER)).eta?.can_revise;
            const response = await putEta(po.po_slug, etaBody({ lead_time_days: 52, reason: "Sisa menunggu produksi" }));

            expect(canRevise).toBe(state.revisable);
            expect(response.status === 200).toBe(canRevise as boolean);
            expect(response.status).toBe(state.revisable ? 200 : 409);
            const stored = await prisma.purchaseTrackingPoEta.findUniqueOrThrow({ where: { po_id: po.po_id } });
            expect(text(stored.eta_date)).toBe(state.revisable ? "2027-01-22" : "2027-01-10");
            if (state.revisable) {
                expect((await historyOf(po.po_slug)).map((entry) => entry.reason)).toContain("Sisa menunggu produksi");
            } else {
                expect(await prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id } })).toBe(0);
            }
        });
    }

    test("a reader without the write key: can_revise false, and the PUT is refused with 403", async () => {
        const po = await seedWithEta();
        const readerToken = await token([P.trackingRead, ...CATEGORY_READ]);

        const canRevise = (await detailOf(po, JAN_20, TRACKING_READER)).eta?.can_revise;
        const response = await app.request(`${BASE}/${po.po_slug}/eta`, {
            method: "PUT", headers: { Authorization: `Bearer ${readerToken}`, "content-type": "application/json" }, body: JSON.stringify(etaBody()),
        });

        expect([canRevise, response.status]).toEqual([false, 403]);
    });
});

describe("AC24 → AC12: a shipment save that changes the transit days", () => {
    test("the history shows the shipment revision, and the latest ETA of the PO moves with it", async () => {
        const NOW = new Date("2027-01-05T05:00:00.000Z"); // the server ship date of the save: 2027-01-05
        const po = await seedWithEta({ quantities: [100] });
        const created = await createShipmentDoc(po.po_slug, {
            idempotency_key: key(), transport_method: "SEA", transit_days: 10, items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 100 }],
        } as Parameters<typeof createShipmentDoc>[1], SHIPPER, NOW);
        expect(text(created.shipment.eta_date)).toBe("2027-01-15");
        expect((await detailOf(po, NOW)).eta).toMatchObject({ latest_eta_date: day("2027-01-15") });

        await updateShipmentDoc(po.po_slug, created.shipment.slug, {
            idempotency_key: key(), expected_revision: created.shipment.revision, transit_days: 14, note: "Kapal transit ulang",
        } as Parameters<typeof updateShipmentDoc>[2], SHIPPER, NOW);

        const history = await historyOf(po.po_slug);
        expect(history.map((entry) => [entry.kind, entry.revision_no, text(entry.eta_date), text(entry.previous_eta_date), entry.reason])).toEqual([
            ["INITIAL", null, "2027-01-10", null, null],
            ["SHIPMENT_SET", null, "2027-01-15", null, null],
            ["SHIPMENT_REVISION", 1, "2027-01-19", "2027-01-15", "Kapal transit ulang"],
        ]);
        expect(history[2]!.shipment).toMatchObject({ slug: created.shipment.slug });
        expect(history[2]!.actor_email).toBe(SHIPPER.email);
        const detail = await detailOf(po, NOW);
        expect(detail.eta).toMatchObject({ initial_eta_date: day("2027-01-10"), latest_eta_date: day("2027-01-19"), initial_delay_days: 9 });
        expect((await rowOf(po, NOW))?.latest_eta_date).toEqual(day("2027-01-19"));
    });
});

describe("AC18: a legacy shipment with an SJ file only", () => {
    /** A shipment saved before the release: one Surat Jalan file, no Packing List, no Terima Fisik. The row is set up with the trigger floor off. */
    const legacySjOnly = async (po: ItemTrackingPoFixture) => {
        const destination = await destinationFor("pu4-integration");
        const { shipment } = await createShipmentDoc(po.po_slug, {
            idempotency_key: key(), transport_method: "SEA", reference: "BL-2027-0001", transit_days: 10, items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 100 }],
            destination_warehouse_slug: destination,
        } as Parameters<typeof createShipmentDoc>[1], SHIPPER, undefined, { sj_files: [pdfFile("sj.pdf", "legacy")], packing_list_files: [pdfFile("pl.pdf", "legacy")] });
        await prisma.$transaction(async (tx) => {
            await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
            await tx.qCAttachment.deleteMany({ where: { incoming: { slug: shipment.qc_incoming!.slug }, document_type: "PACKING_LIST" } });
        });
        return shipment;
    };

    test("the list shows Missing PL; a reference change is refused at documents; a save with a Packing List clears it", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const legacy = await legacySjOnly(po);

        // The shipment ship date is the real day of the save, so the list reads the real clock: the PO is not overdue.
        const before = await rowOf(po, new Date());
        expect(before?.indicators).toContain("MISSING_PACKING_LIST");
        expect(before?.next_action).toBe("COMPLETE_PACKING_LIST");
        await expect(updateShipmentDoc(po.po_slug, legacy.slug, {
            idempotency_key: key(), expected_revision: legacy.revision, reference: "BL-2027-0009",
        } as Parameters<typeof updateShipmentDoc>[2], SHIPPER)).rejects.toMatchObject({ statusCode: 422, details: [{ path: ["documents"] }] });
        expect((await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { slug: legacy.slug } })).reference).toBe("BL-2027-0001");
        expect((await rowOf(po))?.indicators).toContain("MISSING_PACKING_LIST");

        const { shipment } = await updateShipmentDoc(po.po_slug, legacy.slug, {
            idempotency_key: key(), expected_revision: legacy.revision, reference: "BL-2027-0009",
        } as Parameters<typeof updateShipmentDoc>[2], SHIPPER, undefined, { sj_files: [], packing_list_files: [pdfFile("pl.pdf", "fix")] });

        expect(shipment).toMatchObject({ reference: "BL-2027-0009", missing_packing_list: false });
        expect((await rowOf(po))?.indicators).not.toContain("MISSING_PACKING_LIST");
        expect((await trackingService.getShipment(po.po_slug, legacy.slug, SHIPPER)).missing_packing_list).toBe(false);
    });
});

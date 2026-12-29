import { describe, test, expect, vi, beforeEach, type Mock } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));

import { ApiClientError, apiFetch } from "@/lib/api";
import * as trackingService from "@/features/purchase/tracking/tracking.service";
import { KEY, batch, change, deliveryList, detail, production, productionItemList, row, shipment } from "./fixtures";

const apiFetchMock = apiFetch as Mock<typeof apiFetch>;
const calls = () => apiFetchMock.mock.calls;

beforeEach(() => {
    apiFetchMock.mockReset();
});

describe("tracking.service reads", () => {
    test("list sends the canonical query to GET /purchase/tracking and parses rows", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [row()], total: 1, page: 2, take: 25, query: { tab: "history", page: 2, take: 25 } });
        const result = await trackingService.list({ tab: "history", category: "LOCAL", status: "RECEIVED", search: "PO-1", page: 2, take: 25 });
        expect(calls()).toEqual([
            ["/purchase/tracking", { searchParams: { tab: "history", category: "LOCAL", status: "RECEIVED", search: "PO-1", page: 2, take: 25 } }],
        ]);
        expect(result.items[0]?.po_number).toBe("PO-202611-0001");
        expect(result.items[0]?.po_date).toBeInstanceOf(Date);
    });

    test("list rejects an incompatible tab and status before the request", async () => {
        // PU4 BR1: tab `active` accepts RECEIVED, so the refused pair is a history status on the active tab.
        await expect(trackingService.list({ tab: "active", status: "CANCELLED", page: 1, take: 25 })).rejects.toThrow();
        expect(calls()).toEqual([]);
    });

    test("a response row without the server flags becomes a generic API error without Zod details", async () => {
        const { missing_eta: _omit, ...broken } = row();
        apiFetchMock.mockResolvedValueOnce({ items: [broken], total: 1, page: 1, take: 25, query: { tab: "active", page: 1, take: 25 } });
        const error = await trackingService.list({ tab: "active", page: 1, take: 25 }).catch((caught: unknown) => caught);
        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 500, message: "Respons server tidak dapat dibaca. Muat ulang halaman atau hubungi administrator." });
        expect(JSON.stringify(error)).not.toContain("missing_eta");
        expect((error as ApiClientError).body).toBeUndefined();
    });

    test("every read maps an invalid response to the same generic error", async () => {
        for (const read of [
            () => trackingService.detail("po-a"),
            () => trackingService.shipments("po-a", { page: 1, take: 10 }),
            () => trackingService.shipment("po-a", "ship-a"),
            () => trackingService.changes("po-a", { page: 1, take: 25 }),
            () => trackingService.destinationWarehouses(),
        ]) {
            apiFetchMock.mockResolvedValueOnce({ unexpected: true });
            await expect(read()).rejects.toMatchObject({ status: 500, message: expect.stringContaining("Respons server tidak dapat dibaca") });
        }
    });

    test("detail encodes the PO slug and keeps server quantities and capabilities", async () => {
        apiFetchMock.mockResolvedValueOnce(detail({ shipment_data_available: false, capabilities: { mode: "READ_ONLY", can_write: false } }));
        const result = await trackingService.detail("po/a b");
        expect(calls()).toEqual([["/purchase/tracking/po%2Fa%20b"]]);
        expect(result.shipment_data_available).toBe(false);
        expect(result.capabilities).toEqual({ mode: "READ_ONLY", can_write: false });
        expect(result.items[0]?.remaining_to_ship_qty).toBe(60);
    });

    test("shipments pages the shipment list and keeps overdue_days and missing_eta", async () => {
        apiFetchMock.mockResolvedValueOnce({
            items: [shipment({ overdue_days: 3, missing_eta: false }), shipment({ slug: "ship-b", eta_date: null, missing_eta: true })],
            total: 2, page: 1, take: 10,
        });
        const result = await trackingService.shipments("po-a", { page: 1, take: 10 });
        expect(calls()).toEqual([["/purchase/tracking/po-a/shipments", { searchParams: { page: 1, take: 10 } }]]);
        expect(result.items.map((item) => [item.overdue_days, item.missing_eta])).toEqual([[3, false], [null, true]]);
    });

    test("shipment reads one shipment with its revision", async () => {
        apiFetchMock.mockResolvedValueOnce(shipment({ revision: 4 }));
        const result = await trackingService.shipment("po-a", "ship-a");
        expect(calls()).toEqual([["/purchase/tracking/po-a/shipments/ship-a"]]);
        expect(result.revision).toBe(4);
    });

    test("changes pages the audit journal", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [change()], total: 1, page: 1, take: 25 });
        const result = await trackingService.changes("po-a", { page: 1, take: 25 });
        expect(calls()).toEqual([["/purchase/tracking/po-a/changes", { searchParams: { page: 1, take: 25 } }]]);
        expect(result.items[0]?.operation).toBe("SET");
    });

    test("AC29: destinationWarehouses calls GET /purchase/tracking/destination-warehouses and parses slug, name and kind", async () => {
        apiFetchMock.mockResolvedValueOnce([
            { slug: "rm-a", name: "Gudang RM A", kind: "RM" },
            { slug: "fg-a", name: "Gudang FG A", kind: "FG" },
        ]);
        const result = await trackingService.destinationWarehouses();
        expect(calls()).toEqual([["/purchase/tracking/destination-warehouses"]]);
        expect(result).toEqual([
            { slug: "rm-a", name: "Gudang RM A", kind: "RM" },
            { slug: "fg-a", name: "Gudang FG A", kind: "FG" },
        ]);
    });

    test("AC29: destinationWarehouses refuses a kind outside RM and FG as a generic API error", async () => {
        apiFetchMock.mockResolvedValueOnce([{ slug: "qc-pusat", name: "QC Incoming Pusat", kind: "QC" }]);
        await expect(trackingService.destinationWarehouses()).rejects.toMatchObject({ status: 500 });
    });
});

const etaBlock = (overrides: Record<string, unknown> = {}) => ({
    initial_eta_date: "2027-01-10T00:00:00.000Z",
    po_eta_date: "2027-01-18T00:00:00.000Z",
    latest_eta_date: "2027-01-18T00:00:00.000Z",
    initial_delay_days: 8,
    version: 2,
    can_revise: true,
    ...overrides,
});

const etaEntry = (overrides: Record<string, unknown> = {}) => ({
    kind: "PO_REVISION",
    revision_no: 1,
    eta_date: "2027-01-15T00:00:00.000Z",
    previous_eta_date: "2027-01-10T00:00:00.000Z",
    source: "TRACKING",
    shipment: null,
    reason: "Kendala produksi",
    actor_email: "rina@test.local",
    created_at: "2027-01-05T10:12:00.000Z",
    ...overrides,
});

describe("tracking.service PU4 (open tab, ETA)", () => {
    test("list sends tracking_status and indicator of the open tab to GET /purchase/tracking (BR4, AC8)", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [row()], total: 1, page: 1, take: 50, query: { tab: "active", page: 1, take: 50 } });
        await trackingService.list({ tab: "active", category: "IMPORT", tracking_status: "IN_TRANSIT", indicator: "OVERDUE", search: "BL-1", page: 1, take: 50 });
        expect(calls()).toEqual([
            ["/purchase/tracking", {
                searchParams: { tab: "active", category: "IMPORT", status: undefined, tracking_status: "IN_TRANSIT", indicator: "OVERDUE", search: "BL-1", page: 1, take: 50 },
            }],
        ]);
    });

    test("list refuses a tracking_status of the other tab and an indicator on the history tab before the request", async () => {
        await expect(trackingService.list({ tab: "active", tracking_status: "COMPLETED", page: 1, take: 50 })).rejects.toThrow();
        await expect(trackingService.list({ tab: "history", indicator: "OVERDUE", page: 1, take: 50 })).rejects.toThrow();
        expect(calls()).toEqual([]);
    });

    test("list keeps the cards of the summary", async () => {
        const cards = { open: 3, waiting_shipment: 0, in_transit: 1, upcoming_eta: 1, overdue: 1, partially_received: 1, completed: 1 };
        apiFetchMock.mockResolvedValueOnce({ items: [row()], total: 1, page: 1, take: 50, query: { tab: "active", page: 1, take: 50 }, summary: { cards } });
        const result = await trackingService.list({ tab: "active", page: 1, take: 50 });
        expect(result.summary?.cards).toEqual(cards);
    });

    test("etaHistory GETs the page of GET /purchase/tracking/:poSlug/eta-history and parses the entries", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [etaEntry()], total: 1, page: 1, take: 50 });
        const guard = () => true;
        const result = await trackingService.etaHistory("po/a b", { page: 1, take: 50 }, guard);
        expect(calls()).toEqual([["/purchase/tracking/po%2Fa%20b/eta-history", { searchParams: { page: 1, take: 50 }, isCurrent: guard }]]);
        expect(result.items[0]).toMatchObject({ kind: "PO_REVISION", revision_no: 1, source: "TRACKING", reason: "Kendala produksi" });
        expect(result.items[0]?.eta_date).toBeInstanceOf(Date);
    });

    test("etaHistory maps an invalid response to the generic API error", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [{ kind: "OTHER" }], total: 1, page: 1, take: 50 });
        await expect(trackingService.etaHistory("po-a", { page: 1, take: 50 })).rejects.toMatchObject({ status: 500, message: expect.stringContaining("Respons server tidak dapat dibaca") });
    });

    test("revisePoEta PUTs the body with idempotency_key and expected_version and keeps the outcome flag (AB2)", async () => {
        apiFetchMock.mockResolvedValueOnce({ eta: etaBlock({ version: 3 }) });
        const body = { idempotency_key: KEY, expected_version: 2, eta_date: "2027-01-18", reason: "Keterlambatan pengiriman" };
        const guard = () => true;
        const result = await trackingService.revisePoEta("po-a", body, guard);
        expect(calls()).toEqual([["/purchase/tracking/po-a/eta", { method: "PUT", json: body, throwOnUnknownOutcome: true, isCurrent: guard }]]);
        expect(result.eta.version).toBe(3);
        expect(result.eta.latest_eta_date).toBeInstanceOf(Date);
    });

    test("a replay of the same key sends the same body again and returns replayed", async () => {
        const body = { idempotency_key: KEY, expected_version: 0, eta_date: "2027-01-18" };
        apiFetchMock.mockResolvedValueOnce({ eta: etaBlock({ version: 1 }) });
        apiFetchMock.mockResolvedValueOnce({ eta: etaBlock({ version: 1 }), replayed: true });
        await trackingService.revisePoEta("po-a", body);
        const replay = await trackingService.revisePoEta("po-a", body);
        expect(calls()).toEqual([
            ["/purchase/tracking/po-a/eta", { method: "PUT", json: body, throwOnUnknownOutcome: true }],
            ["/purchase/tracking/po-a/eta", { method: "PUT", json: body, throwOnUnknownOutcome: true }],
        ]);
        expect(replay.replayed).toBe(true);
    });

    test("revisePoEta maps an invalid response to the generic API error", async () => {
        apiFetchMock.mockResolvedValueOnce({ eta: { version: -1 } });
        await expect(trackingService.revisePoEta("po-a", { idempotency_key: KEY, expected_version: 0, eta_date: "2027-01-18" })).rejects.toMatchObject({ status: 500 });
    });
});

describe("tracking.service S3 lists (BR23, BR25)", () => {
    test("productionItems sends the canonical query to GET /purchase/tracking/production-items and parses rows and totals", async () => {
        apiFetchMock.mockResolvedValueOnce(productionItemList());
        const result = await trackingService.productionItems({ category: "IMPORT", search: "RM-01", page: 2, take: 50 });
        expect(calls()).toEqual([["/purchase/tracking/production-items", { searchParams: { category: "IMPORT", search: "RM-01", page: 2, take: 50 } }]]);
        expect(result.items[0]).toMatchObject({ outstanding_qty: -300, timeline_status: "FOLLOW_UP", days_left: 15, can_edit_production: true });
        expect(result.items[0]?.po.po_date).toBeInstanceOf(Date);
        expect(result.summary).toEqual({ po_count: 2, item_count: 3, supplier_count: 2, outstanding_by_unit: [{ unit: "pcs", qty: "350" }, { unit: "L", qty: "2" }] });
    });

    test("productionItems keeps the item fields of an item row and searches by SKU (BR18, BR26, AC32)", async () => {
        const itemRow = {
            ...productionItemList().items[0]!,
            item: { id: "3f2b8a10-6c1d-4e55-9a7b-0d4c2e1f8a90", sku: "SKU-A", name: "Item A", type: "RM" },
            item_unit: { id: 4, name: "PCS" },
            item_unit_ratio: { n: "500", d: "1" },
            item_unit_qty: 450000,
            unit_id: 5,
            unit: "ROLL",
        };
        apiFetchMock.mockResolvedValueOnce({ ...productionItemList(), items: [itemRow] });
        const result = await trackingService.productionItems({ search: "SKU-A", page: 1, take: 50 });
        expect(calls()).toEqual([["/purchase/tracking/production-items", { searchParams: { search: "SKU-A", page: 1, take: 50 } }]]);
        expect(result.items[0]).toMatchObject({ item: { sku: "SKU-A" }, item_unit: { name: "PCS" }, item_unit_qty: 450000, unit_id: 5, unit: "ROLL" });
        expect(result.items[0]).not.toHaveProperty("rm");
    });

    test("deliveries sends the tab and the canonical query to GET /purchase/tracking/deliveries", async () => {
        apiFetchMock.mockResolvedValueOnce(deliveryList());
        const result = await trackingService.deliveries({ tab: "all", search: "BL-778", page: 1, take: 50 });
        expect(calls()).toEqual([["/purchase/tracking/deliveries", { searchParams: { tab: "all", search: "BL-778", page: 1, take: 50 } }]]);
        expect(result.items[0]).toMatchObject({ transit_days: 35, status: "IN_TRANSIT", late_days: 0 });
        expect(result.items[0]?.eta_date).toBeInstanceOf(Date);
    });

    test("both lists refuse an invalid query before the request", async () => {
        await expect(trackingService.productionItems({ search: "x".repeat(101), page: 1, take: 50 })).rejects.toThrow();
        await expect(trackingService.deliveries({ tab: "late" as never, page: 1, take: 50 })).rejects.toThrow();
        expect(calls()).toEqual([]);
    });

    test("both lists map an invalid response to the generic API error without Zod details", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [{ po_item_slug: "item-a" }], total: 1, page: 1, take: 50 });
        await expect(trackingService.productionItems({ page: 1, take: 50 })).rejects.toMatchObject({ status: 500, message: expect.stringContaining("Respons server tidak dapat dibaca") });
        apiFetchMock.mockResolvedValueOnce({ items: [{ slug: "ship-a" }], total: 1, page: 1, take: 50 });
        await expect(trackingService.deliveries({ tab: "in_transit", page: 1, take: 50 })).rejects.toMatchObject({ status: 500 });
    });

    test("a read of a list passes the identity guard to apiFetch", async () => {
        apiFetchMock.mockResolvedValueOnce(deliveryList());
        const guard = () => true;
        await trackingService.deliveries({ tab: "in_transit", page: 1, take: 50 }, guard);
        expect(calls()[0]?.[1]).toMatchObject({ isCurrent: guard });
    });
});

describe("tracking.service writes", () => {
    test("setProduction PUTs the production body and returns the saved resource", async () => {
        apiFetchMock.mockResolvedValueOnce(production({ revision: 3 }));
        const body = { idempotency_key: KEY, expected_revision: 2, stage: "READY_TO_SHIP" as const, reason: "Koreksi" };
        const result = await trackingService.setProduction("po-a", "item-a", body);
        expect(calls()).toEqual([["/purchase/tracking/po-a/items/item-a/production", { method: "PUT", json: body }]]);
        expect(result.revision).toBe(3);
    });

    test("createBatch POSTs the batch body and returns the batch (production batches)", async () => {
        apiFetchMock.mockResolvedValueOnce(batch({ revision: 1 }));
        const body = { idempotency_key: KEY, quantity: 600, production_days: 7 };
        const result = await trackingService.createBatch("po-a", "item-a", body);
        expect(calls()).toEqual([["/purchase/tracking/po-a/items/item-a/batches", { method: "POST", json: body }]]);
        expect(result).toMatchObject({ slug: "pbt-a", batch_no: 1, quantity: 600 });
    });

    test("setBatch PUTs to the batch path with the revision and the finished flag", async () => {
        apiFetchMock.mockResolvedValueOnce(batch({ revision: 3, stage: "READY_TO_SHIP", actual_finish_date: "2026-12-20T00:00:00.000Z" }));
        const body = { idempotency_key: KEY, expected_revision: 2, finished: true };
        const result = await trackingService.setBatch("po-a", "item-a", "pbt-a", body);
        expect(calls()).toEqual([["/purchase/tracking/po-a/items/item-a/batches/pbt-a", { method: "PUT", json: body }]]);
        expect(result).toMatchObject({ revision: 3, stage: "READY_TO_SHIP" });
        expect(result.actual_finish_date).toBeInstanceOf(Date);
    });

    test("deleteBatch sends DELETE with a JSON body and returns the removed batch", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "pbt-a", batch_no: 2 });
        const body = { idempotency_key: KEY, expected_revision: 2 };
        const result = await trackingService.deleteBatch("po-a", "item-a", "pbt-a", body);
        expect(calls()).toEqual([["/purchase/tracking/po-a/items/item-a/batches/pbt-a", { method: "DELETE", json: body }]]);
        expect(result).toEqual({ slug: "pbt-a", batch_no: 2 });
    });

    test("the batch writes encode the slugs and map an invalid response to the generic error", async () => {
        apiFetchMock.mockResolvedValueOnce({ unexpected: true });
        await expect(trackingService.createBatch("po/a", "item b", { idempotency_key: KEY, quantity: 1 })).rejects.toMatchObject({ status: 500 });
        expect(calls()[0]?.[0]).toBe("/purchase/tracking/po%2Fa/items/item%20b/batches");
    });

    const file = (name: string) => new File(["x"], name, { type: "application/pdf" });
    const selection = (id: string, name: string) => ({ id, file: file(name) });

    test("createShipment POSTs one multipart body: payload JSON text, then sj_files and packing_list_files", async () => {
        apiFetchMock.mockResolvedValueOnce(shipment());
        const payload = { idempotency_key: KEY, transport_method: "SEA" as const, items: [{ po_item_slug: "item-a", quantity: 40 }], delivery_note_number: "SJ-1" };
        const sj = selection("s1", "sj.pdf");
        const pl = selection("p1", "pl.pdf");
        await trackingService.createShipment("po-a", { payload, sj_files: [sj], packing_list_files: [pl] });
        expect(calls()).toHaveLength(1);
        const [path, init] = calls()[0] as [string, { method: string; formData: FormData; json?: unknown; throwOnUnknownOutcome: boolean }];
        expect(path).toBe("/purchase/tracking/po-a/shipments");
        expect(Object.keys(init).sort()).toEqual(["formData", "method", "throwOnUnknownOutcome"]);
        expect(init.method).toBe("POST");
        expect(init.throwOnUnknownOutcome).toBe(true);
        expect([...init.formData.keys()]).toEqual(["payload", "sj_files", "packing_list_files"]);
        expect(init.formData.get("payload")).toBe(JSON.stringify(payload));
        expect(init.formData.getAll("sj_files")).toEqual([sj.file]);
        expect(init.formData.getAll("packing_list_files")).toEqual([pl.file]);
    });

    test("updateShipment PATCHes multipart with the given payload and no file part when none is chosen", async () => {
        apiFetchMock.mockResolvedValueOnce(shipment({ revision: 2 }));
        const payload = { idempotency_key: KEY, expected_revision: 1, transit_days: 19, note: "Mundur" };
        const result = await trackingService.updateShipment("po-a", "ship-a", { payload, sj_files: [], packing_list_files: [] });
        const [path, init] = calls()[0] as [string, { method: string; formData: FormData }];
        expect(calls()).toHaveLength(1);
        expect(path).toBe("/purchase/tracking/po-a/shipments/ship-a");
        expect(init.method).toBe("PATCH");
        expect([...init.formData.keys()]).toEqual(["payload"]);
        expect(init.formData.get("payload")).toBe(JSON.stringify(payload));
        expect(result.revision).toBe(2);
    });

    test("a resend builds the same payload text and the same files", async () => {
        apiFetchMock.mockResolvedValue(shipment());
        const input = {
            payload: { idempotency_key: KEY, transport_method: "SEA" as const, items: [{ po_item_slug: "item-a", quantity: 40 }] },
            sj_files: [selection("s1", "sj.pdf")],
            packing_list_files: [],
        };
        await trackingService.createShipment("po-a", input);
        await trackingService.createShipment("po-a", input);
        const [first, second] = calls().map((call) => (call[1] as { formData: FormData }).formData);
        expect(first?.get("payload")).toBe(second?.get("payload"));
        expect(first?.getAll("sj_files")).toEqual(second?.getAll("sj_files"));
    });

    test("the shipment writes pass the identity guard and opt in to unknown outcomes", async () => {
        const guard = () => true;
        apiFetchMock.mockResolvedValueOnce(shipment()).mockResolvedValueOnce(shipment({ revision: 2 }));
        const createPayload = { idempotency_key: KEY, transport_method: "SEA" as const, items: [{ po_item_slug: "item-a", quantity: 40 }] };
        const updatePayload = { idempotency_key: KEY, expected_revision: 1, transit_days: 19 };
        await trackingService.createShipment("po-a", { payload: createPayload, sj_files: [], packing_list_files: [] }, guard);
        await trackingService.updateShipment("po-a", "ship-a", { payload: updatePayload, sj_files: [], packing_list_files: [] }, guard);
        expect(calls()).toEqual([
            ["/purchase/tracking/po-a/shipments", { method: "POST", formData: expect.any(FormData), throwOnUnknownOutcome: true, isCurrent: guard }],
            ["/purchase/tracking/po-a/shipments/ship-a", { method: "PATCH", formData: expect.any(FormData), throwOnUnknownOutcome: true, isCurrent: guard }],
        ]);
    });

    test("setRemark PATCHes the remark body as JSON and returns the saved remark", async () => {
        const saved = { remark: { text: "DP sudah dibayar", version: 2, updated_by: "buyer@test.local", updated_at: "2026-12-14T00:00:00.000Z" } };
        apiFetchMock.mockResolvedValueOnce(saved);
        const body = { idempotency_key: KEY, expected_version: 1, remark: "DP sudah dibayar" };
        const guard = () => true;
        const result = await trackingService.setRemark("po-a", body, guard);
        expect(calls()).toEqual([["/purchase/tracking/po-a/remark", { method: "PATCH", json: body, throwOnUnknownOutcome: true, isCurrent: guard }]]);
        expect(result.remark.text).toBe("DP sudah dibayar");
    });

    test.each([
        ["a contract-breaking body", { slug: "x" }],
        ["an empty body", null],
    ])("a write response with %s is a generic status 500 API error without details", async (_name, response) => {
        const shipmentBody = { idempotency_key: KEY, transport_method: "SEA" as const, items: [{ po_item_slug: "a", quantity: 1 }] };
        const writes = [
            () => trackingService.createShipment("po-a", { payload: shipmentBody, sj_files: [], packing_list_files: [] }),
            () => trackingService.updateShipment("po-a", "ship-a", { payload: { idempotency_key: KEY, expected_revision: 1, reference: "X" }, sj_files: [], packing_list_files: [] }),
            () => trackingService.setRemark("po-a", { idempotency_key: KEY, expected_version: 0, remark: "X" }),
            () => trackingService.setProduction("po-a", "item-a", { idempotency_key: KEY, expected_revision: 2, stage: "READY_TO_SHIP" as const }),
        ];
        for (const write of writes) {
            apiFetchMock.mockResolvedValueOnce(response);
            const error = await write().catch((caught: unknown) => caught);
            expect(error).toBeInstanceOf(ApiClientError);
            expect(error).toMatchObject({ status: 500, message: "Respons server tidak dapat dibaca. Muat ulang halaman atau hubungi administrator." });
            expect((error as ApiClientError).body).toBeUndefined();
        }
    });

    test("a cleared ETA is serialized as null in the payload part at the service boundary", async () => {
        apiFetchMock.mockResolvedValueOnce(shipment({ revision: 2 }));
        await trackingService.updateShipment("po-a", "ship-a", {
            payload: { idempotency_key: KEY, expected_revision: 1, transit_days: null },
            sj_files: [],
            packing_list_files: [],
        });
        expect(calls()).toHaveLength(1);
        const [path, init] = calls()[0] as [string, { method: string; formData: FormData }];
        expect(path).toBe("/purchase/tracking/po-a/shipments/ship-a");
        expect(Object.keys(init).sort()).toEqual(["formData", "method", "throwOnUnknownOutcome"]);
        expect(init.method).toBe("PATCH");
        expect(JSON.parse(String(init.formData.get("payload")))).toEqual({ idempotency_key: KEY, expected_revision: 1, transit_days: null });
    });

    test("Tandai Selesai and Batalkan Selesai travel as finished true and false in the request body (BR35)", async () => {
        apiFetchMock.mockResolvedValue(production({ revision: 3 }));
        await trackingService.setProduction("po-a", "item-a", { idempotency_key: KEY, expected_revision: 2, stage: "READY_TO_SHIP" as const, finished: true });
        await trackingService.setProduction("po-a", "item-a", { idempotency_key: KEY, expected_revision: 3, stage: "IN_PRODUCTION" as const, finished: false });
        const bodies = calls().map((call) => JSON.parse(JSON.stringify((call[1] as { json: unknown }).json)));
        expect(bodies).toEqual([
            { idempotency_key: KEY, expected_revision: 2, stage: "READY_TO_SHIP", finished: true },
            { idempotency_key: KEY, expected_revision: 3, stage: "IN_PRODUCTION", finished: false },
        ]);
    });

    test("reads pass the identity guard to apiFetch as isCurrent and add nothing when no guard is given", async () => {
        const guard = () => true;
        apiFetchMock.mockResolvedValueOnce(detail());
        await trackingService.detail("po-a", guard);
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 10 });
        await trackingService.shipments("po-a", { page: 1, take: 10 }, guard);
        expect(calls()).toEqual([
            ["/purchase/tracking/po-a", { isCurrent: guard }],
            ["/purchase/tracking/po-a/shipments", { searchParams: { page: 1, take: 10 }, isCurrent: guard }],
        ]);
    });

    test("a stale revision error keeps its status and code for the caller", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(409, "Data sudah berubah", { success: false, code: "STALE_VERSION" }));
        await expect(
            trackingService.updateShipment("po-a", "ship-a", {
                payload: { idempotency_key: KEY, expected_revision: 1, reference: "X" },
                sj_files: [],
                packing_list_files: [],
            }),
        ).rejects.toMatchObject({ status: 409, body: { code: "STALE_VERSION" } });
    });
});

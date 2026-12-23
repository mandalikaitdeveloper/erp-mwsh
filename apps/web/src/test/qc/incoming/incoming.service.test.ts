import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiClientError } from "@/lib/api";
import { RequestQCIncomingFullInspectionSchema } from "@erp/shared/qc/incoming/incoming-decision.schema";
import { fullInspectionErrorPath } from "@/features/qc/incoming/incoming-errors";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import { KEY_1, wireIncoming, wirePage } from "../qc.fixtures";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => {
    apiFetchMock.mockReset();
});

const editBody: Parameters<typeof incomingService.edit>[1] = {
    expected_version: 3,
    idempotency_key: KEY_1,
    delivery_note_number: "SJ-001A",
    items: [{ po_item_slug: "poi-1", delivery_note_qty: 90 }],
};
const correctBody: Parameters<typeof incomingService.correct>[1] = {
    expected_version: 3,
    expected_po_version: 5,
    idempotency_key: KEY_1,
    correction_kind: "RECEIVE",
    source_event_slug: "rcv-1",
    reason: "Salah terima",
};
const cancelBody: Parameters<typeof incomingService.cancel>[1] = {
    expected_version: 3,
    idempotency_key: KEY_1,
    reason: "SJ batal",
};

describe("incomingService reads", () => {
    it("GETs /qc/incoming with the contract query keys and parses the page", async () => {
        const query = { search: "QCI", status: "QUANTITY_CHECK" as const, po_slug: "po-1", date_from: "2026-10-01", date_to: "2026-10-31", page: 2, take: 50 };
        apiFetchMock.mockResolvedValueOnce(wirePage(wireIncoming, query));

        const res = await incomingService.list(query);

        expect(apiFetchMock).toHaveBeenCalledWith("/qc/incoming", { searchParams: query });
        expect(res.total).toBe(1);
        expect(res.items[0]?.created_at).toBeInstanceOf(Date);
        expect(res.query.date_from).toBe("2026-10-01");
    });

    // qc/incoming-item AC11, BR5, N2, N5: the list returns the shared list row with its ordered item names.
    it("AC11: keeps the ordered item_previews of each row, an empty name included, with the same request", async () => {
        const item_previews = [
            { slug: "inc-item-2", name: "Tutup Botol" },
            { slug: "inc-item-1", name: "Botol 30 ml" },
            { slug: "inc-item-3", name: "" },
        ];
        const query = { search: "QCI", page: 1, take: 25 };
        apiFetchMock.mockResolvedValueOnce(wirePage({ ...wireIncoming, item_previews }, query));

        const res = await incomingService.list(query);

        expect(apiFetchMock.mock.calls).toEqual([["/qc/incoming", { searchParams: query }]]);
        expect(res.items[0]?.item_previews).toEqual(item_previews);
    });

    it("AC11: reads a legacy page without item_previews as no names", async () => {
        apiFetchMock.mockResolvedValueOnce(wirePage(wireIncoming, {}));

        const res = await incomingService.list({});

        expect(res.items[0]?.item_previews).toBeUndefined();
        expect(res.items[0]?.slug).toBe("inc-1");
    });

    it("N5: throws ApiClientError(502) when an item preview has a null name", async () => {
        apiFetchMock.mockResolvedValueOnce(wirePage({ ...wireIncoming, item_previews: [{ slug: "inc-item-1", name: null }] }, {}));

        const error = await incomingService.list({}).catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 502 });
    });

    it("T40.6 passes the guard to apiFetch with the encoded slug and parses dates", async () => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);

        const isCurrent = () => true;
        const res = await incomingService.detail("inc/1", isCurrent);

        expect(apiFetchMock.mock.calls).toEqual([["/qc/incoming/inc%2F1", { isCurrent }]]);
        expect(res.slug).toBe("inc-1");
        expect(res.updated_at).toBeInstanceOf(Date);
    });
});

describe("incomingService mutations", () => {
    const cases = [
        { name: "edit", call: () => incomingService.edit("inc-1", editBody), path: "/qc/incoming/inc-1", method: "PATCH", body: editBody },
        { name: "correct", call: () => incomingService.correct("inc-1", correctBody), path: "/qc/incoming/inc-1/corrections", method: "POST", body: correctBody },
        { name: "cancel", call: () => incomingService.cancel("inc-1", cancelBody), path: "/qc/incoming/inc-1/cancel", method: "POST", body: cancelBody },
    ];

    it.each(cases)("$name sends $method $path with the contract body and parses the response", async ({ call, path, method, body }) => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);

        const res = await call();

        expect(apiFetchMock).toHaveBeenCalledTimes(1);
        expect(apiFetchMock.mock.calls).toEqual([[path, { method, json: body }]]);
        expect(res.created_at).toBeInstanceOf(Date);
    });

    it.each(cases)("$name throws ApiClientError(502) when the response fails the shared schema", async ({ call }) => {
        apiFetchMock.mockResolvedValueOnce({ ...wireIncoming, status: "UNKNOWN" });

        const error = await call().catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 502 });
    });
});

describe("incomingService receive (multipart)", () => {
    const sjFile = (id: string, name: string) => ({ id, file: new File(["%PDF-1.4"], name, { type: "application/pdf" }) });
    const receiveWithFiles = {
        expected_version: 3,
        expected_po_version: 5,
        idempotency_key: KEY_1,
        received_on: "2026-12-10",
        delivery_note_number: "SJ-01",
        delivery_note_date: "2026-12-08",
        items: [{ po_item_slug: "poi-1", received_qty: 60 }],
    };
    it("AC7: sends one payload part and one sj_files or packing_list_files part per file, in order, with no JSON body", async () => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);
        const sj_files = [sjFile("sel-1", "sj-1.pdf"), sjFile("sel-2", "sj-2.pdf")];

        const packing_list_files = [sjFile("sel-3", "pl-1.pdf")];

        await incomingService.receive("inc-1", { ...receiveWithFiles, sj_files, packing_list_files });

        expect(apiFetchMock).toHaveBeenCalledTimes(1);
        const [url, init] = apiFetchMock.mock.calls[0] ?? [];
        expect(url).toBe("/qc/incoming/inc-1/receive");
        expect(Object.keys(init ?? {}).sort()).toEqual(["formData", "method", "throwOnUnknownOutcome"]);
        expect(init?.method).toBe("POST");
        expect(init?.throwOnUnknownOutcome).toBe(true);
        const form = init?.formData as FormData;
        expect([...form.keys()]).toEqual(["payload", "sj_files", "sj_files", "packing_list_files"]);
        expect((form.getAll("packing_list_files") as File[]).map((file) => file.name)).toEqual(["pl-1.pdf"]);
        expect(JSON.parse(form.get("payload") as string)).toEqual(receiveWithFiles);
        expect((form.getAll("sj_files") as File[]).map((file) => file.name)).toEqual(["sj-1.pdf", "sj-2.pdf"]);
    });

    it("AC7: sends only the payload part when the request has no SJ file", async () => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);

        await incomingService.receive("inc-1", receiveWithFiles);

        const form = apiFetchMock.mock.calls[0]?.[1]?.formData as FormData;
        expect([...form.keys()]).toEqual(["payload"]);
        expect(JSON.parse(form.get("payload") as string)).toEqual(receiveWithFiles);
    });

    it("receive-quantity-difference AC16: sends confirm_over_tolerance on the confirmed batch rows only", async () => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);
        const body = {
            ...receiveWithFiles,
            items: [
                { po_item_slug: "poi-1", received_qty: 70, over_receipt_reason: "Kirim lebih", confirm_over_tolerance: true },
                { po_item_slug: "poi-1", received_qty: 60, over_receipt_reason: "Kirim lebih", confirm_over_tolerance: true },
                { po_item_slug: "poi-2", received_qty: 50 },
            ],
        };

        await incomingService.receive("inc-1", body);

        const form = apiFetchMock.mock.calls[0]?.[1]?.formData as FormData;
        expect(JSON.parse(form.get("payload") as string).items).toEqual(body.items);
    });

    it("AC32: sends the QC-changed destination of one row in the payload part, the other row without one", async () => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);
        const body = {
            ...receiveWithFiles,
            items: [
                { po_item_slug: "poi-1", received_qty: 60, destination_warehouse_slug: "rm-b" },
                { po_item_slug: "poi-2", received_qty: 50 },
            ],
        };

        await incomingService.receive("inc-1", body);

        const form = apiFetchMock.mock.calls[0]?.[1]?.formData as FormData;
        expect(JSON.parse(form.get("payload") as string)).toEqual(body);
        expect(JSON.parse(form.get("payload") as string).items).toEqual([
            { po_item_slug: "poi-1", received_qty: 60, destination_warehouse_slug: "rm-b" },
            { po_item_slug: "poi-2", received_qty: 50 },
        ]);
    });

    it("BR54, BR57: sends the grouped rows with supplier_batch_absent and the internal batch number as the exact payload part", async () => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);
        const body = {
            ...receiveWithFiles,
            internal_batch_number: "SJ-2612-IMP-001",
            items: [
                { po_item_slug: "poi-1", received_qty: 750, supplier_batch: "B-2411", packing_lines: [{ box_count: 10, box_content_qty: 25 }, { box_count: 20, box_content_qty: 25 }] },
                { po_item_slug: "poi-1", received_qty: 250, supplier_batch_absent: true as const, packing_lines: [{ box_count: 10, box_content_qty: 25 }] },
            ],
        };

        await incomingService.receive("inc-1", { ...body, sj_files: [sjFile("sel-1", "sj-1.pdf")] });

        const form = apiFetchMock.mock.calls[0]?.[1]?.formData as FormData;
        expect([...form.keys()]).toEqual(["payload", "sj_files"]);
        expect(JSON.parse(form.get("payload") as string)).toEqual(body);
    });

    it("AC89: sends delivery_note_number_absent and the internal number without an SJ field and without an SJ file, in the payload part only", async () => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);
        const { delivery_note_number: _number, delivery_note_date: _date, ...withoutSj } = receiveWithFiles;
        const body = { ...withoutSj, delivery_note_number_absent: true as const, internal_batch_number: "SJ-2612-IMP-005" };
        const packingList = sjFile("sel-2", "pl-1.pdf");
        const isCurrent = () => true;

        await incomingService.receive("inc-1", { ...body, packing_list_files: [packingList] }, isCurrent);

        // C10: the exact call: the receive route, POST, the lost-answer option of FS12, the session check, and the form data.
        expect(apiFetchMock.mock.calls).toEqual([
            ["/qc/incoming/inc-1/receive", { method: "POST", formData: expect.any(FormData), throwOnUnknownOutcome: true, isCurrent }],
        ]);
        const form = apiFetchMock.mock.calls[0]?.[1]?.formData as FormData;
        expect([...form.keys()]).toEqual(["payload", "packing_list_files"]);
        expect(JSON.parse(form.get("payload") as string)).toEqual(body);
        expect(form.getAll("packing_list_files")).toHaveLength(1);
        expect(form.get("packing_list_files")).toBe(packingList.file);
    });

    it("AC7: throws ApiClientError(502) when the multipart response fails the shared schema", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...wireIncoming, status: "UNKNOWN" });

        const error = await incomingService.receive("inc-1", receiveWithFiles).catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 502 });
    });
});

describe("incomingService errors", () => {
    it("throws ApiClientError(502) when the list page fails the shared schema", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [{ slug: "inc-1" }], total: 1, page: 1, take: 25, query: {} });

        await expect(incomingService.list({})).rejects.toMatchObject({ status: 502 });
    });

    it("propagates an API error status unchanged (409 stale version)", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(409, "Versi sudah berubah", { code: "STALE_VERSION" }));

        const error = await incomingService.cancel("inc-1", cancelBody).catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 409, body: { code: "STALE_VERSION" } });
    });
});

describe("incomingService destination lookup (FS01-B1)", () => {
    it("FS01-B1: GETs /qc/incoming/destination-warehouses with no search params and parses the RM and FG warehouses", async () => {
        const warehouses = [
            { slug: "gudang-rm-a", name: "Gudang RM A", kind: "RM" },
            { slug: "gudang-fg-a", name: "Gudang FG A", kind: "FG" },
        ];
        apiFetchMock.mockResolvedValueOnce(warehouses);

        const res = await incomingService.destinationWarehouses();

        expect(apiFetchMock.mock.calls).toEqual([["/qc/incoming/destination-warehouses"]]);
        expect(res).toEqual(warehouses);
    });
});

describe("incomingService supplier batches (final-decision api.md → Supplier batch request, N12)", () => {
    const batchBody: Parameters<typeof incomingService.updateSupplierBatches>[1] = {
        lots: [
            { lot_slug: "lot-1", expected_supplier_batch: null, supplier_batch: "B-2412" },
            { lot_slug: "lot-2", expected_supplier_batch: "B-2411", supplier_batch: "B-2413" },
        ],
    };

    it("PATCHes the encoded supplier-batches path once with the key, isCurrent, and throwOnUnknownOutcome, and parses the detail", async () => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);
        const isCurrent = () => true;

        const res = await incomingService.updateSupplierBatches("inc/1", batchBody, KEY_1, isCurrent);

        expect(apiFetchMock.mock.calls).toEqual([[
            "/qc/incoming/inc%2F1/supplier-batches",
            { method: "PATCH", json: { idempotency_key: KEY_1, lots: batchBody.lots }, isCurrent, throwOnUnknownOutcome: true },
        ]]);
        expect(res.updated_at).toBeInstanceOf(Date);
    });

    it("AC96, AC100: an SJ-only replacement PATCHes once with the key and sj, and with no lots", async () => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);
        const isCurrent = () => true;
        const sj = { expected_delivery_note_number: "SJ-2612-IMP-005", delivery_note_number: "SJ/XII/778", delivery_note_date: "2026-12-21" };

        await incomingService.updateSupplierBatches("inc-1", { sj }, KEY_1, isCurrent);

        expect(apiFetchMock.mock.calls).toEqual([[
            "/qc/incoming/inc-1/supplier-batches",
            { method: "PATCH", json: { idempotency_key: KEY_1, sj }, isCurrent, throwOnUnknownOutcome: true },
        ]]);
    });

    it("AC101: the SJ number, its date, and a lot go in one request", async () => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);
        const isCurrent = () => true;
        const body = { sj: { expected_delivery_note_number: "SJ-2612-IMP-005", delivery_note_number: "SJ/XII/778", delivery_note_date: "2026-12-21" }, lots: batchBody.lots };

        await incomingService.updateSupplierBatches("inc-1", body, KEY_1, isCurrent);

        expect(apiFetchMock.mock.calls).toEqual([[
            "/qc/incoming/inc-1/supplier-batches",
            { method: "PATCH", json: { idempotency_key: KEY_1, ...body }, isCurrent, throwOnUnknownOutcome: true },
        ]]);
    });

    it("throws ApiClientError(502) when the response fails the shared schema", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...wireIncoming, status: "UNKNOWN" });

        await expect(incomingService.updateSupplierBatches("inc-1", batchBody, KEY_1, () => true)).rejects.toMatchObject({ status: 502 });
    });

    it("propagates a sure refusal unchanged (400 QC_SUPPLIER_BATCH_DUPLICATE at its line)", async () => {
        const refusal = new ApiClientError(400, "Item PO dan batch supplier tidak boleh duplikat", {
            code: "QC_SUPPLIER_BATCH_DUPLICATE",
            details: [{ path: "lots.1.supplier_batch", message: "Item PO dan batch supplier tidak boleh duplikat" }],
        });
        apiFetchMock.mockRejectedValueOnce(refusal);

        await expect(incomingService.updateSupplierBatches("inc-1", batchBody, KEY_1, () => true)).rejects.toBe(refusal);
    });
});

describe("incomingService move of a HOLD to a full inspection (full-inspection BR13)", () => {
    const quality: Parameters<typeof incomingService.orderFullInspection>[1] = { expected_version: 3, lot_slug: "lot-1", expected_lot_version: 2, check: "QUALITY", reason: "Visual juga buruk" };
    const { reason: _reason, ...withoutReason } = quality;
    const count: typeof quality = { ...withoutReason, check: "COUNT" };

    it.each([{ name: "Sortir 100% with a reason", body: quality }, { name: "Hitung 100% without a reason", body: count }])(
        "POSTs $name once to the encoded full-inspections path with the key, isCurrent, and throwOnUnknownOutcome, and parses the detail", async ({ body }) => {
            apiFetchMock.mockResolvedValueOnce(wireIncoming);
            const isCurrent = () => true;

            const res = await incomingService.orderFullInspection("inc/1", body, KEY_1, isCurrent);

            expect(apiFetchMock.mock.calls).toEqual([[
                "/qc/incoming/inc%2F1/full-inspections", { method: "POST", json: { idempotency_key: KEY_1, ...body }, isCurrent, throwOnUnknownOutcome: true },
            ]]);
            expect(RequestQCIncomingFullInspectionSchema.safeParse(apiFetchMock.mock.calls[0]![1]!.json).success).toBe(true);
            expect(res.updated_at).toBeInstanceOf(Date);
        });

    it("throws ApiClientError(502) when the response fails the shared schema, and passes a refusal on", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...wireIncoming, status: "UNKNOWN" });
        await expect(incomingService.orderFullInspection("inc-1", quality, KEY_1, () => true)).rejects.toMatchObject({ status: 502 });

        const refusal = new ApiClientError(422, "Lot ini tidak bisa disortir 100%", { code: "QC_FULL_INSPECTION_NOT_OFFERED" });
        apiFetchMock.mockRejectedValueOnce(refusal);
        await expect(incomingService.orderFullInspection("inc-1", quality, KEY_1, () => true)).rejects.toBe(refusal);
    });
});

describe("fullInspectionErrorPath (full-inspection ui.md → Forms)", () => {
    it.each([["reason", "reason"], ["lot_slug", null], ["check", null], ["", null]])("maps %j to %j: only the reason has a field in the dialog", (path, field) => {
        expect(fullInspectionErrorPath(path)).toBe(field);
    });
});

describe("incomingService internal batch suggestion (final-decision api.md → Suggestion read, BR58)", () => {
    const suggestion = { number: "SJ-2612-IMP-001", stored: false };

    it("before the receipt GETs the encoded path once with received_on and the guard, and parses the answer", async () => {
        apiFetchMock.mockResolvedValueOnce(suggestion);
        const isCurrent = () => true;

        const res = await incomingService.internalBatchSuggestion("inc/1", "2026-12-21", isCurrent);

        expect(apiFetchMock.mock.calls).toEqual([["/qc/incoming/inc%2F1/internal-batch-suggestion", { searchParams: { received_on: "2026-12-21" }, isCurrent }]]);
        expect(res).toEqual(suggestion);
    });

    it("after the receipt GETs without a date, so the server takes the stored one; a stored number answers stored true", async () => {
        apiFetchMock.mockResolvedValueOnce({ number: "SJ-2612-IMP-001", stored: true });
        const isCurrent = () => true;

        const res = await incomingService.internalBatchSuggestion("inc-1", undefined, isCurrent);

        expect(apiFetchMock.mock.calls).toEqual([["/qc/incoming/inc-1/internal-batch-suggestion", { isCurrent }]]);
        expect(res).toEqual({ number: "SJ-2612-IMP-001", stored: true });
    });

    it("parses a null number (the next one would pass 100 characters)", async () => {
        apiFetchMock.mockResolvedValueOnce({ number: null, stored: false });

        await expect(incomingService.internalBatchSuggestion("inc-1", "2026-12-21", () => true)).resolves.toEqual({ number: null, stored: false });
    });

    it("throws ApiClientError(502) when the answer fails the shared schema", async () => {
        apiFetchMock.mockResolvedValueOnce({ number: 1, stored: "no" });

        const error = await incomingService.internalBatchSuggestion("inc-1", "2026-12-21", () => true).catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 502 });
    });
});

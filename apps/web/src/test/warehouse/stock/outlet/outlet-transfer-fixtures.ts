import { ResponseStockTransferSchema, type ResponseStockTransferDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { ITEM_ID } from "./outlet-fixtures";

// Transfer responses of the outlet screens. Each body is parsed by the shared schema, so a wire change fails here (L275).
export const LINE_ID = "00000000-0000-4000-8000-0000000000a1";
export const RESOLUTION_ID = "00000000-0000-4000-8000-0000000000b1";

const warehouse = { slug: "gfg-sby", name: "Pusat SBY" };
const outletEnd = { slug: "otl-tp", name: "Outlet Tunjungan Plaza" };
const actor = { id: "user-1", email: "staf@test.local", name: "Staf" };

const base = {
    slug: "trf-0007",
    document_number: "TRF-2612-0007",
    entity_type: "FG",
    stock_domain: "ITEM",
    status: "DRAFT",
    version: 3,
    notes: null,
    send_approval_required: null,
    sent_by: null,
    sent_at: null,
    send_posting_group_id: null,
    cancel_reason: null,
    cancelled_by: null,
    cancelled_at: null,
    created_by: "outlet@test.local",
    created_at: "2026-12-05T03:00:00.000Z",
    updated_at: "2026-12-05T03:00:00.000Z",
    summary: { line_count: 1, total_requested: 3, total_prepared: 0, total_sent: 0, total_open: 0 },
    items: [],
    receipts: [],
    resolutions: [],
    timeline: [],
    next_steps: [],
};

const line = (change: object = {}) => ({
    id: LINE_ID,
    stock_domain: "ITEM",
    item: { id: ITEM_ID, sku: "GOR-30", name: "Gor 30", type: "FG" },
    stock_condition: "GOOD",
    requested_qty: 10,
    reserved_qty: 0,
    prepared_qty: 0,
    sent_qty: 10,
    received_qty: 0,
    returned_qty: 0,
    lost_qty: 0,
    pending_qty: 0,
    free_qty: 10,
    ...change,
});

/** A Kiriman: gfg-sby to the outlet, in transit with 10 sent (AC147). */
export function shipmentFixture(change: object = {}): ResponseStockTransferDTO {
    return ResponseStockTransferSchema.parse({
        ...base,
        status: "IN_TRANSIT",
        source_warehouse: warehouse,
        destination_warehouse: { slug: "otl-tp", name: outletEnd.name },
        source: { kind: "WAREHOUSE", ...warehouse },
        destination: { kind: "OUTLET", ...outletEnd },
        items: [line()],
        summary: { ...base.summary, total_requested: 10, total_prepared: 10, total_sent: 10, total_open: 10 },
        ...change,
    });
}

/** A Retur: the outlet to gfg-sby. A draft reserves RETURN at the outlet (AC149). */
export function returnFixture(change: object = {}, lineChange: object = {}): ResponseStockTransferDTO {
    return ResponseStockTransferSchema.parse({
        ...base,
        source_warehouse: { slug: "otl-tp", name: outletEnd.name },
        destination_warehouse: warehouse,
        source: { kind: "OUTLET", ...outletEnd },
        destination: { kind: "WAREHOUSE", ...warehouse },
        items: [line({ stock_condition: "RETURN", requested_qty: 3, reserved_qty: 3, sent_qty: 0, free_qty: 0, ...lineChange })],
        ...change,
    });
}

/** A Retur in transit whose difference of 1 the Gudang returns to the outlet (AC150). */
export function returnedDifferenceFixture(kind: "RETURN" | "LOSS" = "RETURN", status: "PENDING" | "DONE" = "PENDING"): ResponseStockTransferDTO {
    return returnFixture(
        {
            status: "IN_TRANSIT",
            sent_by: actor,
            sent_at: "2026-12-05T04:00:00.000Z",
            resolutions: [{
                id: RESOLUTION_ID, line_id: LINE_ID, kind, status, qty: 1, reason: "Kurang satu",
                recorded_by: actor, decided_by: null, decided_at: null, reject_reason: null, posting_group_id: null,
                created_at: "2026-12-05T05:00:00.000Z",
            }],
        },
        { requested_qty: 3, reserved_qty: 0, sent_qty: 3, received_qty: 2, free_qty: 0, pending_qty: 1 },
    );
}

export const listRow = shipmentFixture({ status: "IN_TRANSIT" });
export const returnRow = returnFixture({ slug: "trf-0008", document_number: "TRF-2612-0008" });

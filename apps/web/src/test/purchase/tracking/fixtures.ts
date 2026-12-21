// Wire-shaped fixtures for the Purchase Order Tracking tests. Dates are ISO strings, as the API sends them.
const TS = "2026-11-18T03:00:00.000Z";

export const KEY = "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f";

/** A guid the response schema accepts, stable per key. */
const guidOf = (key: string): string =>
    `00000000-0000-4000-8000-${Array.from(key).map((ch) => ch.charCodeAt(0).toString(16).padStart(2, "0")).join("").padEnd(12, "0").slice(0, 12)}`;

/**
 * The item fields of a tracking line row (BR18, required since T34): the item, the line unit id, the frozen ratio, the item
 * unit, and the row quantity in the item unit. `unit` of the row stays the line unit name. A row in a bigger unit than the
 * item unit passes `lineUnitId`, `ratio`, and `itemUnitQty`.
 */
export const lineItem = (
    key: string,
    sku: string,
    name: string,
    extra: { type?: "FG" | "RM"; itemUnit?: string; lineUnitId?: number; ratio?: { n: string; d: string }; itemUnitQty?: number } = {},
) => ({
    item: { id: guidOf(key), sku, name, type: extra.type ?? "RM" },
    unit_id: extra.lineUnitId ?? 1,
    item_unit_ratio: extra.ratio ?? { n: "1", d: "1" },
    item_unit: { id: 1, name: extra.itemUnit ?? "KG" },
    item_unit_qty: extra.itemUnitQty ?? 0,
});

export const production = (overrides: Record<string, unknown> = {}) => ({
    po_item_slug: "item-a",
    stage: "IN_PRODUCTION",
    planned_start_date: "2026-11-01T00:00:00.000Z",
    planned_finish_date: "2026-11-20T00:00:00.000Z",
    production_days: null,
    check_required: false,
    actual_start_date: "2026-11-02T00:00:00.000Z",
    actual_finish_date: null,
    blocker_note: null,
    revision: 2,
    updated_by: "buyer@test.local",
    updated_at: TS,
    ...overrides,
});

/** One production batch of the wire schema (production batches plan). */
export const batch = (overrides: Record<string, unknown> = {}) => ({
    slug: "pbt-a",
    batch_no: 1,
    quantity: 600,
    stage: "IN_PRODUCTION",
    planned_start_date: "2026-12-14T00:00:00.000Z",
    planned_finish_date: "2026-12-21T00:00:00.000Z",
    production_days: 7,
    check_required: false,
    actual_start_date: "2026-12-14T00:00:00.000Z",
    actual_finish_date: null,
    blocker_note: null,
    revision: 2,
    updated_by: "buyer@test.local",
    updated_at: TS,
    ...overrides,
});

export const total = (overrides: Record<string, unknown> = {}) => ({
    unit: "KG",
    ordered_qty: 100,
    shipped_qty: 40,
    remaining_to_ship_qty: 60,
    excess_shipped_qty: 0,
    received_qty: 10,
    supplier_open_qty: 90,
    ...overrides,
});

export const row = (overrides: Record<string, unknown> = {}) => ({
    slug: "po-a",
    po_number: "PO-202611-0001",
    category: "IMPORT",
    status: "ORDERED",
    payment_status: "UNPAID",
    supplier: { slug: "sup-a", name: "Supplier A" },
    po_date: "2026-11-10T00:00:00.000Z",
    tracking_available: true,
    next_eta_date: "2026-11-25T00:00:00.000Z",
    overdue_days: null,
    missing_eta: false,
    follow_up: [],
    quantity_flags: [],
    totals: [total()],
    ...overrides,
});

export const trackingItem = (overrides: Record<string, unknown> = {}) => {
    const prod = "production" in overrides ? (overrides.production as ReturnType<typeof production> | null) : production();
    const net = Number(overrides.net_ordered_qty ?? 100);
    // Production batches: an item with a production record has batch 1 of the whole net quantity that mirrors it (the migration
    // rule). An item without production has no batch. A test that needs several batches passes `batches` itself.
    const batches = (overrides.batches as Array<Record<string, unknown>> | undefined) ?? (prod === null
        ? []
        : [batch({
            slug: "pbt-a", batch_no: 1, quantity: net, stage: prod.stage, planned_start_date: prod.planned_start_date, planned_finish_date: prod.planned_finish_date,
            production_days: prod.production_days, check_required: prod.check_required, actual_start_date: prod.actual_start_date,
            actual_finish_date: prod.actual_finish_date, blocker_note: prod.blocker_note, revision: prod.revision,
        })]);
    const finished = batches.filter((row) => row.actual_finish_date).reduce((sum, row) => sum + Number(row.quantity), 0);
    const allocated = batches.reduce((sum, row) => sum + Number(row.quantity), 0);
    return {
        slug: "item-a",
        ...lineItem("rm-a", "RM-A", "Bahan A"),
        unit: "KG",
        ordered_qty: 100,
        cancelled_qty: 0,
        net_ordered_qty: 100,
        shipped_qty: 40,
        shippable_qty: 60,
        remaining_to_ship_qty: 60,
        excess_shipped_qty: 0,
        received_qty: 10,
        supplier_open_qty: 90,
        quantity_flag: null,
        count_surplus_qty: 0,
        production: prod,
        batches,
        finished_qty: finished,
        unallocated_qty: Math.max(0, net - allocated),
        ...overrides,
    };
};

export const detail = (overrides: Record<string, unknown> = {}) => ({
    ...row(),
    expected_delivery_date: null,
    shipment_data_available: true,
    items: [trackingItem()],
    capabilities: { mode: "EDIT", can_write: true },
    ...overrides,
});

export const shipment = (overrides: Record<string, unknown> = {}) => ({
    slug: "ship-a",
    po_slug: "po-a",
    transport_method: "SEA",
    reference: "BL-001",
    shipped_on: "2026-11-12T00:00:00.000Z",
    eta_date: "2026-11-25T00:00:00.000Z",
    transit_days: 13,
    arrived_on: null,
    is_shipped: true,
    overdue_days: null,
    missing_eta: false,
    revision: 1,
    created_by: "buyer@test.local",
    updated_by: "buyer@test.local",
    created_at: TS,
    updated_at: TS,
    ...overrides,
    // Every shipment item carries `count_result` (null until Terima Fisik, lot-inspection BR32); a row that sets none gets null.
    items: normalizedItems(overrides.items),
});

const DEFAULT_SHIPMENT_ITEMS = [{ po_item_slug: "item-a", ...lineItem("rm-a", "RM-A", "Bahan A"), unit: "KG", quantity: 40 }];
const normalizedItems = (items: unknown): Record<string, unknown>[] =>
    (Array.isArray(items) ? (items as Record<string, unknown>[]) : DEFAULT_SHIPMENT_ITEMS).map((item) => ({ count_result: null, ...item }));

export const change = (overrides: Record<string, unknown> = {}) => ({
    id: "0d9e4c1a-6f3b-4d2e-8a7c-5b1f9e3d2c4a",
    target: "PRODUCTION",
    target_id: "item-a",
    operation: "SET",
    actor_email: "buyer@test.local",
    act_as_target_email: null,
    reason: null,
    before: null,
    after: { stage: "IN_PRODUCTION" },
    created_at: TS,
    ...overrides,
});

// S3 lists (termin-tracking BR23, BR25): one outstanding PO item and one shipment row, as the API sends them.
export const productionItem = (overrides: Record<string, unknown> = {}) => ({
    po: {
        slug: "po-a",
        po_number: "PO-202611-0001",
        po_date: "2027-03-01T00:00:00.000Z",
        category: "IMPORT",
        supplier: { slug: "sup-a", name: "Supplier A" },
    },
    po_item_slug: "item-a",
    ...lineItem("rm-01", "RM-01", "Bahan A"),
    unit: "KG",
    net_ordered_qty: 900,
    shipped_qty: 600,
    outstanding_qty: -300,
    production: production({ po_item_slug: "item-a", production_days: 30, check_required: false }),
    timeline_status: "FOLLOW_UP",
    days_left: 15,
    can_edit_production: true,
    ...overrides,
});

export const productionSummary = (overrides: Record<string, unknown> = {}) => ({
    po_count: 2,
    item_count: 3,
    supplier_count: 2,
    outstanding_by_unit: [{ unit: "pcs", qty: "350" }, { unit: "L", qty: "2" }],
    ...overrides,
});

export const productionItemList = (items: Record<string, unknown>[] = [productionItem()], overrides: Record<string, unknown> = {}) => ({
    items,
    total: items.length,
    page: 1,
    take: 50,
    summary: productionSummary(),
    ...overrides,
});

export const delivery = (overrides: Record<string, unknown> = {}) => ({
    slug: "ship-a",
    transport_method: "Laut (SEA)",
    reference: "BL-778",
    shipped_on: "2027-03-01T00:00:00.000Z",
    eta_date: "2027-04-05T00:00:00.000Z",
    transit_days: 35,
    arrived_on: null,
    po: {
        slug: "po-a",
        po_number: "PO-202611-0001",
        category: "IMPORT",
        status: "ORDERED",
        supplier: { slug: "sup-a", name: "Supplier A" },
    },
    item_count: 1,
    status: "IN_TRANSIT",
    late_days: 0,
    quantity_flags: [],
    ...overrides,
});

export const deliveryList = (items: Record<string, unknown>[] = [delivery()], overrides: Record<string, unknown> = {}) => ({
    items,
    total: items.length,
    page: 1,
    take: 50,
    ...overrides,
});

/** One item of a shipment with the result of `Terima Fisik` and the count (lot-inspection BR32). `result` null = not received. */
export const countedItem = (quantity: number, result: { received: number; counted: number | null; lots?: Array<Record<string, unknown>> } | null, overrides: Record<string, unknown> = {}) => ({
    po_item_slug: "item-a",
    ...lineItem("rm-a", "RM-A", "KARTU GARANSI", { itemUnit: "Pcs" }),
    unit: "Pcs",
    quantity,
    count_result: result && {
        received_qty: result.received,
        counted_qty: result.counted,
        difference_qty: result.counted === null ? null : result.counted - quantity,
        lots: result.lots ?? [],
    },
    ...overrides,
});

/** One counted lot of `countedItem`. */
export const countedLot = (overrides: Record<string, unknown> = {}) => ({ lot_code: "LOT-0012", note: null, opened_box_reason: null, over_receipt_reason: null, ...overrides });

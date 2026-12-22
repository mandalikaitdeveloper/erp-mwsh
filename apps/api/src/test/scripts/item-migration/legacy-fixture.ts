import type { FGStatus, ItemStatus, ItemType, MovementType, StockCondition, StockTransferStatus, StockOpnameStatus } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";

// Shared fixture builder of the item migration script tests (plan N6, T6–T10). It inserts legacy rows
// (FG, RM, categories, suppliers, stock, issuance, documents) and item-world rows into the test database.
// Every created row is tracked by id; `cleanupLegacyFixtures` removes exactly those rows (children first).

const created = {
    fg: [] as string[],
    rm: [] as string[],
    fgCategory: [] as number[],
    rmCategory: [] as number[],
    supplier: [] as number[],
    warehouse: [] as string[],
    channel: [] as number[],
    unit: [] as number[],
    transfer: [] as string[],
    opname: [] as string[],
    conditionDocument: [] as string[],
    movement: [] as number[],
    outlet: [] as string[],
    item: [] as string[],
    itemCategory: [] as number[],
    forecast: [] as number[],
    size: [] as number[],
};

let counter = 0;
const next = (): number => {
    counter += 1;
    return counter;
};
// A size value is unique. A random base per process avoids a clash with a row that an aborted run left, without a range delete.
const SIZE_BASE = 1_000_000 + Math.floor(Math.random() * 1_000_000_000);
const nextSizeValue = (): number => SIZE_BASE + next();
const uid = (prefix: string): string => `${prefix}-${next()}-${Math.random().toString(36).slice(2, 8)}`;

export async function createUnit(): Promise<number> {
    const unit = await prisma.unit.create({ data: { slug: uid("imig-unit"), name: uid("IMIG Unit") } });
    created.unit.push(unit.id);
    return unit.id;
}

let sharedUnit: number | null = null;
/** One unit for a test: FG and RM of a pair need the same unit (trigger fg_rm_pair_invariant). */
export async function fixtureUnit(): Promise<number> {
    if (sharedUnit === null || !(await prisma.unit.findUnique({ where: { id: sharedUnit } }))) sharedUnit = await createUnit();
    return sharedUnit;
}

export async function createFgCategory(name: string): Promise<number> {
    const row = await prisma.finishGoodCategory.create({ data: { slug: uid("imig-fgc"), name } });
    created.fgCategory.push(row.id);
    return row.id;
}

export async function createRmCategory(name: string): Promise<number> {
    const row = await prisma.rawMatCategories.create({ data: { slug: uid("imig-rmc"), name } });
    created.rmCategory.push(row.id);
    return row.id;
}

/** A legacy FG size row (used by an FG fixture; the apply stage needs a size for every FG, CHECK items_type_fields_check). */
export async function createFgSize(): Promise<number> {
    const size = await prisma.finishGoodSize.create({ data: { size: nextSizeValue() } });
    created.size.push(size.id);
    return size.id;
}

export type FgFixture = {
    code: string; status?: FGStatus; deleted_at?: Date | null; name?: string; category_id?: number | null; unit_id?: number | null;
    size_id?: number | null; gender?: "WOMEN" | "MEN" | "UNISEX"; description?: string | null; is_others?: boolean;
};

export async function createFg(input: FgFixture) {
    const row = await prisma.finishGood.create({
        data: {
            code: input.code,
            slug: uid("imig-fg"),
            name: input.name ?? `IMIG FG ${input.code}`,
            status: input.status ?? "ACTIVE",
            deleted_at: input.deleted_at ?? null,
            category_id: input.category_id ?? null,
            unit_id: input.unit_id === undefined ? await fixtureUnit() : input.unit_id,
            size_id: input.size_id ?? null,
            gender: input.gender ?? "UNISEX",
            description: input.description ?? null,
            is_others: input.is_others ?? false,
        },
    });
    created.fg.push(row.id);
    return row;
}

export type RmFixture = {
    barcode: string | null; paired_fg_id?: string | null; deleted_at?: Date | null; name?: string; category_id?: number | null; unit_id?: number | null;
    min_stock?: number | null; is_others?: boolean;
};

export async function createRm(input: RmFixture) {
    const row = await prisma.rawMaterial.create({
        data: {
            barcode: input.barcode,
            slug: uid("imig-rm"),
            name: input.name ?? `IMIG RM ${input.barcode ?? "tanpa barcode"}`,
            paired_fg_id: input.paired_fg_id ?? null,
            deleted_at: input.deleted_at ?? null,
            raw_mat_categories_id: input.category_id ?? null,
            unit_id: input.unit_id === undefined ? await fixtureUnit() : input.unit_id,
            min_stock: input.min_stock ?? null,
            is_others: input.is_others ?? false,
        },
    });
    created.rm.push(row.id);
    return row;
}

/** A legacy FG recipe with its lines (`rm_id` of each line, quantity, size flag). The cleanup removes it before the RMs and FGs. */
export async function createFgRecipe(fgId: string, lines: Array<{ rm_id: string; quantity: number; use_size_calc?: boolean }>, description: string | null = null) {
    await prisma.fGRecipe.create({ data: { fg_id: fgId, description, updated_by: "imig-test" } });
    for (const line of lines) {
        await prisma.fGRecipeItem.create({ data: { fg_id: fgId, rm_id: line.rm_id, quantity: line.quantity, use_size_calc: line.use_size_calc ?? false } });
    }
}

export async function createSupplierMaterialFull(
    rmId: string, supplierId: number, input: { unit_price: number; currency?: "IDR" | "USD"; min_buy?: number | null; lead_time?: number | null; is_preferred: boolean },
) {
    return prisma.supplierMaterial.create({
        data: {
            raw_material_id: rmId, supplier_id: supplierId, unit_price: input.unit_price, currency: input.currency ?? "IDR",
            min_buy: input.min_buy ?? null, lead_time: input.lead_time ?? null, is_preferred: input.is_preferred,
        },
    });
}

/**
 * Removes every row of the apply stages (items, categories, suppliers, recipes, the migration activity log).
 * The preconditions need these tables empty, so a test of the apply stage starts and ends with a clean item world.
 */
export async function cleanupItemWorld(): Promise<void> {
    // S12f: the history rows and the converted documents restrict their items. A correction points to its original (one statement removes both).
    await prisma.itemStockHistoryMovement.deleteMany({});
    await prisma.itemStockHistorySnapshot.deleteMany({});
    await prisma.itemStockDocumentAttachment.deleteMany({ where: { document_id: { in: created.conditionDocument } } });
    await prisma.itemStockConditionDocument.deleteMany({ where: { id: { in: created.conditionDocument } } });
    await prisma.stockOpnameItem.deleteMany({ where: { stock_opname_id: { in: created.opname }, stock_domain: "ITEM" } });
    await prisma.stockOpname.deleteMany({ where: { id: { in: created.opname }, stock_domain: "ITEM" } });
    await prisma.stockTransferItem.deleteMany({ where: { transfer_id: { in: created.transfer }, stock_domain: "ITEM" } });
    await prisma.stockTransfer.deleteMany({ where: { id: { in: created.transfer }, stock_domain: "ITEM" } });
    await prisma.itemStockMovement.deleteMany({});
    await prisma.itemStockBalance.deleteMany({});
    await prisma.itemIssuance.deleteMany({});
    await prisma.productionRecipe.deleteMany({});
    await prisma.itemSupplier.deleteMany({});
    await prisma.item.deleteMany({});
    await prisma.itemCategory.deleteMany({});
    await prisma.loggingActivity.deleteMany({ where: { email: "system:item-migration" } });
}

/** An FG and the RM paired to it (equal code and barcode, equal unit). */
export async function createPair(code: string) {
    const fg = await createFg({ code });
    const rm = await createRm({ barcode: code, paired_fg_id: fg.id });
    return { fg, rm };
}

export async function createSupplier(code: string): Promise<number> {
    const row = await prisma.supplier.create({ data: { code, name: `IMIG ${code}`, slug: uid("imig-sup") } });
    created.supplier.push(row.id);
    return row.id;
}

export async function createSupplierMaterial(rmId: string, supplierId: number, isPreferred: boolean, unitPrice = 1500) {
    return prisma.supplierMaterial.create({
        data: { raw_material_id: rmId, supplier_id: supplierId, unit_price: unitPrice, currency: "IDR", is_preferred: isPreferred },
    });
}

export async function createWarehouse(): Promise<string> {
    const row = await prisma.warehouse.create({ data: { slug: uid("imig-wh"), name: uid("IMIG WH"), type: ["FINISH_GOODS", "RAW_MATERIAL"] } });
    created.warehouse.push(row.id);
    return row.id;
}

export async function createChannel(code: string): Promise<number> {
    const row = await prisma.issuanceChannel.create({ data: { code, name: `IMIG ${code}`, created_by: "imig-test" } });
    created.channel.push(row.id);
    return row.id;
}

/** The month the script reads: the month of `now()` in Asia/Jakarta (data.md A2), as a UTC midnight Date. */
export async function cutoverMonthDate(): Promise<Date> {
    const [row] = await prisma.$queryRaw<Array<{ month: string }>>`
        SELECT (date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta'))::date::text AS month`;
    return new Date(`${row!.month}T00:00:00.000Z`);
}

export async function createFgStock(fgId: string, locationId: string, qty: number, month: Date, condition: StockCondition = "GOOD") {
    return prisma.fGStock.create({ data: { fg_id: fgId, location_id: locationId, qty, period_month: month, stock_condition: condition } });
}

export async function createRmStock(rmId: string, locationId: string, qty: number, month: Date, condition: StockCondition = "GOOD") {
    return prisma.rMStock.create({ data: { rm_id: rmId, location_id: locationId, qty, period_month: month, stock_condition: condition } });
}

export async function createFgIssuance(fgId: string, channelId: number, year: number, month: number, qty: number) {
    return prisma.fGIssuance.create({ data: { fg_id: fgId, channel_id: channelId, year, month, qty, created_by: "imig-test" } });
}

export async function createRmIssuance(rmId: string, channelId: number, year: number, month: number, qty: number) {
    return prisma.rMIssuance.create({ data: { rm_id: rmId, channel_id: channelId, year, month, qty, created_by: "imig-test" } });
}

export async function createLegacyTransfer(status: StockTransferStatus, documentNumber: string, warehouses: [string, string]) {
    // CHECKs stock_transfers_send_check and stock_transfers_cancel_check ask for these columns in these statuses.
    const sent = status === "IN_TRANSIT" || status === "COMPLETED";
    const cancelled = status === "CANCELLED";
    const row = await prisma.stockTransfer.create({
        data: {
            slug: uid("imig-tr"), document_number: documentNumber, entity_type: "FG", stock_domain: "LEGACY", status,
            source_warehouse_id: warehouses[0], destination_warehouse_id: warehouses[1],
            created_by_id: TEST_SUPERADMIN_ID, created_by: "imig-test",
            ...(sent ? { send_posting_group_id: crypto.randomUUID(), sent_by_id: TEST_SUPERADMIN_ID, sent_at: new Date() } : {}),
            ...(cancelled ? { cancel_reason: "imig test", cancelled_by_id: TEST_SUPERADMIN_ID, cancelled_at: new Date() } : {}),
        },
    });
    created.transfer.push(row.id);
    return row;
}

export async function createLegacyOpname(status: StockOpnameStatus, documentNumber: string, warehouseId: string) {
    const row = await prisma.stockOpname.create({
        data: {
            slug: uid("imig-op"), document_number: documentNumber, warehouse_id: warehouseId, stock_domain: "LEGACY", status,
            scheduled_on: new Date("2026-12-01T00:00:00.000Z"), stock_period: new Date("2026-12-01T00:00:00.000Z"), tolerance_pct: 0,
            pic_account_id: TEST_SUPERADMIN_ID, created_by_id: TEST_SUPERADMIN_ID,
            create_idempotency_key: crypto.randomUUID(), create_request_hash: "imig-hash",
        },
    });
    created.opname.push(row.id);
    return row;
}

/** An outlet row (a location id that is an outlet, not a Warehouse). */
export async function createOutlet(): Promise<string> {
    const row = await prisma.outlet.create({ data: { slug: uid("imig-ol"), code: uid("IMIGO").slice(0, 50), name: uid("IMIG Outlet") } });
    created.outlet.push(row.id);
    return row.id;
}

export type LegacyMovementFixture = {
    entity_type: "FG" | "RM"; entity_id: string; location_id: string; type: MovementType; qty: number; qty_before: number; qty_after: number;
    period_month: Date; created_at?: Date; reason?: string; stock_condition?: StockCondition; ref_type?: string | null; ref_id?: number | null;
    correction_of_id?: number | null; condition_document_id?: string | null; created_by?: string;
};

/** One legacy `stock_movements` row (S12f BR30). The cleanup removes it before its FG, RM, and condition document. */
export async function createLegacyMovement(input: LegacyMovementFixture) {
    const row = await prisma.stockMovement.create({
        data: {
            entity_type: input.entity_type, entity_id: input.entity_id, location_id: input.location_id, type: input.type,
            qty: input.qty, qty_before: input.qty_before, qty_after: input.qty_after, period_month: input.period_month,
            reason: input.reason ?? "imig test", stock_condition: input.stock_condition ?? "GOOD", created_by: input.created_by ?? "imig-test",
            ref_type: input.ref_type ?? null, ref_id: input.ref_id ?? null, correction_of_id: input.correction_of_id ?? null,
            condition_document_id: input.condition_document_id ?? null, posting_group_id: crypto.randomUUID(),
            ...(input.created_at ? { created_at: input.created_at } : {}),
        },
    });
    created.movement.push(row.id);
    return row;
}

/** A line of a LEGACY opname: `entity_type` and `entity_id` name the FG or RM (CHECK stock_opname_items_identity_check). */
export async function createLegacyOpnameLine(opnameId: string, input: { entity_type: "FG" | "RM"; entity_id: string; system_qty: number; counted_qty?: number | null }) {
    return prisma.stockOpnameItem.create({
        data: {
            stock_opname_id: opnameId, stock_domain: "LEGACY", entity_type: input.entity_type, entity_id: input.entity_id,
            system_qty: input.system_qty, counted_qty: input.counted_qty ?? null,
        },
    });
}

/** A line of a LEGACY transfer: `fg_id` or `rm_id`. A COMPLETED line holds the sent and received quantities. */
export async function createLegacyTransferLine(
    transferId: string, input: { fg_id?: string; rm_id?: string; stock_condition?: StockCondition; requested_qty: number; sent_qty?: number; received_qty?: number },
) {
    const sent = input.sent_qty ?? 0;
    return prisma.stockTransferItem.create({
        data: {
            transfer_id: transferId, stock_domain: "LEGACY", fg_id: input.fg_id ?? null, rm_id: input.rm_id ?? null,
            stock_condition: input.stock_condition ?? "GOOD", requested_qty: input.requested_qty, prepared_qty: sent, sent_qty: sent, received_qty: input.received_qty ?? 0,
        },
    });
}

export type LegacyConditionDocumentFixture = {
    document_number: string; entity_type: "FG" | "RM"; entity_id: string; location_id: string; location_type?: "WAREHOUSE" | "OUTLET";
    from_condition?: StockCondition; to_condition?: StockCondition; qty: number; occurred_on?: Date;
};

/** One POSTED legacy condition document (RECLASSIFY GOOD → REJECT by default). The cleanup removes its attachments first. */
export async function createLegacyConditionDocument(input: LegacyConditionDocumentFixture) {
    const suffix = crypto.randomUUID();
    const row = await prisma.stockConditionDocument.create({
        data: {
            slug: uid("imig-cd"), document_number: input.document_number, operation: "RECLASSIFY", entity_type: input.entity_type, entity_id: input.entity_id,
            location_type: input.location_type ?? "WAREHOUSE", location_id: input.location_id, from_condition: input.from_condition ?? "GOOD",
            to_condition: input.to_condition ?? "REJECT", qty: input.qty, occurred_on: input.occurred_on ?? new Date("2026-11-10T00:00:00.000Z"),
            reason: "imig test", posting_group_id: suffix, idempotency_scope: "imig-test", idempotency_key: crypto.randomUUID(), request_hash: "imig-hash", created_by: "imig-test",
        },
    });
    created.conditionDocument.push(row.id);
    return row;
}

export async function createLegacyAttachment(documentId: string, input: { file_key: string; deleted_at?: Date | null }) {
    return prisma.stockDocumentAttachment.create({
        data: {
            slug: uid("imig-att"), document_id: documentId, title: "Bukti", file_key: input.file_key, original_name: "bukti.pdf", mime_type: "application/pdf",
            size_bytes: 1024, uploaded_by: "imig-test", idempotency_key: crypto.randomUUID(), request_hash: "imig-hash", deleted_at: input.deleted_at ?? null,
        },
    });
}

/** Item-world rows (plan T6 AC20 and the item-world refusal tests). */
export async function createItemCategory(name: string): Promise<number> {
    const row = await prisma.itemCategory.create({ data: { slug: uid("imig-ic"), name } });
    created.itemCategory.push(row.id);
    return row.id;
}

/** CHECK items_type_fields_check: an FG item needs a size and a gender; an RM item has neither. */
export async function createItemRow(input: { sku: string; type?: ItemType; status?: ItemStatus }) {
    const type = input.type ?? "RM";
    let size_id: number | null = null;
    if (type === "FG") {
        const size = await prisma.finishGoodSize.create({ data: { size: nextSizeValue() } });
        created.size.push(size.id);
        size_id = size.id;
    }
    const row = await prisma.item.create({
        data: {
            sku: input.sku, type, name: `IMIG item ${input.sku}`, status: input.status ?? "ACTIVE",
            category_id: await createItemCategory(uid("IMIG cat")), unit_id: await fixtureUnit(),
            size_id, gender: type === "FG" ? "UNISEX" : null,
        },
    });
    created.item.push(row.id);
    return row;
}

export async function createItemMovement(itemId: string, itemType: ItemType, warehouseId: string, movementType: MovementType = "IN") {
    return prisma.itemStockMovement.create({
        data: {
            item_id: itemId, item_type: itemType, warehouse_id: warehouseId, stock_condition: "GOOD", movement_type: movementType,
            qty: 1, qty_before: 0, qty_after: 1, reason: "imig test", actor: "imig-test", posting_group_id: crypto.randomUUID(),
        },
    });
}

export async function createItemRecipe(fgItemId: string) {
    return prisma.productionRecipe.create({ data: { item_id: fgItemId, item_type: "FG", created_by: "imig-test" } });
}

export async function createItemSupplierRow(itemId: string, supplierId: number) {
    // The deferred trigger item_suppliers_one_preferred_check needs one preferred row per item.
    return prisma.itemSupplier.create({ data: { item_id: itemId, supplier_id: supplierId, unit_price: 1, currency: "IDR", is_preferred: true } });
}

export async function createItemIssuanceRow(itemId: string, itemType: ItemType, channelId: number) {
    return prisma.itemIssuance.create({ data: { item_id: itemId, item_type: itemType, channel_id: channelId, year: 2026, month: 11, qty: 1, created_by: "imig-test" } });
}

export async function createItemForecast(itemId: string) {
    const row = await prisma.forecast.create({
        data: {
            item_id: itemId, item_type: "FG", month: 1, year: 2027, base_forecast: 1, final_forecast: 1,
            forecast_for: new Date("2027-01-01T00:00:00.000Z"), generated_in: new Date("2026-12-01T00:00:00.000Z"),
        },
    });
    created.forecast.push(row.id);
    return row;
}

/**
 * The fixture owns the legacy world of the migration tests: the script reads every legacy table below, and a test needs a known
 * world. A file that ran earlier in the same process (the CI `test:serial` job, L573) can leave rows; this removes them, children first.
 */
export async function wipeLegacyWorld(): Promise<void> {
    // Only LEGACY documents: an ITEM document belongs to another test file of the shared database.
    await prisma.stockOpnameItem.deleteMany({ where: { stock_domain: "LEGACY" } });
    await prisma.stockOpname.deleteMany({ where: { stock_domain: "LEGACY" } });
    await prisma.stockTransferItem.deleteMany({ where: { stock_domain: "LEGACY" } });
    await prisma.stockTransfer.deleteMany({ where: { stock_domain: "LEGACY" } });
    // S12f: every legacy movement is history that the script copies; a movement of another file would have no item (a control total refuses it).
    await prisma.stockMovement.deleteMany({});
    // Only the documents this fixture created: a condition document of another test file stays.
    await prisma.stockDocumentAttachment.deleteMany({ where: { document_id: { in: created.conditionDocument } } });
    await prisma.stockConditionDocument.deleteMany({ where: { id: { in: created.conditionDocument } } });
    await prisma.fGRecipeItem.deleteMany({});
    await prisma.fGRecipe.deleteMany({});
    await prisma.rmAnchorGroupItem.deleteMany({});
    await prisma.rmAnchorGroup.deleteMany({});
    await prisma.supplierMaterial.deleteMany({});
    await prisma.fGIssuance.deleteMany({});
    await prisma.rMIssuance.deleteMany({});
    await prisma.fGStock.deleteMany({});
    await prisma.rMStock.deleteMany({});
    await prisma.rawMaterial.deleteMany({});
    await prisma.finishGood.deleteMany({});
    // finish_good_sizes is a shared master (items.size_id): this wipe never deletes it; the cleanup removes only `created.size`.
}

export async function cleanupLegacyFixtures(): Promise<void> {
    await wipeLegacyWorld();
    await prisma.forecast.deleteMany({ where: { id: { in: created.forecast } } });
    await prisma.itemStockMovement.deleteMany({ where: { item_id: { in: created.item } } });
    await prisma.itemStockBalance.deleteMany({ where: { item_id: { in: created.item } } });
    await prisma.itemIssuance.deleteMany({ where: { item_id: { in: created.item } } });
    await prisma.productionRecipe.deleteMany({ where: { item_id: { in: created.item } } });
    await prisma.itemSupplier.deleteMany({ where: { item_id: { in: created.item } } });
    await prisma.item.deleteMany({ where: { id: { in: created.item } } });
    await prisma.itemCategory.deleteMany({ where: { id: { in: created.itemCategory } } });
    await prisma.stockOpnameItem.deleteMany({ where: { stock_opname_id: { in: created.opname } } });
    await prisma.stockOpname.deleteMany({ where: { id: { in: created.opname } } });
    await prisma.stockTransferItem.deleteMany({ where: { transfer_id: { in: created.transfer } } });
    await prisma.stockTransfer.deleteMany({ where: { id: { in: created.transfer } } });
    await prisma.stockConditionDocument.deleteMany({ where: { id: { in: created.conditionDocument } } });
    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: { in: created.rm } } });
    await prisma.fGIssuance.deleteMany({ where: { fg_id: { in: created.fg } } });
    await prisma.rMIssuance.deleteMany({ where: { rm_id: { in: created.rm } } });
    await prisma.fGStock.deleteMany({ where: { fg_id: { in: created.fg } } });
    await prisma.rMStock.deleteMany({ where: { rm_id: { in: created.rm } } });
    await prisma.fGRecipeItem.deleteMany({ where: { fg_id: { in: created.fg } } });
    await prisma.fGRecipe.deleteMany({ where: { fg_id: { in: created.fg } } });
    await prisma.rawMaterial.deleteMany({ where: { id: { in: created.rm } } });
    await prisma.finishGood.deleteMany({ where: { id: { in: created.fg } } });
    await prisma.finishGoodSize.deleteMany({ where: { id: { in: created.size } } });
    await prisma.supplier.deleteMany({ where: { id: { in: created.supplier } } });
    await prisma.issuanceChannel.deleteMany({ where: { id: { in: created.channel } } });
    await prisma.outlet.deleteMany({ where: { id: { in: created.outlet } } });
    await prisma.warehouse.deleteMany({ where: { id: { in: created.warehouse } } });
    await prisma.finishGoodCategory.deleteMany({ where: { id: { in: created.fgCategory } } });
    await prisma.rawMatCategories.deleteMany({ where: { id: { in: created.rmCategory } } });
    await prisma.unit.deleteMany({ where: { id: { in: created.unit } } });
    sharedUnit = null;
    for (const list of Object.values(created)) list.length = 0;
}

import { Prisma, type ItemType, type WarehouseType } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { AppError, ConflictError, PayloadTooLargeError, ValidationError } from "../../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import type { WarehouseScope } from "../../warehouse.shared.js";
import {
    ACTIVE_STATUSES, assertPj, identityKey, jakartaToday, legacyLines, legacyPeriod, loadDetail, loadItemIdentities, lockOpname, monthText,
    scopedOpnameWhere, opnameNotFound, periodFits, statusConflict, summarizeItems, warehouseInvalid, type OpnameActor,
} from "../stock-opname.shared.js";
import { COUNT_CSV_MAX_BYTES, buildCountTemplate, parseCountCsv, parseCountedQty } from "./count-csv.utils.js";
import type {
    RequestSaveStockOpnameCountsDTO, ResponseStockOpnameCountsPreviewDTO, ResponseStockOpnameDTO, StockOpnameLegacyCountRowDTO,
} from "./count.schema.js";

export type CountTemplateFile = { csv: Buffer; filename: string };

const UNCOUNTED_DETAIL_MAX = 50;

const activeExists = () => new ConflictError("Gudang ini sudah punya Stock Opname aktif", "STOCK_OPNAME_ACTIVE_EXISTS");

// The item type that each Warehouse type lists at "Mulai hitung" (BR13).
const ITEM_TYPE_OF_WAREHOUSE = { FINISH_GOODS: "FG", RAW_MATERIAL: "RM" } as const satisfies Record<WarehouseType, ItemType>;

/**
 * The snapshot of an ITEM opname (BR13, BR58, N3). The caller holds the opname row FOR UPDATE and the Warehouse FOR NO KEY UPDATE,
 * so no ledger writer is in flight at this Warehouse and none can start until the commit. Lock order after that: the items, then
 * the balances, both sorted. Two reads cover every item (D09): the candidates, and their GOOD balances. One insert writes the lines.
 * A candidate is a live item of the Warehouse type, or a live item with a nonzero balance in any condition at this Warehouse.
 * The system quantity is the GOOD on hand, Dipesan included, and 0 when the item has no GOOD row.
 */
async function snapshotItemLines(tx: Prisma.TransactionClient, opnameId: string, warehouseId: string, types: WarehouseType[]): Promise<void> {
    const itemTypes = [...new Set(types.map((type) => ITEM_TYPE_OF_WAREHOUSE[type]))];
    const candidates = await tx.$queryRaw<Array<{ id: string; type: ItemType }>>`
        SELECT i.id, i.type
        FROM items i
        WHERE i.deleted_at IS NULL
          AND (i.type = ANY(${itemTypes}::"ItemType"[])
               OR EXISTS (SELECT 1 FROM item_stock_balances b WHERE b.item_id = i.id AND b.warehouse_id = ${warehouseId} AND b.qty <> 0))
        ORDER BY i.id
        FOR SHARE OF i
    `;
    if (candidates.length === 0) return;
    const balances = await tx.$queryRaw<Array<{ item_id: string; qty: Prisma.Decimal }>>`
        SELECT item_id, qty
        FROM item_stock_balances
        WHERE warehouse_id = ${warehouseId} AND stock_condition = 'GOOD'::"StockCondition" AND item_id = ANY(${candidates.map((item) => item.id)}::text[])
        ORDER BY item_id
        FOR SHARE
    `;
    const goodQty = new Map(balances.map((row) => [row.item_id, row.qty]));
    // Three array parameters, whatever the item count: no bind-value limit applies (a Warehouse can hold thousands of items).
    await tx.$executeRaw`
        INSERT INTO stock_opname_items (id, stock_opname_id, stock_domain, item_id, item_type, system_qty, created_at, updated_at)
        SELECT gen_random_uuid(), ${opnameId}::uuid, 'ITEM'::"StockDomain", c.id, c.type::"ItemType", c.qty, NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC'
        FROM unnest(
            ${candidates.map((item) => item.id)}::text[],
            ${candidates.map((item) => item.type)}::text[],
            ${candidates.map((item) => (goodQty.get(item.id) ?? new Prisma.Decimal(0)).toFixed(2))}::numeric[]
        ) AS c(id, type, qty)
    `;
}

// "Mulai hitung" (BR6-BR9). Lock order (flow.md): opname row FOR UPDATE, Warehouse FOR NO KEY UPDATE, then the items.
// The Warehouse lock waits for every posting that holds the share lock and blocks new ones until it commits:
// a writer either committed before the snapshot (and is in it) or sees the active row at its freeze guard (AB3).
// A LEGACY opname takes the monthly snapshot of the old stock. An ITEM opname takes the item snapshot at the cutoff
// `started_at`, with no month and no period check (flow.md → Cutoff and snapshot).
export const start = async (slug: string, actor: OpnameActor, scope: WarehouseScope, now: Date = new Date()): Promise<ResponseStockOpnameDTO> => {
    const calendar = jakartaToday(now);
    try {
        const id = await prisma.$transaction(async (tx) => {
            const opname = await lockOpname(tx, slug, scope);
            assertPj(actor, opname);
            if (opname.status !== "PLANNED") throw statusConflict("Mulai hitung hanya untuk rencana yang belum dimulai");
            if (calendar.today < opname.scheduled_on.toISOString().slice(0, 10)) {
                throw new ConflictError("Mulai hitung belum boleh sebelum tanggal jadwal", "STOCK_OPNAME_NOT_SCHEDULED");
            }
            const isItem = opname.stock_domain === "ITEM";
            // BR3 is a LEGACY rule: an ITEM opname has no period and no month key (ADR 0023).
            if (!isItem && !periodFits(monthText(calendar.month), monthText(legacyPeriod(opname.stock_period)))) {
                throw new ConflictError("Periode stok tidak lagi sesuai bulan hitung. Ubah rencana dulu.", "STOCK_OPNAME_PERIOD_INVALID");
            }
            await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${opname.warehouse_id} FOR NO KEY UPDATE`;
            // Read after the lock: a Warehouse change that held it has committed.
            const warehouse = await tx.warehouse.findUniqueOrThrow({ where: { id: opname.warehouse_id }, select: { type: true, stock_role: true, deleted_at: true } });
            if (warehouse.deleted_at || warehouse.stock_role !== "STANDARD") throw warehouseInvalid();
            const active = await tx.stockOpname.findFirst({
                where: { warehouse_id: opname.warehouse_id, status: { in: [...ACTIVE_STATUSES] }, id: { not: opname.id } },
                select: { id: true },
            });
            if (active) throw activeExists();

            if (isItem) {
                await snapshotItemLines(tx, opname.id, opname.warehouse_id, warehouse.type);
                await tx.stockOpname.update({
                    where: { id: opname.id },
                    data: { status: "COUNTING", count_round: 1, started_by_id: actor.id, started_at: now },
                });
                return opname.id;
            }

            // BR8: the GOOD balance the ledger uses for the count month: its row, else the latest earlier row, else 0.
            // One statement per item type, no loop (D09).
            if (warehouse.type.includes("FINISH_GOODS")) {
                await tx.$executeRaw`
                    INSERT INTO stock_opname_items (id, stock_opname_id, entity_type, entity_id, system_qty, created_at, updated_at)
                    SELECT gen_random_uuid(), ${opname.id}::uuid, 'FG'::"MovementEntityType", fg.id,
                        COALESCE((
                            SELECT s.qty FROM fg_stocks s
                            WHERE s.fg_id = fg.id AND s.location_id = ${opname.warehouse_id} AND s.stock_condition = 'GOOD'::"StockCondition"
                              AND s.period_month <= ${calendar.month}::date
                            ORDER BY s.period_month DESC LIMIT 1
                        ), 0),
                        NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC'
                    FROM finish_goods fg WHERE fg.deleted_at IS NULL
                `;
            }
            if (warehouse.type.includes("RAW_MATERIAL")) {
                await tx.$executeRaw`
                    INSERT INTO stock_opname_items (id, stock_opname_id, entity_type, entity_id, system_qty, created_at, updated_at)
                    SELECT gen_random_uuid(), ${opname.id}::uuid, 'RM'::"MovementEntityType", rm.id,
                        COALESCE((
                            SELECT s.qty FROM rm_stocks s
                            WHERE s.rm_id = rm.id AND s.location_id = ${opname.warehouse_id} AND s.stock_condition = 'GOOD'::"StockCondition"
                              AND s.period_month <= ${calendar.month}::date
                            ORDER BY s.period_month DESC LIMIT 1
                        ), 0),
                        NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC'
                    FROM raw_materials rm WHERE rm.deleted_at IS NULL
                `;
            }
            // The partial unique index (BR6) is the backstop of the check above.
            await tx.stockOpname.update({
                where: { id: opname.id },
                data: { status: "COUNTING", count_month: calendar.month, count_round: 1, started_by_id: actor.id, started_at: now },
            });
            return opname.id;
        }, { maxWait: 10_000, timeout: 30_000 });
        return await loadDetail(prisma, id);
    } catch (err) {
        if (!(err instanceof AppError) && isPrismaUniqueError(err)) throw activeExists();
        throw err;
    }
};

// The body is one union of a LEGACY and an ITEM branch since S7c2 (ARC decisions 3, 5). A LEGACY opname takes the LEGACY rows
// and no `reason` or `idempotency_key`; anything else is a 422. The ITEM branch comes with its own task.
function legacyCountRows(data: RequestSaveStockOpnameCountsDTO): StockOpnameLegacyCountRowDTO[] {
    const rows = data.items.filter((row): row is StockOpnameLegacyCountRowDTO => "item_id" in row);
    const extra = ("reason" in data && data.reason !== undefined) || ("idempotency_key" in data && data.idempotency_key !== undefined);
    if (rows.length !== data.items.length || extra) {
        throw new ValidationError("Body hitungan tidak sesuai dengan stock opname ini", [{ path: ["items"], message: "Body hitungan tidak sesuai" }]);
    }
    return rows;
}

// Save counted quantities (BR11, BR12). The last value of an item wins; the screen and the CSV use this one write.
export const saveCounts = async (slug: string, data: RequestSaveStockOpnameCountsDTO, actor: OpnameActor, scope: WarehouseScope): Promise<ResponseStockOpnameDTO> => {
    const id = await prisma.$transaction(async (tx) => {
        const opname = await lockOpname(tx, slug, scope);
        assertPj(actor, opname);
        if (opname.status !== "COUNTING") throw statusConflict("Hitungan hanya dapat disimpan saat status Sedang dihitung");
        const rows = legacyCountRows(data);
        const known = await tx.stockOpnameItem.findMany({
            where: { stock_opname_id: opname.id, id: { in: rows.map((row) => row.item_id) } },
            select: { id: true, entity_type: true },
        });
        const typeById = new Map(known.map((item) => [item.id, item.entity_type]));
        const unknown = rows.filter((row) => typeById.get(row.item_id) !== row.entity_type);
        if (unknown.length > 0) {
            throw new ValidationError("Ada item yang bukan bagian dari stock opname ini", unknown.map((row) => ({ path: ["items", row.item_id], message: "Item tidak dikenal" })), 422, "STOCK_OPNAME_ITEM_UNKNOWN");
        }
        await tx.$executeRaw`
            UPDATE stock_opname_items AS item
            SET counted_qty = counted.qty, counted_by_id = ${actor.id}, counted_at = NOW() AT TIME ZONE 'UTC', updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(rows.map((row) => Prisma.sql`(${row.item_id}::uuid, ${new Prisma.Decimal(row.counted_qty).toFixed(2)}::numeric)`))}) AS counted(id, qty)
            WHERE item.id = counted.id AND item.stock_opname_id = ${opname.id}::uuid
        `;
        return opname.id;
    });
    return loadDetail(prisma, id);
};

// The template shows only a SKU and an empty count cell. RM items without a barcode stay on screen.
export const countTemplate = async (slug: string, scope: WarehouseScope): Promise<CountTemplateFile> => {
    const opname = await prisma.stockOpname.findFirst({ where: scopedOpnameWhere(slug, scope), select: { id: true, status: true, document_number: true } });
    if (!opname) throw opnameNotFound();
    if (opname.status !== "COUNTING") throw statusConflict("Template hitungan hanya tersedia saat status Sedang dihitung");
    const items = legacyLines(await prisma.stockOpnameItem.findMany({ where: { stock_opname_id: opname.id }, select: { id: true, entity_type: true, entity_id: true } }));
    const identities = await loadItemIdentities(prisma, items);
    const rows = items
        .map((item) => ({ sku: identities.get(identityKey(item))?.code.trim() ?? "" }))
        .filter((row) => row.sku !== "")
        .sort((left, right) => left.sku.localeCompare(right.sku));
    return { csv: buildCountTemplate(rows), filename: `${opname.document_number}-template-hitungan.csv` };
};

// CSV preview: parses in memory and writes nothing (AC16). "Terapkan" sends the valid rows to saveCounts.
export const previewCounts = async (slug: string, file: Buffer, actor: OpnameActor, scope: WarehouseScope): Promise<ResponseStockOpnameCountsPreviewDTO> => {
    if (file.length > COUNT_CSV_MAX_BYTES) throw new PayloadTooLargeError("Ukuran file melebihi 1 MB");
    const opname = await prisma.stockOpname.findFirst({ where: scopedOpnameWhere(slug, scope), select: { id: true, status: true, pj_account_id: true } });
    if (!opname) throw opnameNotFound();
    assertPj(actor, opname);
    if (opname.status !== "COUNTING") throw statusConflict("Unggah hitungan hanya saat status Sedang dihitung");
    const parsed = parseCountCsv(file);
    const items = legacyLines(await prisma.stockOpnameItem.findMany({ where: { stock_opname_id: opname.id }, select: { id: true, entity_type: true, entity_id: true } }));
    const identities = await loadItemIdentities(prisma, items);
    const byId = new Map(items.map((item) => [item.id, item]));
    // Legacy codes use type plus exact value. New SKUs trim both sides and must remain unambiguous.
    const byCode = new Map<string, (typeof items)[number] | null>();
    const bySku = new Map<string, (typeof items)[number] | null>();
    for (const item of items) {
        const code = identities.get(identityKey(item))?.code ?? "";
        if (code !== "") {
            const key = `${item.entity_type}|${code}`;
            byCode.set(key, byCode.has(key) ? null : item);
        }
        const sku = code.trim();
        if (sku !== "") bySku.set(sku, bySku.has(sku) ? null : item);
    }

    const rejected: ResponseStockOpnameCountsPreviewDTO["rejected"] = [];
    const lastByItem = new Map<string, { line: number; code: string; item: (typeof items)[number]; qty: number }>();
    for (const row of parsed) {
        // An empty count cell means "not counted yet": neither valid nor rejected.
        if (row.counted_qty === "") continue;
        let item: (typeof items)[number] | null | undefined;
        if (row.format === "sku") {
            if (row.sku === "") {
                rejected.push({ line: row.line, code: row.code, reason: "SKU kosong. Isi SKU dari template." });
                continue;
            }
            item = bySku.get(row.sku.trim());
            if (item === null) {
                rejected.push({ line: row.line, code: row.code, reason: "SKU tidak unik setelah spasi dihapus. Periksa SKU pada template." });
                continue;
            }
            if (!item) {
                rejected.push({ line: row.line, code: row.code, reason: "SKU tidak ditemukan di Stock Opname ini. Cocokkan dengan template dan simpan sebagai teks di Excel." });
                continue;
            }
        } else if (row.entity_type !== "FG" && row.entity_type !== "RM") {
            rejected.push({ line: row.line, code: row.code, reason: "entity_type harus FG atau RM" });
            continue;
        } else {
            if (row.item_id !== "") {
                item = byId.get(row.item_id);
                if (!item || item.entity_type !== row.entity_type) {
                    rejected.push({ line: row.line, code: row.code, reason: "item_id tidak ada di stock opname ini" });
                    continue;
                }
            } else if (row.code === "") {
                rejected.push({ line: row.line, code: row.code, reason: "Kode kosong. Isi kolom item_id" });
                continue;
            } else {
                item = byCode.get(`${row.entity_type}|${row.code}`);
                if (item === null) {
                    rejected.push({ line: row.line, code: row.code, reason: "Kode tidak unik. Isi kolom item_id" });
                    continue;
                }
                if (!item) {
                    rejected.push({ line: row.line, code: row.code, reason: "Kode tidak ada di stock opname ini" });
                    continue;
                }
            }
        }
        const qty = parseCountedQty(item.entity_type, row.counted_qty);
        if ("reason" in qty) {
            rejected.push({ line: row.line, code: row.code, reason: qty.reason });
            continue;
        }
        // The last valid row for an item wins; invalid quantities do not replace a valid count (legacy behavior).
        const earlier = lastByItem.get(item.id);
        if (earlier) rejected.push({ line: earlier.line, code: earlier.code, reason: "duplikat" });
        lastByItem.set(item.id, { line: row.line, code: row.format === "sku" ? identities.get(identityKey(item))?.code ?? row.code : row.code, item, qty: qty.qty });
    }
    const valid = [...lastByItem.values()]
        .sort((left, right) => left.line - right.line)
        .map(({ item, code, qty }) => ({ item_id: item.id, entity_type: item.entity_type, code, counted_qty: qty }));
    rejected.sort((left, right) => left.line - right.line);
    return { valid, valid_count: valid.length, rejected };
};

// "Selesai hitung" (BR13-BR17): every item counted; the result decides COUNTED or WAITING_APPROVAL.
export const finish = async (slug: string, actor: OpnameActor, scope: WarehouseScope, now: Date = new Date()): Promise<ResponseStockOpnameDTO> => {
    const id = await prisma.$transaction(async (tx) => {
        const opname = await lockOpname(tx, slug, scope);
        assertPj(actor, opname);
        if (opname.status !== "COUNTING") throw statusConflict("Selesai hitung hanya saat status Sedang dihitung");
        const items = legacyLines(await tx.stockOpnameItem.findMany({ where: { stock_opname_id: opname.id }, select: { entity_type: true, entity_id: true, system_qty: true, counted_qty: true } }));
        const uncounted = items.filter((item) => item.counted_qty === null);
        if (uncounted.length > 0) {
            const identities = await loadItemIdentities(tx, uncounted);
            const names = uncounted.map((item) => ({ code: identities.get(identityKey(item))?.code ?? "", name: identities.get(identityKey(item))?.name ?? "" }));
            throw new ValidationError(
                `${uncounted.length} item belum dihitung`,
                names.slice(0, UNCOUNTED_DETAIL_MAX).map((item) => ({ path: ["items", item.code], message: `${item.code} ${item.name} belum dihitung` })),
                422,
                "STOCK_OPNAME_UNCOUNTED",
            );
        }
        const summary = summarizeItems(items, opname.tolerance_pct);
        await tx.stockOpname.update({
            where: { id: opname.id },
            data: { status: summary.outside_count > 0 ? "WAITING_APPROVAL" : "COUNTED", finished_at: now },
        });
        return opname.id;
    });
    return loadDetail(prisma, id);
};

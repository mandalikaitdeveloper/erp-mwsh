import { Prisma, type ItemType, type StockOpnameStatus, type WarehouseType } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { AppError, BadRequestError, ConflictError, NotFoundError, PayloadTooLargeError, ValidationError } from "../../../../../lib/errors.js";
import { isPrismaUniqueError, isPrismaUniqueErrorOn } from "../../../../../lib/prisma-errors.js";
import { stockRequestHash } from "../../../../../lib/stock-ledger.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import type { WarehouseScope } from "../../warehouse.shared.js";
import {
    ACTIVE_STATUSES, FG_WHOLE_MESSAGE, accountName, assertItemDomain, assertPj, idempotencyConflict, identityKey, isActiveStatus,
    isFractionalFgCount, isOpnameWarehouseRole, isResultHidden, itemLineRowOf, jakartaToday, legacyLines, legacyPeriod, likeEscape, loadDetail, loadItemIdentities, lockOpname,
    monthText, opnameNotFound, periodFits, quantityText, scopedOpnameWhere, statusConflict, summarizeItems, toCorrectionResponse,
    toItemLineResponse, warehouseInvalid, type ItemLineRow, type OpnameActor, type OpnameClient,
} from "../stock-opname.shared.js";
import { ITEM_STOCK_GROUP_JOINS, itemStockGroupOrder } from "../../stock/stock-read.shared.js";
import { COUNT_CSV_MAX_BYTES, buildCountTemplate, parseCountCsv, parseCountedQty, parseItemCountCsv, type ParsedCountRow } from "./count-csv.utils.js";
import type {
    QueryStockOpnameCorrectionDTO, QueryStockOpnameItemOptionDTO, RequestAddStockOpnameItemDTO, RequestSaveStockOpnameCountsDTO,
    RequestSaveStockOpnameItemCountsDTO, RequestStockOpnameCorrectionsDTO, ResponseAddStockOpnameItemDTO,
    ResponseStockOpnameCorrectionListDTO, ResponseStockOpnameCorrectionsDTO, ResponseStockOpnameCountsPreviewDTO, ResponseStockOpnameDTO,
    ResponseStockOpnameItemOptionDTO, StockOpnameLegacyCountRowDTO,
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
 * An empty `types` list (the QC Warehouse, BR49) leaves the second kind only.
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
// The cutoff is read after the Warehouse lock (BR58). A writer that committed before the lock is in the snapshot, and its
// movement `created_at` is earlier than the cutoff. `now` is a test clock: it replaces the cutoff and the calendar day.
export const start = async (slug: string, actor: OpnameActor, scope: WarehouseScope, now?: Date): Promise<ResponseStockOpnameDTO> => {
    const calendar = jakartaToday(now ?? new Date());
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
            const cutoff = now ?? new Date();
            // Read after the lock: a Warehouse change that held it has committed.
            const warehouse = await tx.warehouse.findUniqueOrThrow({ where: { id: opname.warehouse_id }, select: { type: true, stock_role: true, deleted_at: true } });
            if (warehouse.deleted_at || !isOpnameWarehouseRole(warehouse.stock_role)) throw warehouseInvalid();
            const active = await tx.stockOpname.findFirst({
                where: { warehouse_id: opname.warehouse_id, status: { in: [...ACTIVE_STATUSES] }, id: { not: opname.id } },
                select: { id: true },
            });
            if (active) throw activeExists();

            if (isItem) {
                // BR49, BR36: the type list of the QC Warehouse adds no item, so only an item with a balance there is a line.
                await snapshotItemLines(tx, opname.id, opname.warehouse_id, warehouse.stock_role === "QC_INCOMING" ? [] : warehouse.type);
                await tx.stockOpname.update({
                    where: { id: opname.id },
                    data: { status: "COUNTING", count_round: 1, started_by_id: actor.id, started_at: cutoff },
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
                data: { status: "COUNTING", count_month: calendar.month, count_round: 1, started_by_id: actor.id, started_at: cutoff },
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
// and no `reason` or `idempotency_key`; an ITEM opname takes the ITEM rows. Anything else is a 422.
const countBodyMismatch = () =>
    new ValidationError("Body hitungan tidak sesuai dengan stock opname ini", [{ path: ["items"], message: "Body hitungan tidak sesuai" }]);

function legacyCountRows(data: RequestSaveStockOpnameCountsDTO): StockOpnameLegacyCountRowDTO[] {
    const rows = data.items.filter((row): row is StockOpnameLegacyCountRowDTO => "item_id" in row);
    const extra = ("reason" in data && data.reason !== undefined) || ("idempotency_key" in data && data.idempotency_key !== undefined);
    if (rows.length !== data.items.length || extra) throw countBodyMismatch();
    return rows;
}

const isItemCounts = (data: RequestSaveStockOpnameCountsDTO): data is RequestSaveStockOpnameItemCountsDTO => data.items.every((row) => "line_id" in row);

// ─── ITEM lines: shared helpers of count save, add item, and corrections (S7c2) ──────
type LockedOpname = Awaited<ReturnType<typeof lockOpname>>;
type CountRow = { line_id: string; counted_qty: number };
type RowError = { path: Array<string | number>; message: string };

const rowError = (path: Array<string | number>, message: string): RowError => ({ path, message });
const reasonRequired = () => new ValidationError("Alasan koreksi wajib diisi", [rowError(["reason"], "Alasan koreksi wajib diisi")]);
const keyRequired = () => new ValidationError("Idempotency key wajib diisi untuk koreksi", [rowError(["idempotency_key"], "Idempotency key wajib diisi untuk koreksi")]);
const itemExists = () => new ConflictError("Item sudah menjadi baris stock opname ini", "STOCK_OPNAME_ITEM_EXISTS");

/**
 * Lock level 3 of an ITEM count write: the lines of this opname in id order, joined with their items. A line id of another opname
 * is not returned, so a caller can never touch it (IDOR). The opname row lock already serializes every writer of these lines.
 */
async function lockItemLines(tx: OpnameClient, opnameId: string, lineIds: string[]): Promise<ItemLineRow[]> {
    return tx.$queryRaw<ItemLineRow[]>`
        SELECT line.id, line.item_id, line.item_type, i.sku, i.name, line.system_qty, line.counted_qty, line.initial_counted_qty, line.counted_at
        FROM stock_opname_items AS line
        JOIN items AS i ON i.id = line.item_id
        WHERE line.stock_opname_id = ${opnameId}::uuid AND line.id = ANY(${lineIds}::uuid[])
        ORDER BY line.id
        FOR UPDATE OF line
    `;
}

// One statement writes the counts of every changed line (D09).
async function writeItemCounts(tx: OpnameClient, opnameId: string, actorId: string, rows: Array<{ id: string; qty: Prisma.Decimal }>): Promise<void> {
    if (rows.length === 0) return;
    await tx.$executeRaw`
        UPDATE stock_opname_items AS line
        SET counted_qty = counted.qty, counted_by_id = ${actorId}, counted_at = NOW() AT TIME ZONE 'UTC', updated_at = NOW() AT TIME ZONE 'UTC'
        FROM (VALUES ${Prisma.join(rows.map((row) => Prisma.sql`(${row.id}::uuid, ${quantityText(row.qty)}::numeric)`))}) AS counted(id, qty)
        WHERE line.id = counted.id AND line.stock_opname_id = ${opnameId}::uuid
    `;
}

// The hash covers the actor, as the post and approve hashes do (S11). The lines sort by id, so the order of the request does not matter.
function countsHash(slug: string, action: string, actorId: string, reason: string, rows: CountRow[]): string {
    const lines = [...rows].sort((left, right) => (left.line_id < right.line_id ? -1 : 1)).map((row) => `${row.line_id}:${quantityText(row.counted_qty)}`).join("|");
    return stockRequestHash({ slug, action, actor_id: actorId, reason, lines });
}

/**
 * Serializes every writer of one correction key, across opnames (S11, T08, D12; be r1 B5-F2). The opname row lock covers only one
 * opname, so two opnames could both read "no row for this key" and both write. The transaction-scoped advisory lock comes after the
 * opname row lock and before the key read: the second writer waits, then reads the first one's rows and answers a replay or 409.
 * The namespace in the text keeps the key out of the other advisory locks of the API.
 */
async function lockCorrectionKey(tx: OpnameClient, key: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`opname-correction:${key}`}::text, 0))`;
}

/** The stored rows of one key, or null. A key on another opname, or with another payload or actor, is a conflict (S11, T08). */
async function findCorrectionReplay(tx: OpnameClient, opnameId: string, key: string, requestHash: string) {
    const rows = await tx.stockOpnameCountCorrection.findMany({
        where: { idempotency_key: key },
        include: { stock_opname_item: { select: { item: { select: { sku: true, name: true } } } } },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
    });
    if (rows.length === 0) return null;
    if (rows.some((row) => row.stock_opname_id !== opnameId || row.request_hash !== requestHash)) throw idempotencyConflict();
    return rows;
}

/** The account snapshot of a correction row: the name stays when the account changes (data.md → Corrections). */
async function actorSnapshot(tx: OpnameClient, actor: OpnameActor): Promise<{ id: string; email: string; name: string }> {
    const account = await tx.account.findUnique({ where: { id: actor.id }, select: { email: true, user: { select: { first_name: true, last_name: true } } } });
    return { id: actor.id, email: account?.email ?? actor.email, name: account ? accountName(account) : actor.email };
}

/** BR17, BR59: after a count changed in COUNTED or WAITING_APPROVAL, the tolerance decides the status again. Other statuses keep theirs. */
async function settleItemStatus(tx: OpnameClient, opname: { id: string; status: StockOpnameStatus; tolerance_pct: Prisma.Decimal }): Promise<StockOpnameStatus> {
    if (opname.status !== "COUNTED" && opname.status !== "WAITING_APPROVAL") return opname.status;
    const lines = await tx.stockOpnameItem.findMany({ where: { stock_opname_id: opname.id }, select: { system_qty: true, counted_qty: true } });
    const next = summarizeItems(lines, opname.tolerance_pct).outside_count > 0 ? "WAITING_APPROVAL" : "COUNTED";
    if (next !== opname.status) await tx.stockOpname.update({ where: { id: opname.id }, data: { status: next } });
    return next;
}

// Count save of an ITEM opname (BR11, BR12, BR59). Round 1 changes no history. A changed line that has an initial count
// (a returned round) is a correction: it needs the shared reason and the key, and writes one correction row.
// It answers `true` for a replay of a stored correction key: nothing is written, and the controller writes no second log (S11).
async function saveItemCounts(tx: OpnameClient, opname: LockedOpname, data: RequestSaveStockOpnameCountsDTO, actor: OpnameActor): Promise<boolean> {
    if (!isItemCounts(data)) throw countBodyMismatch();
    const requestHash = countsHash(opname.slug, "opname-count-save", actor.id, data.reason ?? "", data.items);
    // The replay is read before the status guard: a later status change must not hide the first result (L232).
    if (data.idempotency_key) {
        await lockCorrectionKey(tx, data.idempotency_key);
        if (await findCorrectionReplay(tx, opname.id, data.idempotency_key, requestHash)) return true;
    }
    if (opname.status !== "COUNTING") throw statusConflict("Hitungan hanya dapat disimpan saat status Sedang dihitung");

    const lines = await lockItemLines(tx, opname.id, data.items.map((row) => row.line_id));
    const byId = new Map(lines.map((line) => [line.id, line]));
    const unknown = data.items.filter((row) => !byId.has(row.line_id));
    if (unknown.length > 0) {
        throw new ValidationError("Ada baris yang bukan bagian dari stock opname ini", unknown.map((row) => rowError(["items", row.line_id], "Baris tidak dikenal")), 422, "STOCK_OPNAME_ITEM_UNKNOWN");
    }
    const fractions = data.items.filter((row) => isFractionalFgCount(byId.get(row.line_id)!.item_type, row.counted_qty));
    if (fractions.length > 0) throw new ValidationError("Qty FG harus bilangan bulat", fractions.map((row) => rowError(["items", row.line_id, "counted_qty"], FG_WHOLE_MESSAGE)));

    const changed = data.items
        .map((row) => ({ line: byId.get(row.line_id)!, qty: new Prisma.Decimal(row.counted_qty) }))
        .filter(({ line, qty }) => line.counted_qty === null || !line.counted_qty.equals(qty));
    const corrections = changed.filter(({ line }) => line.initial_counted_qty !== null && line.counted_qty !== null);
    if (corrections.length > 0) {
        if (!data.reason) throw reasonRequired();
        if (!data.idempotency_key) throw keyRequired();
        const author = await actorSnapshot(tx, actor);
        await tx.stockOpnameCountCorrection.createMany({
            data: corrections.map(({ line, qty }) => ({
                stock_opname_id: opname.id, stock_opname_item_id: line.id, before_qty: line.counted_qty!, corrected_qty: qty, reason: data.reason!,
                actor_id: author.id, actor_email: author.email, actor_name: author.name, idempotency_key: data.idempotency_key!, request_hash: requestHash,
            })),
        });
    }
    await writeItemCounts(tx, opname.id, actor.id, changed.map(({ line, qty }) => ({ id: line.id, qty })));
    return false;
}

// Save counted quantities (BR11, BR12). The last value of an item wins; the screen and the CSV use this one write.
// `replayed` is true for a replay of a stored correction key: the controller then writes no second activity log (S11).
export type SaveCountsOutcome = { result: ResponseStockOpnameDTO; replayed: boolean };

export const saveCountsWithReplay = async (slug: string, data: RequestSaveStockOpnameCountsDTO, actor: OpnameActor, scope: WarehouseScope): Promise<SaveCountsOutcome> => {
    const saved = await prisma.$transaction(async (tx) => {
        const opname = await lockOpname(tx, slug, scope);
        assertPj(actor, opname);
        if (opname.stock_domain === "ITEM") {
            return { id: opname.id, replayed: await saveItemCounts(tx, opname, data, actor) };
        }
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
        return { id: opname.id, replayed: false };
    });
    return { result: await loadDetail(prisma, saved.id), replayed: saved.replayed };
};

// The detail only, for a caller that has no activity log to skip (the service tests and the CSV apply tests).
export const saveCounts = async (slug: string, data: RequestSaveStockOpnameCountsDTO, actor: OpnameActor, scope: WarehouseScope): Promise<ResponseStockOpnameDTO> =>
    (await saveCountsWithReplay(slug, data, actor, scope)).result;

// The template shows only a SKU and an empty count cell. RM items without a barcode stay on screen.
export const countTemplate = async (slug: string, scope: WarehouseScope): Promise<CountTemplateFile> => {
    const opname = await prisma.stockOpname.findFirst({ where: scopedOpnameWhere(slug, scope), select: { id: true, status: true, document_number: true, stock_domain: true } });
    if (!opname) throw opnameNotFound();
    if (opname.status !== "COUNTING") throw statusConflict("Template hitungan hanya tersedia saat status Sedang dihitung");
    if (opname.stock_domain === "ITEM") {
        // BR64: the rows follow the group order of the item table. One statement reads them (D09).
        const skus = await prisma.$queryRaw<Array<{ sku: string }>>`
            SELECT i.sku
            FROM stock_opname_items AS line
            JOIN items AS i ON i.id = line.item_id
            ${ITEM_STOCK_GROUP_JOINS}
            WHERE line.stock_opname_id = ${opname.id}::uuid
            ORDER BY ${itemStockGroupOrder("asc")}
        `;
        return { csv: buildCountTemplate(skus), filename: `${opname.document_number}-template-hitungan.csv` };
    }
    const items = legacyLines(await prisma.stockOpnameItem.findMany({ where: { stock_opname_id: opname.id }, select: { id: true, entity_type: true, entity_id: true } }));
    const identities = await loadItemIdentities(prisma, items);
    const rows = items
        .map((item) => ({ sku: identities.get(identityKey(item))?.code.trim() ?? "" }))
        .filter((row) => row.sku !== "")
        .sort((left, right) => left.sku.localeCompare(right.sku));
    return { csv: buildCountTemplate(rows), filename: `${opname.document_number}-template-hitungan.csv` };
};

/**
 * Preview of an ITEM opname (BR62): each row is keyed by SKU among the lines of this opname, so a SKU of another opname or of an
 * item that is no line is a row error (IDOR). An empty count cell is skipped. The last valid row of a SKU wins; the earlier one
 * is rejected as "duplikat". Writes nothing: "Terapkan" sends the valid rows to saveCounts, which owns the reason and the key.
 */
async function previewItemCounts(opnameId: string, parsed: ParsedCountRow[]): Promise<ResponseStockOpnameCountsPreviewDTO> {
    const lines = await prisma.stockOpnameItem.findMany({
        where: { stock_opname_id: opnameId },
        select: { id: true, item_type: true, item: { select: { sku: true } } },
    });
    const bySku = new Map<string, { id: string; item_type: ItemType; sku: string }>();
    for (const line of lines) {
        if (line.item_type !== null && line.item !== null) bySku.set(line.item.sku.trim(), { id: line.id, item_type: line.item_type, sku: line.item.sku });
    }

    const rejected: Array<{ line: number; sku: string; reason: string }> = [];
    const lastByLine = new Map<string, { line: number; line_id: string; sku: string; counted_qty: number }>();
    for (const row of parsed) {
        if (row.counted_qty === "") continue;
        if (row.sku === "") {
            rejected.push({ line: row.line, sku: row.sku, reason: "SKU kosong. Isi SKU dari template." });
            continue;
        }
        const line = bySku.get(row.sku.trim());
        if (!line) {
            rejected.push({ line: row.line, sku: row.sku, reason: "SKU tidak ditemukan di Stock Opname ini. Cocokkan dengan template dan simpan sebagai teks di Excel." });
            continue;
        }
        const qty = parseCountedQty(line.item_type, row.counted_qty);
        if ("reason" in qty) {
            rejected.push({ line: row.line, sku: row.sku, reason: qty.reason });
            continue;
        }
        const earlier = lastByLine.get(line.id);
        if (earlier) rejected.push({ line: earlier.line, sku: earlier.sku, reason: "duplikat" });
        lastByLine.set(line.id, { line: row.line, line_id: line.id, sku: line.sku, counted_qty: qty.qty });
    }
    const valid = [...lastByLine.values()].sort((left, right) => left.line - right.line).map(({ line_id, sku, counted_qty }) => ({ line_id, sku, counted_qty }));
    rejected.sort((left, right) => left.line - right.line);
    return { valid, valid_count: valid.length, rejected };
}

// CSV preview: parses in memory and writes nothing (AC16). "Terapkan" sends the valid rows to saveCounts.
export const previewCounts = async (slug: string, file: Buffer, actor: OpnameActor, scope: WarehouseScope): Promise<ResponseStockOpnameCountsPreviewDTO> => {
    if (file.length > COUNT_CSV_MAX_BYTES) throw new PayloadTooLargeError("Ukuran file melebihi 1 MB");
    const opname = await prisma.stockOpname.findFirst({ where: scopedOpnameWhere(slug, scope), select: { id: true, status: true, pj_account_id: true, stock_domain: true } });
    if (!opname) throw opnameNotFound();
    assertPj(actor, opname);
    if (opname.status !== "COUNTING") throw statusConflict("Unggah hitungan hanya saat status Sedang dihitung");
    if (opname.stock_domain === "ITEM") return previewItemCounts(opname.id, parseItemCountCsv(file));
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

// "Selesai hitung" of an ITEM opname (BR59): every line is counted, the initial count is fixed where it is still null, and the
// tolerance decides the status. A second finish after a return keeps the first initial count.
async function finishItemLines(tx: OpnameClient, opname: LockedOpname, now: Date): Promise<void> {
    const lines = await tx.stockOpnameItem.findMany({
        where: { stock_opname_id: opname.id },
        select: { system_qty: true, counted_qty: true, item: { select: { sku: true, name: true } } },
    });
    const uncounted = lines.filter((line) => line.counted_qty === null);
    if (uncounted.length > 0) {
        throw new ValidationError(
            `${uncounted.length} item belum dihitung`,
            uncounted.slice(0, UNCOUNTED_DETAIL_MAX).map((line) => rowError(["items", line.item?.sku ?? ""], `${line.item?.sku ?? ""} ${line.item?.name ?? ""} belum dihitung`)),
            422,
            "STOCK_OPNAME_UNCOUNTED",
        );
    }
    await tx.$executeRaw`
        UPDATE stock_opname_items
        SET initial_counted_qty = counted_qty, updated_at = NOW() AT TIME ZONE 'UTC'
        WHERE stock_opname_id = ${opname.id}::uuid AND initial_counted_qty IS NULL
    `;
    const summary = summarizeItems(lines, opname.tolerance_pct);
    await tx.stockOpname.update({ where: { id: opname.id }, data: { status: summary.outside_count > 0 ? "WAITING_APPROVAL" : "COUNTED", finished_at: now } });
}

// "Selesai hitung" (BR13-BR17): every item counted; the result decides COUNTED or WAITING_APPROVAL.
export const finish = async (slug: string, actor: OpnameActor, scope: WarehouseScope, now: Date = new Date()): Promise<ResponseStockOpnameDTO> => {
    const id = await prisma.$transaction(async (tx) => {
        const opname = await lockOpname(tx, slug, scope);
        assertPj(actor, opname);
        if (opname.status !== "COUNTING") throw statusConflict("Selesai hitung hanya saat status Sedang dihitung");
        if (opname.stock_domain === "ITEM") {
            await finishItemLines(tx, opname, now);
            return opname.id;
        }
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

// ─── Add item, item options, corrections (S7c2, ITEM opname only) ───────
/** A write answer with the document number, so the controller writes its activity log without a second read. */
export type OpnameOutcome<T> = { result: T; document_number: string };

const GOOD_AT_WAREHOUSE = "GOOD" as const;

/** The add-item answer: the stored line with the current status. The mask follows the opname as it is now (L414). */
async function addItemResult(tx: OpnameClient, opnameId: string, lineId: string, replayed: boolean): Promise<ResponseAddStockOpnameItemDTO> {
    const [opname, line] = await Promise.all([
        tx.stockOpname.findUniqueOrThrow({ where: { id: opnameId }, select: { status: true, count_round: true, finished_at: true, tolerance_pct: true } }),
        tx.stockOpnameItem.findUniqueOrThrow({
            where: { id: lineId },
            select: { id: true, item_id: true, item_type: true, system_qty: true, counted_qty: true, initial_counted_qty: true, counted_at: true, item: { select: { sku: true, name: true } } },
        }),
    ]);
    return { item: toItemLineResponse(itemLineRowOf(line), opname.tolerance_pct, isResultHidden(opname)), status: opname.status, replayed };
}

// Add one active item as a line with a required count (BR13; AC15, AC34). Lock order: the opname row, then the item row
// (FOR SHARE, so no trash runs meanwhile). No balance is written, so the Warehouse lock is not needed.
export const addItem = async (slug: string, data: RequestAddStockOpnameItemDTO, actor: OpnameActor, scope: WarehouseScope): Promise<OpnameOutcome<ResponseAddStockOpnameItemDTO>> => {
    const requestHash = stockRequestHash({ slug, action: "opname-add-item", actor_id: actor.id, item_id: data.item_id, counted_qty: quantityText(data.counted_qty) });
    try {
        return await prisma.$transaction(async (tx) => {
            const opname = await lockOpname(tx, slug, scope);
            assertItemDomain(opname);
            assertPj(actor, opname);
            // The replay is read before the status guard: a later status change must not hide the first result (S11, L232).
            const stored = await tx.stockOpnameItem.findUnique({ where: { add_idempotency_key: data.idempotency_key }, select: { id: true, stock_opname_id: true, add_request_hash: true } });
            if (stored) {
                if (stored.stock_opname_id !== opname.id || stored.add_request_hash !== requestHash) throw idempotencyConflict();
                return { result: await addItemResult(tx, opname.id, stored.id, true), document_number: opname.document_number };
            }
            if (!isActiveStatus(opname.status)) throw statusConflict("Tambah barang hanya saat status Sedang dihitung, Selesai dihitung, atau Menunggu persetujuan");

            const [item] = await tx.$queryRaw<Array<{ id: string; type: ItemType; deleted_at: Date | null }>>`
                SELECT id, type, deleted_at FROM items WHERE id = ${data.item_id} FOR SHARE
            `;
            if (!item) throw new NotFoundError("Item tidak ditemukan");
            if (item.deleted_at) throw new BadRequestError("Item ada di Sampah dan tidak dapat ditambahkan", "STOCK_OPNAME_ITEM_INVALID");
            if (await tx.stockOpnameItem.count({ where: { stock_opname_id: opname.id, item_id: item.id } }) > 0) throw itemExists();
            if (isFractionalFgCount(item.type, data.counted_qty)) throw new ValidationError(FG_WHOLE_MESSAGE, [rowError(["counted_qty"], FG_WHOLE_MESSAGE)]);

            // The Warehouse is frozen while this opname is active (BR8, BR30): no ledger writer changes `qty` there. So the GOOD on hand
            // read now equals the cutoff value, and the system quantity needs no history read. An item without a GOOD row has 0.
            const good = await tx.itemStockBalance.findUnique({
                where: { item_id_warehouse_id_stock_condition: { item_id: item.id, warehouse_id: opname.warehouse_id, stock_condition: GOOD_AT_WAREHOUSE } },
                select: { qty: true },
            });
            // BR59: a line added after the first finish keeps the supplied count as its initial count. Before it, the finish sets it.
            const counted = new Prisma.Decimal(data.counted_qty);
            const line = await tx.stockOpnameItem.create({
                data: {
                    stock_opname_id: opname.id, stock_domain: "ITEM", item_id: item.id, item_type: item.type,
                    system_qty: good?.qty ?? new Prisma.Decimal(0), counted_qty: counted, initial_counted_qty: opname.finished_at === null ? null : counted,
                    counted_by_id: actor.id, counted_at: new Date(), add_idempotency_key: data.idempotency_key, add_request_hash: requestHash,
                },
                select: { id: true },
            });
            await settleItemStatus(tx, opname);
            return { result: await addItemResult(tx, opname.id, line.id, false), document_number: opname.document_number };
        });
    } catch (err) {
        if (!(err instanceof AppError)) {
            if (isPrismaUniqueErrorOn(err, "add_idempotency_key")) throw idempotencyConflict();
            if (isPrismaUniqueError(err)) throw itemExists();
        }
        throw err;
    }
};

// Active items that are not a line yet, with the GOOD on hand (equals the cutoff value while the Warehouse is frozen). While the
// result is hidden, `cutoff_good_qty` is null (L414). The key is the write key, with scope; the PJ is not required.
export const itemOptions = async (slug: string, query: QueryStockOpnameItemOptionDTO, scope: WarehouseScope): Promise<ResponseStockOpnameItemOptionDTO[]> => {
    const opname = await prisma.stockOpname.findFirst({
        where: scopedOpnameWhere(slug, scope),
        select: { id: true, warehouse_id: true, stock_domain: true, status: true, count_round: true, finished_at: true },
    });
    if (!opname) throw opnameNotFound();
    assertItemDomain(opname);
    if (!isActiveStatus(opname.status)) throw statusConflict("Pilihan barang hanya tersedia saat stock opname berjalan");
    const hidden = isResultHidden(opname);
    const needle = query.search ? `%${likeEscape(query.search)}%` : null;
    const rows = await prisma.$queryRaw<Array<{ id: string; sku: string; name: string; type: ItemType; good_qty: Prisma.Decimal }>>`
        SELECT i.id, i.sku, i.name, i.type, COALESCE(b.qty, 0) AS good_qty
        FROM items AS i
        LEFT JOIN item_stock_balances AS b
          ON b.item_id = i.id AND b.warehouse_id = ${opname.warehouse_id} AND b.stock_condition = 'GOOD'::"StockCondition"
        WHERE i.deleted_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM stock_opname_items AS line WHERE line.stock_opname_id = ${opname.id}::uuid AND line.item_id = i.id)
          ${needle === null ? Prisma.empty : Prisma.sql`AND (i.sku ILIKE ${needle} OR i.name ILIKE ${needle})`}
        ORDER BY i.sku ASC, i.id ASC
        LIMIT ${query.take}
    `;
    return rows.map((row) => ({ id: row.id, sku: row.sku, name: row.name, item_type: row.type, cutoff_good_qty: hidden ? null : row.good_qty.toNumber() }));
};

// Bulk correction of counted lines in COUNTED or WAITING_APPROVAL (BR59, N4). One transaction: the opname row, then the lines in id
// order. A request is all or nothing: any bad line answers 422 and writes nothing. `initial_counted_qty` never changes.
export const correct = async (slug: string, data: RequestStockOpnameCorrectionsDTO, actor: OpnameActor, scope: WarehouseScope): Promise<OpnameOutcome<ResponseStockOpnameCorrectionsDTO>> => {
    const requestHash = countsHash(slug, "opname-corrections", actor.id, data.reason, data.items);
    return prisma.$transaction(async (tx) => {
        const opname = await lockOpname(tx, slug, scope);
        assertItemDomain(opname);
        assertPj(actor, opname);
        // The replay is read before the status guard: a later status change must not hide the first result (S11, L232).
        await lockCorrectionKey(tx, data.idempotency_key);
        const replay = await findCorrectionReplay(tx, opname.id, data.idempotency_key, requestHash);
        if (replay) {
            const rows = isResultHidden(opname) ? [] : replay.map((row) => toCorrectionResponse(row, requireItem(row.stock_opname_item.item)));
            return { result: { status: opname.status, corrections: rows, replayed: true }, document_number: opname.document_number };
        }
        if (opname.status !== "COUNTED" && opname.status !== "WAITING_APPROVAL") {
            throw statusConflict("Koreksi hanya untuk stock opname yang selesai dihitung atau menunggu persetujuan");
        }

        const lines = await lockItemLines(tx, opname.id, data.items.map((row) => row.line_id));
        const byId = new Map(lines.map((line) => [line.id, line]));
        const errors: RowError[] = [];
        const changes: Array<{ line: ItemLineRow; qty: Prisma.Decimal }> = [];
        for (const row of data.items) {
            const line = byId.get(row.line_id);
            const path = ["items", row.line_id];
            if (!line) errors.push(rowError(path, "Baris tidak ditemukan di stock opname ini"));
            else if (isFractionalFgCount(line.item_type, row.counted_qty)) errors.push(rowError(path, FG_WHOLE_MESSAGE));
            else if (line.counted_qty === null) errors.push(rowError(path, "Baris belum dihitung"));
            else if (line.counted_qty.equals(row.counted_qty)) errors.push(rowError(path, "Hitungan tidak berubah"));
            else changes.push({ line, qty: new Prisma.Decimal(row.counted_qty) });
        }
        if (errors.length > 0) throw new ValidationError("Koreksi hitungan tidak valid", errors);

        const author = await actorSnapshot(tx, actor);
        const created = await tx.stockOpnameCountCorrection.createManyAndReturn({
            data: changes.map(({ line, qty }) => ({
                stock_opname_id: opname.id, stock_opname_item_id: line.id, before_qty: line.counted_qty!, corrected_qty: qty, reason: data.reason,
                actor_id: author.id, actor_email: author.email, actor_name: author.name, idempotency_key: data.idempotency_key, request_hash: requestHash,
            })),
            select: { id: true, stock_opname_item_id: true, before_qty: true, corrected_qty: true, reason: true, actor_id: true, actor_name: true, created_at: true },
        });
        await writeItemCounts(tx, opname.id, actor.id, changes.map(({ line, qty }) => ({ id: line.id, qty })));
        const status = await settleItemStatus(tx, opname);
        const order = new Map(changes.map(({ line }, index) => [line.id, index]));
        const corrections = [...created]
            .sort((left, right) => (order.get(left.stock_opname_item_id) ?? 0) - (order.get(right.stock_opname_item_id) ?? 0))
            .map((row) => toCorrectionResponse(row, byId.get(row.stock_opname_item_id)!));
        return { result: { status, corrections, replayed: false }, document_number: opname.document_number };
    });
};

const requireItem = (item: { sku: string; name: string } | null): { sku: string; name: string } => {
    if (item === null) throw new Error("A correction row has no item");
    return item;
};

// The paged history, newest first. The Warehouse scope applies; the page is empty while the result is hidden (L414).
export const listCorrections = async (slug: string, query: QueryStockOpnameCorrectionDTO, scope: WarehouseScope): Promise<ResponseStockOpnameCorrectionListDTO> => {
    const opname = await prisma.stockOpname.findFirst({
        where: scopedOpnameWhere(slug, scope),
        select: { id: true, stock_domain: true, status: true, count_round: true, finished_at: true },
    });
    if (!opname) throw opnameNotFound();
    assertItemDomain(opname);
    const { skip, take } = GetPagination(query.page, query.take);
    if (isResultHidden(opname)) return { items: [], total: 0, page: query.page, take, query };
    const where = { stock_opname_id: opname.id };
    const [total, rows] = await Promise.all([
        prisma.stockOpnameCountCorrection.count({ where }),
        prisma.stockOpnameCountCorrection.findMany({
            where,
            orderBy: [{ created_at: "desc" }, { id: "desc" }],
            skip,
            take,
            include: { stock_opname_item: { select: { item: { select: { sku: true, name: true } } } } },
        }),
    ]);
    return { items: rows.map((row) => toCorrectionResponse(row, requireItem(row.stock_opname_item.item))), total, page: query.page, take, query };
};

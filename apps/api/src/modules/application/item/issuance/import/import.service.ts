import { REPORT_MAX_ROWS } from "@erp/shared/report/report.schema";
import prisma from "../../../../../config/prisma.js";
import { ParseCSV } from "../../../../../lib/csv.js";
import { BadRequestError, NotFoundError, PayloadTooLargeError } from "../../../../../lib/errors.js";
import { assertReportSize } from "../../../../../lib/table-report.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import { escapeCell } from "../../shared/item-report.shared.js";
import type { ItemTypeValue } from "../../shared/item.shared.js";
import { assertRmIssuanceEnabledPlain } from "../internal/rm-issuance-mode.shared.js";
import { assertIssuancePeriodClosed } from "../issuance-period.shared.js";
import {
    createIssuanceImportStatus,
    ISSUANCE_IMPORT_PREVIEW_PREFIX,
    ISSUANCE_IMPORT_TTL_SECONDS,
    readIssuanceImportPreview,
    readIssuanceImportStatus,
    removeIssuanceImportStatus,
} from "./import-status.shared.js";
import {
    checkItemIssuanceImportHeaders,
    ITEM_ISSUANCE_IMPORT_MAX_BYTES,
    ITEM_ISSUANCE_IMPORT_MAX_ENTRIES,
    ITEM_ISSUANCE_IMPORT_MAX_ROWS,
    ItemIssuanceImportFgQtySchema,
    ItemIssuanceImportRmQtySchema,
    ItemIssuanceImportSkuSchema,
    ResponseItemIssuanceImportPreviewSchema,
    type ItemIssuanceImportCache,
    type ItemIssuanceImportCachedEntry,
    type ItemIssuanceImportPreviewFields,
    type QueryItemIssuanceImportTemplateDTO,
    type ResponseEnqueueItemIssuanceImportDTO,
    type ResponseItemIssuanceImportPreviewDTO,
    type ResponseItemIssuanceImportStatusDTO,
} from "./import.schema.js";
import { enqueueItemIssuanceImport } from "./queue/issuance-import.queue.js";

// Preview in the API process, execute and status around the BullMQ job (flow.md → Import).
// One service for FG and RM: the route passes the type (BR2). Controllers own the activity log (A04).

const previewExpired = () => new NotFoundError("Sesi import tidak ditemukan atau sudah kedaluwarsa", "NOT_FOUND");
const invalidCsv = (message: string) => new BadRequestError(message, "INVALID_CSV_FORMAT");

// S22, S26: a header or SKU cell can be as long as the file. A message shows its first 100 characters.
const SHOWN_MAX = 100;
const shown = (value: string): string => (value.length > SHOWN_MAX ? `${value.slice(0, SHOWN_MAX)}...` : value);

type Channel = { id: number; code: string; name: string; is_active: boolean };

const parseCsv = (buffer: Buffer): { cells: string[][]; sourceRows: number[] } => {
    const sourceRows: number[] = [];
    try {
        const cells = ParseCSV(buffer, (_cells, sourceRow) => sourceRows.push(sourceRow));
        return { cells, sourceRows };
    } catch {
        throw invalidCsv("Format CSV tidak valid");
    }
};

// BR6, BR19: a column of an unknown or inactive channel refuses the whole file, also when it holds only zeros.
const resolveColumnChannels = async (codes: string[]): Promise<Channel[]> => {
    const masters = await prisma.issuanceChannel.findMany({ select: { id: true, code: true, name: true, is_active: true } });
    const byCode = new Map<string, Channel>();
    const ambiguous = new Set<string>();
    for (const master of masters) {
        const key = master.code.trim().toUpperCase();
        if (byCode.has(key)) ambiguous.add(key);
        byCode.set(key, master);
    }
    const unknown = codes.filter((code) => !byCode.has(code));
    if (unknown.length > 0) {
        throw new BadRequestError(`Channel tidak ditemukan: ${unknown.map(shown).join(", ")}. Hapus kolomnya lalu coba lagi.`, "CHANNEL_NOT_FOUND");
    }
    const duplicate = codes.filter((code) => ambiguous.has(code));
    if (duplicate.length > 0) throw invalidCsv(`Kode channel ambigu: ${duplicate.join(", ")}`);
    const resolved = codes.map((code) => byCode.get(code)!);
    const inactive = resolved.filter((channel) => !channel.is_active);
    if (inactive.length > 0) {
        throw new BadRequestError(`Channel tidak aktif: ${inactive.map((channel) => channel.code).join(", ")}. Hapus kolomnya lalu coba lagi.`, "CHANNEL_INACTIVE");
    }
    return resolved;
};

const resolveSingleChannel = async (code: string): Promise<Channel> => {
    const channel = await prisma.issuanceChannel.findUnique({ where: { code }, select: { id: true, code: true, name: true, is_active: true } });
    if (!channel) throw new BadRequestError("Channel pengeluaran tidak ditemukan", "CHANNEL_NOT_FOUND");
    if (!channel.is_active) throw new BadRequestError(`Channel pengeluaran '${channel.code}' sedang tidak aktif`, "CHANNEL_INACTIVE");
    return channel;
};

type RawEntry = {
    source_row: number;
    skuText: string;
    sku: string | null;
    channel: Channel;
    qty: number | null;
    errors: string[];
};

const issueMessages = (issues: Array<{ message: string }>): string[] => issues.map((issue) => issue.message);

export const preview = async (
    type: ItemTypeValue,
    buffer: Buffer,
    fields: ItemIssuanceImportPreviewFields,
    ownerEmail: string,
): Promise<ResponseItemIssuanceImportPreviewDTO> => {
    // BR3: an RM preview in active mode answers 409 before any other check. The worker decides again under the lock.
    if (type === "RM") await assertRmIssuanceEnabledPlain(prisma);
    if (buffer.length > ITEM_ISSUANCE_IMPORT_MAX_BYTES) throw new PayloadTooLargeError("File import melebihi 10 MiB");
    assertIssuancePeriodClosed(fields.year, fields.month);
    const { cells, sourceRows } = parseCsv(buffer);
    if (cells.length <= 1) throw new BadRequestError("File kosong atau hanya berisi header");

    const check = checkItemIssuanceImportHeaders(cells[0]!);
    if ("errors" in check) throw invalidCsv(shown(check.errors.map(shown).join("; ")));
    const headers = cells[0]!.map((header) => header.trim().toUpperCase());
    const skuIndex = headers.indexOf("SKU");

    // The mode comes from the header. A single import needs a channel; a multi import takes none.
    let columns: Array<{ index: number; channel: Channel }>;
    if (check.mode === "single") {
        if (fields.channel_code === undefined) throw new BadRequestError("Channel wajib dipilih untuk import SKU,QTY", "CHANNEL_REQUIRED");
        columns = [{ index: headers.indexOf("QTY"), channel: await resolveSingleChannel(fields.channel_code) }];
    } else {
        if (fields.channel_code !== undefined) throw new BadRequestError("Channel tidak boleh dipilih untuk import multi channel", "CHANNEL_NOT_ALLOWED");
        const channels = await resolveColumnChannels(check.channel_codes);
        columns = channels.map((channel, index) => ({ index: headers.indexOf(check.channel_codes[index]!), channel }));
    }

    const dataRows = cells.slice(1).map((row, index) => ({ cells: row, source_row: sourceRows[index + 1]! }))
        .filter((entry) => entry.cells.some((value) => value.trim() !== ""));
    if (dataRows.length > ITEM_ISSUANCE_IMPORT_MAX_ROWS) {
        throw new PayloadTooLargeError(`Maksimal data import adalah ${ITEM_ISSUANCE_IMPORT_MAX_ROWS} baris`);
    }
    let entryCount = 0;
    for (const { cells: values } of dataRows) {
        for (const column of columns) if ((values[column.index] ?? "").trim() !== "") entryCount++;
        if (entryCount > ITEM_ISSUANCE_IMPORT_MAX_ENTRIES) {
            throw new PayloadTooLargeError(`Maksimal import adalah ${ITEM_ISSUANCE_IMPORT_MAX_ENTRIES} entry`);
        }
    }

    // Parse every cell. An empty cell is no entry.
    const qtySchema = type === "FG" ? ItemIssuanceImportFgQtySchema : ItemIssuanceImportRmQtySchema;
    const raw: RawEntry[] = [];
    let emptyCells = 0;
    for (const { cells: values, source_row } of dataRows) {
        const skuCell = values[skuIndex] ?? "";
        const sku = ItemIssuanceImportSkuSchema.safeParse(skuCell);
        for (const column of columns) {
            const cell = values[column.index] ?? "";
            if (cell.trim() === "") { emptyCells++; continue; }
            const qty = qtySchema.safeParse(cell);
            raw.push({
                source_row,
                skuText: sku.success ? sku.data : shown(skuCell.trim()),
                sku: sku.success ? sku.data : null,
                channel: column.channel,
                qty: qty.success ? qty.data : null,
                errors: [...(sku.success ? [] : issueMessages(sku.error.issues)), ...(qty.success ? [] : issueMessages(qty.error.issues))],
            });
        }
    }

    // BR9: a SKU on two or more rows makes every one of those rows an error.
    const rowsOfSku = new Map<string, Set<number>>();
    for (const entry of raw) {
        if (entry.sku !== null) rowsOfSku.set(entry.sku, (rowsOfSku.get(entry.sku) ?? new Set()).add(entry.source_row));
    }

    // One query for the items of all SKUs, one for the records of the period (D09).
    const skus = [...rowsOfSku.keys()];
    const items = skus.length === 0 ? [] : await prisma.item.findMany({
        where: { sku: { in: skus } },
        select: { id: true, sku: true, type: true, deleted_at: true },
    });
    const itemBySku = new Map(items.map((item) => [item.sku, item]));
    const eligibleIds = items.filter((item) => item.type === type && item.deleted_at === null).map((item) => item.id);
    const records = eligibleIds.length === 0 ? [] : await prisma.itemIssuance.findMany({
        where: { year: fields.year, month: fields.month, item_id: { in: eligibleIds } },
        select: { item_id: true, channel_id: true, qty: true, locked_at: true },
    });
    const recordByKey = new Map(records.map((record) => [`${record.item_id}:${record.channel_id}`, record]));

    const entries: ItemIssuanceImportCachedEntry[] = raw.map((entry) => {
        const errors = [...entry.errors];
        const sameSku = entry.sku === null ? undefined : rowsOfSku.get(entry.sku);
        if (sameSku && sameSku.size > 1) errors.push(`SKU duplikat di file (baris ${[...sameSku].join(", ")})`);
        const item = entry.sku === null ? undefined : itemBySku.get(entry.sku);
        if (entry.sku !== null) {
            if (!item) errors.push(`SKU '${entry.skuText}' tidak ditemukan`);
            else if (item.type !== type) errors.push(`SKU '${entry.skuText}' adalah item ${item.type}`);
            else if (item.deleted_at !== null) errors.push(`SKU '${entry.skuText}' ada di Trash`);
        }
        const base = { source_row: entry.source_row, sku: entry.skuText, channel_code: entry.channel.code, qty: entry.qty };
        if (errors.length > 0 || !item || entry.qty === null) return { ...base, item_id: null, result: "error", errors };
        const record = recordByKey.get(`${item.id}:${entry.channel.id}`);
        const result = record?.locked_at ? "locked"
            : (record ? record.qty.equals(entry.qty) : entry.qty === 0) ? "unchanged" : "write";
        return { ...base, item_id: item.id, result, errors: [] };
    });

    const count = (result: ItemIssuanceImportCachedEntry["result"]) => entries.filter((entry) => entry.result === result).length;
    const cache: ItemIssuanceImportCache = {
        type,
        import_id: crypto.randomUUID(),
        mode: check.mode,
        year: fields.year,
        month: fields.month,
        channel_code: check.mode === "single" ? columns[0]!.channel.code : null,
        channels: check.mode === "multi" ? columns.map(({ channel }) => ({ code: channel.code, name: channel.name })) : [],
        source_rows: dataRows.length,
        empty_cells: emptyCells,
        entries,
    };
    await ImportCacheService.save(ISSUANCE_IMPORT_PREVIEW_PREFIX, cache.import_id, cache, ownerEmail, ISSUANCE_IMPORT_TTL_SECONDS);
    return toResponse(cache, { write: count("write"), unchanged: count("unchanged"), locked: count("locked"), invalid: count("error") });
};

const toResponse = (
    cache: ItemIssuanceImportCache,
    counts: { write: number; unchanged: number; locked: number; invalid: number },
): ResponseItemIssuanceImportPreviewDTO =>
    ResponseItemIssuanceImportPreviewSchema.parse({
        import_id: cache.import_id,
        mode: cache.mode,
        year: cache.year,
        month: cache.month,
        channel_code: cache.channel_code,
        channels: cache.channels,
        total: cache.entries.length,
        ...counts,
        source_rows: cache.source_rows,
        empty_cells: cache.empty_cells,
        rows: cache.entries.map(({ source_row, sku, channel_code, qty, result, errors }) => ({ source_row, sku, channel_code, qty, result, errors })),
    });

const countsOf = (cache: ItemIssuanceImportCache) => {
    const count = (result: ItemIssuanceImportCachedEntry["result"]) => cache.entries.filter((entry) => entry.result === result).length;
    return { write: count("write"), unchanged: count("unchanged"), locked: count("locked"), invalid: count("error") };
};

const readPreview = async (type: ItemTypeValue, importId: string, ownerEmail: string): Promise<ItemIssuanceImportCache> => {
    const cache = await readIssuanceImportPreview(importId, ownerEmail);
    if (!cache || cache.type !== type) throw previewExpired();
    return cache;
};

export const getPreview = async (type: ItemTypeValue, importId: string, ownerEmail: string): Promise<ResponseItemIssuanceImportPreviewDTO> => {
    const cache = await readPreview(type, importId, ownerEmail);
    return toResponse(cache, countsOf(cache));
};

const enqueued = (importId: string): ResponseEnqueueItemIssuanceImportDTO => ({ import_id: importId, jobId: importId, state: "queued" });

// AB5: the first execute creates the status with `SET NX` and queues the job. A repeat, while the job runs
// or after it ended, finds the status and answers with the same job. `jobId` = `import_id` is the second guard (J03).
export const execute = async (type: ItemTypeValue, importId: string, actorEmail: string): Promise<ResponseEnqueueItemIssuanceImportDTO> => {
    // BR3: an RM execute in active mode answers 409 before the status, the preview, and the queue are touched.
    if (type === "RM") await assertRmIssuanceEnabledPlain(prisma);
    const payload = { import_id: importId, type, actorEmail };
    const stored = await readIssuanceImportStatus(importId, actorEmail);
    if (stored) {
        if (stored.type !== type) throw previewExpired();
        // A job that was never queued (the first execute stopped after the status) is queued now; BullMQ adds nothing twice.
        if (stored.status.state === "queued") await enqueueItemIssuanceImport(payload);
        return enqueued(importId);
    }

    const cache = await readPreview(type, importId, actorEmail);
    if (countsOf(cache).invalid === cache.entries.length) throw new BadRequestError("Tidak ada baris valid untuk diimpor");
    assertIssuancePeriodClosed(cache.year, cache.month);

    const status: ResponseItemIssuanceImportStatusDTO = {
        import_id: importId,
        state: "queued",
        total: cache.entries.length,
        processed: 0,
        written: 0,
        unchanged: 0,
        skipped_locked: 0,
        failed: 0,
        warnings: [],
        failed_reason: null,
    };
    if (!(await createIssuanceImportStatus(importId, actorEmail, { type, status }))) {
        // Lost `SET NX`. The winner may still fail to enqueue and remove the status, so answer 202 only with a job:
        // queue the job with the same `jobId` (BullMQ adds nothing twice) unless the status shows a job that ran.
        const current = await readIssuanceImportStatus(importId, actorEmail);
        if (!current || current.status.state === "queued") await enqueueItemIssuanceImport(payload);
        return enqueued(importId);
    }
    try {
        await enqueueItemIssuanceImport(payload);
    } catch (error) {
        await removeIssuanceImportStatus(importId);
        throw error;
    }
    return enqueued(importId);
};

export const getStatus = async (type: ItemTypeValue, importId: string, requesterEmail: string): Promise<ResponseItemIssuanceImportStatusDTO> => {
    const stored = await readIssuanceImportStatus(importId, requesterEmail);
    if (!stored || stored.type !== type) throw new NotFoundError("Status import tidak ditemukan atau sudah kedaluwarsa", "NOT_FOUND");
    return stored.status;
};

// BR13, S18: the template lists one row per live item of the type (BR1), sorted by SKU, with empty
// quantity cells. The count runs first: more than REPORT_MAX_ROWS answers 400 before any row is read (S18).
// A read: no activity log (A04). Cells pass through the issuance CSV escape (AB4); the BOM is the escape (L187).
export const buildImportTemplate = async (
    type: ItemTypeValue,
    mode: QueryItemIssuanceImportTemplateDTO["mode"],
): Promise<Buffer> => {
    const where = { type, deleted_at: null };
    assertReportSize(await prisma.item.count({ where }));
    const [items, channels] = await Promise.all([
        prisma.item.findMany({ where, select: { sku: true }, orderBy: { sku: "asc" }, take: REPORT_MAX_ROWS }),
        mode === "multi"
            ? prisma.issuanceChannel.findMany({ where: { is_active: true }, select: { code: true }, orderBy: [{ code: "asc" }, { id: "asc" }] })
            : Promise.resolve([]),
    ]);
    const quantityColumns = mode === "multi" ? channels.map((channel) => channel.code) : ["QTY"];
    const lines = [
        ["SKU", ...quantityColumns].map(escapeCell).join(","),
        ...items.map((item) => [item.sku, ...quantityColumns.map(() => null)].map(escapeCell).join(",")),
    ];
    return Buffer.from(`\uFEFF${lines.join("\r\n")}\r\n`, "utf8");
};

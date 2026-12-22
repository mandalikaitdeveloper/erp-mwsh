import prisma from "../../../../config/prisma.js";
import { ParseCSV } from "../../../../lib/csv.js";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError, PayloadTooLargeError } from "../../../../lib/errors.js";
import { findOpenProdevMembers, prodevManagedReason, type OpenProdevMembership } from "../../../../lib/recipe-write.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import type { ItemTypeValue } from "../item.service.js";
import { usedComponentIds } from "../item-recipe-usage.service.js";
import type { SupplierReadAccess } from "../item-supplier.service.js";
import { classifyImportRow, type ExistingImportItem } from "./import-classify.shared.js";
import { forecastOf, forecastRowError } from "./import-forecast.shared.js";
import { normalizeForecastGroupName } from "../../../../lib/planning/settings.bootstrap.engine.js";
import { purchaseRowError, type PurchaseItem } from "./import-purchase.shared.js";
import {
    createItemImportStatus,
    ITEM_IMPORT_PREVIEW_PREFIX,
    ITEM_IMPORT_TTL_SECONDS,
    readItemImportPreview,
    readItemImportStatus,
    removeItemImportStatus,
} from "./import-status.shared.js";
import {
    ITEM_CSV_COLUMNS,
    ITEM_CSV_IGNORED_COLUMNS,
    ITEM_CSV_REQUIRED_COLUMNS,
    ITEM_IMPORT_MAX_BYTES,
    ITEM_IMPORT_MAX_ROWS,
    ItemImportFgRowSchema,
    ItemImportPreviewResponseSchema,
    ItemImportRmRowSchema,
    type ItemImportCache,
    type ItemImportCachedRow,
    type ItemImportMode,
    type ItemImportPreviewResponseDTO,
    type ItemImportRecord,
    type ItemImportStatusDTO,
} from "./import.schema.js";
import { enqueueItemImport } from "./queue/item-import.queue.js";

// Preview in the API process, execute and status around the BullMQ job (flow.md → Import).
// Controllers own the activity log (A04).

const previewExpired = () => new NotFoundError("Sesi import tidak ditemukan atau sudah kedaluwarsa", "NOT_FOUND");

const parseCsv = (buffer: Buffer): { cells: string[][]; sourceRows: number[] } => {
    const sourceRows: number[] = [];
    try {
        const cells = ParseCSV(buffer, (_cells, sourceRow) => sourceRows.push(sourceRow));
        return { cells, sourceRows };
    } catch {
        throw new BadRequestError("Format CSV tidak valid");
    }
};

// S22, S26: a header cell can be as long as the file. The message shows its first 100 characters.
const HEADER_SHOWN_MAX = 100;
const shownHeader = (header: string): string => (header.length > HEADER_SHOWN_MAX ? `${header.slice(0, HEADER_SHOWN_MAX)}...` : header);

const checkHeaders = (type: ItemTypeValue, headers: string[]): void => {
    // BR7: an old file may hold an ignored header; the import accepts it and never reads its cells.
    const allowed: readonly string[] = [...ITEM_CSV_COLUMNS[type], ...ITEM_CSV_IGNORED_COLUMNS];
    const seen = new Set<string>();
    for (const header of headers) {
        if (!allowed.includes(header)) throw new BadRequestError(`Header '${shownHeader(header)}' tidak dikenal untuk item ${type}`);
        if (seen.has(header)) throw new BadRequestError(`Header '${shownHeader(header)}' duplikat`);
        seen.add(header);
    }
    for (const required of ITEM_CSV_REQUIRED_COLUMNS[type]) {
        if (!seen.has(required)) throw new BadRequestError(`Header wajib '${required}' tidak ditemukan`);
    }
};

type ParsedRow = { record: ItemImportRecord; errors?: undefined } | { record: null; errors: string[] };

const issueMessages = (issues: Array<{ path: PropertyKey[]; message: string }>): string[] =>
    issues.map((issue) => {
        const column = typeof issue.path[0] === "string" ? issue.path[0] : "";
        return column === "" || issue.message.startsWith(column) ? issue.message : `${column}: ${issue.message}`;
    });

// BR6: an empty OTHERS cell is not a value. A new row stores false and an update keeps the stored value.
const othersOf = (cells: Record<string, string>, parsed: boolean): boolean | null => (cells.OTHERS!.trim() === "" ? null : parsed);

type SupplierCurrencyValue = NonNullable<NonNullable<ItemImportRecord["purchase"]>["currency"]>;
type PurchaseCells = {
    SUPPLIER?: string | undefined;
    PRICE?: number | undefined;
    CURRENCY?: SupplierCurrencyValue | undefined;
    MOQ?: number | undefined;
    "LEAD TIME"?: number | undefined;
};

// S2B: the supplier cells of a valid row. The shared row rule makes PRICE present when SUPPLIER is filled (BR5).
const purchaseOf = (data: PurchaseCells): ItemImportRecord["purchase"] => {
    if (data.SUPPLIER === undefined || data.PRICE === undefined) return null;
    return {
        // The supplier master stores codes in upper case (supplier.service.ts:118), so the match uses upper case too.
        supplier_code: data.SUPPLIER.toUpperCase(),
        unit_price: data.PRICE,
        currency: data.CURRENCY ?? null,
        min_buy: data.MOQ ?? null,
        lead_time: data["LEAD TIME"] ?? null,
    };
};

const parseRow = (type: ItemTypeValue, cells: Record<string, string>): ParsedRow => {
    if (type === "FG") {
        const parsed = ItemImportFgRowSchema.safeParse(cells);
        if (!parsed.success) return { record: null, errors: issueMessages(parsed.error.issues) };
        const data = parsed.data;
        return {
            record: {
                sku: data.SKU, name: data.NAME, category: data.CATEGORY, unit: data.UNIT, status: data.STATUS,
                size: data.SIZE, gender: data.GENDER, min_stock: null, is_others: othersOf(cells, data.OTHERS),
                plan_purchase: data["PLAN PURCHASE"] ?? null, special_test_required: data["SPECIAL TEST REQUIRED"] ?? null,
                purchase: purchaseOf(data), forecast: forecastOf(data),
            },
        };
    }
    const parsed = ItemImportRmRowSchema.safeParse(cells);
    if (!parsed.success) return { record: null, errors: issueMessages(parsed.error.issues) };
    const data = parsed.data;
    return {
        record: {
            sku: data.SKU, name: data.NAME, category: data.CATEGORY, unit: data.UNIT, status: data.STATUS,
            size: null, gender: null, min_stock: data["MIN STOCK"], is_others: othersOf(cells, data.OTHERS),
            special_test_required: data["SPECIAL TEST REQUIRED"] ?? null, purchase: purchaseOf(data),
        },
    };
};

// S2B: the SUPPLIER cell as typed, marker removed and trimmed; null when blank. The preview column shows it.
// L2: a cell that breaks the shared code rule gives null, so the preview echoes no long cell. The row keeps its error.
const supplierCellOf = (cells: Record<string, string>): string | null => {
    const parsed = ItemImportRmRowSchema.shape.SUPPLIER.safeParse(cells.SUPPLIER ?? "");
    return parsed.success && parsed.data !== undefined ? parsed.data : null;
};

const toResponse = (cache: ItemImportCache): ItemImportPreviewResponseDTO =>
    ItemImportPreviewResponseSchema.parse({
        import_id: cache.import_id,
        total: cache.total,
        create: cache.create,
        update: cache.update,
        restore: cache.restore,
        invalid: cache.invalid,
        rows: cache.rows.map(({ row, sku, supplier_code, result, errors }) => ({ row, sku, supplier_code: supplier_code ?? null, result, errors })),
    });

export const preview = async (
    type: ItemTypeValue,
    buffer: Buffer,
    ownerEmail: string,
    access: SupplierReadAccess,
    forecastAccess = false,
): Promise<ItemImportPreviewResponseDTO> => {
    if (buffer.length > ITEM_IMPORT_MAX_BYTES) throw new PayloadTooLargeError("File import melebihi 5 MiB");
    const { cells, sourceRows } = parseCsv(buffer);
    if (cells.length <= 1) throw new BadRequestError("File kosong atau hanya berisi header");

    const headers = cells[0]!.map((header) => header.trim().toUpperCase());
    checkHeaders(type, headers);

    const dataRows = cells.slice(1).map((row, index) => ({ cells: row, row: sourceRows[index + 1]! }))
        .filter((entry) => entry.cells.some((value) => value.trim() !== ""));
    if (dataRows.length > ITEM_IMPORT_MAX_ROWS) {
        throw new PayloadTooLargeError(`Maksimal data import adalah ${ITEM_IMPORT_MAX_ROWS} baris`);
    }

    // An absent optional column is a blank cell: the row schema gives it its default.
    const parsed = dataRows.map(({ cells: values, row }) => {
        const byHeader: Record<string, string> = Object.fromEntries(ITEM_CSV_COLUMNS[type].map((column) => [column, ""]));
        // AB6: an ignored column is dropped before the row schema, so its cell is never read.
        headers.forEach((header, index) => {
            if (!(ITEM_CSV_IGNORED_COLUMNS as readonly string[]).includes(header)) byHeader[header] = values[index] ?? "";
        });
        return { row, sku: byHeader.SKU!.trim(), supplier_code: supplierCellOf(byHeader), parsed: parseRow(type, byHeader) };
    });

    // One query for all SKUs (D09), with the stored setting and supplier rows (N7).
    const skus = [...new Set(parsed.flatMap((entry) => (entry.parsed.record ? [entry.parsed.record.sku] : [])))];
    const found = skus.length === 0 ? [] : await prisma.item.findMany({
        where: { sku: { in: skus } },
        select: {
            id: true,
            sku: true,
            type: true,
            deleted_at: true,
            plan_purchase: true,
            // S8 BR12: the group the item is in now (one row per FG item).
            forecast_params: { select: { forecast_group_id: true } },
            suppliers: { select: { supplier_id: true, supplier: { select: { is_fragrance: true } } } },
            // BR14: the base unit of the stored conversion, in the same query (D09).
            unit_conversion: { select: { base_unit: { select: { slug: true } } } },
        },
    });
    const existing = new Map<string, ExistingImportItem & PurchaseItem & { id: string; forecast_group_id: string | null }>(
        found.map(({ unit_conversion, forecast_params, ...item }) => [
            item.sku,
            { ...item, conversion_base_unit_slug: unit_conversion?.base_unit.slug ?? null, forecast_group_id: forecast_params[0]?.forecast_group_id ?? null },
        ]),
    );

    // S9a BR14, N9: one query for the items of the file that an OPEN Projection manages (FG file only, D09).
    const managed = type === "FG"
        ? await findOpenProdevMembers(prisma, [...existing.values()].map((item) => item.id))
        : new Map<string, OpenProdevMembership>();

    // S8 BR12: one query for the group names of the file. The name key is the unique, case-insensitive key of the group.
    const groupKeys = [...new Set(parsed.flatMap((entry) => {
        const name = entry.parsed.record?.forecast?.group_name;
        return name ? [normalizeForecastGroupName(name)] : [];
    }))];
    const groups = groupKeys.length === 0 ? [] : await prisma.forecastGroup.findMany({
        where: { name_key: { in: groupKeys } },
        select: { id: true, name_key: true },
    });
    const groupIdByKey = new Map(groups.map((group) => [group.name_key, group.id]));

    // One query for the supplier codes of the file (N7). A code that matches no supplier is not in the map.
    const codes = [...new Set(parsed.flatMap((entry) => (entry.parsed.record?.purchase ? [entry.parsed.record.purchase.supplier_code] : [])))];
    const suppliers = codes.length === 0 ? [] : await prisma.supplier.findMany({
        where: { code: { in: codes } },
        select: { id: true, code: true, deleted_at: true, is_fragrance: true },
    });
    const supplierByCode = new Map(suppliers.map((supplier) => [supplier.code, supplier]));

    // BR24: a SKU on two or more rows makes every one of those rows a row error. A row that is invalid for
    // another reason keeps its own errors.
    const rowsOfSku = new Map<string, number[]>();
    for (const { row, sku } of parsed) {
        if (sku !== "") rowsOfSku.set(sku, [...(rowsOfSku.get(sku) ?? []), row]);
    }
    // BR30: one query for the live recipes that use a stored FG component this file turns off (api.md → Import).
    const turningOff = parsed.flatMap(({ parsed: result }) => {
        const item = result.record ? existing.get(result.record.sku) : undefined;
        return item !== undefined && type === "FG" && result.record?.plan_purchase === false && item.plan_purchase ? [item.id] : [];
    });
    const usedAsComponent = await usedComponentIds(prisma, turningOff);
    const rows: ItemImportCachedRow[] = parsed.map(({ row, sku, supplier_code: supplierCode, parsed: result }) => {
        if (!result.record) return { row, sku, supplier_code: supplierCode, result: "error", errors: result.errors, record: null };
        const sameSku = rowsOfSku.get(result.record.sku) ?? [];
        if (sameSku.length > 1) {
            return { row, sku, supplier_code: supplierCode, result: "error", errors: [`SKU duplikat di file (baris ${sameSku.join(", ")})`], record: null };
        }
        const item = existing.get(result.record.sku);
        const classified = classifyImportRow(type, item, result.record.unit);
        if (classified.result === "error") return { row, sku, supplier_code: supplierCode, result: "error", errors: [classified.message], record: null };
        // S9a BR14, N9: a member of an OPEN Projection is a row error with the reason; the other rows import.
        const membership = item ? managed.get(item.id) : undefined;
        if (membership) return { row, sku, supplier_code: supplierCode, result: "error", errors: [prodevManagedReason(membership)], record: null };
        // S2B: BR3, BR8, BR7, BR6 on the purchase cells, with the access of this request.
        const purchaseError = purchaseRowError({
            type,
            record: result.record,
            supplier: result.record.purchase ? supplierByCode.get(result.record.purchase.supplier_code) : undefined,
            item,
            access,
            usedInRecipe: item !== undefined && usedAsComponent.has(item.id),
        });
        if (purchaseError !== null) return { row, sku, supplier_code: supplierCode, result: "error", errors: [purchaseError], record: null };
        // S8 BR12, AB1, AC18: the forecast keys, the group name, the stored group, and the status.
        const groupName = result.record.forecast?.group_name;
        const groupId = groupName ? groupIdByKey.get(normalizeForecastGroupName(groupName)) : undefined;
        const forecastError = forecastRowError({ record: result.record, hasAccess: forecastAccess, groupId, storedGroupId: item?.forecast_group_id ?? null });
        if (forecastError !== null) return { row, sku, supplier_code: supplierCode, result: "error", errors: [forecastError], record: null };
        const record = result.record.forecast ? { ...result.record, forecast: { ...result.record.forecast, group_id: groupId ?? null } } : result.record;
        return { row, sku, supplier_code: supplierCode, result: classified.result, errors: [], record };
    });

    const count = (result: ItemImportCachedRow["result"]) => rows.filter((row) => row.result === result).length;
    const cache: ItemImportCache = {
        type,
        import_id: crypto.randomUUID(),
        total: rows.length,
        create: count("create"),
        update: count("update"),
        restore: count("restore"),
        invalid: count("error"),
        rows,
    };
    await ImportCacheService.save(ITEM_IMPORT_PREVIEW_PREFIX, cache.import_id, cache, ownerEmail, ITEM_IMPORT_TTL_SECONDS);
    return toResponse(cache);
};

const readPreview = async (type: ItemTypeValue, importId: string, ownerEmail: string): Promise<ItemImportCache> => {
    const cache = await readItemImportPreview(importId, ownerEmail);
    if (!cache || cache.type !== type) throw previewExpired();
    return cache;
};

export const getPreview = async (
    type: ItemTypeValue,
    importId: string,
    ownerEmail: string,
): Promise<ItemImportPreviewResponseDTO> => toResponse(await readPreview(type, importId, ownerEmail));

const modeMismatch = () =>
    new ConflictError("Import ini sudah dijalankan dengan mode lain", "IMPORT_MODE_MISMATCH");

// AB5: the first execute creates the status with `SET NX` and queues the job. A repeat, while the job
// runs or after it ended, finds the status and answers it. `jobId` = `import_id` is the second guard (J03).
// The first execute binds the mode (BR23, S11): a repeat with the other mode is 409 and starts nothing.
// N8: the first execute stores the supplier read access with the status; a repeat keeps the stored access.
export const execute = async (
    type: ItemTypeValue,
    importId: string,
    actorEmail: string,
    mode: ItemImportMode,
    access: SupplierReadAccess,
    forecastAccess = false,
): Promise<ItemImportStatusDTO> => {
    const payload = { import_id: importId, type, mode, actorEmail };
    const stored = await readItemImportStatus(importId, actorEmail);
    if (stored) {
        if (stored.type !== type) throw previewExpired();
        if (stored.mode !== mode) throw modeMismatch();
        // A job that was never queued (the first execute stopped after the status) is queued now; BullMQ adds nothing twice.
        if (stored.status.state === "queued") await enqueueItemImport(payload);
        return stored.status;
    }

    const cache = await readPreview(type, importId, actorEmail);
    if (cache.create + cache.update + cache.restore === 0) throw new BadRequestError("Tidak ada baris valid untuk diimpor");
    // S8 BR12, AB1, S01: the preview of an actor with the keys can hold forecast cells; the execute needs the keys too.
    if (!forecastAccess && cache.rows.some((cached) => cached.record?.forecast)) {
        throw new ForbiddenError("Tidak memiliki izin untuk mengubah forecast item ini.", "FORBIDDEN");
    }

    const status: ItemImportStatusDTO = {
        import_id: importId,
        state: "queued",
        total: cache.total,
        processed: 0,
        created: 0,
        updated: 0,
        restored: 0,
        failed: 0,
        errors: [],
        failed_reason: null,
    };
    if (!(await createItemImportStatus(importId, actorEmail, { type, mode, status, supplier_access: access }))) {
        const winner = await readItemImportStatus(importId, actorEmail);
        if (!winner) throw previewExpired();
        if (winner.mode !== mode) throw modeMismatch();
        return winner.status;
    }
    try {
        await enqueueItemImport(payload);
    } catch (error) {
        await removeItemImportStatus(importId);
        throw error;
    }
    return status;
};

export const getStatus = async (
    type: ItemTypeValue,
    importId: string,
    requesterEmail: string,
): Promise<ItemImportStatusDTO> => {
    const stored = await readItemImportStatus(importId, requesterEmail);
    if (!stored || stored.type !== type) throw new NotFoundError("Status import tidak ditemukan atau sudah kedaluwarsa", "NOT_FOUND");
    return stored.status;
};

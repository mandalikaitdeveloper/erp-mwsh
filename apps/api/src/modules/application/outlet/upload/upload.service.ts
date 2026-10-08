import prisma from "../../../../config/prisma.js";
import { BadRequestError, PayloadTooLargeError } from "../../../../lib/errors.js";
import {
    OUTLET_UPLOAD_MAX_FILE_BYTES,
    OUTLET_UPLOAD_MAX_ROWS,
    type OutletUploadKindDTO,
    type OutletUploadRowDTO,
} from "./upload.schema.js";
import { PreparedUploadSchema, type PreparedUpload } from "./upload.shared.js";
import {
    hashUploadOutput,
    mergeUploadRows,
    resolveUploadPeriod,
    serializeUploadRows,
    validateUploadRows,
} from "./upload.utils.js";

const parseUploadText = (text: string): unknown[] => {
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch {
        throw new BadRequestError("File bukan JSON yang valid", "INVALID_JSON_FORMAT");
    }
    if (!Array.isArray(parsed)) throw new BadRequestError("Root JSON harus berupa array", "INVALID_JSON_ROOT");
    if (parsed.length === 0) throw new BadRequestError("File JSON kosong", "INVALID_JSON_EMPTY");
    if (parsed.length > OUTLET_UPLOAD_MAX_ROWS) {
        throw new PayloadTooLargeError(`File melebihi batas maksimum ${OUTLET_UPLOAD_MAX_ROWS} baris`);
    }
    return parsed;
};

/**
 * Structural validation + master matching + deterministic merge. Reads no active
 * file — the public `preview` orchestration in Task 3 layers file hashing on top.
 */
export const prepareUpload = async (kind: OutletUploadKindDTO, file: File): Promise<PreparedUpload> => {
    if (file.size > OUTLET_UPLOAD_MAX_FILE_BYTES) {
        throw new PayloadTooLargeError("File melebihi batas maksimum 10 MiB");
    }

    const rawRows = parseUploadText(await file.text());
    const { validRows, invalidRows, periods } = validateUploadRows(rawRows);
    const period = resolveUploadPeriod(periods);

    const outletCodes = [...new Set(validRows.map((item) => item.row.outlet_code))];
    const productCodes = [...new Set(validRows.map((item) => item.row.product_code))];
    const [outlets, finishGoods] = await Promise.all([
        prisma.outlet.findMany({ where: { code: { in: outletCodes }, deleted_at: null }, select: { code: true } }),
        prisma.finishGood.findMany({ where: { code: { in: productCodes }, deleted_at: null }, select: { code: true } }),
    ]);
    const availableOutlets = new Set(outlets.map((row) => row.code));
    const availableProducts = new Set(finishGoods.map((row) => row.code));

    const masterRows: OutletUploadRowDTO[] = [];
    for (const item of validRows) {
        const reasons: string[] = [];
        if (!availableOutlets.has(item.row.outlet_code)) reasons.push(`Outlet '${item.row.outlet_code}' tidak ditemukan`);
        if (!availableProducts.has(item.row.product_code)) reasons.push(`Produk '${item.row.product_code}' tidak ditemukan`);
        if (reasons.length === 0) {
            masterRows.push(item.row);
            continue;
        }
        invalidRows.push({
            row_number: item.row_number,
            outlet_code: item.row.outlet_code,
            product_code: item.row.product_code,
            date: item.row.date,
            reasons,
        });
    }
    if (masterRows.length === 0) throw new BadRequestError("Tidak ada baris valid untuk disimpan", "NO_VALID_ROWS");

    const rows = mergeUploadRows(masterRows);
    const totalQuantity = rows.reduce((sum, row) => {
        const next = sum + row.quantity;
        if (!Number.isFinite(next)) throw new BadRequestError("Total quantity tidak valid", "INVALID_QUANTITY_TOTAL");
        return next;
    }, 0);
    invalidRows.sort((a, b) => a.row_number - b.row_number);

    return PreparedUploadSchema.parse({
        kind,
        month: period.month,
        year: period.year,
        original_filename: file.name,
        rows,
        invalid: invalidRows,
        output_hash: hashUploadOutput(serializeUploadRows(rows)),
        summary: {
            total_rows: rawRows.length,
            valid_rows: masterRows.length,
            invalid_rows: invalidRows.length,
            stored_rows: rows.length,
            outlet_count: new Set(rows.map((row) => row.outlet_code)).size,
            product_count: new Set(rows.map((row) => row.product_code)).size,
            total_quantity: totalQuantity,
        },
    });
};

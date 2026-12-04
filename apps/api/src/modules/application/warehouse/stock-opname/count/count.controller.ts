import type { Context } from "hono";
import { csvResponse, sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { GetUploadedFile } from "../../../../../lib/get.file.js";
import { withoutControlChars } from "../../../../../lib/log-text.js";
import { getValidated } from "../../../../../lib/validator.js";
import { requestContext } from "../stock-opname.shared.js";
import * as countService from "./count.service.js";
import type {
    ParamStockOpnameDTO, QueryStockOpnameCorrectionDTO, QueryStockOpnameItemOptionDTO, RequestAddStockOpnameItemDTO, RequestSaveStockOpnameCountsDTO,
    RequestStockOpnameCorrectionsDTO,
} from "./count.schema.js";

export const startHandler = async (c: Context) => {
    const { slug } = getValidated<ParamStockOpnameDTO>(c, "param");
    const { actor, scope } = requestContext(c);
    const data = await countService.start(slug, actor, scope);
    await logActivity(c, "UPDATE", `Stock Opname ${data.document_number}: mulai hitung (${data.warehouse.slug})`);
    return sendSuccess(c, data, 200);
};

export const saveCountsHandler = async (c: Context) => {
    const { slug } = getValidated<ParamStockOpnameDTO>(c, "param");
    const body = getValidated<RequestSaveStockOpnameCountsDTO>(c, "json");
    const { actor, scope } = requestContext(c);
    const { result, replayed } = await countService.saveCountsWithReplay(slug, body, actor, scope);
    // A replay of a stored correction key writes no second activity log (S11).
    if (!replayed) await logActivity(c, "UPDATE", `Stock Opname ${result.document_number}: simpan hitungan (${body.items.length} item)`);
    return sendSuccess(c, result, 200);
};

export const templateHandler = async (c: Context) => {
    const { slug } = getValidated<ParamStockOpnameDTO>(c, "param");
    const { csv, filename } = await countService.countTemplate(slug, requestContext(c).scope);
    c.header("Cache-Control", "no-store");
    return csvResponse(csv, filename);
};

// Dry run: parses the file and writes nothing, so it has no activity log (the save does, AC37).
export const previewHandler = async (c: Context) => {
    const { slug } = getValidated<ParamStockOpnameDTO>(c, "param");
    const file = await GetUploadedFile(c, 413);
    const { actor, scope } = requestContext(c);
    return sendSuccess(c, await countService.previewCounts(slug, file, actor, scope), 200);
};

export const itemOptionsHandler = async (c: Context) => {
    const { slug } = getValidated<ParamStockOpnameDTO>(c, "param");
    const query = getValidated<QueryStockOpnameItemOptionDTO>(c, "query");
    return sendSuccess(c, await countService.itemOptions(slug, query, requestContext(c).scope), 200);
};

// A replay answers 200 with the first result and writes no second activity log (S11, FS12).
export const addItemHandler = async (c: Context) => {
    const { slug } = getValidated<ParamStockOpnameDTO>(c, "param");
    const body = getValidated<RequestAddStockOpnameItemDTO>(c, "json");
    const { actor, scope } = requestContext(c);
    const { result, document_number } = await countService.addItem(slug, body, actor, scope);
    if (!result.replayed) await logActivity(c, "CREATE", `Stock Opname ${document_number}: tambah barang ${withoutControlChars(result.item.sku ?? body.item_id)}`);
    return sendSuccess(c, result, result.replayed ? 200 : 201);
};

export const correctionsHandler = async (c: Context) => {
    const { slug } = getValidated<ParamStockOpnameDTO>(c, "param");
    const body = getValidated<RequestStockOpnameCorrectionsDTO>(c, "json");
    const { actor, scope } = requestContext(c);
    const { result, document_number } = await countService.correct(slug, body, actor, scope);
    if (!result.replayed) await logActivity(c, "UPDATE", `Stock Opname ${document_number}: koreksi hitungan (${body.items.length} baris)`);
    return sendSuccess(c, result, result.replayed ? 200 : 201);
};

export const correctionListHandler = async (c: Context) => {
    const { slug } = getValidated<ParamStockOpnameDTO>(c, "param");
    const query = getValidated<QueryStockOpnameCorrectionDTO>(c, "query");
    return sendSuccess(c, await countService.listCorrections(slug, query, requestContext(c).scope), 200);
};

export const finishHandler = async (c: Context) => {
    const { slug } = getValidated<ParamStockOpnameDTO>(c, "param");
    const { actor, scope } = requestContext(c);
    const data = await countService.finish(slug, actor, scope);
    await logActivity(c, "UPDATE", `Stock Opname ${data.document_number}: selesai hitung (${data.status})`);
    return sendSuccess(c, data, 200);
};

import type { Context } from "hono";
import { csvResponse, sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { GetUploadedFile } from "../../../../../lib/get.file.js";
import { getValidated } from "../../../../../lib/validator.js";
import { requestContext } from "../stock-opname.shared.js";
import * as countService from "./count.service.js";
import type { ParamStockOpnameDTO, RequestSaveStockOpnameCountsDTO } from "./count.schema.js";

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
    const data = await countService.saveCounts(slug, body, actor, scope);
    await logActivity(c, "UPDATE", `Stock Opname ${data.document_number}: simpan hitungan (${body.items.length} item)`);
    return sendSuccess(c, data, 200);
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

export const finishHandler = async (c: Context) => {
    const { slug } = getValidated<ParamStockOpnameDTO>(c, "param");
    const { actor, scope } = requestContext(c);
    const data = await countService.finish(slug, actor, scope);
    await logActivity(c, "UPDATE", `Stock Opname ${data.document_number}: selesai hitung (${data.status})`);
    return sendSuccess(c, data, 200);
};

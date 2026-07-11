import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as DivisionService from "./division.service.js";
import type { RequestDivisionDTO, QueryDivisionDTO, ChangeVisibilityQueryDTO } from "./division.schema.js";

export async function listDivisionsHandler(c: Context) {
    const query = getValidated<QueryDivisionDTO>(c, "query");
    return sendSuccess(c, await DivisionService.listDivisions(query));
}

export async function createDivisionHandler(c: Context) {
    const body = getValidated<RequestDivisionDTO>(c, "json");
    const result = await DivisionService.createDivision(body);
    await logActivity(c, "CREATE", `Division "${result.name}" dibuat`);
    return sendSuccess(c, result, 201);
}

export async function getDivisionHandler(c: Context) {
    const { id } = c.req.param();
    return sendSuccess(c, await DivisionService.getDivision(String(id)));
}

export async function updateDivisionHandler(c: Context) {
    const { id } = c.req.param();
    const body = getValidated<Partial<RequestDivisionDTO>>(c, "json");
    const result = await DivisionService.updateDivision(String(id), body);
    await logActivity(c, "UPDATE", `Division "${result.name}" diperbarui`);
    return sendSuccess(c, result);
}

export async function changeVisibilitiesDivisionHandler(c: Context) {
    const { id } = c.req.param();
    const { action } = getValidated<ChangeVisibilityQueryDTO>(c, "query");
    const result = await DivisionService.changeVisibilitiesDivision(String(id), action);

    const actType = action === "hide" ? "DELETE" : "UPDATE";
    const actMsg =
        action === "hide"
            ? `Division "${result.name}" disembunyikan`
            : `Division "${result.name}" ditampilkan kembali`;
    await logActivity(c, actType, actMsg);

    const message =
        action === "hide"
            ? "Division berhasil disembunyikan"
            : "Division berhasil ditampilkan kembali";
    return sendSuccess(c, { message });
}

export async function hardDeleteDivisionHandler(c: Context) {
    const { id } = c.req.param();
    const deleted = await DivisionService.hardDeleteDivision(String(id));
    await logActivity(c, "DELETE", `Division "${deleted.name}" dihapus permanen`);
    return sendSuccess(c, { message: "Division berhasil dihapus permanen" });
}

import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { ParamRmNoteDTO, QueryRmNoteHistoryDTO, RequestRmNoteSaveDTO } from "./note.schema.js";
import * as noteService from "./note.service.js";

export const saveHandler = async (c: Context) => {
    const { item_id } = getValidated<ParamRmNoteDTO>(c, "param");
    const body = getValidated<RequestRmNoteSaveDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const { note, changed, sku } = await noteService.save(item_id, body, actorEmail);
    // BR6: a no-op save wrote nothing, so it has no activity.
    if (changed) {
        const period = `${String(body.month).padStart(2, "0")}/${body.year}`;
        await logActivity(c, "UPDATE", `Catatan RM SKU ${sku} periode ${period} ${note ? "disimpan" : "dihapus"}`);
    }
    return sendSuccess(c, note, 200);
};

export const historyHandler = async (c: Context) => {
    const { item_id } = getValidated<ParamRmNoteDTO>(c, "param");
    const query = getValidated<QueryRmNoteHistoryDTO>(c, "query");
    return sendSuccess(c, await noteService.history(item_id, query), 200);
};

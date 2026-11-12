import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import { validate } from "../../../../../lib/validator.js";
import { requirePerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamRmNoteSchema, QueryRmNoteHistorySchema, RequestRmNoteSaveSchema } from "./note.schema.js";
import { historyHandler, saveHandler } from "./note.controller.js";

// RM note per month: docs/modules/forecast/rm-notes/api.md. Revisions have no write route (AB7).
const NOTE_MAX_BODY_BYTES = 16 * 1024;

const noteRoute = new Hono<{ Variables: { user: RequestUser } }>();

noteRoute.get(
    "/:rm_slug/history",
    requirePerm("forecast:rm:read"),
    validate("param", ParamRmNoteSchema),
    validate("query", QueryRmNoteHistorySchema),
    historyHandler,
);
noteRoute.put(
    "/:rm_slug",
    requirePerm("forecast:rm:adjust"),
    bodyLimit({ maxSize: NOTE_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Body catatan maksimal 16 KiB."); } }),
    validate("param", ParamRmNoteSchema),
    validate("json", RequestRmNoteSaveSchema),
    saveHandler,
);

export default noteRoute;

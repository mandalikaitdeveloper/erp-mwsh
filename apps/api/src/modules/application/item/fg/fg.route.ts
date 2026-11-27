import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { REPORT_MAX_BODY_BYTES } from "@erp/shared/report/report.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import {
    bulkStatusFGItemHandler,
    cleanFGItemTrashHandler,
    createFGItemHandler,
    detailFGItemHandler,
    listFGItemsHandler,
    reportCsvFGItemHandler,
    restoreFGItemHandler,
    trashFGItemHandler,
    updateFGItemHandler,
} from "./fg.controller.js";
import { BulkStatusItemSchema, ParamItemSchema, QueryItemSchema, RequestReportFgItemSchema, RequestCreateFgItemSchema, RequestUpdateFgItemSchema } from "./fg.schema.js";

const fgRoute = new Hono();

// Static paths first: `/trash` and `/status` must not match `/:id`.
fgRoute.delete("/trash", requirePerm(PERMISSIONS.item.fgDelete), cleanFGItemTrashHandler);
fgRoute.patch(
    "/status",
    requirePerm(PERMISSIONS.item.fgWrite),
    bodyLimit({
        maxSize: 512 * 1024,
        onError: () => { throw new PayloadTooLargeError("Permintaan ubah status melebihi 512 KiB."); },
    }),
    validate("json", BulkStatusItemSchema),
    bulkStatusFGItemHandler,
);

fgRoute.post(
    "/report/csv",
    requirePerm(PERMISSIONS.item.fgRead),
    bodyLimit({
        maxSize: REPORT_MAX_BODY_BYTES,
        onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); },
    }),
    validate("json", RequestReportFgItemSchema),
    reportCsvFGItemHandler,
);

fgRoute.get("/", requirePerm(PERMISSIONS.item.fgRead), validate("query", QueryItemSchema), listFGItemsHandler);
fgRoute.get("/:id", requirePerm(PERMISSIONS.item.fgRead), validate("param", ParamItemSchema), detailFGItemHandler);
fgRoute.post("/", requirePerm(PERMISSIONS.item.fgWrite), validate("json", RequestCreateFgItemSchema), createFGItemHandler);
fgRoute.put(
    "/:id",
    requirePerm(PERMISSIONS.item.fgWrite),
    validate("param", ParamItemSchema),
    validate("json", RequestUpdateFgItemSchema),
    updateFGItemHandler,
);

fgRoute.delete("/:id", requirePerm(PERMISSIONS.item.fgDelete), validate("param", ParamItemSchema), trashFGItemHandler);
fgRoute.patch("/:id/restore", requirePerm(PERMISSIONS.item.fgDelete), validate("param", ParamItemSchema), restoreFGItemHandler);

export default fgRoute;

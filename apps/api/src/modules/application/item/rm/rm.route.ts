import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { REPORT_MAX_BODY_BYTES } from "@erp/shared/report/report.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import {
    bulkOthersRMItemHandler,
    bulkStatusRMItemHandler,
    cleanRMItemTrashHandler,
    createRMItemHandler,
    detailRMItemHandler,
    listRMItemsHandler,
    permanentDeleteRMItemHandler,
    reportCsvRMItemHandler,
    reportPrintRMItemHandler,
    restoreRMItemHandler,
    trashRMItemHandler,
    updateRMItemHandler,
} from "./rm.controller.js";
import { BulkOthersItemSchema, BulkStatusItemSchema, ParamItemSchema, QueryRmItemSchema, RequestReportRmItemSchema, RequestCreateRmItemSchema, RequestUpdateRmItemSchema } from "./rm.schema.js";

const rmRoute = new Hono();

// Static paths first: `/trash` and `/status` must not match `/:id`.
rmRoute.delete("/trash", requirePerm(PERMISSIONS.item.rmDelete), cleanRMItemTrashHandler);
rmRoute.patch(
    "/status",
    requirePerm(PERMISSIONS.item.rmWrite),
    bodyLimit({
        maxSize: 512 * 1024,
        onError: () => { throw new PayloadTooLargeError("Permintaan ubah status melebihi 512 KiB."); },
    }),
    validate("json", BulkStatusItemSchema),
    bulkStatusRMItemHandler,
);
rmRoute.patch(
    "/others",
    requirePerm(PERMISSIONS.item.rmWrite),
    bodyLimit({
        maxSize: 512 * 1024,
        onError: () => { throw new PayloadTooLargeError("Permintaan ubah Others melebihi 512 KiB."); },
    }),
    validate("json", BulkOthersItemSchema),
    bulkOthersRMItemHandler,
);

rmRoute.post(
    "/report/csv",
    requirePerm(PERMISSIONS.item.rmRead),
    bodyLimit({
        maxSize: REPORT_MAX_BODY_BYTES,
        onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); },
    }),
    validate("json", RequestReportRmItemSchema),
    reportCsvRMItemHandler,
);
// S06: the body limit comes before `validate`, so an oversized body answers 413 first.
rmRoute.post(
    "/report/print",
    requirePerm(PERMISSIONS.item.rmRead),
    bodyLimit({
        maxSize: REPORT_MAX_BODY_BYTES,
        onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); },
    }),
    validate("json", RequestReportRmItemSchema),
    reportPrintRMItemHandler,
);

rmRoute.get("/", requirePerm(PERMISSIONS.item.rmRead), validate("query", QueryRmItemSchema), listRMItemsHandler);
rmRoute.get("/:id", requirePerm(PERMISSIONS.item.rmRead), validate("param", ParamItemSchema), detailRMItemHandler);
// S06: the body limit comes before `validate`, so an oversized body answers 413 first (F5).
rmRoute.post(
    "/",
    requirePerm(PERMISSIONS.item.rmWrite),
    bodyLimit({
        maxSize: 512 * 1024,
        onError: () => { throw new PayloadTooLargeError("Permintaan tambah item melebihi 512 KiB."); },
    }),
    validate("json", RequestCreateRmItemSchema),
    createRMItemHandler,
);
rmRoute.put(
    "/:id",
    requirePerm(PERMISSIONS.item.rmWrite),
    validate("param", ParamItemSchema),
    bodyLimit({
        maxSize: 512 * 1024,
        onError: () => { throw new PayloadTooLargeError("Permintaan ubah item melebihi 512 KiB."); },
    }),
    validate("json", RequestUpdateRmItemSchema),
    updateRMItemHandler,
);

rmRoute.delete(
    "/:id/permanent",
    requirePerm(PERMISSIONS.item.rmDelete),
    validate("param", ParamItemSchema),
    permanentDeleteRMItemHandler,
);
rmRoute.delete("/:id", requirePerm(PERMISSIONS.item.rmDelete), validate("param", ParamItemSchema), trashRMItemHandler);
rmRoute.patch("/:id/restore", requirePerm(PERMISSIONS.item.rmDelete), validate("param", ParamItemSchema), restoreRMItemHandler);

export default rmRoute;

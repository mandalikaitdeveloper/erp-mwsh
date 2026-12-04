import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { REPORT_MAX_BODY_BYTES } from "@erp/shared/report/report.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import {
    bulkOthersFGItemHandler,
    bulkPlanPurchaseFGItemHandler,
    bulkStatusFGItemHandler,
    cleanFGItemTrashHandler,
    createFGItemHandler,
    detailFGItemHandler,
    listFGItemsHandler,
    permanentDeleteFGItemHandler,
    reportCsvFGItemHandler,
    reportPrintFGItemHandler,
    restoreFGItemHandler,
    trashFGItemHandler,
    updateFGItemHandler,
} from "./fg.controller.js";
import { BulkOthersItemSchema, BulkPlanPurchaseItemSchema, BulkStatusItemSchema, ParamItemSchema, QueryFgItemSchema, QueryTrashFgItemSchema, RequestReportFgItemSchema, RequestCreateFgItemBodySchema, RequestUpdateFgItemBodySchema } from "./fg.schema.js";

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
fgRoute.patch(
    "/others",
    requirePerm(PERMISSIONS.item.fgWrite),
    bodyLimit({
        maxSize: 512 * 1024,
        onError: () => { throw new PayloadTooLargeError("Permintaan ubah Others melebihi 512 KiB."); },
    }),
    validate("json", BulkOthersItemSchema),
    bulkOthersFGItemHandler,
);
// BR10: bulk "Rencanakan Pembelian" on or off; static path, so it stays before `/:id`.
fgRoute.patch(
    "/plan-purchase",
    requirePerm(PERMISSIONS.item.fgWrite),
    bodyLimit({
        maxSize: 512 * 1024,
        onError: () => { throw new PayloadTooLargeError("Permintaan ubah Rencanakan Pembelian melebihi 512 KiB."); },
    }),
    validate("json", BulkPlanPurchaseItemSchema),
    bulkPlanPurchaseFGItemHandler,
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
// S06: the body limit comes before `validate`, so an oversized body answers 413 first.
fgRoute.post(
    "/report/print",
    requirePerm(PERMISSIONS.item.fgRead),
    bodyLimit({
        maxSize: REPORT_MAX_BODY_BYTES,
        onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); },
    }),
    validate("json", RequestReportFgItemSchema),
    reportPrintFGItemHandler,
);

fgRoute.get("/", requirePerm(PERMISSIONS.item.fgRead), validate("query", QueryFgItemSchema), listFGItemsHandler);
fgRoute.get("/:id", requirePerm(PERMISSIONS.item.fgRead), validate("param", ParamItemSchema), detailFGItemHandler);
// BR6: the Body schemas add the "rows need Rencanakan Pembelian on" refinement (contract lock).
// S06: the body limit comes before `validate`, so an oversized body answers 413 first (F5).
fgRoute.post(
    "/",
    requirePerm(PERMISSIONS.item.fgWrite),
    bodyLimit({
        maxSize: 512 * 1024,
        onError: () => { throw new PayloadTooLargeError("Permintaan tambah item melebihi 512 KiB."); },
    }),
    validate("json", RequestCreateFgItemBodySchema),
    createFGItemHandler,
);
fgRoute.put(
    "/:id",
    requirePerm(PERMISSIONS.item.fgWrite),
    validate("param", ParamItemSchema),
    bodyLimit({
        maxSize: 512 * 1024,
        onError: () => { throw new PayloadTooLargeError("Permintaan ubah item melebihi 512 KiB."); },
    }),
    validate("json", RequestUpdateFgItemBodySchema),
    updateFGItemHandler,
);

fgRoute.delete(
    "/:id/permanent",
    requirePerm(PERMISSIONS.item.fgDelete),
    validate("param", ParamItemSchema),
    permanentDeleteFGItemHandler,
);
// BR36: `delete_recipe` and `version` come in the query; the schema refuses one without the other (AC82).
fgRoute.delete(
    "/:id",
    requirePerm(PERMISSIONS.item.fgDelete),
    validate("param", ParamItemSchema),
    validate("query", QueryTrashFgItemSchema),
    trashFGItemHandler,
);
fgRoute.patch("/:id/restore", requirePerm(PERMISSIONS.item.fgDelete), validate("param", ParamItemSchema), restoreFGItemHandler);

export default fgRoute;

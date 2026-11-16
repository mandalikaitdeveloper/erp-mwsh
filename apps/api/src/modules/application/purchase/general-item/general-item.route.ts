import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    ParamGeneralItemSchema,
    QueryGeneralItemSchema,
    RequestGeneralItemSchema,
    RequestGeneralItemStatusSchema,
    RequestGeneralItemSuppliersSchema,
} from "./general-item.schema.js";
import {
    changeStatusHandler,
    cleanHandler,
    createHandler,
    detailHandler,
    getSuppliersHandler,
    listHandler,
    restoreHandler,
    saveSuppliersHandler,
    softDeleteHandler,
    updateHandler,
} from "./general-item.controller.js";

// S06: the largest valid body is a handful of short text fields, or at most 5 supplier rows.
const writeBodyLimit = bodyLimit({
    maxSize: 32 * 1024,
    onError: () => { throw new PayloadTooLargeError("Body permintaan melebihi 32 KiB."); },
});

const generalItemRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Static paths first: /clean, /restore/:slug, /status/:slug are matched before /:slug.
generalItemRoute.delete("/clean",
    requirePerm(PERMISSIONS.inventory.itemDelete),
    cleanHandler,
);

generalItemRoute.patch("/restore/:slug",
    requirePerm(PERMISSIONS.inventory.itemDelete),
    validate("param", ParamGeneralItemSchema),
    restoreHandler,
);

// IM5, IM27: the item write key; the status is ACTIVE or DISCONTINUE.
generalItemRoute.patch("/status/:slug",
    requirePerm(PERMISSIONS.inventory.itemWrite),
    validate("param", ParamGeneralItemSchema),
    writeBodyLimit,
    validate("json", RequestGeneralItemStatusSchema),
    changeStatusHandler,
);

generalItemRoute.get("/",
    requirePerm(PERMISSIONS.inventory.itemRead),
    validate("query", QueryGeneralItemSchema),
    listHandler,
);

generalItemRoute.post("/",
    requirePerm(PERMISSIONS.inventory.itemWrite),
    writeBodyLimit,
    validate("json", RequestGeneralItemSchema),
    createHandler,
);

// IM26: supplier prices of a general item.
generalItemRoute.get("/:slug/suppliers",
    requirePerm(PERMISSIONS.inventory.itemRead),
    validate("param", ParamGeneralItemSchema),
    getSuppliersHandler,
);

generalItemRoute.put("/:slug/suppliers",
    requirePerm(PERMISSIONS.inventory.itemWrite),
    validate("param", ParamGeneralItemSchema),
    writeBodyLimit,
    validate("json", RequestGeneralItemSuppliersSchema),
    saveSuppliersHandler,
);

// Resource routes — /:slug last. H01: the update body is derived inline; the status has its own route.
generalItemRoute.patch("/:slug",
    requirePerm(PERMISSIONS.inventory.itemWrite),
    validate("param", ParamGeneralItemSchema),
    writeBodyLimit,
    validate("json", RequestGeneralItemSchema.omit({ status: true }).partial()),
    updateHandler,
);

generalItemRoute.get("/:slug",
    requirePerm(PERMISSIONS.inventory.itemRead),
    validate("param", ParamGeneralItemSchema),
    detailHandler,
);

generalItemRoute.delete("/:slug",
    requirePerm(PERMISSIONS.inventory.itemDelete),
    validate("param", ParamGeneralItemSchema),
    softDeleteHandler,
);

export default generalItemRoute;

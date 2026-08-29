import { Hono } from "hono";
import type { MiddlewareHandler } from "hono";
import { requireAnyPerm, requirePerm } from "../../../../middleware/permission.js";
import { getValidated, hasPerm, validate } from "../../../../lib/validator.js";
import { ForbiddenError } from "../../../../lib/errors.js";
import * as poService from "./po.service.js";
import {
    ParamPurchaseOrderSchema,
    QueryPurchaseOrderSchema,
    RequestPurchaseOrderSchema,
} from "./po.schema.js";
import {
    amendHandler,
    cancelHandler,
    createDraftHandler,
    deleteDraftHandler,
    detailHandler,
    listHandler,
    orderHandler,
    replaceDraftHandler,
} from "./po.controller.js";
import receiptRoute from "./receipt/receipt.route.js";
import candidatesRoute from "./candidates/candidates.route.js";
import openByRmRoute from "./open-by-rm/open-by-rm.route.js";
import suppliersRoute from "./suppliers/suppliers.route.js";
import fragranceCandidatesRoute from "./candidates/fragrance/fragrance.route.js";
import generalLocalCandidatesRoute from "./candidates/general-local/general-local.route.js";
import generalImportCandidatesRoute from "./candidates/general-import/general-import.route.js";
import type { RequestUser } from "../../../../types/index.js";

const poRoute = new Hono<{ Variables: { user: RequestUser } }>();

const slugSchema = ParamPurchaseOrderSchema.pick({ slug: true }).required({ slug: true });
const versionSchema = RequestPurchaseOrderSchema.pick({ expected_version: true }).required({ expected_version: true });
const createDraftSchema = RequestPurchaseOrderSchema.pick({
    supplier_slug: true,
    po_date: true,
    items: true,
    expected_delivery_date: true,
    exchange_rate: true,
    exchange_rate_date: true,
    notes: true,
}).required({ supplier_slug: true, po_date: true, items: true });
const replaceDraftSchema = RequestPurchaseOrderSchema.pick({
    supplier_slug: true,
    po_date: true,
    items: true,
    expected_delivery_date: true,
    exchange_rate: true,
    exchange_rate_date: true,
    notes: true,
    expected_version: true,
}).required({ supplier_slug: true, po_date: true, items: true, expected_version: true });
const amendSchema = RequestPurchaseOrderSchema.pick({
    expected_version: true,
    reason: true,
    expected_delivery_date: true,
}).required({ expected_version: true, reason: true }).strict();
const cancelSchema = RequestPurchaseOrderSchema.pick({
    expected_version: true,
    reason: true,
    cancellations: true,
}).required({ expected_version: true, reason: true, cancellations: true });

const requireDraftWrite: MiddlewareHandler<{ Variables: { user: RequestUser } }> = async (c, next) => {
    if (hasPerm(c, "purchase:po:create")) {
        await next();
        return;
    }
    if (!hasPerm(c, "purchase:candidates:fragrance:read") || !hasPerm(c, "purchase:candidates:fragrance:create")) {
        throw new ForbiddenError("Permission required: purchase:po:create");
    }
    const body = getValidated<{ supplier_slug: string }>(c, "json");
    if (!(await poService.isActiveFragranceSupplier(body.supplier_slug))) {
        throw new ForbiddenError("Permission required: purchase:po:create");
    }
    await next();
};

poRoute.get("/", requirePerm("purchase:po:read"), validate("query", QueryPurchaseOrderSchema, 400), listHandler);
poRoute.route("/", receiptRoute);
poRoute.route("/candidates", candidatesRoute);
poRoute.route("/candidates", suppliersRoute);
poRoute.route("/candidates/fragrance", fragranceCandidatesRoute);
poRoute.route("/candidates/general/local", generalLocalCandidatesRoute);
poRoute.route("/candidates/general/import", generalImportCandidatesRoute);
poRoute.route("/", openByRmRoute);
poRoute.post("/", requireAnyPerm("purchase:po:create", "purchase:candidates:fragrance:create"), validate("json", createDraftSchema, 400), requireDraftWrite, createDraftHandler);
poRoute.patch("/:slug/order", requirePerm("purchase:po:order"), validate("param", slugSchema, 400), validate("json", versionSchema, 400), orderHandler);
poRoute.patch("/:slug/amend", requirePerm("purchase:po:order"), validate("param", slugSchema, 400), validate("json", amendSchema, 400), amendHandler);
poRoute.patch("/:slug/cancel", requirePerm("purchase:po:order"), validate("param", slugSchema, 400), validate("json", cancelSchema, 400), cancelHandler);
poRoute.get("/:slug", requirePerm("purchase:po:read"), validate("param", slugSchema, 400), detailHandler);
poRoute.put("/:slug", requireAnyPerm("purchase:po:create", "purchase:candidates:fragrance:create"), validate("param", slugSchema, 400), validate("json", replaceDraftSchema, 400), requireDraftWrite, replaceDraftHandler);
poRoute.delete("/:slug", requirePerm("purchase:po:delete"), validate("param", slugSchema, 400), validate("json", versionSchema, 400), deleteDraftHandler);

export default poRoute;

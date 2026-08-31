import { Hono } from "hono";
import type { MiddlewareHandler } from "hono";
import { requireAnyPerm, requirePerm } from "../../../../middleware/permission.js";
import { hasPerm, validate } from "../../../../lib/validator.js";
import { ForbiddenError } from "../../../../lib/errors.js";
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
import type { DraftWriteAuthorization } from "./po.service.js";

type PoRouteVariables = {
    user: RequestUser;
    draftWriteAuthorization: DraftWriteAuthorization;
};

const poRoute = new Hono<{ Variables: PoRouteVariables }>();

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

const deriveDraftWriteAuthorization: MiddlewareHandler<{ Variables: PoRouteVariables }> = async (c, next) => {
    const canCreateGeneral = hasPerm(c, "purchase:po:create");
    const canCreateFragrance = hasPerm(c, "purchase:candidates:fragrance:read")
        && hasPerm(c, "purchase:candidates:fragrance:create");
    if (!canCreateGeneral && !canCreateFragrance) {
        throw new ForbiddenError("Permission required: purchase:po:create");
    }
    c.set("draftWriteAuthorization", canCreateGeneral
        ? canCreateFragrance ? "BOTH" : "GENERAL_ONLY"
        : "FRAGRANCE_ONLY");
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
poRoute.post("/", requireAnyPerm("purchase:po:create", "purchase:candidates:fragrance:create"), validate("json", createDraftSchema, 400), deriveDraftWriteAuthorization, createDraftHandler);
poRoute.patch("/:slug/order", requirePerm("purchase:po:order"), validate("param", slugSchema, 400), validate("json", versionSchema, 400), orderHandler);
poRoute.patch("/:slug/amend", requirePerm("purchase:po:order"), validate("param", slugSchema, 400), validate("json", amendSchema, 400), amendHandler);
poRoute.patch("/:slug/cancel", requirePerm("purchase:po:order"), validate("param", slugSchema, 400), validate("json", cancelSchema, 400), cancelHandler);
poRoute.get("/:slug", requirePerm("purchase:po:read"), validate("param", slugSchema, 400), detailHandler);
poRoute.put("/:slug", requireAnyPerm("purchase:po:create", "purchase:candidates:fragrance:create"), validate("param", slugSchema, 400), validate("json", replaceDraftSchema, 400), deriveDraftWriteAuthorization, replaceDraftHandler);
poRoute.delete("/:slug", requirePerm("purchase:po:delete"), validate("param", slugSchema, 400), validate("json", versionSchema, 400), deleteDraftHandler);

export default poRoute;

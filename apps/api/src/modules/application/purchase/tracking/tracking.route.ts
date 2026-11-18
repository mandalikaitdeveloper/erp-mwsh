import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    ParamPurchaseTrackingPoSchema,
    ParamPurchaseTrackingProductionSchema,
    ParamPurchaseTrackingShipmentSchema,
    QueryPurchaseTrackingChangeSchema,
    QueryPurchaseTrackingSchema,
    QueryPurchaseTrackingShipmentSchema,
    RequestPurchaseTrackingProductionSchema,
    RequestPurchaseTrackingShipmentCreateSchema,
    RequestPurchaseTrackingShipmentUpdateSchema,
} from "./tracking.schema.js";
import {
    createShipmentHandler,
    detailHandler,
    listChangesHandler,
    listHandler,
    listShipmentsHandler,
    setProductionHandler,
    shipmentHandler,
    updateShipmentHandler,
} from "./tracking.controller.js";

// Purchase Order Tracking (docs/modules/purchase/tracking/api.md). Every route needs the tracking read key; the
// writes also need the tracking write key. The PO category scope is applied in the service per PO (BR6, S01, S05).
// Query and param validation answer 400; a body answers 422.
const trackingRoute = new Hono<{ Variables: { user: RequestUser } }>();

const read = requirePerm(PERMISSIONS.purchase.trackingRead);
const write = requirePerm(PERMISSIONS.purchase.trackingWrite);

trackingRoute.get("/", read, validate("query", QueryPurchaseTrackingSchema, 400), listHandler);
trackingRoute.get("/:poSlug", read, validate("param", ParamPurchaseTrackingPoSchema, 400), detailHandler);
trackingRoute.get(
    "/:poSlug/shipments",
    read,
    validate("param", ParamPurchaseTrackingPoSchema, 400),
    validate("query", QueryPurchaseTrackingShipmentSchema, 400),
    listShipmentsHandler,
);
trackingRoute.get("/:poSlug/shipments/:shipmentSlug", read, validate("param", ParamPurchaseTrackingShipmentSchema, 400), shipmentHandler);
trackingRoute.get(
    "/:poSlug/changes",
    read,
    validate("param", ParamPurchaseTrackingPoSchema, 400),
    validate("query", QueryPurchaseTrackingChangeSchema, 400),
    listChangesHandler,
);
trackingRoute.put(
    "/:poSlug/items/:poItemSlug/production",
    read,
    write,
    validate("param", ParamPurchaseTrackingProductionSchema, 400),
    validate("json", RequestPurchaseTrackingProductionSchema),
    setProductionHandler,
);
trackingRoute.post(
    "/:poSlug/shipments",
    read,
    write,
    validate("param", ParamPurchaseTrackingPoSchema, 400),
    validate("json", RequestPurchaseTrackingShipmentCreateSchema),
    createShipmentHandler,
);
trackingRoute.patch(
    "/:poSlug/shipments/:shipmentSlug",
    read,
    write,
    validate("param", ParamPurchaseTrackingShipmentSchema, 400),
    validate("json", RequestPurchaseTrackingShipmentUpdateSchema),
    updateShipmentHandler,
);

export default trackingRoute;

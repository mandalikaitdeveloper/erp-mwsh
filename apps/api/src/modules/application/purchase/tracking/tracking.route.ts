import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import { multipartFilesBodyLimit } from "../../qc/incoming/internal/incoming-multipart.shared.js";
import {
    ParamPurchaseTrackingPoSchema,
    ParamPurchaseTrackingProductionSchema,
    ParamPurchaseTrackingShipmentSchema,
    QueryPurchaseTrackingChangeSchema,
    QueryPurchaseTrackingSchema,
    QueryPurchaseTrackingShipmentSchema,
    RequestPurchaseTrackingProductionSchema,
    RequestPurchaseTrackingRemarkSchema,
} from "./tracking.schema.js";
import {
    arriveShipmentHandler,
    createShipmentHandler,
    detailHandler,
    listChangesHandler,
    listHandler,
    listDestinationWarehousesHandler,
    listShipmentsHandler,
    setProductionHandler,
    setRemarkHandler,
    shipmentHandler,
    updateShipmentHandler,
} from "./tracking.controller.js";

// Purchase Order Tracking (docs/modules/purchase/tracking/api.md). Every route needs the tracking read key; the
// writes also need the tracking write key. The PO category scope is applied in the service per PO (BR6, S01, S05).
// Query and param validation answer 400; a body answers 422. Each route names its guard inline (BSEC001).
// The registrations are chained so the route types reach AppType (`@erp/api/client`).

// A write body is bounded before it is parsed (S06, S22). The largest valid body is 100 allocations whose
// 255-character slugs are all JSON-escaped control characters (6 bytes each, about 153 KB) plus bounded notes; 256 KiB
// holds it with room.
const TRACKING_MAX_BODY_BYTES = 256 * 1024;
const limitBody = () => bodyLimit({
    maxSize: TRACKING_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Body PO Tracking melebihi 256 KB"); },
});

// The shipment save and the arrival are multipart (shipment-arrival api.md): the files of one request are at most 100 MB, plus 1 MiB of multipart overhead.
// The body is bounded before it is parsed (S06, S22). The controller parses the parts; the service checks the exact sizes.
// The limit is shared with the receive route (multipartFilesBodyLimit in the QC incoming internal folder).

const trackingRoute = new Hono<{ Variables: { user: RequestUser } }>()
    .get("/", requirePerm(PERMISSIONS.purchase.trackingRead), validate("query", QueryPurchaseTrackingSchema, 400), listHandler)
    // Static path before `/:poSlug`. The Tandai Tiba keys gate it; the caller holds no Warehouse key (BR12, AC29).
    .get(
        "/destination-warehouses",
        requirePerm(PERMISSIONS.purchase.trackingWrite),
        requirePerm(PERMISSIONS.qc.incomingCreate),
        listDestinationWarehousesHandler,
    )
    .get(
        "/:poSlug",
        requirePerm(PERMISSIONS.purchase.trackingRead),
        validate("param", ParamPurchaseTrackingPoSchema, 400),
        detailHandler,
    )
    .get(
        "/:poSlug/shipments",
        requirePerm(PERMISSIONS.purchase.trackingRead),
        validate("param", ParamPurchaseTrackingPoSchema, 400),
        validate("query", QueryPurchaseTrackingShipmentSchema, 400),
        listShipmentsHandler,
    )
    .get(
        "/:poSlug/shipments/:shipmentSlug",
        requirePerm(PERMISSIONS.purchase.trackingRead),
        validate("param", ParamPurchaseTrackingShipmentSchema, 400),
        shipmentHandler,
    )
    .get(
        "/:poSlug/changes",
        requirePerm(PERMISSIONS.purchase.trackingRead),
        validate("param", ParamPurchaseTrackingPoSchema, 400),
        validate("query", QueryPurchaseTrackingChangeSchema, 400),
        listChangesHandler,
    )
    .put(
        "/:poSlug/items/:poItemSlug/production",
        requirePerm(PERMISSIONS.purchase.trackingRead),
        requirePerm(PERMISSIONS.purchase.trackingWrite),
        limitBody(),
        validate("param", ParamPurchaseTrackingProductionSchema, 400),
        validate("json", RequestPurchaseTrackingProductionSchema),
        setProductionHandler,
    )
    .patch(
        "/:poSlug/remark",
        requirePerm(PERMISSIONS.purchase.trackingRead),
        requirePerm(PERMISSIONS.purchase.trackingWrite),
        limitBody(),
        validate("param", ParamPurchaseTrackingPoSchema, 400),
        validate("json", RequestPurchaseTrackingRemarkSchema),
        setRemarkHandler,
    )
    .post(
        "/:poSlug/shipments",
        requirePerm(PERMISSIONS.purchase.trackingRead),
        requirePerm(PERMISSIONS.purchase.trackingWrite),
        multipartFilesBodyLimit(),
        validate("param", ParamPurchaseTrackingPoSchema, 400),
        createShipmentHandler,
    )
    .post(
        "/:poSlug/shipments/:shipmentSlug/arrival",
        requirePerm(PERMISSIONS.purchase.trackingRead),
        requirePerm(PERMISSIONS.purchase.trackingWrite),
        multipartFilesBodyLimit(),
        validate("param", ParamPurchaseTrackingShipmentSchema, 400),
        arriveShipmentHandler,
    )
    .patch(
        "/:poSlug/shipments/:shipmentSlug",
        requirePerm(PERMISSIONS.purchase.trackingRead),
        requirePerm(PERMISSIONS.purchase.trackingWrite),
        multipartFilesBodyLimit(),
        validate("param", ParamPurchaseTrackingShipmentSchema, 400),
        updateShipmentHandler,
    );

export default trackingRoute;

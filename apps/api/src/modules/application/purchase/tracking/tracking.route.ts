import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { QC_ARRIVAL_MAX_TOTAL_BYTES } from "@erp/shared/qc/incoming/incoming.schema";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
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
    arriveShipmentHandler,
    createShipmentHandler,
    detailHandler,
    listChangesHandler,
    listHandler,
    listQcWarehousesHandler,
    listShipmentsHandler,
    setProductionHandler,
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
    onError: () => { throw new PayloadTooLargeError("Body pelacakan melebihi 256 KB"); },
});

// The arrival is multipart (api.md): the files of one request are at most 100 MB, plus 1 MiB of multipart overhead.
// The body is bounded before it is parsed (S06, S22). The controller parses the parts; the service checks the exact sizes.
const ARRIVAL_MULTIPART_OVERHEAD_BYTES = 1024 * 1024;
const limitArrivalBody = () => bodyLimit({
    maxSize: QC_ARRIVAL_MAX_TOTAL_BYTES +ARRIVAL_MULTIPART_OVERHEAD_BYTES,
    onError: () => { throw new PayloadTooLargeError("Total ukuran file maksimal 100 MB", "DOCUMENT_FILE_TOO_LARGE"); },
});

const trackingRoute = new Hono<{ Variables: { user: RequestUser } }>()
    .get("/", requirePerm(PERMISSIONS.purchase.trackingRead), validate("query", QueryPurchaseTrackingSchema, 400), listHandler)
    // Static path before `/:poSlug`. The Tandai Tiba keys gate it; the caller holds no Warehouse key (BR17, AC22, AC23).
    .get(
        "/qc-warehouses",
        requirePerm(PERMISSIONS.purchase.trackingWrite),
        requirePerm(PERMISSIONS.qc.incomingCreate),
        listQcWarehousesHandler,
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
    .post(
        "/:poSlug/shipments",
        requirePerm(PERMISSIONS.purchase.trackingRead),
        requirePerm(PERMISSIONS.purchase.trackingWrite),
        limitBody(),
        validate("param", ParamPurchaseTrackingPoSchema, 400),
        validate("json", RequestPurchaseTrackingShipmentCreateSchema),
        createShipmentHandler,
    )
    .post(
        "/:poSlug/shipments/:shipmentSlug/arrival",
        requirePerm(PERMISSIONS.purchase.trackingRead),
        requirePerm(PERMISSIONS.purchase.trackingWrite),
        limitArrivalBody(),
        validate("param", ParamPurchaseTrackingShipmentSchema, 400),
        arriveShipmentHandler,
    )
    .patch(
        "/:poSlug/shipments/:shipmentSlug",
        requirePerm(PERMISSIONS.purchase.trackingRead),
        requirePerm(PERMISSIONS.purchase.trackingWrite),
        limitBody(),
        validate("param", ParamPurchaseTrackingShipmentSchema, 400),
        validate("json", RequestPurchaseTrackingShipmentUpdateSchema),
        updateShipmentHandler,
    );

export default trackingRoute;

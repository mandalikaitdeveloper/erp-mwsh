import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import { multipartFilesBodyLimit } from "../../qc/incoming/internal/incoming-multipart.shared.js";
import {
    ParamPurchaseTrackingBatchSchema,
    ParamPurchaseTrackingPoSchema,
    ParamPurchaseTrackingProductionSchema,
    ParamPurchaseTrackingShipmentSchema,
    QueryPurchaseTrackingChangeSchema,
    QueryPurchaseTrackingDeliverySchema,
    QueryPurchaseTrackingEtaHistorySchema,
    QueryPurchaseTrackingProductionItemSchema,
    QueryPurchaseTrackingSchema,
    QueryPurchaseTrackingShipmentSchema,
    RequestPurchaseTrackingBatchCreateSchema,
    RequestPurchaseTrackingBatchDeleteSchema,
    RequestPurchaseTrackingBatchUpdateSchema,
    RequestPurchaseTrackingPoEtaDaysSchema,
    RequestPurchaseTrackingProductionSchema,
    RequestPurchaseTrackingRemarkSchema,
} from "./tracking.schema.js";
import {
    createBatchHandler,
    createShipmentHandler,
    deleteBatchHandler,
    detailHandler,
    listChangesHandler,
    listEtaHistoryHandler,
    listHandler,
    listDeliveriesHandler,
    listDestinationWarehousesHandler,
    listProductionItemsHandler,
    listShipmentsHandler,
    setBatchHandler,
    revisePoEtaHandler,
    setProductionHandler,
    setRemarkHandler,
    shipmentHandler,
    shipmentUploadGuard,
    updateShipmentHandler,
} from "./tracking.controller.js";

// shipment-eta-list AC18 (api.md → Changed request): a body with the replaced `eta_date` key answers 400. Every other
// refusal of the ETA body stays 422 in the schema that follows.
const ReplacedEtaDateGuard = z.looseObject({ eta_date: z.never({ error: "Gunakan lead_time_days, bukan eta_date" }).optional() });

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

// The shipment save is multipart (shipment-arrival api.md): the files of one request are at most 100 MB, plus 1 MiB of multipart overhead.
// The upload guard runs first (grants for a body that can carry files, BE-SEC-01). Then the body is bounded before it is parsed (S06, S22). The controller parses the parts; the service checks the exact sizes.
// The limit is shared with the receive route (multipartFilesBodyLimit in the QC incoming internal folder).

const trackingRoute = new Hono<{ Variables: { user: RequestUser } }>()
    .get("/", requirePerm(PERMISSIONS.purchase.trackingRead), validate("query", QueryPurchaseTrackingSchema, 400), listHandler)
    // Static path before `/:poSlug`. The keys of a save with documents gate it; the caller holds no Warehouse key (BR12, AC29).
    .get(
        "/destination-warehouses",
        requirePerm(PERMISSIONS.purchase.trackingWrite),
        requirePerm(PERMISSIONS.qc.incomingCreate),
        listDestinationWarehousesHandler,
    )
    // Static path before `/:poSlug` (plan N5). The category read scope applies in the service (BR6, AB4).
    .get(
        "/production-items",
        requirePerm(PERMISSIONS.purchase.trackingRead),
        validate("query", QueryPurchaseTrackingProductionItemSchema, 400),
        listProductionItemsHandler,
    )
    .get(
        "/deliveries",
        requirePerm(PERMISSIONS.purchase.trackingRead),
        validate("query", QueryPurchaseTrackingDeliverySchema, 400),
        listDeliveriesHandler,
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
    // PU4 T13: the ETA history (BR7, BR8, BR21) and the PO ETA revision (BR8, BR22).
    .get(
        "/:poSlug/eta-history",
        requirePerm(PERMISSIONS.purchase.trackingRead),
        validate("param", ParamPurchaseTrackingPoSchema, 400),
        validate("query", QueryPurchaseTrackingEtaHistorySchema, 400),
        listEtaHistoryHandler,
    )
    .put(
        "/:poSlug/eta",
        requirePerm(PERMISSIONS.purchase.trackingRead),
        requirePerm(PERMISSIONS.purchase.trackingWrite),
        limitBody(),
        validate("param", ParamPurchaseTrackingPoSchema, 400),
        validate("json", ReplacedEtaDateGuard, 400),
        validate("json", RequestPurchaseTrackingPoEtaDaysSchema),
        revisePoEtaHandler,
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
        "/:poSlug/items/:poItemSlug/batches",
        requirePerm(PERMISSIONS.purchase.trackingRead),
        requirePerm(PERMISSIONS.purchase.trackingWrite),
        limitBody(),
        validate("param", ParamPurchaseTrackingProductionSchema, 400),
        validate("json", RequestPurchaseTrackingBatchCreateSchema),
        createBatchHandler,
    )
    .put(
        "/:poSlug/items/:poItemSlug/batches/:batchSlug",
        requirePerm(PERMISSIONS.purchase.trackingRead),
        requirePerm(PERMISSIONS.purchase.trackingWrite),
        limitBody(),
        validate("param", ParamPurchaseTrackingBatchSchema, 400),
        validate("json", RequestPurchaseTrackingBatchUpdateSchema),
        setBatchHandler,
    )
    .delete(
        "/:poSlug/items/:poItemSlug/batches/:batchSlug",
        requirePerm(PERMISSIONS.purchase.trackingRead),
        requirePerm(PERMISSIONS.purchase.trackingWrite),
        limitBody(),
        validate("param", ParamPurchaseTrackingBatchSchema, 400),
        validate("json", RequestPurchaseTrackingBatchDeleteSchema),
        deleteBatchHandler,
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
        validate("param", ParamPurchaseTrackingPoSchema, 400),
        shipmentUploadGuard,
        multipartFilesBodyLimit(),
        createShipmentHandler,
    )
    .patch(
        "/:poSlug/shipments/:shipmentSlug",
        requirePerm(PERMISSIONS.purchase.trackingRead),
        requirePerm(PERMISSIONS.purchase.trackingWrite),
        validate("param", ParamPurchaseTrackingShipmentSchema, 400),
        shipmentUploadGuard,
        multipartFilesBodyLimit(),
        updateShipmentHandler,
    );

export default trackingRoute;

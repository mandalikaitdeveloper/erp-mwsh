import { describe, expect, test } from "bun:test";
import type { hc, InferResponseType } from "hono/client";
import type { JSONParsed } from "hono/utils/types";
import type { AppType } from "../../../rpc.js";
import type {
    ResponsePurchaseTrackingChangeListDTO,
    ResponsePurchaseTrackingDetailDTO,
    ResponsePurchaseTrackingListDTO,
    ResponsePurchaseTrackingProductionDTO,
    ResponsePurchaseTrackingShipmentDTO,
    ResponsePurchaseTrackingShipmentListDTO,
} from "../../../modules/application/purchase/tracking/tracking.schema.js";

// Compile-only assertions (checked by `tsc`, gate step typecheck). The eight tracking routes are part of the public
// AppType surface that `@erp/api/client` re-exports. Each success response also keeps its inferred DTO (dates as JSON
// strings) and its literal status, so `hc<AppType>` callers get the typed success body and the create (201) and
// replay (200) statuses; a status the route never returns infers `never`.
type Client = ReturnType<typeof hc<AppType, "/">>;
type Tracking = Client["api"]["app"]["purchase"]["tracking"];
type Po = Tracking[":poSlug"];

type Has<T, K extends PropertyKey> = K extends keyof T ? true : false;
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type Expect<T extends true> = T;
type Success<T> = { status: "success"; data: JSONParsed<T> };

type ListRoute = Tracking["$get"];
type DetailRoute = Po["$get"];
type ShipmentsRoute = Po["shipments"]["$get"];
type CreateRoute = Po["shipments"]["$post"];
type ShipmentRoute = Po["shipments"][":shipmentSlug"]["$get"];
type UpdateRoute = Po["shipments"][":shipmentSlug"]["$patch"];
type ChangesRoute = Po["changes"]["$get"];
type ProductionRoute = Po["items"][":poItemSlug"]["production"]["$put"];

export type TrackingRpcSurface = [
    Expect<Has<Tracking, "$get">>, // GET /
    Expect<Has<Po, "$get">>, // GET /:poSlug
    Expect<Has<Po["shipments"], "$get">>, // GET /:poSlug/shipments
    Expect<Has<Po["shipments"], "$post">>, // POST /:poSlug/shipments
    Expect<Has<Po["shipments"][":shipmentSlug"], "$get">>, // GET /:poSlug/shipments/:shipmentSlug
    Expect<Has<Po["shipments"][":shipmentSlug"], "$patch">>, // PATCH /:poSlug/shipments/:shipmentSlug
    Expect<Has<Po["changes"], "$get">>, // GET /:poSlug/changes
    Expect<Has<Po["items"][":poItemSlug"]["production"], "$put">>, // PUT /:poSlug/items/:poItemSlug/production
];

export type TrackingRpcResponses = [
    // The success body of each route is its shared DTO inside the standard envelope, at the documented status.
    Expect<Equal<InferResponseType<ListRoute, 200>, Success<ResponsePurchaseTrackingListDTO>>>,
    Expect<Equal<InferResponseType<DetailRoute, 200>, Success<ResponsePurchaseTrackingDetailDTO>>>,
    Expect<Equal<InferResponseType<ShipmentsRoute, 200>, Success<ResponsePurchaseTrackingShipmentListDTO>>>,
    Expect<Equal<InferResponseType<ShipmentRoute, 200>, Success<ResponsePurchaseTrackingShipmentDTO>>>,
    Expect<Equal<InferResponseType<ChangesRoute, 200>, Success<ResponsePurchaseTrackingChangeListDTO>>>,
    Expect<Equal<InferResponseType<ProductionRoute, 200>, Success<ResponsePurchaseTrackingProductionDTO>>>,
    Expect<Equal<InferResponseType<UpdateRoute, 200>, Success<ResponsePurchaseTrackingShipmentDTO>>>,
    // Shipment create answers 201 on creation and 200 on an identical replay, both with the same DTO.
    Expect<Equal<InferResponseType<CreateRoute, 201>, Success<ResponsePurchaseTrackingShipmentDTO>>>,
    Expect<Equal<InferResponseType<CreateRoute, 200>, Success<ResponsePurchaseTrackingShipmentDTO>>>,
    // A status the handler never returns infers `never`: the replay status of the other routes is not invented.
    Expect<Equal<InferResponseType<UpdateRoute, 201>, never>>,
    Expect<Equal<InferResponseType<ListRoute, 201>, never>>,
];

describe("tracking RPC surface", () => {
    test("is asserted at compile time through AppType (see the type tuples above)", () => {
        const surface: TrackingRpcSurface = [true, true, true, true, true, true, true, true];
        const responses: TrackingRpcResponses = [true, true, true, true, true, true, true, true, true, true, true];

        expect(surface).toHaveLength(8);
        expect(responses).toHaveLength(11);
    });
});

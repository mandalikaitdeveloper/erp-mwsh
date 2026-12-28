import { describe, expect, test } from "bun:test";
import type { hc } from "hono/client";
import type { AppType } from "../../../rpc.js";

// Compile-only assertion (checked by `tsc`, gate step typecheck): the eight tracking routes are part of the public
// AppType surface that `@erp/api/client` re-exports, so the frontend can call them with `hc<AppType>`.
type Client = ReturnType<typeof hc<AppType, "/">>;
type Tracking = Client["api"]["app"]["purchase"]["tracking"];
type Po = Tracking[":poSlug"];

type Has<T, K extends PropertyKey> = K extends keyof T ? true : false;
type Expect<T extends true> = T;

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

describe("tracking RPC surface", () => {
    test("is asserted at compile time through AppType (see the type tuple above)", () => {
        const surface: TrackingRpcSurface = [true, true, true, true, true, true, true, true];

        expect(surface).toHaveLength(8);
    });
});

// PU4 T13: the two PO ETA routes are part of the same surface.
export type TrackingEtaRpcSurface = [
    Expect<Has<Po["eta"], "$put">>, // PUT /:poSlug/eta
    Expect<Has<Po["eta-history"], "$get">>, // GET /:poSlug/eta-history
];

describe("tracking RPC surface: PO ETA", () => {
    test("is asserted at compile time through AppType (see the type tuple above)", () => {
        const surface: TrackingEtaRpcSurface = [true, true];

        expect(surface).toHaveLength(2);
    });
});

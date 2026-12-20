import { z } from "zod";
import { ResponsePurchaseTrackingShipmentSchema, type ResponsePurchaseTrackingShipmentDTO } from "../tracking.schema.js";

/**
 * A first response that was stored before the count result (lot-inspection BR32) has no `count_result`. A replay over the
 * release fills it with null, so the retry still returns the first response (S11). A stored field always wins.
 */
const StoredShipmentSchema = z
    .looseObject({ items: z.array(z.looseObject({}).transform((item) => ({ count_result: null, ...item }))) })
    .transform((shipment) => ResponsePurchaseTrackingShipmentSchema.parse(shipment));

/** The stored first response of a shipment command, also one from before the count result. */
export const parseStoredShipment = (response: unknown): ResponsePurchaseTrackingShipmentDTO => StoredShipmentSchema.parse(response);

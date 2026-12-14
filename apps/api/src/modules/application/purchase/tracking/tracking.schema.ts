import { z } from "zod";
import {
    ResponsePurchaseTrackingShipmentItemSchema,
    ResponsePurchaseTrackingShipmentSchema,
} from "@erp/shared/purchase/tracking/tracking.schema";

export * from "@erp/shared/purchase/tracking/tracking.schema";

// Internal (plan N4, N14): the shipment save stays open for an old-row PO until S4-2. Its items have no item, so
// they keep the RM snapshot and the paired FG. The shared contract has item rows only (BR18, T34); this legacy
// shape exists only in the save result and its stored replay.
export const LegacyTrackingShipmentItemSchema = ResponsePurchaseTrackingShipmentItemSchema.omit({
    item: true, unit_id: true, item_unit_ratio: true, item_unit: true, item_unit_qty: true,
}).extend({
    rm_code: z.string().nullable(),
    rm_name: z.string(),
    paired_fg: z.object({ slug: z.string(), name: z.string() }).nullable(),
});
export type LegacyTrackingShipmentItemDTO = z.infer<typeof LegacyTrackingShipmentItemSchema>;

export const TrackingShipmentSaveResultSchema = ResponsePurchaseTrackingShipmentSchema.extend({
    items: z.array(z.union([ResponsePurchaseTrackingShipmentItemSchema, LegacyTrackingShipmentItemSchema])),
});
export type TrackingShipmentSaveResultDTO = z.infer<typeof TrackingShipmentSaveResultSchema>;

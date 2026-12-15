import { z } from "zod";
import { WarehouseTypeEnumSchema } from "@erp/shared";
import {
    RequestWarehouseMainSchema,
    UpdateWarehouseSchema,
    type RequestWarehouseMainDTO,
} from "@erp/shared/warehouse/warehouse.schema";

// BR7: only the supplying side edits the relation, in "Gudang yang Dipasok".
// "Dipasok dari" is read only and has no form.
export const WarehouseSupplyFormSchema = UpdateWarehouseSchema.pick({
    supplies_to_warehouse_slugs: true,
});

// Dialog "Jadikan Gudang Utama" (supply BR9, BR10): "" means no choice yet, which only a Warehouse of two types shows.
export const WarehouseMainFormSchema = RequestWarehouseMainSchema.extend({
    main_kind: z.union([z.literal(""), WarehouseTypeEnumSchema]),
}).refine((values) => values.main_kind !== "", { path: ["main_kind"], message: "Pilih tipe gudang utama" });
export type WarehouseMainFormValues = z.input<typeof WarehouseMainFormSchema>;

/** The wire body of the move. A form value without a choice never reaches the service (the schema refuses it first). */
export function toWarehouseMainRequest(values: WarehouseMainFormValues): RequestWarehouseMainDTO {
    return RequestWarehouseMainSchema.parse(values);
}

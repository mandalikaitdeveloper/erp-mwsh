import { UpdateWarehouseSchema } from "@erp/shared/warehouse/warehouse.schema";

// BR7: only the supplying side edits the relation, in "Gudang yang Dipasok".
// "Dipasok dari" is read only and has no form.
export const WarehouseSupplyFormSchema = UpdateWarehouseSchema.pick({
    supplies_to_warehouse_slugs: true,
});

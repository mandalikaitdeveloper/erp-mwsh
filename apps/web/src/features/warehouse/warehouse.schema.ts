import { UpdateWarehouseSchema } from "@erp/shared/warehouse/warehouse.schema";

export const WarehouseSupplyFormSchema = UpdateWarehouseSchema.pick({
    supplied_from_warehouse_slugs: true,
    supplies_to_warehouse_slugs: true,
});

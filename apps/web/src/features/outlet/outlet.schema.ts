import { z } from "zod";
import { type OutletTypeDTO } from "@erp/shared";

import {
    OUTLET_SORT_KEYS,
    ParamOutletSchema,
    RequestOutletSchema,
    UpdateOutletSchema,
    type ParamOutletDTO,
} from "@erp/shared/outlet/outlet.schema";

export { OUTLET_SORT_KEYS, ParamOutletSchema, type ParamOutletDTO };

// Tambah Outlet (BR23): one required Gudang Pemasok Utama. The supply list is not in this form.
export const OutletCreateFormSchema = RequestOutletSchema
    .omit({ supply_warehouse_slugs: true })
    .extend({
        primary_warehouse_slug: z.string().trim().min(1, "Gudang Pemasok Utama wajib diisi"),
    });

// Ubah Outlet (BR23): no supplier field. The name stays required on save.
export const OutletUpdateFormSchema = UpdateOutletSchema.extend({
    name: RequestOutletSchema.shape.name,
});

export const OUTLET_TYPE_LABELS: Record<OutletTypeDTO, string> = {
    RETAIL: "Retail",
    ONLINE: "Online",
    POPUP: "Pop-up",
};

export const OUTLET_TYPE_STYLES: Record<OutletTypeDTO, string> = {
    RETAIL: "bg-primary/10 text-primary border-primary/20",
    ONLINE: "bg-info/10 text-info border-info/25",
    POPUP: "bg-info/10 text-info border-info/25",
};

export interface OutletSupplyDTO {
    warehouse_slug: string;
    name: string;
    priority: number;
}

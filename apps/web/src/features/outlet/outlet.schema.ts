import { type OutletTypeDTO } from "@erp/shared";

import {
    OUTLET_SORT_KEYS,
    ParamOutletSchema,
    type ParamOutletDTO,
} from "@erp/shared/outlet/outlet.schema";

export { OUTLET_SORT_KEYS, ParamOutletSchema, type ParamOutletDTO };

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

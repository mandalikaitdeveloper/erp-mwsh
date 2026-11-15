import { queryOptions } from "@tanstack/react-query";
import * as service from "./supplier.service";

export const FG_SUPPLIER_KEY = "inventory.fg.supplier";

export const fgSupplierQueries = {
    suppliers: (slug: string) =>
        queryOptions({ queryKey: [FG_SUPPLIER_KEY, slug], queryFn: () => service.suppliers(slug) }),
};

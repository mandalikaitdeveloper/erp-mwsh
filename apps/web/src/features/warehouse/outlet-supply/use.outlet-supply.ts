import { useQuery, useMutation, useQueryClient, skipToken } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import type { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import type { RequestWarehouseOutletSupplyDTO, ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { warehouseQueries } from "../warehouse.queries";
import { OUTLET_SUPPLY_KEY, outletSupplyQueries } from "./outlet-supply.queries";
import * as outletSupplyService from "./outlet-supply.service";
import { WAREHOUSE_KEY } from "../warehouse.queries";
import { OUTLET_KEY } from "@/features/outlet/outlet.queries";

export function useOutletSupplyOptions(enabled: boolean) {
    const options = outletSupplyQueries.options();
    const query = useQuery({ queryKey: options.queryKey, queryFn: enabled ? options.queryFn : skipToken });
    return { ...query, isLoading: enabled && query.isPending };
}

// The Warehouse slug is bound here; the request body is the Outlet set only.
export function useFormWarehouseOutletSupply(slug: string) {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    return useMutation<ResponseWarehouseDTO, ApiClientError, RequestWarehouseOutletSupplyDTO>({
        mutationKey: ["warehouses", slug, "outlet-supplies"],
        mutationFn: (body) => outletSupplyService.saveOutletSupplies(slug, body),
        onSuccess: async () => {
            setNotif({ title: "Outlet yang Disuplai", message: "Outlet yang disuplai disimpan." });
            await Promise.all([
                qc.invalidateQueries({ queryKey: [OUTLET_SUPPLY_KEY], type: "all" }),
                qc.invalidateQueries({ queryKey: warehouseQueries.detail(slug).queryKey, type: "all" }),
                qc.invalidateQueries({ queryKey: [WAREHOUSE_KEY], type: "all" }),
                qc.invalidateQueries({ queryKey: [OUTLET_KEY], type: "all" }),
            ]);
        },
        onError: async (error) => {
            if (error.status === 404) {
                await qc.invalidateQueries({ queryKey: warehouseQueries.detail(slug).queryKey, type: "all" });
            }
        },
    });
}

import { useItemStockLocations } from "@/features/warehouse/stock/stock/use.stock";
import type { ItemStockType } from "./disposal.service";

/**
 * The Gudang choices of a disposal form (BR47). `purpose=disposal` adds the live Gudang QC to the STANDARD list.
 * FG takes both. RM takes Gudang QC only: the plain list holds the STANDARD Warehouses, so the difference is Gudang QC.
 */
export function useDisposalLocations(type: ItemStockType) {
    const withQc = useItemStockLocations(type, "disposal");
    const standard = useItemStockLocations(type);
    if (type === "fg") return withQc;
    const standardSlugs = new Set((standard.data?.locations ?? []).map((location) => location.slug));
    const data = withQc.data && standard.data ? { locations: withQc.data.locations.filter((location) => !standardSlugs.has(location.slug)) } : undefined;
    return { ...withQc, data, isLoading: withQc.isLoading || standard.isLoading, isError: withQc.isError || standard.isError, refetch: withQc.refetch };
}

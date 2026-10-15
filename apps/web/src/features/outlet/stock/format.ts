import { ParseDate } from "@/lib/utils";

export const formatQty = (value: number): string => value.toLocaleString("id-ID");

export const formatSize = (size: number | null, unit: string | null): string =>
    size === null ? "—" : `${size}${unit ? ` ${unit}` : ""}`;

export const formatStockDate = (value: Date | null): string => (value ? ParseDate(value) : "—");

import type { ReactNode } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// The sentinel of "Semua". A slug, a direction, and a status never hold "*" (L335).
const ALL = "*";

interface OutletFilterSelectProps {
    label: string;
    value: string | undefined;
    onChange: (value: string | undefined) => void;
    children: ReactNode;
}

/** A filter select of a tab of Stok Item Outlet: the first option "Semua" clears the filter (S7f Transfer, S7g Impor Penjualan). */
export function OutletFilterSelect({ label, value, onChange, children }: OutletFilterSelectProps) {
    return (
        <Select value={value ?? ALL} onValueChange={(next) => onChange(next === ALL ? undefined : next)}>
            <SelectTrigger aria-label={label} className="h-9 w-full bg-card sm:w-48">
                <SelectValue placeholder={label} />
            </SelectTrigger>
            <SelectContent>
                <SelectItem value={ALL}>Semua</SelectItem>
                {children}
            </SelectContent>
        </Select>
    );
}

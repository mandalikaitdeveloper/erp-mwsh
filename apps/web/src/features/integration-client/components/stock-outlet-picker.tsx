import { useState } from "react";
import { Check, ChevronsUpDown, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { useDebounce } from "@/shared/hooks";
import type {
    ResponseIntegrationStockLocationOptionDTO, ResponseIntegrationStockOutletDTO,
} from "@erp/shared/integration/client/client.schema";
import { useIntegrationStockLocationOptions } from "../use.integration-client";

type StockOutletPickerProps = {
    value: string[];
    // Outlet codes: the code is the integration key of an outlet (BR20).
    onChange: (codes: string[]) => void;
    // The edited client; its own outlets stay selectable. null for a new client.
    clientCode: string | null;
    // Chip labels of the outlets the client holds now (detail answer).
    initialOutlets: ResponseIntegrationStockOutletDTO[];
    error?: string;
};

const outletLabel = (outlet: ResponseIntegrationStockOutletDTO) => `${outlet.code} — ${outlet.name}`;

// Outlet picker of "Ubah Client": search by code or name, first 20 results (ui.md → List loading mode).
export function StockOutletPicker({ value, onChange, clientCode, initialOutlets, error }: StockOutletPickerProps) {
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState("");
    const debounced = useDebounce(search, 300);
    const [labels, setLabels] = useState(() => new Map(initialOutlets.map((outlet) => [outlet.code, outlet])));
    const { options, isLoading, isError, refetch } = useIntegrationStockLocationOptions(
        open ? { search: debounced.trim() || undefined, page: 1, take: 20 } : null,
    );

    const isTaken = (option: ResponseIntegrationStockLocationOptionDTO) =>
        option.assigned_client_code !== null && option.assigned_client_code !== clientCode;
    const toggle = (option: ResponseIntegrationStockLocationOptionDTO) => {
        if (value.includes(option.code)) {
            onChange(value.filter((code) => code !== option.code));
            return;
        }
        setLabels((current) => new Map(current).set(option.code, option));
        onChange([...value, option.code]);
    };

    return (
        <div className="flex flex-col gap-1.5">
            <Label htmlFor="stock-outlet-picker" className="text-[10px] font-extrabold uppercase text-muted-foreground">Outlet stok</Label>
            <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger asChild>
                    <Button
                        id="stock-outlet-picker"
                        type="button"
                        variant="outline"
                        role="combobox"
                        aria-expanded={open}
                        className={cn("w-full justify-between font-medium", error && "border-destructive")}
                    >
                        <span className="text-muted-foreground">Cari kode atau nama outlet</span>
                        <ChevronsUpDown className="size-4 opacity-50" aria-hidden />
                    </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="p-0" style={{ width: "var(--radix-popover-trigger-width)" }}>
                    <Command shouldFilter={false}>
                        <CommandInput placeholder="Cari kode atau nama outlet" value={search} onValueChange={setSearch} />
                        <CommandList>
                            {isLoading && <p className="px-3 py-2 text-sm text-muted-foreground">Memuat outlet...</p>}
                            {isError && !isLoading && (
                                <div role="alert" className="flex items-center justify-between gap-2 px-3 py-2 text-sm text-destructive">
                                    <span>Gagal memuat outlet.</span>
                                    <Button type="button" variant="ghost" size="sm" onClick={() => void refetch()}>Coba lagi</Button>
                                </div>
                            )}
                            {!isLoading && !isError && <CommandEmpty>Outlet tidak ditemukan</CommandEmpty>}
                            <CommandGroup>
                                {options.map((option) => (
                                    <CommandItem key={option.code} value={option.code} disabled={isTaken(option)} onSelect={() => toggle(option)}>
                                        <Check className={cn("size-4", value.includes(option.code) ? "opacity-100" : "opacity-0")} aria-hidden />
                                        <span>{outletLabel(option)}</span>
                                        {isTaken(option) && (
                                            <span className="ml-auto text-[11px] text-muted-foreground">dipakai: {option.assigned_client_code}</span>
                                        )}
                                    </CommandItem>
                                ))}
                            </CommandGroup>
                        </CommandList>
                    </Command>
                </PopoverContent>
            </Popover>
            {value.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                    {value.map((code) => {
                        const outlet = labels.get(code);
                        return (
                            <Badge key={code} variant="secondary" className="gap-1 rounded-sm px-2 py-0.5 font-medium">
                                <span>{outlet ? outletLabel(outlet) : code}</span>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="size-4 p-0"
                                    aria-label={`Hapus ${code}`}
                                    onClick={() => onChange(value.filter((item) => item !== code))}
                                >
                                    <X className="size-3" aria-hidden />
                                </Button>
                            </Badge>
                        );
                    })}
                </div>
            )}
            <p className="text-[11px] text-muted-foreground">
                Stok outlet terpilih berubah lewat dokumen dari client ini dan lewat transfer item ERP. Adjust, pindah kondisi, dan Impor Penjualan Outlet dari ERP ditolak di outlet ini.
            </p>
            {error && <p className="text-[11px] text-destructive">{error}</p>}
        </div>
    );
}

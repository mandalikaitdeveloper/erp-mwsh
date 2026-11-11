import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SupplierCurrency, type SupplierCurrencyDTO } from "@erp/shared/enums";

interface Props {
    value?: SupplierCurrencyDTO | null;
    onChange: (currency: SupplierCurrencyDTO) => void;
    "aria-label": string;
    disabled?: boolean;
}

// One currency select for a supplier row of the RM form and the FG builder (BR11).
export function SupplierCurrencySelect({ value, onChange, disabled, "aria-label": ariaLabel }: Props) {
    return (
        <Select
            value={value ?? ""}
            disabled={disabled}
            onValueChange={(next) => {
                const currency = SupplierCurrency.find((item) => item === next);
                if (currency) onChange(currency);
            }}
        >
            <SelectTrigger size="sm" aria-label={ariaLabel} className="h-8 w-full text-xs">
                <SelectValue placeholder="Pilih" />
            </SelectTrigger>
            <SelectContent>
                {SupplierCurrency.map((currency) => (
                    <SelectItem key={currency} value={currency} className="text-xs">{currency}</SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
}

import type { ReactNode } from "react";
import { Search } from "lucide-react";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";

export function RecipeToolbar({ title, search, onSearch, filters, actions }: { title: string; search: string; onSearch: (value: string) => void; filters?: ReactNode; actions?: ReactNode }) {
    return <div className="flex flex-col gap-4 rounded-md border border-border bg-muted/50 p-4 md:flex-row md:items-center md:justify-between">
        <div className="flex w-full flex-col gap-2 md:w-auto md:flex-1 md:flex-row md:items-center">
            <InputGroup className="bg-card md:max-w-sm">
                <InputGroupAddon><Search className="size-4" aria-hidden /></InputGroupAddon>
                <InputGroupInput placeholder="Cari kode/nama FG, barcode/nama RM..." aria-label={`Cari ${title}`} value={search} onChange={event => onSearch(event.target.value)} />
            </InputGroup>
            {filters}
        </div>
        <div className="flex w-full flex-col gap-2 md:w-auto md:flex-row md:flex-wrap md:items-center">{actions}</div>
    </div>;
}

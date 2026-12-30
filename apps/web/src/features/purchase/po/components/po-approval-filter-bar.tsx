import type { ReactNode } from "react";
import { formatNumber } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Search } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import { PURCHASE_ORDER_APPROVAL_KIND, type PurchaseOrderApprovalKindDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import { PURCHASE_ORDER_APPROVAL_KIND_LABELS } from "../po.labels";

const SEARCH_LABEL = "Cari nomor PO, SKU, atau nama item";

export function PurchaseApprovalFilterBar({
    state,
    total,
    columnSettings,
}: {
    total?: number;
    columnSettings: ReactNode;
    state: {
        search: string;
        setSearch: (val: string) => void;
        category?: PurchaseOrderCategoryDTO | null;
        setCategory: (val: PurchaseOrderCategoryDTO | null) => void;
        /** PU3 (ui.md → Approval inbox): the kind lives in the URL; absent = every kind. */
        kind?: PurchaseOrderApprovalKindDTO | null;
        setKind: (val: PurchaseOrderApprovalKindDTO | null) => void;
    };
}) {
    return (
        <div className="sticky -top-4 z-40 flex flex-wrap items-center gap-2 bg-card p-3 md:-top-6 lg:py-2">
            <h2 className="mr-auto text-sm font-bold max-lg:order-last max-lg:w-full" aria-live="polite">
                Menunggu keputusan Anda <span className="font-medium text-muted-foreground">({total == null ? "—" : formatNumber(total)})</span>
            </h2>
            <div className="relative w-full sm:w-auto sm:min-w-52 sm:flex-1 lg:max-w-sm">
                <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                    aria-label={SEARCH_LABEL}
                    placeholder={SEARCH_LABEL}
                    className="h-11 border-input pl-9 text-xs md:text-xs lg:h-9"
                    value={state.search}
                    onChange={(event) => state.setSearch(event.target.value)}
                />
            </div>
            <Select
                value={state.category ?? "ALL"}
                onValueChange={(val) => state.setCategory(val === "ALL" ? null : val as PurchaseOrderCategoryDTO)}
            >
                <SelectTrigger aria-label="Kategori PO" className="w-full bg-card text-xs max-lg:data-[size=default]:h-11 sm:w-40">
                    <SelectValue placeholder="Semua Kategori" />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value="ALL">Semua Kategori</SelectItem>
                    <SelectItem value="FRAGRANCE">Fragrance</SelectItem>
                    <SelectItem value="IMPORT">Impor</SelectItem>
                    <SelectItem value="LOCAL">Lokal</SelectItem>
                </SelectContent>
            </Select>
            <Select
                value={state.kind ?? "ALL"}
                onValueChange={(val) => state.setKind(val === "ALL" ? null : PURCHASE_ORDER_APPROVAL_KIND.find((kind) => kind === val) ?? null)}
            >
                <SelectTrigger aria-label="Jenis" className="w-full bg-card text-xs max-lg:data-[size=default]:h-11 sm:w-36">
                    <SelectValue placeholder="Semua Jenis" />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value="ALL">Semua Jenis</SelectItem>
                    {PURCHASE_ORDER_APPROVAL_KIND.map((kind) => (
                        <SelectItem key={kind} value={kind}>{PURCHASE_ORDER_APPROVAL_KIND_LABELS[kind]}</SelectItem>
                    ))}
                </SelectContent>
            </Select>
            <div className="hidden lg:block [&_button]:h-9">{columnSettings}</div>
        </div>
    );
}

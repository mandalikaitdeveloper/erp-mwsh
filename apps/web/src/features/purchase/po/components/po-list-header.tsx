import type { ReactNode } from "react";
import type { PurchaseOrderCategory } from "../po-permissions";
import { PurchaseOrderCategoryRadio } from "./po-category-radio";

interface PurchaseOrderListHeaderProps {
    category: PurchaseOrderCategory | undefined;
    categories: readonly { value: PurchaseOrderCategory; label: string }[];
    onCategoryChange: (value: PurchaseOrderCategory) => void;
    actions?: ReactNode;
}

export function PurchaseOrderListHeader({ category, categories, onCategoryChange, actions }: PurchaseOrderListHeaderProps) {
    return (
        <header className="flex min-w-0 flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
                <h1 className="min-w-0 text-balance text-2xl font-bold tracking-tight text-primary">Pesanan Pembelian (PO)</h1>
                {actions}
            </div>
            <PurchaseOrderCategoryRadio category={category} categories={categories} onCategoryChange={onCategoryChange} />
        </header>
    );
}

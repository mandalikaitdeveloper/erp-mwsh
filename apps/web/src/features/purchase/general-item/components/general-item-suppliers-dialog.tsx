import { ItemSuppliersDialog } from "@/features/inventory/fg/supplier/components/item-suppliers-dialog";
import { useFormGeneralItemSuppliers, useGeneralItemSuppliers } from "../use.general-item";

export interface GeneralItemSuppliersItem {
    slug: string;
    sku: string;
    name: string;
}

interface Props {
    item: GeneralItemSuppliersItem | null;
    onOpenChange: (open: boolean) => void;
}

// "Supplier & Harga" of a general item (IM26): PUT /purchase/general-items/:slug/suppliers.
export function GeneralItemSuppliersDialog({ item, onOpenChange }: Props) {
    const rows = useGeneralItemSuppliers(item?.slug);
    const save = useFormGeneralItemSuppliers();

    return (
        <ItemSuppliersDialog
            open={item !== null}
            onOpenChange={onOpenChange}
            itemLabel={item ? `${item.sku} — ${item.name}` : ""}
            suppliers={rows.data?.suppliers}
            isError={rows.isError}
            isPending={save.isPending}
            onSave={(body) => (item ? save.mutateAsync({ slug: item.slug, body }) : Promise.resolve())}
        />
    );
}

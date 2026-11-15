import { useFgSuppliers, useFormFgSuppliers } from "../use.supplier";
import { ItemSuppliersDialog } from "./item-suppliers-dialog";

export interface FgSuppliersItem {
    slug: string;
    sku: string;
    name: string;
}

interface Props {
    item: FgSuppliersItem | null;
    onOpenChange: (open: boolean) => void;
}

// "Supplier & Harga" of an FG-only item (IM26): PUT /inventory/fg/:slug/suppliers.
export function FgSuppliersDialog({ item, onOpenChange }: Props) {
    const rows = useFgSuppliers(item?.slug);
    const save = useFormFgSuppliers();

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

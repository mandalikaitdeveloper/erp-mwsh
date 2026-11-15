import { useForm, type SubmitHandler } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { RequestAddRMRoleSchema, type RequestAddRMRoleDTO } from "@erp/shared/inventory/item/item.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { handleApiFormError } from "@/lib/utils/error";
import { useActionFGRole } from "../use.fg";

export interface AddRmRoleItem {
    slug: string;
    sku: string;
    name: string;
}

interface Props {
    item: AddRmRoleItem | null;
    onOpenChange: (open: boolean) => void;
    onCloseAutoFocus?: (event: Event) => void;
}

// "Tambah peran RM" (ui.md): the RM role fields only. The hook shows the success toast and the error toast,
// and refreshes both menus (IM20). A validation detail of the server lands at the field.
function AddRmRoleBody({ item, onOpenChange }: { item: AddRmRoleItem; onOpenChange: (open: boolean) => void }) {
    const { addRmRole } = useActionFGRole();
    const form = useForm<RequestAddRMRoleDTO>({
        resolver: zodResolver(RequestAddRMRoleSchema),
        defaultValues: { min_stock: 0 },
    });

    const onSubmit: SubmitHandler<RequestAddRMRoleDTO> = async (body) => {
        try {
            await addRmRole.mutateAsync({ slug: item.slug, body });
            onOpenChange(false);
        } catch (error) {
            handleApiFormError(error, form.setError);
        }
    };

    return (
        <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
            <InputForm
                type="number"
                step="any"
                control={form.control}
                name="min_stock"
                label="Stok minimum"
                blankNumberValue={null}
                error={form.formState.errors.min_stock}
            />
            <DialogFooter>
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
                <Button type="submit" disabled={addRmRole.isPending}>
                    {addRmRole.isPending && <Loader2 aria-hidden="true" className="animate-spin" />}
                    Tambah
                </Button>
            </DialogFooter>
        </Form>
    );
}

export function AddRmRoleDialog({ item, onOpenChange, onCloseAutoFocus }: Props) {
    return (
        <Dialog open={item !== null} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md" onCloseAutoFocus={onCloseAutoFocus}>
                <DialogHeader>
                    <DialogTitle>{item ? `Tambah peran RM — ${item.name}` : "Tambah peran RM"}</DialogTitle>
                    <DialogDescription>Barang ini juga akan muncul di Daftar RM.</DialogDescription>
                </DialogHeader>
                {item && <AddRmRoleBody key={item.slug} item={item} onOpenChange={onOpenChange} />}
            </DialogContent>
        </Dialog>
    );
}

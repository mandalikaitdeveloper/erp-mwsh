import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { PurchaseOrderCategory } from "../po-permissions";

type PoManualCategoryDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** Only the categories where the user can draft. */
    categories: readonly { value: PurchaseOrderCategory; label: string }[];
    onPick: (category: PurchaseOrderCategory) => void;
};

/** A manual PO belongs to one category. The buyer names it here, when the list filter does not decide it. */
export function PoManualCategoryDialog({ open, onOpenChange, categories, onPick }: PoManualCategoryDialogProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Pilih kategori PO</DialogTitle>
                    <DialogDescription>PO manual dibuat dalam satu kategori. Pilih kategori sebelum mengisi formulir.</DialogDescription>
                </DialogHeader>
                <div className="flex flex-col gap-2">
                    {categories.map((option) => (
                        <Button key={option.value} type="button" variant="outline" onClick={() => onPick(option.value)}>{option.label}</Button>
                    ))}
                </div>
            </DialogContent>
        </Dialog>
    );
}

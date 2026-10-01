import { Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useActionRecipe } from "../use.recipe";

interface Props {
    fgSlug: string;
    fgName: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export function DeleteRecipeDialog({ fgSlug, fgName, open, onOpenChange }: Props) {
    const { destroy } = useActionRecipe();

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-sm">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-destructive/10 p-2.5">
                        <Trash2 className="size-5 text-destructive" aria-hidden />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">Hapus Resep</DialogTitle>
                        <p className="text-[11px] text-muted-foreground">{fgName}</p>
                    </div>
                </DialogHeader>
                <p className="text-sm text-muted-foreground">
                    Semua bahan baku dalam resep ini akan dihapus. Tindakan ini tidak bisa dibatalkan.
                </p>
                <div className="flex justify-end gap-2 pt-2">
                    <Button type="button" variant="ghost" size="sm" className="font-bold text-muted-foreground" onClick={() => onOpenChange(false)}>
                        Batal
                    </Button>
                    <Button type="button" variant="destructive" size="sm" className="font-bold" disabled={destroy.isPending} onClick={() => destroy.mutate(fgSlug, { onSuccess: () => onOpenChange(false) })}>
                        {destroy.isPending ? "Menghapus..." : "Hapus"}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}

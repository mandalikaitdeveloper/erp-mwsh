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
                <DialogHeader>
                    <DialogTitle className="text-base font-bold text-foreground">Hapus Resep — {fgName}</DialogTitle>
                </DialogHeader>
                <p className="text-sm text-muted-foreground">
                    Semua bahan baku dalam resep ini akan dihapus. Tindakan ini tidak bisa dibatalkan.
                </p>
                <div className="flex gap-2 pt-2">
                    <Button type="button" variant="ghost" size="sm" className="w-1/4 font-bold text-muted-foreground" onClick={() => onOpenChange(false)}>
                        Batal
                    </Button>
                    <Button variant="destructive" size="sm" className="w-3/4 font-bold" disabled={destroy.isPending} onClick={() => destroy.mutate(fgSlug, { onSuccess: () => onOpenChange(false) })}>
                        {destroy.isPending ? "Menghapus..." : "Hapus"}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}

import { Trash2 } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useActionUser } from "../../use.user";
import type { ResponseUserDTO } from "../../user.schema";

type Props = { user: ResponseUserDTO; open: boolean; onClose: () => void };

export function SoftDeleteDialog({ user, open, onClose }: Props) {
    const { softDelete } = useActionUser(user.id);

    const submit = () => {
        softDelete.mutate(undefined, { onSuccess: onClose });
    };

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <Trash2 className="size-5 text-amber-500" /> Hapus User
                    </DialogTitle>
                    <DialogDescription>
                        User <strong>{user.email}</strong> akan dihapus (soft delete) dan semua
                        sesi aktifnya dicabut. Data masih bisa dipulihkan oleh admin.
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <Button type="button" variant="ghost" onClick={onClose}>
                        Batal
                    </Button>
                    <Button
                        type="button"
                        variant="destructive"
                        onClick={submit}
                        disabled={softDelete.isPending}
                    >
                        Hapus
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

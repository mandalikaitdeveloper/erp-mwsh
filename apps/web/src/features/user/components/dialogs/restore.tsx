import { ArchiveRestore } from "lucide-react";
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

export function RestoreDialog({ user, open, onClose }: Props) {
    const { restore } = useActionUser(user.id);

    const submit = () => {
        restore.mutate(undefined, { onSuccess: onClose });
    };

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <ArchiveRestore className="size-5 text-primary" /> Pulihkan User
                    </DialogTitle>
                    <DialogDescription>
                        Akun <strong>{user.email}</strong> akan dipulihkan dan kembali muncul di
                        daftar user aktif.
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <Button type="button" variant="ghost" onClick={onClose}>
                        Batal
                    </Button>
                    <Button type="button" onClick={submit} disabled={restore.isPending}>
                        Pulihkan
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

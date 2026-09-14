import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { UserCog } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { handleApiFormError } from "@/lib/utils/error";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { useActionUser } from "../../use.user";
import { usePositionOptions } from "../../user.position";
import { RequestUserSchema, type ResponseUserDTO } from "../../user.schema";

const ChangePositionSchema = RequestUserSchema.pick({ position_id: true });
type ChangePositionDTO = z.input<typeof ChangePositionSchema>;

type Props = { user: ResponseUserDTO; open: boolean; onClose: () => void };

export function ChangePositionDialog({ user, open, onClose }: Props) {
    const { options, isLoading } = usePositionOptions();
    const { changePosition } = useActionUser(user.id);

    const form = useForm<ChangePositionDTO>({
        resolver: zodResolver(ChangePositionSchema),
        defaultValues: { position_id: user.position.id },
    });

    const onSubmit = (data: ChangePositionDTO) => {
        changePosition.mutate(data, { onSuccess: onClose, onError: (error) => handleApiFormError(error, form.setError) });
    };

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <UserCog className="size-5 text-primary" /> Ganti Posisi
                    </DialogTitle>
                    <DialogDescription>
                        Ubah posisi untuk <strong>{user.email}</strong>. Sesi aktif user akan
                        dicabut otomatis setelah perubahan.
                    </DialogDescription>
                </DialogHeader>
                <Form
                    methods={form}
                    onSubmit={form.handleSubmit(onSubmit)}
                    className="flex flex-col gap-3"
                >
                    <SelectForm
                        control={form.control}
                        error={form.formState.errors.position_id}
                        name="position_id"
                        label="Posisi"
                        placeholder="Pilih posisi"
                        options={options}
                        isLoading={isLoading}
                        canSearching
                        required
                    />
                    <DialogFooter>
                        <Button type="button" variant="ghost" onClick={onClose}>
                            Batal
                        </Button>
                        <Button type="submit" disabled={changePosition.isPending}>
                            Simpan
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { handleApiFormError } from "@/lib/utils/error";
import { RequestQCAttachmentSchema, type RequestQCAttachmentDTO, type ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import { useAttachmentDelete } from "../use.attachment";
import { randomUUID } from "node:crypto";

function generateUUID(): string {
  return randomUUID();
}

export function AttachmentDeleteDialog({
  open,
  onOpenChange,
  attachment,
  ownerType,
  ownerSlug,
  ownerVersion,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  attachment: ResponseQCAttachmentDTO;
  ownerType: "INCOMING" | "ISSUE" | "HANDOVER";
  ownerSlug: string;
  ownerVersion: number;
}) {
  const deleteAttachment = useAttachmentDelete(ownerType, ownerSlug);
  const form = useForm<RequestQCAttachmentDTO>({
    resolver: zodResolver(RequestQCAttachmentSchema),
    defaultValues: { reason: "" },
  });

  const submit = form.handleSubmit((values) => {
    deleteAttachment.mutate(
      {
        attachment_slug: attachment.slug,
        data: {
          expected_version: ownerVersion,
          idempotency_key: generateUUID(),
          reason: values.reason || "",
        },
      },
      {
        onSuccess: () => onOpenChange(false),
        onError: (error) => {
          if (!handleApiFormError(error, form.setError)) {
            form.setError("root", { message: error.message });
          }
        },
      }
    );
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader className="flex flex-row items-center gap-3">
          <div className="rounded-md bg-destructive/10 p-2.5">
            <Trash2 className="size-5 text-destructive" aria-hidden />
          </div>
          <div>
            <DialogTitle className="text-base font-bold text-foreground">Hapus Lampiran</DialogTitle>
            <DialogDescription className="text-[11px] text-muted-foreground">"{attachment.title}" akan dihapus permanen dari dokumen.</DialogDescription>
          </div>
        </DialogHeader>
        <Form methods={form} onSubmit={submit} className="flex flex-col gap-3">
          <TextareaForm name="reason" control={form.control} label="Alasan penghapusan" error={form.formState.errors.reason} maxLength={500} />
          {form.formState.errors.root && <p role="alert" className="text-xs text-destructive">{form.formState.errors.root.message}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" variant="destructive" size="sm" disabled={deleteAttachment.isPending}>
              {deleteAttachment.isPending ? "Menghapus..." : "Hapus"}
            </Button>
          </div>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

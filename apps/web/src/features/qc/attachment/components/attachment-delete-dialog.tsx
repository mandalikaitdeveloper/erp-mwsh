import { useEffect } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TextareaForm } from "@/components/ui/form/text.area";
import { RequestQCAttachmentSchema, type ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import type { QCAttachmentOwnerTypeDTO } from "@erp/shared/enums";
import { apiErrorCode } from "@/lib/api";
import { showQCApiError } from "@/features/qc/qc-form";
import { useFocusFirstError } from "@/features/qc/use.focus-first-error";
import { useQCDialogSession } from "@/features/qc/use.qc-dialog-session";
import { QCForm, QCFormError } from "@/features/qc/components/qc-ui";
import { useAttachmentDelete } from "../use.attachment";

// The API requires a reason; the hook adds expected_version and idempotency_key.
const DeleteFormSchema = RequestQCAttachmentSchema.pick({ reason: true }).required({ reason: true });
type DeleteFormValues = { reason: string };

// BR5: the same wording on the disabled Hapus row (attachment-list) and on the server refusal.
export const LAST_ARRIVAL_FILE_MESSAGE = "Minimal satu file Surat Jalan atau Packing List harus tetap ada";

const GUARD_MESSAGE: Record<string, string> = {
  QC_ARRIVAL_DOCUMENT_REQUIRED: LAST_ARRIVAL_FILE_MESSAGE,
  QC_ATTACHMENT_LOCKED: "Lampiran tidak dapat dihapus setelah kedatangan diterima",
};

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
  ownerType: QCAttachmentOwnerTypeDTO;
  ownerSlug: string;
  // Current version of the owner document; a 409 reloads the owner and gives a new value.
  ownerVersion: number;
}) {
  const deleteAttachment = useAttachmentDelete(ownerType, ownerSlug);
  const form = useForm<DeleteFormValues>({ resolver: zodResolver(DeleteFormSchema), defaultValues: { reason: "" } });
  const startRequest = useQCDialogSession(open);
  const [actions, focusFirstError] = useFocusFirstError<HTMLDivElement>();

  useEffect(() => {
    if (open) form.reset({ reason: "" });
  }, [open, form]);

  const submit = form.handleSubmit(({ reason }) => {
    form.clearErrors("root");
    const isCurrent = startRequest();
    deleteAttachment.mutate(
      { attachment_slug: attachment.slug, expected_version: ownerVersion, reason },
      {
        onSuccess: () => {
          if (isCurrent()) onOpenChange(false);
        },
        // Only reason is a form field; every other issue and every non-field error (409, 403, 413)
        // shows on the dialog.
        onError: (error) => {
          if (!isCurrent()) return;
          // The two guards of an arrival document show the wording of ui.md; the rest follows the server.
          const code = apiErrorCode(error);
          const message = code && ownerType === "INCOMING" ? GUARD_MESSAGE[code] : undefined;
          if (message) form.setError("root", { type: "server", message });
          else showQCApiError(error, form.setError, (path) => (path === "reason" ? "reason" : null));
          focusFirstError();
        },
      },
    );
  }, focusFirstError);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent role="alertdialog" className="max-w-md">
        <DialogHeader className="flex flex-row items-center gap-3">
          <div className="rounded-md bg-destructive/10 p-2.5">
            <Trash2 className="size-5 text-destructive" aria-hidden />
          </div>
          <div>
            <DialogTitle className="text-base font-bold text-foreground">Hapus Lampiran</DialogTitle>
            <DialogDescription className="text-[11px] text-muted-foreground">
              "{attachment.title}" dihapus dari dokumen. Alasannya dicatat di riwayat.
            </DialogDescription>
          </div>
        </DialogHeader>
        <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-3">
          <TextareaForm name="reason" control={form.control} label="Alasan penghapusan" error={form.formState.errors.reason} maxLength={500} />
          {form.formState.errors.root?.message && <div data-form-error tabIndex={-1}><QCFormError message={form.formState.errors.root.message} /></div>}
          <div ref={actions} className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" variant="destructive" size="sm" disabled={deleteAttachment.isPending}>
              {deleteAttachment.isPending ? "Menghapus..." : "Hapus"}
            </Button>
          </div>
        </QCForm>
      </DialogContent>
    </Dialog>
  );
}

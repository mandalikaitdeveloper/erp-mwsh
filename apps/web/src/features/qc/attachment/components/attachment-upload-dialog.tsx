import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { RequestQCAttachmentSchema } from "@erp/shared/qc/attachment/attachment.schema";
import type { QCAttachmentDocumentTypeDTO, QCAttachmentOwnerTypeDTO } from "@erp/shared/enums";
import { showQCApiError } from "@/features/qc/qc-form";
import { selectQCFile, type QCFileSelection } from "@/features/qc/qc-file-selection";
import { useFocusFirstError } from "@/features/qc/use.focus-first-error";
import { useQCDialogSession } from "@/features/qc/use.qc-dialog-session";
import { QCForm, QCFormError } from "@/features/qc/components/qc-ui";
import { QC_INCOMING_DOCUMENT_TYPE_OPTIONS, QCIncomingDocumentTypeSchema } from "@/features/qc/components/qc-labels";
import { useAttachmentUpload } from "../use.attachment";
import { defaultQCAttachmentTitle } from "../qc-attachment-files";
import { AttachmentDropzone } from "./attachment-dropzone";

// The form edits the title, and for owner INCOMING the document type; the hook adds expected_version and
// idempotency_key. ISSUE sends no type: the server stores OTHER.
const TitleFormSchema = RequestQCAttachmentSchema.pick({ title: true }).required({ title: true });
// The type has no default: the officer chooses it (ui.md → Tambah Lampiran dialog).
const IncomingUploadFormSchema = TitleFormSchema.extend({
  document_type: QCIncomingDocumentTypeSchema,
});
type UploadFormValues = { title: string; document_type?: QCAttachmentDocumentTypeDTO };

export function AttachmentUploadDialog({
  open,
  onOpenChange,
  ownerType,
  ownerSlug,
  ownerVersion,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ownerType: QCAttachmentOwnerTypeDTO;
  ownerSlug: string;
  // Current version of the owner document; a 409 reloads the owner and gives a new value.
  ownerVersion: number;
}) {
  const upload = useAttachmentUpload(ownerType, ownerSlug);
  // The id is random per choice (FS10, same helper as the Catat Kedatangan dialog).
  const [selected, setSelected] = useState<QCFileSelection | null>(null);
  const [fileError, setFileError] = useState<string | undefined>();
  const needsType = ownerType === "INCOMING";
  const form = useForm<UploadFormValues>({
    resolver: zodResolver(needsType ? IncomingUploadFormSchema : TitleFormSchema),
    defaultValues: { title: "" },
  });
  const startRequest = useQCDialogSession(open);
  const [actions, focusFirstError] = useFocusFirstError<HTMLDivElement>();

  // Reset only when the dialog opens. A version change after a 409 keeps the file and the error.
  useEffect(() => {
    if (!open) return;
    setSelected(null);
    setFileError(undefined);
    form.reset({ title: "" });
  }, [open, form]);

  const chooseFile = (next: File | null) => {
    setSelected(next ? selectQCFile(next) : null);
    setFileError(undefined);
    // The title follows the chosen file until the officer types one (an automatic value is not dirty).
    if (next && !form.getFieldState("title").isDirty) form.setValue("title", defaultQCAttachmentTitle(next.name), { shouldValidate: true });
  };

  const submit = form.handleSubmit(({ title, document_type }) => {
    if (!selected) {
      setFileError("Pilih file dokumen");
      focusFirstError();
      return;
    }
    form.clearErrors("root");
    const isCurrent = startRequest();
    upload.mutate(
      { file: selected.file, selection_id: selected.id, title, ...(needsType && document_type ? { document_type } : {}), expected_version: ownerVersion },
      {
        onSuccess: () => {
          if (isCurrent()) onOpenChange(false);
        },
        // Title and, for owner INCOMING, document_type are form fields; every other issue and every
        // non-field error (409, 403, 413) shows on the dialog.
        onError: (error) => {
          if (isCurrent()) {
            showQCApiError(error, form.setError, (path) =>
              path === "title" ? "title" : path === "document_type" && needsType ? "document_type" : null,
            );
            focusFirstError();
          }
        },
      },
    );
  }, focusFirstError);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader className="flex flex-row items-center gap-3">
          <div className="rounded-md bg-primary/10 p-2.5">
            <Paperclip className="size-5 text-primary" aria-hidden />
          </div>
          <div>
            <DialogTitle className="text-base font-bold text-foreground">Tambah Lampiran</DialogTitle>
            <DialogDescription className="text-[11px] text-muted-foreground">Satu file per unggahan. Ulangi untuk file berikutnya.</DialogDescription>
          </div>
        </DialogHeader>
        <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-3">
          {needsType && (
            <SelectForm
              name="document_type"
              control={form.control}
              label="Tipe dokumen"
              placeholder="Pilih tipe dokumen"
              options={[...QC_INCOMING_DOCUMENT_TYPE_OPTIONS]}
              error={form.formState.errors.document_type}
            />
          )}
          <InputForm name="title" control={form.control} label="Judul" error={form.formState.errors.title} maxLength={120} />
          <AttachmentDropzone file={selected?.file ?? null}onFileChange={chooseFile} error={fileError} />
          {form.formState.errors.root?.message && <div data-form-error tabIndex={-1}><QCFormError message={form.formState.errors.root.message} /></div>}
          <div ref={actions} className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={upload.isPending}>
              {upload.isPending ? "Mengunggah..." : "Unggah"}
            </Button>
          </div>
        </QCForm>
      </DialogContent>
    </Dialog>
  );
}

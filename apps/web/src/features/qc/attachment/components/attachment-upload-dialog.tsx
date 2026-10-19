import { useEffect, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InputForm } from "@/components/ui/form/input";
import { RequestQCAttachmentSchema } from "@erp/shared/qc/attachment/attachment.schema";
import type { QCAttachmentOwnerTypeDTO } from "@erp/shared/enums";
import { showQCApiError } from "../../qc-form";
import { QCForm, QCFormError } from "../../components/qc-ui";
import { useAttachmentUpload } from "../use.attachment";
import { defaultQCAttachmentTitle } from "../qc-attachment-files";
import { AttachmentDropzone } from "./attachment-dropzone";

// The form edits only the title; the hook adds expected_version and idempotency_key.
const UploadFormSchema = RequestQCAttachmentSchema.pick({ title: true }).required({ title: true });
type UploadFormValues = { title: string };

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
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | undefined>();
  const form = useForm<UploadFormValues>({ resolver: zodResolver(UploadFormSchema), defaultValues: { title: "" } });

  // Each open and each close starts a new dialog session. A request answers only the session that sent it,
  // so a slow upload cannot close a dialog that the officer opened later.
  const session = useRef(0);

  // Reset only when the dialog opens. A version change after a 409 keeps the file and the error.
  useEffect(() => {
    session.current += 1;
    if (!open) return;
    setFile(null);
    setFileError(undefined);
    form.reset({ title: "" });
  }, [open, form]);

  const chooseFile = (next: File | null) => {
    setFile(next);
    setFileError(undefined);
    // The title follows the chosen file until the officer types one (an automatic value is not dirty).
    if (next && !form.getFieldState("title").isDirty) form.setValue("title", defaultQCAttachmentTitle(next.name), { shouldValidate: true });
  };

  const submit = form.handleSubmit(({ title }) => {
    if (!file) {
      setFileError("Pilih file dokumen");
      return;
    }
    form.clearErrors("root");
    const started = session.current;
    upload.mutate(
      { file, title, expected_version: ownerVersion },
      {
        onSuccess: () => {
          if (session.current === started) onOpenChange(false);
        },
        // Only title is a form field; every other issue and every non-field error (409, 403, 413)
        // shows on the dialog.
        onError: (error) => {
          if (session.current === started) showQCApiError(error, form.setError, (path) => (path === "title" ? "title" : null));
        },
      },
    );
  });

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
          <InputForm name="title" control={form.control} label="Judul" error={form.formState.errors.title} maxLength={120} />
          <AttachmentDropzone file={file} onFileChange={chooseFile} error={fileError} />
          <QCFormError message={form.formState.errors.root?.message} />
          <div className="flex justify-end gap-2">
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

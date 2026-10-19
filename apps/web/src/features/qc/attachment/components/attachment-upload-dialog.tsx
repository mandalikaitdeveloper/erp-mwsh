import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form as BaseForm } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { handleApiFormError } from "@/lib/utils/error";
import { RequestQCAttachmentSchema } from "@erp/shared/qc/attachment/attachment.schema";
import type { QCAttachmentOwnerTypeDTO } from "@erp/shared/enums";
import { useAttachmentUpload } from "../use.attachment";
import { defaultQCAttachmentTitle } from "../qc-attachment-files";
import { AttachmentDropzone } from "./attachment-dropzone";

// reason: Form spreads ...rest to native <form> but FormProps omits standard form attributes
const Form = BaseForm as React.ComponentType<React.ComponentProps<typeof BaseForm> & { noValidate?: boolean }>;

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

  // Reset only when the dialog opens. A version change after a 409 keeps the file and the error.
  useEffect(() => {
    if (!open) return;
    setFile(null);
    setFileError(undefined);
    form.reset({ title: "" });
  }, [open, form]);

  const chooseFile = (next: File | null) => {
    setFile(next);
    setFileError(undefined);
    if (next && !form.getValues("title")) form.setValue("title", defaultQCAttachmentTitle(next.name), { shouldValidate: true });
  };

  const submit = form.handleSubmit(({ title }) => {
    if (!file) {
      setFileError("Pilih file dokumen");
      return;
    }
    form.clearErrors("root");
    upload.mutate(
      { file, title, expected_version: ownerVersion },
      {
        onSuccess: () => onOpenChange(false),
        onError: (error) => {
          // Only title is a form field; an issue on file or expected_version shows as a dialog error.
          const handled = handleApiFormError(error, form.setError, {
            mapPath: (path) => (String(path) === "title" ? "title" : null),
            onUnmappedIssue: (message) => form.setError("root", { type: "server", message }),
          });
          // 409, 403, 413 and other non-field errors stay visible in the dialog.
          if (!handled) form.setError("root", { type: "server", message: error.message });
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
        <Form methods={form} onSubmit={submit} noValidate className="flex flex-col gap-3">
          <InputForm name="title" control={form.control} label="Judul" error={form.formState.errors.title} maxLength={120} />
          <AttachmentDropzone file={file} onFileChange={chooseFile} error={fileError} />
          {form.formState.errors.root && (
            <p role="alert" className="text-xs text-destructive">
              {form.formState.errors.root.message}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={upload.isPending}>
              {upload.isPending ? "Mengunggah..." : "Unggah"}
            </Button>
          </div>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

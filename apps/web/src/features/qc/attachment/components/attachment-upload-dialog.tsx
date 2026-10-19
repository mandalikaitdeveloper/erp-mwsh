import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { handleApiFormError } from "@/lib/utils/error";
import type { RequestQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import { RequestQCAttachmentSchema } from "@erp/shared/qc/attachment/attachment.schema";
import { useAttachmentUpload } from "../use.attachment";
import { defaultQCAttachmentTitle } from "../qc-attachment-files";
import { AttachmentDropzone } from "./attachment-dropzone";
import { randomUUID } from "node:crypto";

function generateUUID(): string {
  return randomUUID();
}

export function AttachmentUploadDialog({
  open,
  onOpenChange,
  ownerType,
  ownerSlug,
  ownerVersion,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ownerType: "INCOMING" | "ISSUE" | "HANDOVER";
  ownerSlug: string;
  ownerVersion: number;
}) {
  const upload = useAttachmentUpload(ownerType, ownerSlug);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | undefined>();
  const form = useForm<RequestQCAttachmentDTO>({
    resolver: zodResolver(RequestQCAttachmentSchema),
    defaultValues: { title: "", expected_version: String(ownerVersion) },
  });

  useEffect(() => {
    if (open) {
      setFile(null);
      setFileError(undefined);
      form.reset({ title: "", expected_version: String(ownerVersion) });
    }
  }, [open, ownerVersion, form]);

  const chooseFile = (next: File | null) => {
    setFile(next);
    setFileError(undefined);
    if (next && !form.getValues("title")) {
      form.setValue("title", defaultQCAttachmentTitle(next.name), { shouldValidate: true });
    }
  };

  const submit = form.handleSubmit((values) => {
    if (!file) {
      setFileError("Pilih file dokumen");
      return;
    }
    upload.mutate(
      {
        file,
        title: values.title || "",
        owner_type: ownerType,
        owner_slug: ownerSlug,
        expected_version: ownerVersion,
        idempotency_key: generateUUID(),
      },
      {
        onSuccess: () => onOpenChange(false),
        onError: (error) => {
          const handled = handleApiFormError<Record<string, string>>(
            error,
            (name, issue) => {
              if (name === "title") {
                form.setError("title", { type: "server", message: issue.message });
              } else {
                setFileError(issue.message ?? error.message);
              }
            },
            { onUnmappedIssue: (message) => setFileError(message) }
          );
          if (!handled) setFileError(error.message);
        },
      }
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
        <Form methods={form} onSubmit={submit} className="flex flex-col gap-3">
          <InputForm name="title" control={form.control} label="Judul" error={form.formState.errors.title} maxLength={120} />
          <AttachmentDropzone file={file} onFileChange={chooseFile} error={fileError} />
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

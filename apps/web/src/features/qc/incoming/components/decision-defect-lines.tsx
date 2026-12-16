import { useEffect, useRef, useState, type ReactNode } from "react";
import { useFieldArray, type UseFormReturn } from "react-hook-form";
import { Camera, Plus, X } from "lucide-react";
import { QC_DECISION_MAX_PHOTOS_PER_DEFECT } from "@erp/shared/qc/incoming/incoming-decision.schema";
import { Button } from "@/components/ui/button";
import { QCIconButton } from "@/features/qc/components/qc-icon-button";
import { InputForm } from "@/components/ui/form/input";
import { selectQCFile } from "../../qc-file-selection";
import { qty } from "../../qc-format";
import { copyDefectPhoto, DEFECT_PHOTO_UNREADABLE } from "../defect-photo-copy";
import { blankDefectLine, type DecisionFormValues, type DefectPhoto } from "../incoming-decision-forms";
import { defectPhotoTitle } from "../../components/defect-photo-dialog";
import type { ShownDefectPhoto } from "./defect-photo-dialog";

const REASON_MAX = 500;
const TOO_MANY_PHOTOS = `Paling banyak ${QC_DECISION_MAX_PHOTOS_PER_DEFECT} foto per cacat.`;
const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp";
/** 44 px targets and 16 px text on a phone (ui.md → Accessibility). */
export const touchField = "max-sm:h-11 max-sm:text-base";
export const sectionTitle = "text-xs font-bold text-foreground";

export type DefectLinesProps = {
  form: UseFormReturn<DecisionFormValues>;
  /** "defects": the cacat sampel. "sorting": the cacat sortir. */
  name: "defects" | "sorting";
  title: string;
  hint?: ReactNode;
  addLabel: string;
  /** A lot with a plan counts whole units (BR45). */
  whole: boolean;
  /** D9: the tick "Tidak ada cacat" leaves no place for a line. */
  canAdd?: boolean;
  /** The message of the whole section while a line exists. It is linked with the add button. */
  errorId?: string;
  onPreparing: (change: 1 | -1) => void;
  onOpenPhoto: (photo: ShownDefectPhoto) => void;
  children?: ReactNode;
};

/** The baris cacat of one source: a number, a reason, and 1–5 photos per line (BR45, BR47). */
export function DecisionDefectLines({ form, name, title, hint, addLabel, whole, canAdd = true, errorId, onPreparing, onOpenPhoto, children }: DefectLinesProps) {
  const { fields, append, remove } = useFieldArray({ control: form.control, name });
  const add = useRef<HTMLButtonElement>(null);
  const removeLine = (index: number) => {
    remove(index);
    // The button of the removed line had the focus.
    add.current?.focus();
  };
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className={sectionTitle}>{title}</h3>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {fields.map((field, index) => (
        <DefectLineFields key={field.id} form={form} name={name} title={title} index={index} whole={whole}
          onRemove={() => removeLine(index)} onPreparing={onPreparing} onOpenPhoto={onOpenPhoto} />
      ))}
      {canAdd && (
        <Button ref={add} type="button" variant="outline" size="sm" className="w-fit max-sm:h-11" aria-invalid={Boolean(errorId) || undefined}
          aria-describedby={errorId} onClick={() => append(blankDefectLine(), { focusName: `${name}.${fields.length}.defect_qty` })}>
          <Plus className="size-3.5" aria-hidden /> {addLabel}
        </Button>
      )}
      {children}
    </section>
  );
}

type LineProps = Pick<DefectLinesProps, "form" | "name" | "title" | "whole" | "onPreparing" | "onOpenPhoto"> & { index: number; onRemove: () => void };

function DefectLineFields({ form, name, title, index, whole, onRemove, onPreparing, onOpenPhoto }: LineProps) {
  const path = `${name}.${index}` as const;
  const photosPath = `${path}.photos` as const;
  const photos = form.watch(photosPath) ?? [];
  const reason = form.watch(`${path}.reason`) ?? "";
  const input = useRef<HTMLInputElement>(null);
  const addPhoto = useRef<HTMLButtonElement>(null);
  const [preparing, setPreparing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // A copy runs longer than one render: the line can move up or go away meanwhile.
  const target = useRef<typeof photosPath | null>(null);
  useEffect(() => {
    target.current = photosPath;
    return () => { target.current = null; };
  }, [photosPath]);

  const setPhotos = (next: DefectPhoto[]) => { if (target.current) form.setValue(target.current, next); };
  const current = () => (target.current ? form.getValues(target.current) ?? [] : []);

  async function choose(files: File[]) {
    if (files.length === 0) return;
    setProblem(null);
    setPreparing(true);
    onPreparing(1);
    try {
      for (const file of files) {
        if (!target.current) return;
        if (current().length >= QC_DECISION_MAX_PHOTOS_PER_DEFECT) { setProblem(TOO_MANY_PHOTOS); return; }
        const copy = await copyDefectPhoto(file).catch(() => null);
        if (!copy) { setProblem(DEFECT_PHOTO_UNREADABLE); continue; }
        setPhotos([...current(), selectQCFile(copy)]);
      }
    } finally {
      onPreparing(-1);
      setPreparing(false);
    }
  }

  const message = problem ?? form.getFieldState(photosPath, form.formState).error?.message;
  const messageId = `${path}-photos-error`;
  return (
    <div role="group" aria-label={`${title} ${index + 1}`} className="flex flex-col gap-2 rounded-md border border-border p-3">
      <div className="flex items-start gap-2">
        <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-[7rem_minmax(0,1fr)]">
          <InputForm name={`${path}.defect_qty`} control={form.control} label="Jumlah" inputMode={whole ? "numeric" : "decimal"} autoComplete="off" className={touchField} />
          <InputForm name={`${path}.reason`} control={form.control} label="Alasan" maxLength={REASON_MAX} autoComplete="off" className={touchField} />
        </div>
        <QCIconButton className="mt-5" label={`Hapus ${title.toLowerCase()} ${index + 1}`} onClick={onRemove}>
          <X className="size-4" aria-hidden />
        </QCIconButton>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <DefectPhotoButtons photos={photos} reason={reason} onOpen={onOpenPhoto}
          onRemove={(at) => {
            setProblem(null);
            setPhotos(photos.filter((_, position) => position !== at));
            addPhoto.current?.focus();
          }} />
        <Button ref={addPhoto} type="button" variant="outline" size="sm" className="max-sm:h-11" disabled={preparing}
          aria-invalid={Boolean(message) || undefined} aria-describedby={message ? messageId : undefined}
          aria-label={`Tambah Foto ${title.toLowerCase()} ${index + 1}`} onClick={() => input.current?.click()}>
          <Camera className="size-3.5" aria-hidden /> Tambah Foto
        </Button>
        <input ref={input} type="file" multiple accept={PHOTO_ACCEPT} className="hidden" tabIndex={-1} aria-label={`File foto ${title.toLowerCase()} ${index + 1}`}
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            void choose(files);
          }} />
        {preparing && <p role="status" className="text-xs text-muted-foreground">Menyiapkan foto…</p>}
      </div>
      {message && <p id={messageId} role="alert" className="text-xs text-destructive">{message}</p>}
    </div>
  );
}

const photoName = (photo: DefectPhoto) => ("file" in photo ? photo.file.name : photo.original_name);

type DefectPhotoButtonsProps = {
  photos: readonly DefectPhoto[];
  reason: string;
  onOpen: (photo: ShownDefectPhoto) => void;
  onRemove?: (index: number) => void;
};

/** One button per photo. Each names the photo and the reason. */
export function DefectPhotoButtons({ photos, reason, onOpen, onRemove }: DefectPhotoButtonsProps) {
  return photos.map((photo, index) => {
    const title = defectPhotoTitle(index, reason);
    return (
      <span key={"file" in photo ? photo.id : photo.slug} className="inline-flex min-w-0 max-w-full items-center rounded-md border border-border">
        <Button type="button" variant="link" size="sm" className="min-w-0 max-w-40 px-2 text-xs max-sm:h-11" aria-label={`Lihat ${title}`} onClick={() => onOpen({ title, photo })}>
          <span className="truncate">{photoName(photo)}</span>
        </Button>
        {onRemove && (
          <QCIconButton className="size-8" label={`Hapus ${title}`} onClick={() => onRemove(index)}>
            <X className="size-3.5" aria-hidden />
          </QCIconButton>
        )}
      </span>
    );
  });
}

type StoredDefect = { position: number; defect_qty: number; reason: string; photos: { slug: string; original_name: string }[] };

type StoredDefectLinesProps = { title: string; defects: readonly StoredDefect[]; uom: string | null; onOpenPhoto: (photo: ShownDefectPhoto) => void };

/** Stored baris cacat, read-only: the cacat sampel of the first decision, and those of a HOLD (BR44). */
export function StoredDefectLines({ title, defects, uom, onOpenPhoto }: StoredDefectLinesProps) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className={sectionTitle}>{title}</h3>
      {defects.length === 0 ? <p className="text-sm text-muted-foreground">Tidak ada cacat</p> : (
        <ul className="flex flex-col gap-2">
          {defects.map((defect) => (
            <li key={defect.position} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-semibold tabular-nums">{qty(defect.defect_qty, uom)}</span>
              <span className="min-w-0 break-words">{defect.reason}</span>
              <DefectPhotoButtons photos={defect.photos} reason={defect.reason} onOpen={onOpenPhoto} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

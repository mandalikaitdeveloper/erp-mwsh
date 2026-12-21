import { useEffect, useRef, useState, type ReactNode } from "react";
import { useFieldArray, type UseFormReturn } from "react-hook-form";
import { Camera, Plus, X } from "lucide-react";
import { QC_DECISION_PHOTO_LIMIT } from "@erp/shared/qc/incoming/incoming-decision.schema";
import { Button } from "@/components/ui/button";
import { QCIconButton } from "@/features/qc/components/qc-icon-button";
import { InputForm } from "@/components/ui/form/input";
import { selectQCFile } from "@/features/qc/qc-file-selection";
import { qty } from "@/features/qc/qc-format";
import { copyDefectPhoto, DEFECT_PHOTO_UNREADABLE } from "../defect-photo-copy";
import { blankDefectLine, type DecisionFormValues, type DefectPhoto } from "../incoming-decision-forms";
import { defectPhotoTitle } from "@/features/qc/components/defect-photo-dialog";
import type { ShownDefectPhoto } from "./defect-photo-dialog";
import { sectionTitle, touchField } from "./lot-fields";

const REASON_MAX = 500;
const TOO_MANY_PHOTOS = `Paling banyak ${QC_DECISION_PHOTO_LIMIT} foto per keputusan`;
const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp";

type DefectLinesProps = {
  form: UseFormReturn<DecisionFormValues>;
  hint?: ReactNode;
  /** A lot with a plan counts whole units (BR45). */
  whole: boolean;
  onPreparing: (change: 1 | -1) => void;
  onOpenPhoto: (photo: ShownDefectPhoto) => void;
  children?: ReactNode;
};

/** The photos of all lines together. */
const photoTotal = (lines: DecisionFormValues["defects"] | undefined) => (lines ?? []).reduce((sum, line) => sum + (line.photos?.length ?? 0), 0);

/** The baris reject: a number, a reason, and photos, at most 5 in the whole check (final-decision BR10, BR53). */
export function DecisionDefectLines({ form, hint, whole, onPreparing, onOpenPhoto, children }: DefectLinesProps) {
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "defects" });
  const photos = photoTotal(form.watch("defects"));
  const add = useRef<HTMLButtonElement>(null);
  const removeLine = (index: number) => {
    remove(index);
    // The button of the removed line had the focus.
    add.current?.focus();
  };
  return (
    <section aria-label="Rincian issue" className="flex flex-col gap-2">
      <h3 className={sectionTitle}>Rincian issue</h3>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {fields.map((field, index) => (
        <DefectLineFields key={field.id} form={form} index={index} whole={whole}
          onRemove={() => removeLine(index)} onPreparing={onPreparing} onOpenPhoto={onOpenPhoto} />
      ))}
      {/* At the cap a hint; above it (an older check) an error that the save points to (DS-M01). */}
      {photos > QC_DECISION_PHOTO_LIMIT
        ? <p role="alert" tabIndex={-1} data-form-error className="text-xs text-destructive">{TOO_MANY_PHOTOS}</p>
        : photos === QC_DECISION_PHOTO_LIMIT && <p role="status" className="text-xs text-muted-foreground">{TOO_MANY_PHOTOS}</p>}
      <Button ref={add} type="button" variant="outline" size="sm" className="w-fit max-sm:h-11"
        onClick={() => append(blankDefectLine(), { focusName: `defects.${fields.length}.defect_qty` })}>
        <Plus className="size-3.5" aria-hidden /> Tambah Keterangan
      </Button>
      {children}
    </section>
  );
}

type LineProps = Pick<DefectLinesProps, "form" | "whole" | "onPreparing" | "onOpenPhoto"> & { index: number; onRemove: () => void };

function DefectLineFields({ form, index, whole, onRemove, onPreparing, onOpenPhoto }: LineProps) {
  const path = `defects.${index}` as const;
  const photosPath = `${path}.photos` as const;
  const photos = form.watch(photosPath) ?? [];
  const reason = form.watch(`${path}.reason`) ?? "";
  const input = useRef<HTMLInputElement>(null);
  const addPhoto = useRef<HTMLButtonElement>(null);
  const line = useRef<HTMLDivElement>(null);
  // The place of a removed photo. Its button is gone, so the focus moves once the line has rendered (FU05): to Tambah Foto when it
  // is on, else to the photo that took the place, else to Keterangan.
  const removedAt = useRef<number | null>(null);
  useEffect(() => {
    const at = removedAt.current;
    if (at === null) return;
    removedAt.current = null;
    const views = Array.from(line.current?.querySelectorAll<HTMLElement>("[data-photo-view]") ?? []);
    const next = addPhoto.current && !addPhoto.current.disabled ? addPhoto.current : views[Math.min(at, views.length - 1)];
    (next ?? line.current?.querySelector<HTMLElement>(`[name="${path}.reason"]`))?.focus();
  }, [photos, path]);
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
  // Counted again before each copied file is added: another line can copy at the same time (ui.md → Tambah Foto).
  const full = () => photoTotal(form.getValues("defects")) >= QC_DECISION_PHOTO_LIMIT;
  const atCap = photoTotal(form.watch("defects")) >= QC_DECISION_PHOTO_LIMIT;

  async function choose(files: File[]) {
    if (files.length === 0) return;
    setProblem(null);
    setPreparing(true);
    onPreparing(1);
    try {
      for (const file of files) {
        if (!target.current) return;
        // A file past the cap is not added; the hint below the lines names the cap.
        if (full()) return;
        const copy = await copyDefectPhoto(file).catch(() => null);
        if (!copy) { setProblem(DEFECT_PHOTO_UNREADABLE); continue; }
        if (!target.current || full()) return;
        setPhotos([...current(), selectQCFile(copy)]);
      }
    } finally {
      onPreparing(-1);
      setPreparing(false);
    }
  }

  const blocked = preparing || atCap;
  // The rule of the save first, then the file problem: a file problem never hides "Foto wajib untuk Hold" (DS-M01).
  const messages = [form.getFieldState(photosPath, form.formState).error?.message, problem].filter((text): text is string => Boolean(text));
  const messageId = `${path}-photos-error`;
  return (
    <div ref={line} role="group" aria-label={`Issue ${index + 1}`} className="flex flex-col gap-2 rounded-md border border-border p-3">
      <div className="flex items-start gap-2">
        <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-[7rem_minmax(0,1fr)]">
          <InputForm name={`${path}.defect_qty`} control={form.control} label="Jumlah" required inputMode={whole ? "numeric" : "decimal"} autoComplete="off" className={touchField} />
          <InputForm name={`${path}.reason`} control={form.control} label="Keterangan" required maxLength={REASON_MAX} autoComplete="off" className={touchField} />
        </div>
        <QCIconButton className="mt-5" label={`Hapus issue ${index + 1}`} onClick={onRemove}>
          <X className="size-4" aria-hidden />
        </QCIconButton>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <DefectPhotoButtons photos={photos} reason={reason} onOpen={onOpenPhoto}
          onRemove={(at) => {
            setProblem(null);
            setPhotos(photos.filter((_, position) => position !== at));
            removedAt.current = at;
          }} />
        <Button ref={addPhoto} type="button" variant="outline" size="sm" className="max-sm:h-11" disabled={blocked}
          aria-invalid={messages.length > 0 || undefined} aria-describedby={messages.length > 0 ? messageId : undefined}
          aria-label={`Tambah Foto issue ${index + 1}`} onClick={() => input.current?.click()}>
          <Camera className="size-3.5" aria-hidden /> Tambah Foto
        </Button>
        <input ref={input} type="file" multiple accept={PHOTO_ACCEPT} className="hidden" tabIndex={-1} aria-label={`File foto issue ${index + 1}`}
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            void choose(files);
          }} />
        {preparing && <p role="status" className="text-xs text-muted-foreground">Menyiapkan foto…</p>}
      </div>
      {/* A disabled Tambah Foto takes no focus, so the save points to these messages instead (DS-O04, data-field-error). */}
      {messages.length > 0 && (
        <div id={messageId} tabIndex={-1} data-field-error={blocked || undefined} className="flex flex-col gap-0.5">
          {messages.map((text) => <p key={text} role="alert" className="text-xs text-destructive">{text}</p>)}
        </div>
      )}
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
        <Button type="button" variant="link" size="sm" className="min-w-0 max-w-40 px-2 text-xs max-sm:h-11" aria-label={`Lihat ${title}`} data-photo-view onClick={() => onOpen({ title, photo })}>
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

/** Stored baris reject, read-only: those of the first check, and those of a HOLD (BR44). */
export function StoredDefectLines({ title, defects, uom, onOpenPhoto }: StoredDefectLinesProps) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className={sectionTitle}>{title}</h3>
      {defects.length === 0 ? <p className="text-sm text-muted-foreground">Tidak ada issue</p> : (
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

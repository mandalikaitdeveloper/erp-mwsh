import { useEffect, useState } from "react";
import { DefectPhotoDialog } from "../../components/defect-photo-dialog";
import type { DefectPhoto } from "../incoming-decision-forms";
import { useDefectPhotoLink } from "../use.defect-photo-link";

/** "Foto 1: Tutup bocor": the photo and the reason, for the buttons and the title (ui.md → Accessibility). */
export const defectPhotoTitle = (index: number, reason: string): string =>
  `Foto ${index + 1}${reason.trim() ? `: ${reason.trim()}` : ""}`;

export type ShownDefectPhoto = { title: string; photo: DefectPhoto };
type Props = ShownDefectPhoto & { incomingSlug: string; onClose: () => void };

/** Before the save it shows the local file. After the save it reads a short-lived link when it opens (AB12). */
export function IncomingDefectPhotoDialog({ incomingSlug, photo, title, onClose }: Props) {
  return "file" in photo
    ? <LocalPhoto title={title} file={photo.file} onClose={onClose} />
    : <StoredPhoto title={title} photo={photo} incomingSlug={incomingSlug} onClose={onClose} />;
}

function LocalPhoto({ title, file, onClose }: { title: string; file: File; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const address = URL.createObjectURL(file);
    setUrl(address);
    return () => URL.revokeObjectURL(address);
  }, [file]);
  return <DefectPhotoDialog title={title} fileName={file.name} url={url} onClose={onClose} />;
}

function StoredPhoto({ title, photo, incomingSlug, onClose }: { title: string; photo: Extract<DefectPhoto, { slug: string }>; incomingSlug: string; onClose: () => void }) {
  const link = useDefectPhotoLink(incomingSlug, photo.slug);
  return <DefectPhotoDialog title={title} fileName={photo.original_name} url={link.data?.url ?? null} failed={link.isError && !link.isFetching}
    onRetry={() => void link.refetch()} onClose={onClose} />;
}

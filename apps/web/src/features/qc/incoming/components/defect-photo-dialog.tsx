import { useEffect, useState } from "react";
import { DefectPhotoDialog } from "@/features/qc/components/defect-photo-dialog";
import type { DefectPhoto } from "../incoming-decision-forms";
import { useDefectPhotoLink } from "../use.defect-photo-link";

export type ShownDefectPhoto = { title: string; photo: DefectPhoto };
type Props = ShownDefectPhoto & { incomingSlug: string; onClose: () => void };

/** Before the save it shows the local file. After the save it reads a short-lived link when it opens (AB12). */
export function IncomingDefectPhotoDialog({ incomingSlug, photo, title, onClose }: Props) {
  return "file" in photo
    ? <LocalPhoto title={title} file={photo.file} onClose={onClose} />
    : <StoredPhoto title={title} photo={photo} incomingSlug={incomingSlug} onClose={onClose} />;
}

type LocalPhotoProps = { title: string; file: File; onClose: () => void };

function LocalPhoto({ title, file, onClose }: LocalPhotoProps) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const address = URL.createObjectURL(file);
    setUrl(address);
    return () => URL.revokeObjectURL(address);
  }, [file]);
  return <DefectPhotoDialog title={title} fileName={file.name} url={url} onClose={onClose} />;
}

type StoredPhotoProps = Omit<Props, "photo"> & { photo: Extract<DefectPhoto, { slug: string }> };

function StoredPhoto({ title, photo, incomingSlug, onClose }: StoredPhotoProps) {
  const link = useDefectPhotoLink(incomingSlug, photo.slug);
  return <DefectPhotoDialog title={title} fileName={photo.original_name} url={link.data?.url ?? null} failed={link.isError} loading={link.isFetching}
    onRetry={() => void link.refetch()} onClose={onClose} />;
}

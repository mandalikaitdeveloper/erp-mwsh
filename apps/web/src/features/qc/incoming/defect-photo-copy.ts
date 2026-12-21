// The smaller copy of a photo before its upload (lot-inspection api.md → Order of work). The copy also drops the place
// data of the phone, because the canvas keeps only the pixels.
export const DEFECT_PHOTO_UNREADABLE = "Foto tidak bisa dibaca. Gunakan JPEG, PNG, atau WebP.";
const LONGEST_SIDE = 2000;
const JPEG_QUALITY = 0.85;

/** The size of the copy: the longest side is at most 2.000 px, and a small photo keeps its size. */
export function defectPhotoSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, LONGEST_SIDE / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** A JPEG copy of one photo. It rejects with the message of the line when the browser cannot read the file. */
export async function copyDefectPhoto(file: File): Promise<File> {
  // "from-image" turns the pixels as the camera recorded them; the copy has no orientation mark.
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!bitmap) throw new Error(DEFECT_PHOTO_UNREADABLE);
  try {
    const canvas = Object.assign(document.createElement("canvas"), defectPhotoSize(bitmap.width, bitmap.height));
    const context = canvas.getContext("2d");
    if (!context) throw new Error(DEFECT_PHOTO_UNREADABLE);
    // A JPEG has no transparency: without a background a transparent PNG turns black.
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
    if (!blob) throw new Error(DEFECT_PHOTO_UNREADABLE);
    return new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "foto"}.jpg`, { type: "image/jpeg" });
  } finally {
    bitmap.close();
  }
}

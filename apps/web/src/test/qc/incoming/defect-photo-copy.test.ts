/** @vitest-environment jsdom */
import { afterEach, describe, expect, test, vi } from "vitest";
import { copyDefectPhoto, defectPhotoSize } from "@/features/qc/incoming/defect-photo-copy";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function stubCanvas(blob: Blob | null) {
    const context = { fillStyle: "", fillRect: vi.fn(), drawImage: vi.fn() };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);
    const toBlob = vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => callback(blob));
    return { context, toBlob };
}
const png = new File(["x"], "Tutup bocor.PNG", { type: "image/png" });

describe("defectPhotoSize", () => {
    test.each([
        [4000, 3000, 2000, 1500], [3000, 4000, 1500, 2000], [2000, 100, 2000, 100], [800, 600, 800, 600], [9000, 1, 2000, 1],
    ])("%i × %i becomes %i × %i", (width, height, copyWidth, copyHeight) => {
        expect(defectPhotoSize(width, height)).toEqual({ width: copyWidth, height: copyHeight });
    });
});

describe("copyDefectPhoto", () => {
    test("gives a JPEG of at most 2.000 px, turned as the camera recorded it, and frees the picture", async () => {
        const bitmap = { width: 4000, height: 3000, close: vi.fn() };
        const read = vi.fn(async () => bitmap);
        vi.stubGlobal("createImageBitmap", read);
        const { context, toBlob } = stubCanvas(new Blob(["jpeg"], { type: "image/jpeg" }));

        const copy = await copyDefectPhoto(png);

        expect(copy).toMatchObject({ name: "Tutup bocor.jpg", type: "image/jpeg" });
        expect(read).toHaveBeenCalledWith(png, { imageOrientation: "from-image" });
        expect(context.drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 2000, 1500);
        expect(toBlob.mock.calls[0]?.[1]).toBe("image/jpeg");
        expect(bitmap.close).toHaveBeenCalledTimes(1);
    });

    test("a file that the browser cannot read is refused with the text of the line", async () => {
        vi.stubGlobal("createImageBitmap", vi.fn(async () => { throw new DOMException("The source image could not be decoded."); }));
        await expect(copyDefectPhoto(new File(["%PDF"], "a.pdf", { type: "application/pdf" }))).rejects.toThrow("Foto tidak bisa dibaca. Gunakan JPEG, PNG, atau WebP.");
    });

    test("a failed copy is refused and still frees the picture", async () => {
        const bitmap = { width: 10, height: 10, close: vi.fn() };
        vi.stubGlobal("createImageBitmap", vi.fn(async () => bitmap));
        stubCanvas(null);
        await expect(copyDefectPhoto(png)).rejects.toThrow("Foto tidak bisa dibaca");
        expect(bitmap.close).toHaveBeenCalledTimes(1);
    });
});

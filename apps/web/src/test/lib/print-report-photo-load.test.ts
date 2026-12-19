/** @vitest-environment jsdom */
import { afterEach, describe, expect, test, vi } from "vitest";
import { renderDocumentPrintHtml, type PrintDocumentPhoto } from "@/lib/utils/print-report";

vi.mock("@/lib/brand", () => ({ brand: { name: "ERP" } }));

const NOTE = "Foto tidak termuat. Tutup halaman ini, lalu cetak lagi.";
const printed = (photos?: PrintDocumentPhoto[]) => renderDocumentPrintHtml({
  title: "Berita Acara", documentNumber: "BA-QC-KUA-26-12-19-001", status: "Hold", fields: [], columns: [{ key: "reason", label: "Keterangan" }],
  rows: [{ reason: "Tutup bocor" }], signatures: [], ...(photos ? { photos: { title: "III. Dokumentasi", items: photos } } : {}),
});
const photo = (name: string): PrintDocumentPhoto => ({ src: `https://files.example.com/${name}.jpg?sig=1`, caption: `Foto ${name}` });

/**
 * Opens the printed HTML in its own frame and runs its scripts, as the print tab does. An image whose address `loaded` refuses
 * reports a width of 0, as a link that answers 404 does.
 */
async function open(html: string, loaded: (src: string) => boolean) {
  const frame = document.createElement("iframe");
  const shown = new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
  document.body.append(frame);
  await shown;
  const view = frame.contentWindow as Window & typeof globalThis;
  const page = new DOMParser().parseFromString(html, "text/html");
  view.document.head.innerHTML = page.head.innerHTML;
  view.document.body.innerHTML = page.body.innerHTML;
  vi.spyOn(view.HTMLImageElement.prototype, "complete", "get").mockReturnValue(true);
  vi.spyOn(view.HTMLImageElement.prototype, "naturalWidth", "get").mockImplementation(function (this: HTMLImageElement) {
    return loaded(this.getAttribute("src") ?? "") ? 800 : 0;
  });
  const print = vi.spyOn(view, "print").mockImplementation(() => {});
  // A script that innerHTML adds does not run; a new script element does.
  for (const source of Array.from(view.document.body.querySelectorAll("script"))) {
    const script = view.document.createElement("script");
    script.textContent = source.textContent;
    source.replaceWith(script);
  }
  // jsdom fires the load of the frame window after this, so the script's load handler runs once. A test that expects no print
  // also checks the class that only that handler sets, so a missing load cannot pass.
  return { print, page: view.document };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 400));

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe("renderDocumentPrintHtml: the print waits for every photo (final-decision BR52)", () => {
  test("every photo loaded: the page prints once and shows no note", async () => {
    const { print, page } = await open(printed([photo("a"), photo("b")]), () => true);
    await vi.waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    expect(page.body.classList.contains("photo-missing")).toBe(false);
  });

  test("one photo did not load: no print, the note shows, and the print button goes away", async () => {
    const { print, page } = await open(printed([photo("a"), photo("hilang")]), (src) => !src.includes("hilang"));
    await settle();
    expect(print).not.toHaveBeenCalled();
    expect(page.body.classList.contains("photo-missing")).toBe(true);
    expect(page.querySelector(".photo-missing-note")?.textContent).toBe(NOTE);
    // The CSS hides the print button, and a manual print shows only the note.
    expect(page.head.innerHTML).toContain("body.photo-missing .toolbar .primary { display: none; }");
    expect(page.head.innerHTML).toContain("body.photo-missing > :not(.photo-missing-note) { display: none !important; }");
  });

  test("a BA without photos (paste boxes) and a document without a photo part print as before", async () => {
    const paste = await open(printed([]), () => false);
    await vi.waitFor(() => expect(paste.print).toHaveBeenCalledTimes(1));
    expect(paste.page.body.classList.contains("photo-missing")).toBe(false);

    const plain = await open(printed(), () => false);
    await vi.waitFor(() => expect(plain.print).toHaveBeenCalledTimes(1));
    expect(plain.page.querySelector(".photo-missing-note")).toBeNull();
  });
});

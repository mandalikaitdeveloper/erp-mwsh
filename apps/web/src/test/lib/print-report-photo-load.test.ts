/** @vitest-environment jsdom */
import { afterEach, describe, expect, test, vi } from "vitest";
import { renderDocumentPrintHtml, type PrintDocumentPhoto } from "@/lib/utils/print-report";

vi.mock("@/lib/brand", () => ({ brand: { name: "ERP" } }));

const NOTE = "Foto tidak termuat. Tutup halaman ini, lalu cetak lagi.";
const PENDING = "Foto belum termuat. Tunggu sebentar, lalu cetak lagi.";
const printButton = (page: Document) => page.querySelector<HTMLButtonElement>(".toolbar .primary")!;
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
  // innerHTML leaves the attributes of body; the print tab writes the whole page, its class included.
  for (const { name, value } of Array.from(page.body.attributes)) view.document.body.setAttribute(name, value);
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
/**
 * The page as the printer sees it. jsdom applies only screen media, so the print rules are renamed to screen rules; the rules
 * without a media query apply to both. Returns the computed display of an element.
 */
function printView(page: Document) {
  for (const style of Array.from(page.querySelectorAll("style"))) style.textContent = (style.textContent ?? "").replaceAll("@media print", "@media screen");
  return (selector: string) => page.defaultView!.getComputedStyle(page.querySelector(selector)!).display;
}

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

  test("before the photos are checked, the print button is off and a manual print shows only the waiting note", async () => {
    const { print, page } = await open(printed([photo("a"), photo("lambat")]), () => true);

    // The page load has not run yet: the photos still load.
    expect(page.body.classList.contains("photo-pending")).toBe(true);
    expect(printButton(page).disabled).toBe(true);
    printButton(page).click();
    expect(print).not.toHaveBeenCalled();
    expect(page.querySelector(".photo-pending-note")?.textContent).toBe(PENDING);
    // A manual print (the browser menu) shows the waiting note and nothing of the BA.
    const display = printView(page);
    expect(display(".photo-pending-note")).toBe("block");
    expect([".header", ".signature-area", ".photo-missing-note"].map(display)).toEqual(["none", "none", "none"]);

    await vi.waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    expect(page.body.classList.contains("photo-pending")).toBe(false);
    expect(printButton(page).disabled).toBe(false);
    printButton(page).click();
    expect(print).toHaveBeenCalledTimes(2);
  });

  test("one photo did not load: no print, the note shows, and the print button goes away", async () => {
    const { print, page } = await open(printed([photo("a"), photo("hilang")]), (src) => !src.includes("hilang"));
    await settle();
    expect(print).not.toHaveBeenCalled();
    expect(page.body.classList.contains("photo-missing")).toBe(true);
    expect(page.body.classList.contains("photo-pending")).toBe(false);
    expect(printButton(page).disabled).toBe(true);
    expect(page.querySelector(".photo-missing-note")?.textContent).toBe(NOTE);
    // On screen the print button is gone; a manual print shows the note and nothing of the BA.
    expect(page.defaultView!.getComputedStyle(printButton(page)).display).toBe("none");
    const display = printView(page);
    expect(display(".photo-missing-note")).toBe("block");
    expect([".header", ".signature-area", ".photo-pending-note"].map(display)).toEqual(["none", "none", "none"]);
  });

  test.each([
    ["one photo", [{ src: "https:/files.example.com/a.jpg", caption: "Foto a" }]],
    ["one of two photos", [photo("a"), { src: "https:/files.example.com/b.jpg", caption: "Foto b" }]],
  ])("%s with an address that the page cannot show stops the print (CODE branch r1 S2-02)", async (_label, photos) => {
    // "https:/…" parses as https, but the page shows only an address that starts with "https://": no image, so nothing to wait for.
    const { print, page } = await open(printed(photos), () => true);
    await settle();
    expect(print).not.toHaveBeenCalled();
    expect(page.body.classList.contains("photo-missing")).toBe(true);
    expect(printButton(page).disabled).toBe(true);
  });

  test("a BA without photos (paste boxes) and a document without a photo part print as before", async () => {
    const paste = await open(printed([]), () => false);
    await vi.waitFor(() => expect(paste.print).toHaveBeenCalledTimes(1));
    expect(paste.page.body.classList.contains("photo-missing")).toBe(false);
    expect(printButton(paste.page).disabled).toBe(false);

    const plain = await open(printed(), () => false);
    expect(printButton(plain.page).disabled).toBe(false);
    expect(plain.page.body.className).toBe("");
    await vi.waitFor(() => expect(plain.print).toHaveBeenCalledTimes(1));
    expect(plain.page.querySelector(".photo-missing-note")).toBeNull();
  });
});

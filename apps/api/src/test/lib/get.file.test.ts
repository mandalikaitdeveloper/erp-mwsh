import { describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { AppError } from "../../lib/errors.js";
import { GetUploadedFile } from "../../lib/get.file.js";

const uploadApp = (sizeErrorStatus?: 400 | 413) => {
  const app = new Hono();
  app.onError((error, c) => {
    const status = error instanceof AppError ? error.statusCode : 500;
    return new Response(JSON.stringify({ status }), { status, headers: { "content-type": "application/json" } });
  });
  app.post("/", async (c) => {
    await GetUploadedFile(c, sizeErrorStatus);
    return c.text("ok");
  });
  return app;
};

describe("GetUploadedFile size status", () => {
  test("retains 400 by default and supports an explicit 413 response", async () => {
    const form = () => {
      const data = new FormData();
      data.append("file", new File([new Uint8Array(10 * 1024 * 1024 + 1)], "large.csv", { type: "text/csv" }));
      return data;
    };
    const legacy = await uploadApp().request("/", { method: "POST", body: form() });
    const recipe = await uploadApp(413).request("/", { method: "POST", body: form() });
    expect(legacy.status).toBe(400);
    expect(recipe.status).toBe(413);
  });
});

const detailedApp = () => {
  const app = new Hono();
  app.onError((error) => {
    const status = error instanceof AppError ? error.statusCode : 500;
    const body = error instanceof AppError
      ? { name: error.constructor.name, code: error.code, message: error.message }
      : { message: String(error) };
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  });
  app.post("/", async (c) => new Response(new Uint8Array(await GetUploadedFile(c))));
  return app;
};

// Bun's FormData serializer replaces File.type with a type derived from the file name, so the
// part is written by hand to keep the Content-Type a browser would send.
const uploadPart = (name: string, type: string, bytes: Uint8Array) => {
  const boundary = "----csvcompat8";
  const head = new TextEncoder().encode(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`,
  );
  const tail = new TextEncoder().encode(`\r\n--${boundary}--\r\n`);
  const body = new Uint8Array(head.length + bytes.length + tail.length);
  body.set(head, 0);
  body.set(bytes, head.length);
  body.set(tail, head.length + bytes.length);
  return {
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
    body,
  };
};

const CSV_BYTES = new TextEncoder().encode("kode;nama\nFG-001;Melati\n");
const PDF_BYTES = new TextEncoder().encode("%PDF-1.4\n");
const ZIP_BYTES = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00]);

describe("GetUploadedFile CSV MIME and xlsx gate", () => {
  test("accepts a .csv sent as application/vnd.ms-excel and returns its bytes (AC6)", async () => {
    const res = await detailedApp().request("/", {
      method: "POST",
      ...uploadPart("stock.csv", "application/vnd.ms-excel", CSV_BYTES),
    });
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(CSV_BYTES);
  });

  test("refuses a .pdf sent as application/pdf with the current 400 text (AC7)", async () => {
    const res = await detailedApp().request("/", {
      method: "POST",
      ...uploadPart("laporan.pdf", "application/pdf", PDF_BYTES),
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      name: "BadRequestError",
      code: "BAD_REQUEST",
      message: "Format file tidak valid. Hanya .csv yang diterima",
    });
  });

  test("refuses an .xlsx renamed to stock.csv with XLSX_NOT_SUPPORTED (AC17)", async () => {
    const res = await detailedApp().request("/", {
      method: "POST",
      ...uploadPart("stock.csv", "text/csv", ZIP_BYTES),
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      name: "BadRequestError",
      code: "XLSX_NOT_SUPPORTED",
      message: "File Excel (.xlsx) tidak didukung. Simpan sebagai CSV.",
    });
  });

  test("refuses a legacy .xls renamed to stock.csv with XLSX_NOT_SUPPORTED (T11 F-02)", async () => {
    const OLE2_HEADER = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00, 0x00, 0x00, 0x00]);
    const res = await detailedApp().request("/", {
      method: "POST",
      ...uploadPart("stock.csv", "text/csv", OLE2_HEADER),
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      name: "BadRequestError",
      code: "XLSX_NOT_SUPPORTED",
      message: "File Excel (.xlsx) tidak didukung. Simpan sebagai CSV.",
    });
  });
});

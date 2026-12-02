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

// ADR 0024 §5 (S7d opt-in): `excelCompat` accepts the Excel CSV type and refuses a renamed .xlsx. The default keeps the
// old gate for the other eleven CSV imports (AC91, AC92).
const XLSX_BYTES = [0x50, 0x4b, 0x03, 0x04];
const OLE2_BYTES = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const XLSX_TEXT = "File Excel (.xlsx) tidak didukung. Simpan sebagai CSV.";

const compatApp = (options?: { excelCompat?: boolean }) => {
  const app = new Hono();
  app.onError((error) => {
    const status = error instanceof AppError ? error.statusCode : 500;
    const body = error instanceof AppError ? { code: error.code, message: error.message } : {};
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  });
  app.post("/", async (c) => {
    const buffer = await GetUploadedFile(c, 413, options);
    return c.text(`ok ${buffer.length}`);
  });
  return app;
};
// Bun reads the type of a multipart file part from the file name extension, not from the part header (probe on
// Bun 1.4.5: a part named stock.csv always reads as text/csv). The name carries the type that the test needs.
const EXTENSION_OF_TYPE: Record<string, string> = {
  "application/vnd.ms-excel": "xls",
  "text/csv": "csv",
  "application/octet-stream": "bin",
  "application/pdf": "pdf",
};
const send = (app: Hono, content: BlobPart, type: string) => {
  const data = new FormData();
  data.append("file", new File([content], `stock.${EXTENSION_OF_TYPE[type]}`, { type }));
  return app.request("/", { method: "POST", body: data });
};
const zipFile = () => new Uint8Array([...XLSX_BYTES, 0x14, 0x00, 0x06, 0x00]);
const ole2File = () => new Uint8Array([...OLE2_BYTES, 0x00, 0x00, 0x00, 0x00]);

describe("GetUploadedFile excelCompat option (ADR 0024 §5; AC91, AC92)", () => {
  test("accepts application/vnd.ms-excel for a real CSV when excelCompat is true", async () => {
    const res = await send(compatApp({ excelCompat: true }), "SKU;QTY\nA;1\n", "application/vnd.ms-excel");

    expect(res.status).toBe(200);
  });

  test.each(["application/vnd.ms-excel", "text/csv", "application/octet-stream"])(
    "refuses the bytes 50 4B 03 04 sent as %s with 400 XLSX_NOT_SUPPORTED when excelCompat is true",
    async (type) => {
      const res = await send(compatApp({ excelCompat: true }), zipFile(), type);

      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ code: "XLSX_NOT_SUPPORTED", message: XLSX_TEXT });
    },
  );

  test.each(["application/vnd.ms-excel", "text/csv", "application/octet-stream"])(
    "refuses the OLE2 bytes D0 CF 11 E0 A1 B1 1A E1 (legacy .xls) sent as %s with 400 XLSX_NOT_SUPPORTED when excelCompat is true",
    async (type) => {
      const res = await send(compatApp({ excelCompat: true }), ole2File(), type);

      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ code: "XLSX_NOT_SUPPORTED", message: XLSX_TEXT });
    },
  );

  test("a CSV that starts with a partial OLE2 signature passes the byte check", async () => {
    const res = await send(compatApp({ excelCompat: true }), new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0x41, 0x0a]), "text/csv");

    expect(res.status).toBe(200);
  });

  test("still refuses a PDF type with the old message when excelCompat is true", async () => {
    const res = await send(compatApp({ excelCompat: true }), "%PDF-1.4", "application/pdf");

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ code: "BAD_REQUEST", message: "Format file tidak valid. Hanya .csv yang diterima" });
  });

  test("checks the size before the bytes: a ZIP file over the limit answers 413", async () => {
    const big = new Uint8Array(10 * 1024 * 1024 + 1);
    big.set(XLSX_BYTES);

    const res = await send(compatApp({ excelCompat: true }), big, "text/csv");

    expect(res.status).toBe(413);
  });

  test("a CSV that starts with other bytes passes the byte check", async () => {
    const res = await send(compatApp({ excelCompat: true }), "PK\n1,2\n", "text/csv");

    expect(res.status).toBe(200);
  });

  test("the default refuses application/vnd.ms-excel with 400 as before", async () => {
    const res = await send(compatApp(), "SKU,QTY\nA,1\n", "application/vnd.ms-excel");

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ code: "BAD_REQUEST", message: "Format file tidak valid. Hanya .csv yang diterima" });
  });

  test("the default lets a ZIP file pass the gate, as before", async () => {
    const res = await send(compatApp(), zipFile(), "text/csv");

    expect(res.status).toBe(200);
  });

  test("the default lets OLE2 bytes pass the gate, as before", async () => {
    const res = await send(compatApp(), ole2File(), "text/csv");

    expect(res.status).toBe(200);
  });

  test("excelCompat: false behaves as the default", async () => {
    const mime = await send(compatApp({ excelCompat: false }), "SKU,QTY\nA,1\n", "application/vnd.ms-excel");
    const zip = await send(compatApp({ excelCompat: false }), zipFile(), "text/csv");

    expect(mime.status).toBe(400);
    expect(zip.status).toBe(200);
  });
});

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

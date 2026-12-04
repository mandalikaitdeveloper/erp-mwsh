import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: vi.fn(),
}));

import { ApiClientError, apiFetch } from "@/lib/api";
import * as importService from "@/features/item/import/import.service";
import { ItemImportPreviewResponseSchema, ItemImportStatusSchema } from "@erp/shared/item/import/import.schema";

const apiFetchMock = vi.mocked(apiFetch);

const IMPORT_ID = "11111111-1111-4111-8111-111111111111";

const PREVIEW = ItemImportPreviewResponseSchema.parse({
  import_id: IMPORT_ID,
  total: 2,
  create: 1,
  update: 1,
  restore: 0,
  invalid: 0,
  rows: [
    { row: 2, sku: "FO-NEW", result: "create", errors: [] },
    { row: 3, sku: "FO-AAA", result: "update", errors: [] },
  ],
});

const STATUS = ItemImportStatusSchema.parse({
  import_id: IMPORT_ID,
  state: "running",
  total: 2,
  processed: 1,
  created: 1,
  updated: 0,
  restored: 0,
  failed: 0,
  errors: [],
  failed_reason: null,
});

afterEach(() => {
  apiFetchMock.mockReset();
});

describe("itemImportService.preview", () => {
  it("POSTs the file as multipart field 'file' to /item/rm/import/preview and returns the parsed preview", async () => {
    const file = new File(["SKU\nFO-NEW\n"], "rm.csv", { type: "text/csv" });
    apiFetchMock.mockResolvedValueOnce(PREVIEW);

    const result = await importService.preview("rm", file);

    expect(apiFetchMock.mock.calls).toHaveLength(1);
    const [path, options] = apiFetchMock.mock.calls[0];
    expect(path).toBe("/item/rm/import/preview");
    expect(options).toMatchObject({ method: "POST" });
    const formData = (options as { formData: FormData }).formData;
    expect(formData.get("file")).toBe(file);
    expect(result).toEqual(PREVIEW);
  });

  it("rejects a response that does not match the shared preview schema", async () => {
    apiFetchMock.mockResolvedValueOnce({ import_id: "not-a-guid" });

    await expect(importService.preview("rm", new File(["x"], "rm.csv"))).rejects.toBeInstanceOf(z.ZodError);
  });
});

describe("itemImportService.getPreview", () => {
  it("GETs /item/fg/import/preview/:import_id for the FG type", async () => {
    apiFetchMock.mockResolvedValueOnce(PREVIEW);

    await importService.getPreview("fg", IMPORT_ID);

    expect(apiFetchMock.mock.calls).toEqual([[`/item/fg/import/preview/${IMPORT_ID}`]]);
  });
});

describe("itemImportService.execute", () => {
  it("POSTs the import_id and the chosen mode to /item/rm/import/execute (BR23)", async () => {
    apiFetchMock.mockResolvedValueOnce(null);

    await importService.execute("rm", IMPORT_ID, "skip");

    expect(apiFetchMock.mock.calls).toEqual([
      ["/item/rm/import/execute", { method: "POST", json: { import_id: IMPORT_ID, mode: "skip" } }],
    ]);
  });
});

describe("itemImportService.getStatus", () => {
  it("GETs /item/rm/import/status/:import_id and returns the parsed status", async () => {
    apiFetchMock.mockResolvedValueOnce(STATUS);

    const result = await importService.getStatus("rm", IMPORT_ID);

    expect(apiFetchMock.mock.calls).toEqual([[`/item/rm/import/status/${IMPORT_ID}`]]);
    expect(result).toEqual(STATUS);
  });

  it("rejects a status whose state is not one of queued, running, completed, failed", async () => {
    apiFetchMock.mockResolvedValueOnce({ ...STATUS, state: "done" });

    await expect(importService.getStatus("rm", IMPORT_ID)).rejects.toBeInstanceOf(z.ZodError);
  });

  it("passes an ApiClientError from apiFetch through unchanged", async () => {
    const error = new ApiClientError(404, "Sesi import tidak ditemukan");
    apiFetchMock.mockRejectedValueOnce(error);

    const caught = await importService.getStatus("rm", IMPORT_ID).catch((reason: unknown) => reason);

    expect(caught).toBe(error);
  });
});

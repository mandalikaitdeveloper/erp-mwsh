import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: vi.fn(),
  apiFetchBlob: vi.fn(),
}));

import { ApiClientError, apiFetch, apiFetchBlob } from "@/lib/api";
import * as importService from "@/features/item/issuance/import/import.service";
import { IMPORT_ID, previewOf, statusOf } from "./fixtures";

const apiFetchMock = vi.mocked(apiFetch);
const apiFetchBlobMock = vi.mocked(apiFetchBlob);
const PREVIEW = previewOf([{ source_row: 2, sku: "GOR-30", qty: 7, result: "write" }]);

afterEach(() => {
  apiFetchMock.mockReset();
  apiFetchBlobMock.mockReset();
});

function sentForm(): Record<string, FormDataEntryValue> {
  const [, options] = apiFetchMock.mock.calls[0] ?? [];
  const formData = (options as { formData: FormData }).formData;
  return Object.fromEntries(formData.entries());
}

describe("item issuance import service: preview (BR8)", () => {
  it("POSTs the file, the year, the month, and the single-mode channel to /item/issuance/fg/import/preview", async () => {
    const file = new File(["SKU,QTY\nGOR-30,7\n"], "fg.csv", { type: "text/csv" });
    apiFetchMock.mockResolvedValueOnce(PREVIEW);

    const result = await importService.preview("fg", file, { year: 2026, month: 10, channel_code: "SHOPEE" });

    expect(apiFetchMock.mock.calls).toHaveLength(1);
    const [path, options] = apiFetchMock.mock.calls[0];
    expect(path).toBe("/item/issuance/fg/import/preview");
    expect(options).toMatchObject({ method: "POST" });
    expect(sentForm()).toEqual({ file, year: "2026", month: "10", channel_code: "SHOPEE" });
    expect(result).toEqual(PREVIEW);
  });

  it("sends no channel_code field for a multi-mode file", async () => {
    const file = new File(["SKU,ALL\nGOR-30,4\n"], "fg.csv", { type: "text/csv" });
    apiFetchMock.mockResolvedValueOnce(PREVIEW);

    await importService.preview("rm", file, { year: 2026, month: 9 });

    expect(apiFetchMock.mock.calls[0][0]).toBe("/item/issuance/rm/import/preview");
    expect(sentForm()).toEqual({ file, year: "2026", month: "9" });
  });

  it("rejects a response that does not match the shared preview schema", async () => {
    apiFetchMock.mockResolvedValueOnce({ import_id: "not-a-guid" });

    await expect(importService.preview("fg", new File(["x"], "fg.csv"), { year: 2026, month: 10 })).rejects.toBeInstanceOf(z.ZodError);
  });

  it("passes a header error (400) from apiFetch through unchanged", async () => {
    const error = new ApiClientError(400, "Header CODE tidak dipakai; gunakan SKU", { code: "INVALID_CSV_FORMAT" });
    apiFetchMock.mockRejectedValueOnce(error);

    const caught = await importService.preview("fg", new File(["x"], "fg.csv"), { year: 2026, month: 10 }).catch((reason: unknown) => reason);

    expect(caught).toBe(error);
  });
});

describe("item issuance import service: getPreview, execute, getStatus", () => {
  it("GETs /item/issuance/rm/import/preview/:import_id", async () => {
    apiFetchMock.mockResolvedValueOnce(PREVIEW);

    await importService.getPreview("rm", IMPORT_ID);

    expect(apiFetchMock.mock.calls).toEqual([[`/item/issuance/rm/import/preview/${IMPORT_ID}`]]);
  });

  it("POSTs only the import_id to /item/issuance/fg/import/execute and returns the parsed 202 body", async () => {
    apiFetchMock.mockResolvedValueOnce({ import_id: IMPORT_ID, jobId: "job-1", state: "queued" });

    const result = await importService.execute("fg", IMPORT_ID);

    expect(apiFetchMock.mock.calls).toEqual([
      ["/item/issuance/fg/import/execute", { method: "POST", json: { import_id: IMPORT_ID } }],
    ]);
    expect(result).toEqual({ import_id: IMPORT_ID, jobId: "job-1", state: "queued" });
  });

  it("GETs /item/issuance/fg/import/status/:import_id and returns the parsed status", async () => {
    const status = statusOf();
    apiFetchMock.mockResolvedValueOnce(status);

    const result = await importService.getStatus("fg", IMPORT_ID);

    expect(apiFetchMock.mock.calls).toEqual([[`/item/issuance/fg/import/status/${IMPORT_ID}`]]);
    expect(result).toEqual(status);
  });

  it("rejects a status whose state is not queued, running, completed, or failed", async () => {
    apiFetchMock.mockResolvedValueOnce({ ...statusOf(), state: "done" });

    await expect(importService.getStatus("fg", IMPORT_ID)).rejects.toBeInstanceOf(z.ZodError);
  });
});

describe("item issuance import service: template (BR13)", () => {
  it("GETs the single-channel template of fg with mode=single and returns the CSV blob", async () => {
    const blob = new Blob(["SKU,QTY\nA-1,\n"], { type: "text/csv" });
    apiFetchBlobMock.mockResolvedValueOnce(blob);

    const result = await importService.template("fg", "single");

    expect(apiFetchBlobMock.mock.calls).toEqual([["/item/issuance/fg/import/template", { searchParams: { mode: "single" } }]]);
    expect(result).toBe(blob);
  });

  it("GETs the all-channel template of rm with mode=multi", async () => {
    apiFetchBlobMock.mockResolvedValueOnce(new Blob(["SKU,OFFLINE,ONLINE\n"], { type: "text/csv" }));

    await importService.template("rm", "multi");

    expect(apiFetchBlobMock.mock.calls).toEqual([["/item/issuance/rm/import/template", { searchParams: { mode: "multi" } }]]);
  });
});

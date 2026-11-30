import { afterEach, describe, expect, it, vi } from "vitest";
import { skipToken } from "@tanstack/react-query";

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: vi.fn(),
}));

import { ApiClientError, apiFetch } from "@/lib/api";
import { ItemImportStatusSchema } from "@erp/shared/item/import/import.schema";
import { itemImportQueries, ITEM_IMPORT_KEY } from "@/features/item/import/import.queries";
import { importStatusPollInterval } from "@/lib/import-status-poll";

const apiFetchMock = vi.mocked(apiFetch);

const IMPORT_ID = "11111111-1111-4111-8111-111111111111";

function statusWith(state: "queued" | "running" | "completed" | "failed") {
  return ItemImportStatusSchema.parse({
    import_id: IMPORT_ID,
    state,
    total: 2,
    processed: 2,
    created: 2,
    updated: 0,
    restored: 0,
    failed: 0,
    errors: [],
    failed_reason: state === "failed" ? "Job gagal" : null,
  });
}

afterEach(() => {
  apiFetchMock.mockReset();
});

describe("item import query keys", () => {
  it("nests preview and status keys under the import root, per type", () => {
    expect(ITEM_IMPORT_KEY).toBe("item.import");
    expect(itemImportQueries.preview("rm", IMPORT_ID).queryKey).toEqual([ITEM_IMPORT_KEY, "rm", "preview", IMPORT_ID]);
    expect(itemImportQueries.status("fg", IMPORT_ID).queryKey).toEqual([ITEM_IMPORT_KEY, "fg", "status", IMPORT_ID]);
  });
});

describe("item import query gate", () => {
  it("uses skipToken and sends no request for an empty import id", () => {
    expect(itemImportQueries.preview("rm", "").queryFn).toBe(skipToken);
    expect(itemImportQueries.status("rm", "").queryFn).toBe(skipToken);
    expect(apiFetchMock.mock.calls).toEqual([]);
  });

  it("status query fetches /item/rm/import/status/:id once through the service", async () => {
    apiFetchMock.mockResolvedValueOnce(statusWith("queued"));
    const options = itemImportQueries.status("rm", IMPORT_ID);
    if (typeof options.queryFn !== "function") throw new Error("status query must have a queryFn");

    // reason: the factory's queryFn reads no QueryFunctionContext field, so an empty context suffices
    await options.queryFn({} as never);

    expect(apiFetchMock.mock.calls).toEqual([[`/item/rm/import/status/${IMPORT_ID}`]]);
  });
});

describe("importStatusPollInterval (polling stops at completed and failed)", () => {
  it("polls every 1000 ms while the job is queued or running", () => {
    expect(importStatusPollInterval({ data: statusWith("queued"), error: null })).toBe(1000);
    expect(importStatusPollInterval({ data: statusWith("running"), error: null })).toBe(1000);
    expect(importStatusPollInterval({ data: undefined, error: null })).toBe(1000);
  });

  it("stops polling when the job is completed", () => {
    expect(importStatusPollInterval({ data: statusWith("completed"), error: null })).toBe(false);
  });

  it("stops polling when the job is failed", () => {
    expect(importStatusPollInterval({ data: statusWith("failed"), error: null })).toBe(false);
  });

  it.each([401, 403, 429])("stops polling after an ApiClientError %i", (status) => {
    expect(importStatusPollInterval({ data: undefined, error: new ApiClientError(status, "x") })).toBe(false);
  });

  it("keeps polling after a 500 error, so a transient failure recovers", () => {
    expect(importStatusPollInterval({ data: undefined, error: new ApiClientError(500, "x") })).toBe(1000);
  });
});

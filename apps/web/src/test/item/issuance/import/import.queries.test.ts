import { afterEach, describe, expect, it, vi } from "vitest";
import { skipToken } from "@tanstack/react-query";

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: vi.fn(),
}));

import { ApiClientError, apiFetch } from "@/lib/api";
import {
  ITEM_ISSUANCE_IMPORT_KEY, itemIssuanceImportQueries,
} from "@/features/item/issuance/import/import.queries";
import { importStatusPollInterval } from "@/lib/import-status-poll";
import { ITEM_ISSUANCE_KEY } from "@/features/item/issuance/issuance.queries";
import { IMPORT_ID, statusOf } from "./fixtures";

const apiFetchMock = vi.mocked(apiFetch);

afterEach(() => apiFetchMock.mockReset());

describe("item issuance import query keys", () => {
  it("nests preview and status keys under their own root, per type, apart from the issuance root", () => {
    expect(ITEM_ISSUANCE_IMPORT_KEY).toBe("item.issuance.import");
    expect(ITEM_ISSUANCE_IMPORT_KEY).not.toBe(ITEM_ISSUANCE_KEY);
    expect(itemIssuanceImportQueries.preview("rm", IMPORT_ID).queryKey).toEqual([ITEM_ISSUANCE_IMPORT_KEY, "rm", "preview", IMPORT_ID]);
    expect(itemIssuanceImportQueries.status("fg", IMPORT_ID).queryKey).toEqual([ITEM_ISSUANCE_IMPORT_KEY, "fg", "status", IMPORT_ID]);
  });
});

describe("item issuance import query gate", () => {
  it("uses skipToken and sends no request for an empty import id", () => {
    expect(itemIssuanceImportQueries.preview("fg", "").queryFn).toBe(skipToken);
    expect(itemIssuanceImportQueries.status("fg", "").queryFn).toBe(skipToken);
    expect(apiFetchMock.mock.calls).toEqual([]);
  });

  it("status query fetches /item/issuance/rm/import/status/:id once through the service", async () => {
    apiFetchMock.mockResolvedValueOnce(statusOf({ state: "queued" }));
    const options = itemIssuanceImportQueries.status("rm", IMPORT_ID);
    if (typeof options.queryFn !== "function") throw new Error("status query must have a queryFn");

    // reason: the factory's queryFn reads no QueryFunctionContext field, so an empty context suffices
    await options.queryFn({} as never);

    expect(apiFetchMock.mock.calls).toEqual([[`/item/issuance/rm/import/status/${IMPORT_ID}`]]);
  });
});

describe("importStatusPollInterval (polling stops at completed and failed)", () => {
  it("polls every 1000 ms while the job is queued or running", () => {
    expect(importStatusPollInterval({ data: statusOf({ state: "queued" }), error: null })).toBe(1000);
    expect(importStatusPollInterval({ data: statusOf({ state: "running" }), error: null })).toBe(1000);
    expect(importStatusPollInterval({ data: undefined, error: null })).toBe(1000);
  });

  it("stops polling when the job is completed", () => {
    expect(importStatusPollInterval({ data: statusOf({ state: "completed" }), error: null })).toBe(false);
  });

  it("stops polling when the job is failed", () => {
    expect(importStatusPollInterval({ data: statusOf({ state: "failed", failed_reason: "Job gagal" }), error: null })).toBe(false);
  });

  it.each([401, 403, 429])("stops polling after an ApiClientError %i", (status) => {
    expect(importStatusPollInterval({ data: undefined, error: new ApiClientError(status, "x") })).toBe(false);
  });

  it("keeps polling after a 500 error, so a transient failure recovers", () => {
    expect(importStatusPollInterval({ data: undefined, error: new ApiClientError(500, "x") })).toBe(1000);
  });
});

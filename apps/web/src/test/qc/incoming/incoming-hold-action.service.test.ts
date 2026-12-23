import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, apiFetch: vi.fn() };
});

import { RequestQCHoldActionSchema, type RequestQCHoldActionDTO } from "@erp/shared/qc/incoming/incoming-hold-action.schema";
import { apiFetch, ApiClientError } from "@/lib/api";
import * as holdActionService from "@/features/qc/incoming/incoming-hold-action.service";
import { KEY_1, wireIncoming } from "../qc.fixtures";

const apiFetchMock = vi.mocked(apiFetch);
const isCurrent = () => true;
const body: RequestQCHoldActionDTO = {
  idempotency_key: KEY_1, expected_lot_version: 7, root_cause: "Segel box rusak", corrective_action: "Ganti box", preventive_action: null, conclusion: null,
};

beforeEach(() => { apiFetchMock.mockReset(); });

describe("incomingHoldActionService (FA02, FQ07)", () => {
  const cases = [
    { name: "a quality Hold", call: () => holdActionService.updateDecisionTexts("inc-1", "qcd-hold", body, isCurrent), path: "/qc/incoming/inc-1/decisions/qcd-hold/hold-action" },
    { name: "a quantity Hold", call: () => holdActionService.updateCountTexts("inc-1", "qcc-hold", body, isCurrent), path: "/qc/incoming/inc-1/counts/qcc-hold/hold-action" },
  ];

  it.each(cases)("$name: one PATCH with the contract body to $path, and it reports a lost answer", async ({ call, path }) => {
    apiFetchMock.mockResolvedValueOnce(wireIncoming);
    const response = await call();
    expect(apiFetchMock.mock.calls).toEqual([[path, { method: "PATCH", json: body, isCurrent, throwOnUnknownOutcome: true }]]);
    expect(RequestQCHoldActionSchema.safeParse(body).success).toBe(true);
    expect(response.created_at).toBeInstanceOf(Date);
  });

  it("encodes both slugs of the path", async () => {
    apiFetchMock.mockResolvedValueOnce(wireIncoming);
    await holdActionService.updateDecisionTexts("inc/1", "hold/1", body, isCurrent);
    expect(apiFetchMock.mock.calls[0]![0]).toBe("/qc/incoming/inc%2F1/decisions/hold%2F1/hold-action");
  });

  it.each(cases)("$name: a response that fails the shared schema is a 502", async ({ call }) => {
    apiFetchMock.mockResolvedValueOnce({ ...wireIncoming, status: "UNKNOWN" });
    const error = await call().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiClientError);
    expect(error).toMatchObject({ status: 502 });
  });
});

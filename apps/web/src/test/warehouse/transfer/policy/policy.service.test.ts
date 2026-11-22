import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
import { apiFetch } from "@/lib/api";
import * as policyService from "@/features/warehouse/transfer/policy/policy.service";

afterEach(() => vi.clearAllMocks());

describe("transfer policy service", () => {
  it("reads and updates approval policy through apiFetch", async () => {
    vi.mocked(apiFetch).mockResolvedValue({});
    await policyService.getPolicy();
    await policyService.updatePolicy({ send_approval_enabled: false, receive_approval_enabled: true, reason: "Perubahan SOP", expected_revision: 3, idempotency_key: "00000000-0000-4000-8000-000000000001" });
    expect(vi.mocked(apiFetch).mock.calls).toEqual([
      ["/warehouse/transfer/settings/approval-policy"],
      ["/warehouse/transfer/settings/approval-policy", { method: "PUT", json: { send_approval_enabled: false, receive_approval_enabled: true, reason: "Perubahan SOP", expected_revision: 3, idempotency_key: "00000000-0000-4000-8000-000000000001" } }],
    ]);
  });
});

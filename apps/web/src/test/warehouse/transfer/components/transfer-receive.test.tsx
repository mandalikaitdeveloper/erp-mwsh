/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TransferReceive } from "@/features/warehouse/transfer/components/transfer-receive";

const permissions = vi.hoisted(() => new Set<string>());
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: (key: string) => permissions.has(key), hasAny: () => false, hasAll: () => false }) }));
vi.mock("@/features/warehouse/transfer/use.transfer", () => ({
  useTransferDetail: () => ({ data: { slug: "trf-a", document_number: "TRF-001", version: 1, entity_type: "FG", source_warehouse: { name: "Gudang A" }, destination_warehouse: { name: "Gudang B" }, items: [] } }),
  useTransferReceive: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
afterEach(() => { cleanup(); permissions.clear(); });

describe("TransferReceive permissions", () => {
  it("hides receipt action without receive permission", () => {
    render(<TransferReceive slug="trf-a" />);
    expect(screen.queryByRole("button", { name: "Simpan Penerimaan" })).toBeNull();
  });
});

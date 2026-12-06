/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TransferDetail } from "@/features/warehouse/transfer/components/transfer-detail";
import { returnFixture, shipmentFixture } from "../../item-stock/outlet/outlet-transfer-fixtures";

const api = vi.hoisted(() => ({ transfer: undefined as unknown }));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useNavigate: () => vi.fn(),
  Link: (await import("../../item-stock/card/link-mock")).MockLink,
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("@/features/auth/use.permissions", () => ({
  usePermissions: () => ({ has: () => true, hasAny: () => true, hasAll: () => true, isSuperAdmin: true, perms: [] }),
}));
vi.mock("@/features/warehouse/transfer/use.transfer", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTransferDetail: () => ({ data: api.transfer, isPending: false, isError: false, refetch: vi.fn() }),
}));

const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <Provider store={createStore()}><TransferDetail slug="trf-0007" /></Provider>
  </QueryClientProvider>,
);

beforeEach(() => { api.transfer = shipmentFixture(); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("TransferDetail with an outlet end (BR77, BR78)", () => {
  it("shows the label (Outlet) after the outlet name of a destination", () => {
    renderPage();
    expect(screen.getByText(/Pusat SBY → Outlet Tunjungan Plaza \(Outlet\)/)).toBeDefined();
  });

  it("shows the label (Outlet) after the outlet name of a source", () => {
    api.transfer = returnFixture({ status: "IN_TRANSIT" });
    renderPage();
    expect(screen.getByText(/Outlet Tunjungan Plaza \(Outlet\) → Pusat SBY/)).toBeDefined();
  });

  // Matrix row 8 ("Terima" a return at a Gudang): the step is the S7c1 receipt step; the server sets can_act (AC161).
  it("shows the receipt step and the difference action to the destination Gudang of a Retur in transit", () => {
    const receive = { code: "RECEIVE", label: "Catat Penerimaan", peran: "Staf Gudang", warehouse: { slug: "gfg-sby", name: "Pusat SBY" }, can_act: true, reason: null };
    api.transfer = returnFixture({ status: "IN_TRANSIT", next_steps: [receive] }, { sent_qty: 3, free_qty: 3, reserved_qty: 0 });
    renderPage();
    expect(screen.getByRole("link", { name: "Catat Penerimaan" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Selesaikan Selisih" })).toBeDefined();
  });

  it("gives the Gudang no difference action on a Kiriman: the outlet receives it (matrix row 6)", () => {
    renderPage();
    expect(screen.queryByRole("button", { name: "Selesaikan Selisih" })).toBeNull();
  });

  it("gives a Gudang no draft action on a Retur: the outlet owns the draft (permission matrix)", () => {
    api.transfer = returnFixture();
    renderPage();
    expect(screen.queryByRole("button", { name: "Batalkan" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Ubah" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Kurangi reservasi" })).toBeNull();
  });
});

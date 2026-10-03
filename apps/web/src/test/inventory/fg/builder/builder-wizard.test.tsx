/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, test, expect, vi, beforeEach } from "vitest";
import { Provider } from "jotai";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useFormContext } from "react-hook-form";
import type { ReactNode } from "react";
import { FGBuilderShell } from "@/features/inventory/fg/builder/components";
import type { FGBuilderFormValues } from "@/features/inventory/fg/builder/builder.schema";
import { ApiClientError } from "@/lib/api";
import * as builderService from "@/features/inventory/fg/builder/builder.service";

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));
vi.mock("@/features/inventory/fg/builder/builder.service", () => ({ create: vi.fn() }));
vi.mock("@/features/inventory/fg/builder/components/step-product", () => ({
  StepProduct: () => {
    const form = useFormContext<FGBuilderFormValues>();
    return <div>
      <button type="button" onClick={() => form.setValue("fg", { code: "FG_X", name: "Produk X", size: 100, unit: "PCS" })}>Isi produk</button>
      <p role="alert">{form.formState.errors.fg?.code?.message}</p>
    </div>;
  },
}));

beforeEach(() => vi.clearAllMocks());
function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<Provider><QueryClientProvider client={qc}><FGBuilderShell /></QueryClientProvider></Provider>);
  fireEvent.click(screen.getByText("Isi produk"));
}

describe("builder submit", () => {
  test("Next cancels native submission when navigation reaches Review", async () => {
    setup();
    const nativeDefaultAllowed = fireEvent.click(screen.getByText("Selanjutnya"));
    expect(nativeDefaultAllowed).toBe(false);
    await screen.findByText("Simpan Produk");
    expect(builderService.create).not.toHaveBeenCalled();
  });

  test("plain FG can submit without visiting Recipe and redirects after success", async () => {
    vi.mocked(builderService.create).mockResolvedValueOnce({ fg: {} as never, paired_rm_slug: null, recipe_item_count: 0, created_rm_slugs: [], created_supplier_slugs: [] });
    setup();
    fireEvent.click(screen.getByText("Selanjutnya"));
    await screen.findByText("Simpan Produk");
    fireEvent.click(screen.getByText("Simpan Produk"));
    await waitFor(() => expect(builderService.create).toHaveBeenCalledTimes(1));
    expect(vi.mocked(builderService.create).mock.calls[0][0].recipe).toBeNull();
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/inventory/fg" }));
  });

  test("duplicate code returns to Product and exposes the field error", async () => {
    vi.mocked(builderService.create).mockRejectedValueOnce(new ApiClientError(400, "Kode FG sudah digunakan", { details: [{ path: ["fg", "code"], message: "Kode FG sudah digunakan" }] }));
    setup();
    fireEvent.click(screen.getByText("Selanjutnya"));
    await screen.findByText("Simpan Produk");
    fireEvent.click(screen.getByText("Simpan Produk"));
    await screen.findByText("Kode FG sudah digunakan");
    expect(screen.getByText("Isi produk")).toBeTruthy();
    expect(navigate).not.toHaveBeenCalled();
  });
});

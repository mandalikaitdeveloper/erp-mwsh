// apps/web/src/test/inventory/fg/stock/import/components.test.tsx
// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { FGStockImportWizard } from "@/features/inventory/fg/stock/import/components";
import * as hooks from "@/features/inventory/fg/stock/import/use.import";
import { RootProvider } from "@/components/providers";

vi.mock("@/features/inventory/fg/stock/import/use.import", () => ({
  useFGStockImportActions: vi.fn(),
  useFGStockImportPreview: vi.fn(),
  useFGStockImportStatus: vi.fn(),
}));

describe("FGStockImportWizard", () => {
  test("renders upload step by default", () => {
    (hooks.useFGStockImportActions as any).mockReturnValue({
      preview: { mutateAsync: vi.fn(), isPending: false },
      execute: { mutateAsync: vi.fn(), isPending: false },
      invalidateFGStock: vi.fn(),
    });
    (hooks.useFGStockImportPreview as any).mockReturnValue({
      data: undefined,
      isLoading: false,
    });
    (hooks.useFGStockImportStatus as any).mockReturnValue({
      data: undefined,
      done: false,
      progress: 0,
      result: undefined,
    });

    render(
      <RootProvider>
        <FGStockImportWizard />
      </RootProvider>,
    );
    expect(screen.getByText("Pilih File")).toBeTruthy();
  });
});

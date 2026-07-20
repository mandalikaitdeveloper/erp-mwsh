// apps/web/src/test/inventory/rm/stock/import/components.test.tsx
// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { RMStockImportWizard } from "@/features/inventory/rm/stock/import/components";
import * as hooks from "@/features/inventory/rm/stock/import/use.import";
import { RootProvider } from "@/components/providers";

vi.mock("@/features/inventory/rm/stock/import/use.import", () => ({
  useRMStockImportActions: vi.fn(),
  useRMStockImportPreview: vi.fn(),
  useRMStockImportStatus: vi.fn(),
}));

describe("RMStockImportWizard", () => {
  test("renders upload step by default", () => {
    (hooks.useRMStockImportActions as any).mockReturnValue({
      preview: { mutateAsync: vi.fn(), isPending: false },
      execute: { mutateAsync: vi.fn(), isPending: false },
      invalidateRMStock: vi.fn(),
    });
    (hooks.useRMStockImportPreview as any).mockReturnValue({
      data: undefined,
      isLoading: false,
    });
    (hooks.useRMStockImportStatus as any).mockReturnValue({
      data: undefined,
      done: false,
      progress: 0,
      result: undefined,
    });

    render(
      <RootProvider>
        <RMStockImportWizard />
      </RootProvider>,
    );
    expect(screen.getByText("Pilih File")).toBeTruthy();
  });
});

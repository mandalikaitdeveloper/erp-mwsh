// apps/web/src/test/inventory/fg/stock/import/components.test.tsx
// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { FGStockImportWizard } from "@/features/inventory/fg/stock/import/components";
import * as hooks from "@/features/inventory/fg/stock/import/use.import";
import { RootProvider } from "@/components/providers";

vi.mock("@/features/inventory/fg/stock/import/use.import", () => ({
  useFGStockImportActions: vi.fn(),
  useFGStockImportPreview: vi.fn(),
  useFGStockImportStatus: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
}));

describe("FGStockImportWizard", () => {
  const mockPreview = vi.fn();
  const mockExecute = vi.fn();
  const mockInvalidate = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    
    vi.mocked(hooks.useFGStockImportActions).mockReturnValue({
      preview: { mutateAsync: mockPreview, isPending: false } as any,
      execute: { mutateAsync: mockExecute, isPending: false } as any,
      invalidateFGStock: mockInvalidate,
    });
    
    vi.mocked(hooks.useFGStockImportPreview).mockReturnValue({
      data: undefined,
      isLoading: false,
    } as any);
    
    vi.mocked(hooks.useFGStockImportStatus).mockReturnValue({
      data: undefined,
      done: false,
      progress: 0,
      result: undefined,
    } as any);
  });

  test("renders upload step by default and rejects non-csv files", async () => {
    render(
      <RootProvider>
        <FGStockImportWizard />
      </RootProvider>
    );
    expect(screen.getByText("Pilih File")).toBeTruthy();

    const fileInput = screen.getByTestId("upload-input") as HTMLInputElement;
    const file = new File(["dummy content"], "test.txt", { type: "text/plain" });
    fireEvent.change(fileInput, { target: { files: [file] } });
    
    await waitFor(() => {
      expect(mockPreview).not.toHaveBeenCalled();
    });
  });

  test("proceeds to preview step after valid csv upload", async () => {
    mockPreview.mockResolvedValueOnce({ import_id: "test-id" });
    
    vi.mocked(hooks.useFGStockImportPreview).mockReturnValue({
      data: { total: 1, valid: 1, invalid: 0, rows: [] },
      isLoading: false,
    } as any);

    render(
      <RootProvider>
        <FGStockImportWizard />
      </RootProvider>,
    );

    const fileInput = screen.getByTestId("upload-input") as HTMLInputElement;
    const file = new File(["dummy"], "test.csv", { type: "text/csv" });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(mockPreview).toHaveBeenCalledWith(file);
    });

    await waitFor(() => {
      expect(screen.getByText("Execute Import")).toBeTruthy();
    });
  });
});

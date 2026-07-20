/**
 * @vitest-environment jsdom
 */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { RMStockImportWizard } from "@/features/inventory/rm/stock/import/components";
import * as hooks from "@/features/inventory/rm/stock/import/use.import";
import { RootProvider } from "@/components/providers";

vi.mock("@/features/inventory/rm/stock/import/use.import", () => ({
  useRMStockImportActions: vi.fn(),
  useRMStockImportPreview: vi.fn(),
  useRMStockImportStatus: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
}));

describe("RMStockImportWizard", () => {
  const mockPreview = vi.fn();
  const mockExecute = vi.fn();
  const mockInvalidate = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(hooks.useRMStockImportActions).mockReturnValue({
      preview: { mutateAsync: mockPreview, isPending: false } as any,
      execute: { mutateAsync: mockExecute, isPending: false } as any,
      invalidateRMStock: mockInvalidate,
    });
    vi.mocked(hooks.useRMStockImportPreview).mockReturnValue({
      data: undefined,
      isLoading: false,
    } as any);
    vi.mocked(hooks.useRMStockImportStatus).mockReturnValue({
      data: undefined,
      done: false,
      progress: 0,
      result: undefined,
    } as any);
  });

  test("renders upload step by default and rejects non-csv files", async () => {
    render(
      <RootProvider>
        <RMStockImportWizard />
      </RootProvider>,
    );
    expect(screen.getByText("Pilih File")).toBeTruthy();

    const fileInput = screen.getByTestId("upload-input") as HTMLInputElement;
    const file = new File(["dummy"], "test.txt", { type: "text/plain" });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(mockPreview).not.toHaveBeenCalled();
    });
  });

  test("proceeds to preview step after valid csv upload", async () => {
    mockPreview.mockResolvedValueOnce({ import_id: "test-id" });
    
    vi.mocked(hooks.useRMStockImportPreview).mockReturnValue({
      data: { total: 1, valid: 1, invalid: 0, rows: [] },
      isLoading: false,
    } as any);

    render(
      <RootProvider>
        <RMStockImportWizard />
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


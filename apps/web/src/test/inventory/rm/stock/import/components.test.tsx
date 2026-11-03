/**
 * @vitest-environment jsdom
 */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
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
  const mockDownload = vi.fn();

  test("Unduh Template calls the download action once and disables while pending", () => {
    const view = render(<RootProvider><RMStockImportWizard /></RootProvider>);
    const button = screen.getByRole("button", { name: /Unduh Template/ }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    expect(mockDownload).toHaveBeenCalledTimes(1);
    vi.mocked(hooks.useRMStockImportActions).mockReturnValue({
      preview: { mutateAsync: mockPreview, isPending: false } as never,
      execute: { mutateAsync: mockExecute, isPending: false } as never,
      downloadTemplate: { mutate: mockDownload, isPending: true } as never,
      invalidateRMStock: mockInvalidate,
    });
    view.rerender(<RootProvider><RMStockImportWizard /></RootProvider>);
    expect((screen.getByRole("button", { name: /Unduh Template/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  test("invalidates applied stock once when an import terminates with failure", async () => {
    mockPreview.mockResolvedValueOnce({ import_id: "failed-import" });
    const view = render(<RootProvider><RMStockImportWizard /></RootProvider>);
    fireEvent.change(screen.getByTestId("upload-input"), { target: { files: [new File(["csv"], "stock.csv")] } });
    await waitFor(() => expect(mockPreview).toHaveBeenCalled());
    await waitFor(() => expect(hooks.useRMStockImportStatus).toHaveBeenCalledWith("failed-import"));
    vi.mocked(hooks.useRMStockImportStatus).mockReturnValue({ data: { state: "failed" }, done: false, failed: true, progress: 50 } as never);
    view.rerender(<RootProvider><RMStockImportWizard /></RootProvider>);
    await waitFor(() => expect(mockInvalidate).toHaveBeenCalledTimes(1));
    view.rerender(<RootProvider><RMStockImportWizard /></RootProvider>);
    expect(mockInvalidate).toHaveBeenCalledTimes(1);
  });

  test("reaches result after invalidation callback changes during completion delay", async () => {
    mockPreview.mockResolvedValueOnce({ import_id: "completed-import" });
    mockExecute.mockResolvedValueOnce(undefined);
    vi.mocked(hooks.useRMStockImportPreview).mockReturnValue({
      data: { total: 1, valid: 1, invalid: 0, rows: [] }, isLoading: false,
    } as never);
    const view = render(<RootProvider><RMStockImportWizard /></RootProvider>);
    fireEvent.change(screen.getByTestId("upload-input"), { target: { files: [new File(["csv"], "stock.csv")] } });
    await screen.findByText("Execute Import");
    fireEvent.click(screen.getByText("Execute Import"));
    await waitFor(() => expect(mockExecute).toHaveBeenCalled());
    vi.useFakeTimers();
    try {
      vi.mocked(hooks.useRMStockImportStatus).mockReturnValue({
        data: { state: "completed" }, done: true, failed: false, progress: 100,
        result: { total: 1, applied: 1, unchanged: 0, skipped: 0, warnings: [] },
      } as never);
      view.rerender(<RootProvider><RMStockImportWizard /></RootProvider>);
      act(() => { vi.advanceTimersByTime(5000); });
      vi.mocked(hooks.useRMStockImportActions).mockReturnValue({
        preview: { mutateAsync: mockPreview, isPending: false } as never,
        execute: { mutateAsync: mockExecute, isPending: false } as never,
        downloadTemplate: { mutate: mockDownload, isPending: false } as never,
        invalidateRMStock: () => mockInvalidate(),
      });
      view.rerender(<RootProvider><RMStockImportWizard /></RootProvider>);
      act(() => { vi.advanceTimersByTime(700); });
      expect(screen.getByText("Import Selesai!")).toBeTruthy();
      expect(mockInvalidate).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(hooks.useRMStockImportActions).mockReturnValue({
      preview: { mutateAsync: mockPreview, isPending: false } as any,
      execute: { mutateAsync: mockExecute, isPending: false } as any,
      downloadTemplate: { mutate: mockDownload, isPending: false } as never,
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

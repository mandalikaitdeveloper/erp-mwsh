// apps/web/src/test/inventory/fg/stock/import/components.test.tsx
// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { FGStockImportWizard } from "@/features/inventory/fg/stock/import/components";
import * as hooks from "@/features/inventory/fg/stock/import/use.import";
import { RootProvider } from "@/components/providers";
import { useSetAtom } from "jotai";

vi.mock("@/features/inventory/fg/stock/import/use.import", () => ({
  useFGStockImportActions: vi.fn(),
  useFGStockImportPreview: vi.fn(),
  useFGStockImportStatus: vi.fn(),
}));

vi.mock("jotai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("jotai")>();
  return {
    ...actual,
    useSetAtom: vi.fn(),
  };
});

describe("FGStockImportWizard", () => {
  const previewMutate = vi.fn();
  const executeMutate = vi.fn();
  const invalidateFGStock = vi.fn();
  const setAtomMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useSetAtom).mockReturnValue(setAtomMock);
    
    vi.mocked(hooks.useFGStockImportActions).mockReturnValue({
      preview: { mutateAsync: previewMutate, isPending: false } as any,
      execute: { mutateAsync: executeMutate, isPending: false } as any,
      invalidateFGStock,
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

  test("renders upload step by default", () => {
    render(
      <RootProvider>
        <FGStockImportWizard />
      </RootProvider>
    );
    expect(screen.getByText("Pilih File")).toBeTruthy();
    expect(screen.getByText("Upload file stock opname")).toBeTruthy();
  });

  test("rejects non-CSV files", () => {
    render(
      <RootProvider>
        <FGStockImportWizard />
      </RootProvider>
    );
    
    const input = document.getElementById("file-upload-fg-stock") as HTMLInputElement;
    const file = new File(["dummy content"], "test.txt", { type: "text/plain" });
    fireEvent.change(input, { target: { files: [file] } });
    
    expect(previewMutate).not.toHaveBeenCalled();
    expect(setAtomMock).toHaveBeenCalledWith({ message: "Format tidak didukung. Unggah file CSV." });
  });
});


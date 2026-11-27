// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ItemImportStatusSchema } from "@erp/shared/item/import/import.schema";
import { ImportProgressSection } from "@/features/item/import/components/import-progress-section";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));

const IMPORT_ID = "11111111-1111-4111-8111-111111111111";

function statusOf(overrides: Partial<{
  state: "queued" | "running" | "completed" | "failed";
  processed: number;
  created: number;
  updated: number;
  restored: number;
  failed: number;
  failed_reason: string | null;
}>) {
  return ItemImportStatusSchema.parse({
    import_id: IMPORT_ID,
    state: "running",
    total: 3,
    processed: 3,
    created: 1,
    updated: 1,
    restored: 0,
    failed: 1,
    errors: [],
    failed_reason: null,
    ...overrides,
  });
}

afterEach(cleanup);

describe("step 3 of the import page (ui.md → Import page: Unggah, Pratinjau, Jalankan)", () => {
  it("titles the progress step 3. Jalankan and keeps the progress bar and counts under it", () => {
    render(<ImportProgressSection type="rm" status={statusOf({ state: "running" })} />);

    expect(screen.getByRole("heading", { name: "3. Jalankan" })).toBeTruthy();
    expect(screen.queryByText("3. Progres")).toBeNull();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("100");
    expect(screen.getByText("Dibuat").nextElementSibling?.textContent).toBe("1");
  });
});

describe("completion message of a finished import (DS-M01, no 'berhasil')", () => {
  it("shows the counts in the message and a link back to the list of the type", () => {
    render(<ImportProgressSection type="rm" status={statusOf({ state: "completed" })} />);

    expect(screen.getByText("Import selesai. 1 dibuat, 1 diperbarui, 0 dipulihkan, 1 gagal.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Kembali ke Daftar" }).getAttribute("href")).toBe("/item/rm");
  });

  it("says that the failed rows stay in the preview table with their errors", () => {
    render(<ImportProgressSection type="rm" status={statusOf({ state: "completed" })} />);

    expect(screen.getByText("Baris yang gagal tetap ada di Pratinjau dengan keterangannya.")).toBeTruthy();
  });

  it("leaves out the failed-row sentence when no row failed, and links to the FG list for FG", () => {
    render(<ImportProgressSection type="fg" status={statusOf({ state: "completed", created: 2, updated: 0, failed: 0 })} />);

    expect(screen.getByText("Import selesai. 2 dibuat, 0 diperbarui, 0 dipulihkan, 0 gagal.")).toBeTruthy();
    expect(screen.queryByText("Baris yang gagal tetap ada di Pratinjau dengan keterangannya.")).toBeNull();
    expect(screen.getByRole("link", { name: "Kembali ke Daftar" }).getAttribute("href")).toBe("/item/fg");
  });

  it("shows no completion message while the job runs", () => {
    render(<ImportProgressSection type="rm" status={statusOf({ state: "running" })} />);

    expect(screen.queryByText(/Import selesai/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Kembali ke Daftar" })).toBeNull();
  });
});

describe("failed state keeps its alert", () => {
  it("shows the failed reason as an alert and no completion message", () => {
    render(<ImportProgressSection type="rm" status={statusOf({ state: "failed", failed_reason: "Berkas rusak" })} />);

    expect(screen.getByRole("alert").textContent).toBe("Berkas rusak");
    expect(screen.queryByText(/Import selesai/)).toBeNull();
  });
});

// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { BulkHorizonDialog } from "@/features/forecast/rm/components/bulk-horizon-dialog";
import { NeedOverrideDialog } from "@/features/forecast/rm/components/need-override-dialog";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
vi.mock("@/components/auth/can", () => ({ Can: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));
const row = { name: "Test RM", planning: { monthly: [{ month: 1, year: 2026, source_need: 20, effective_need: 0, override_need: 0, locked: false }] } } as ResponseForecastRmDTO;
describe("RM planning dialogs", () => {
  test("horizon quick choice preserves single-material scope and shows year rollover", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    render(<BulkHorizonDialog itemIds={["11111111-1111-4111-8111-111111111111"]} materialName="Test RM" startPeriod={{ month: 12, year: 2026 }} open onOpenChange={vi.fn()} onSubmit={save} />);
    fireEvent.click(screen.getByRole("button", { name: "3 bulan" }));
    expect(screen.getByText("Des 2026 – Feb 2027")).toBeTruthy();
    fireEvent.click(screen.getByText("Simpan horizon"));
    await waitFor(() => expect(save).toHaveBeenCalledWith(3));
  });
  test("uses item wording for the scope and the validation message", async () => {
    render(<BulkHorizonDialog itemIds={["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"]} startPeriod={{ month: 1, year: 2026 }} open onOpenChange={vi.fn()} onSubmit={vi.fn()} />);
    expect(screen.getByText(/2 item dipilih/)).toBeTruthy();
    expect(screen.getByText("Berlaku untuk 2 item yang dipilih.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Horizon (bulan)"), { target: { value: "13" } });
    fireEvent.click(screen.getByText("Simpan horizon"));
    expect((await screen.findByRole("alert")).textContent).toBe("Pilih 1–500 item unik dan horizon bulat 1–12 bulan.");
  });
  test("shows reset for zero override and hides it when no override exists", () => {
    const props = { period: { month: 1, year: 2026 }, open: true, onOpenChange: vi.fn(), onSubmit: vi.fn(), onReset: vi.fn() };
    const view = render(<NeedOverrideDialog row={row} {...props} />);
    expect(screen.getByRole("button", { name: "Reset override" }).hasAttribute("disabled")).toBe(false);
    const noOverride = { ...row, planning: { ...row.planning!, monthly: row.planning!.monthly.map((month) => ({ ...month, override_need: null })) } };
    view.rerender(<NeedOverrideDialog row={noOverride} {...props} />);
    expect(screen.queryByRole("button", { name: "Reset override" })).toBeNull();
  });
  test("rejects blank quantity and preserves zero override", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    render(<NeedOverrideDialog row={row} period={{ month: 1, year: 2026 }} open onOpenChange={vi.fn()} onSubmit={save} onReset={vi.fn()} />);
    const input = screen.getByLabelText("Kebutuhan efektif");
    fireEvent.change(input, { target: { value: "" } }); fireEvent.click(screen.getByText("Simpan"));
    expect(await screen.findByRole("alert")).toBeTruthy(); expect(save).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "0" } }); fireEvent.click(screen.getByText("Simpan"));
    await waitFor(() => expect(save).toHaveBeenCalledWith(0));
  });
  test("keeps horizon dialog open and reports mutation failure", async () => {
    const close = vi.fn();
    render(<BulkHorizonDialog itemIds={["11111111-1111-4111-8111-111111111111"]} open onOpenChange={close} onSubmit={vi.fn().mockRejectedValue(new Error("Periode terkunci"))} />);
    fireEvent.click(screen.getByText("Simpan horizon"));
    expect((await screen.findByRole("alert")).textContent).toContain("Periode terkunci"); expect(close).not.toHaveBeenCalled();
  });
  test("denies locked period submit and reset", () => {
    const locked = { ...row, planning: { ...row.planning!, monthly: row.planning!.monthly.map((month) => ({ ...month, locked: true })) } };
    render(<NeedOverrideDialog row={locked} period={{ month: 1, year: 2026 }} open onOpenChange={vi.fn()} onSubmit={vi.fn()} onReset={vi.fn()} />);
    expect(screen.getByText("Simpan").hasAttribute("disabled")).toBe(true); expect(screen.getByText("Reset override").hasAttribute("disabled")).toBe(true);
  });
});

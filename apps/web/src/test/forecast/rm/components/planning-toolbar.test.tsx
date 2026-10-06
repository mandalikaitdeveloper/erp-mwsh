// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlanningToolbar } from "@/features/forecast/rm/components/planning-toolbar";

vi.mock("@/components/auth/can", () => ({ Can: ({ children }: { children: React.ReactNode }) => children }));
afterEach(cleanup);

describe("RM contextual bulk actions", () => {
    it("keeps engine reset while removing planning actions from Master RM", () => {
        render(<PlanningToolbar planningActions={false} selectedCount={2} hideCount={1} unhideCount={1} onHorizon={vi.fn()} onVisibility={vi.fn()} onClear={vi.fn()} onReset={vi.fn()} />);
        expect(screen.queryByRole("button", { name: "Atur horizon" })).toBeNull();
        expect(screen.queryByRole("button", { name: /WO/ })).toBeNull();
        expect(screen.getByRole("button", { name: "Bulk Reset" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Batal pilih" })).toBeTruthy();
    });
    it("shows no panel or disabled action clutter without selection", () => {
        render(<PlanningToolbar selectedCount={0} hideCount={0} unhideCount={0} onHorizon={vi.fn()} onVisibility={vi.fn()} onClear={vi.fn()} />);
        expect(screen.queryByRole("button")).toBeNull();
    });
    it("shows only eligible WO actions and allows clearing selection", () => {
        const onVisibility = vi.fn(), onClear = vi.fn();
        render(<PlanningToolbar selectedCount={2} hideCount={1} unhideCount={0} onHorizon={vi.fn()} onVisibility={onVisibility} onClear={onClear} />);
        expect(screen.queryByRole("tab")).toBeNull();
        expect(screen.queryByRole("button", { name: /Tampilkan WO/ })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Sembunyikan WO (1)" }));
        expect(onVisibility).toHaveBeenCalledWith(true);
        fireEvent.click(screen.getByRole("button", { name: "Batal pilih" }));
        expect(onClear).toHaveBeenCalledOnce();
    });
});

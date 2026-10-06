// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlanningToolbar } from "@/features/forecast/rm/components/planning-toolbar";

vi.mock("@/components/auth/can", () => ({ Can: ({ children }: { children: React.ReactNode }) => children }));
afterEach(cleanup);

describe("RM planning group tabs", () => {
    it("shows four groups, selects URL group, and changes group through existing callback", () => {
        const onGroupChange = vi.fn();
        render(<PlanningToolbar group="FP_IMPORT" visibility="VISIBLE" onGroupChange={onGroupChange} onVisibilityChange={vi.fn()} selectedCount={0} hideCount={0} unhideCount={0} onHorizon={vi.fn()} onVisibility={vi.fn()} />);
        expect(screen.getAllByRole("tab")).toHaveLength(4);
        expect(screen.getByRole("tab", { name: "FP Import" }).getAttribute("aria-selected")).toBe("true");
        fireEvent.mouseDown(screen.getByRole("tab", { name: "FFO" }), { button: 0, ctrlKey: false });
        expect(onGroupChange).toHaveBeenLastCalledWith("FFO");
        fireEvent.mouseDown(screen.getByRole("tab", { name: "Semua RM" }), { button: 0, ctrlKey: false });
        expect(onGroupChange).toHaveBeenLastCalledWith(undefined);
    });
});

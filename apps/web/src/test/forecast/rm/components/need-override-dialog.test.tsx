// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { NeedOverrideDialog } from "@/features/forecast/rm/components/need-override-dialog";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

vi.mock("@/components/auth/can", () => ({ Can: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));

const baseRow = {
  rm_name: "Kertas Absorb 0.6MM",
  rm_code: "KA-0.6MM",
  planning: {
    monthly: [{ month: 10, year: 2026, source_need: 100, effective_need: 100, override_need: null, locked: false }],
  },
} as ResponseForecastRmDTO;

describe("NeedOverrideDialog anchor role notice", () => {
  test("renders anchor override notice only when anchor role is ANCHOR", () => {
    const anchorRow = {
      ...baseRow,
      planning: {
        ...baseRow.planning!,
        anchor: {
          role: "ANCHOR" as const,
          group_id: 1,
          group_name: "Kertas Absorb 0.6MM",
          sheets: 100,
          packs: 1,
          paired_fg_stock: null,
          coverage_months: null,
          anchor_overridden: false,
        },
      },
    } as ResponseForecastRmDTO;

    render(
      <NeedOverrideDialog
        row={anchorRow}
        period={{ month: 10, year: 2026 }}
        open
        onOpenChange={vi.fn()}
        onSubmit={vi.fn()}
        onReset={vi.fn()}
      />
    );

    expect(screen.getByText("Override hanya mengubah anchor; member tidak berubah")).toBeTruthy();
  });

  test("does not render anchor override notice for MEMBER or regular RM", () => {
    const memberRow = {
      ...baseRow,
      planning: {
        ...baseRow.planning!,
        anchor: {
          role: "MEMBER" as const,
          group_id: 1,
          group_name: "Kertas Absorb 0.6MM",
          sheets: 100,
          packs: 1,
          paired_fg_stock: 50,
          coverage_months: 1.5,
          anchor_overridden: false,
        },
      },
    } as ResponseForecastRmDTO;

    const { rerender } = render(
      <NeedOverrideDialog
        row={memberRow}
        period={{ month: 10, year: 2026 }}
        open
        onOpenChange={vi.fn()}
        onSubmit={vi.fn()}
        onReset={vi.fn()}
      />
    );

    expect(screen.queryByText("Override hanya mengubah anchor; member tidak berubah")).toBeNull();

    rerender(
      <NeedOverrideDialog
        row={baseRow}
        period={{ month: 10, year: 2026 }}
        open
        onOpenChange={vi.fn()}
        onSubmit={vi.fn()}
        onReset={vi.fn()}
      />
    );

    expect(screen.queryByText("Override hanya mengubah anchor; member tidak berubah")).toBeNull();
  });
});

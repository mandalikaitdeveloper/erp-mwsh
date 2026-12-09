// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { NeedOverrideDialog } from "@/features/forecast/rm/components/need-override-dialog";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

vi.mock("@/components/auth/can", () => ({ Can: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));

const baseRow = {
  item_id: "11111111-1111-4111-8111-111111111111",
  sku: "KA-0.6MM",
  name: "Kertas Absorb 0.6MM",
  item_type: "RM",
  planning: {
    monthly: [{ month: 10, year: 2026, source_need: 100, effective_need: 100, override_need: null, locked: false }],
  },
} as unknown as ResponseForecastRmDTO;

const renderDialog = (row: ResponseForecastRmDTO) => render(
  <NeedOverrideDialog row={row} period={{ month: 10, year: 2026 }} open onOpenChange={vi.fn()} onSubmit={vi.fn()} onReset={vi.fn()} />,
);

describe("NeedOverrideDialog", () => {
  test("AC21: names the item by name and SKU", () => {
    renderDialog(baseRow);

    expect(screen.getByText(/Kertas Absorb 0.6MM · /)).toBeTruthy();
    expect(screen.getByText("SKU KA-0.6MM")).toBeTruthy();
  });

  test("BR12: shows no anchor notice, even for a row that carries an old anchor field", () => {
    const withLegacyAnchor = { ...baseRow, planning: { ...baseRow.planning!, anchor: { role: "ANCHOR" } } } as unknown as ResponseForecastRmDTO;

    renderDialog(withLegacyAnchor);

    expect(screen.queryByText(/anchor/i)).toBeNull();
  });
});

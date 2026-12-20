/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Provider } from "jotai";
import type { ReactNode } from "react";
import { ResponseQCIssueSchema, type ResponseQCIssueDTO } from "@erp/shared/qc/issue/issue.schema";
import { wireIssue, wireItemFields } from "@/test/qc/qc.fixtures";
import { setupQueryClient } from "@/test/qc/qc.render";
import { signInWith } from "../../purchase/tracking/render-with-store";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("@/features/qc/issue/issue.service", () => ({ detail: vi.fn(), recordReturn: vi.fn(), settle: vi.fn() }));
vi.mock("@/features/qc/attachment/components", () => ({
  AttachmentList: () => null,
  AttachmentUploadDialog: () => null,
}));

import { IssueDetailPage } from "@/features/qc/issue/components/issue-detail";
import * as issueService from "@/features/qc/issue/issue.service";
import { IssueSettlementDialog } from "@/features/qc/issue/components/issue-settlement-dialog";

const detail = vi.mocked(issueService.detail);

beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

const ROLL = { sku: "SHR-10", name: "Shrink 10", unit: "ROLL", itemUnit: "PCS", ratio: { n: "500", d: "1" } } as const;

// AC35, AC42: a LOAN issue of 1 ROLL (500 PCS) of SHR-10, 0.6 ROLL returned. The lot carries the item fields and no rm.
const itemIssue = (): ResponseQCIssueDTO => {
  const { rm: _rm, fg: _fg, ...lotBase } = wireIssue.items[0]!.lot as Record<string, unknown>;
  return ResponseQCIssueSchema.parse({
    ...wireIssue,
    created_at: "2026-12-16T03:00:00.000Z",
    updated_at: "2026-12-16T03:00:00.000Z",
    summary: { issued_qty: 1, returned_qty: 0.6, settled_qty: 0, outstanding_qty: 0.4, item_count: 1 },
    items: [{
      slug: "iss-item-1",
      lot: { ...lotBase, ...wireItemFields(ROLL), item_unit_qty: 1500 },
      source_condition: "GOOD",
      issued_qty: 1,
      returned_qty: 0.6,
      settled_qty: 0,
      outstanding_qty: 0.4,
      item_unit_qty: 500,
      returns: [{ slug: "ret-1", qty: 0.6, notes: null, occurred_on: "2026-12-17", created_by: "qc@example.com", created_at: "2026-12-17T03:00:00.000Z", reversed: false }],
      settlements: [],
      released_qty: 0,
      releases: [],
    }],
    corrections: [],
    timeline: [],
    attachments: [],
  });
};

const mountDetail = (permissions: string[]) =>
  render(<Provider store={signInWith(permissions)}><IssueDetailPage slug="iss-1" /></Provider>, { wrapper: setupQueryClient().wrapper });

describe("IssueDetailPage item rows (AC35)", () => {
  it("shows SKU, name with chip, line unit, and the item unit equivalent", async () => {
    detail.mockResolvedValue(itemIssue());

    mountDetail(["qc:issue:read"]);

    const row = (await screen.findByText("SHR-10")).closest("tr")!;
    expect(within(row).getByText("Shrink 10")).toBeTruthy();
    expect(within(row).getByText("RM")).toBeTruthy();
    expect(row.textContent).toContain("1 ROLL");
    expect(row.textContent).toContain("= 500 PCS");
    expect(row.textContent).toContain("0,6 ROLL");
    expect(row.textContent).toContain("0,4 ROLL");
    expect(screen.getByText(/Kembali 0,6 ROLL/)).toBeTruthy();
  });

  it("N6: the issue detail shows no release section, even with the release permission", async () => {
    detail.mockResolvedValue(itemIssue());

    mountDetail(["qc:issue:read", "qc:issue:release"]);

    await screen.findByText("SHR-10");
    expect(screen.queryByText(/Lepas ke Good/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Lepas/ })).toBeNull();
  });
});

describe("Return and settlement dialogs show the line unit (AC42)", () => {
  it("return dialog states the outstanding quantity in ROLL with its PCS equivalent", async () => {
    detail.mockResolvedValue(itemIssue());
    mountDetail(["qc:issue:read", "qc:issue:return"]);

    fireEvent.click(await screen.findByRole("button", { name: "Catat Pengembalian" }));

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("SHR-10")).toBeTruthy();
    expect(dialog.textContent).toContain("Keluar 1 ROLL");
    expect(dialog.textContent).toContain("outstanding 0,4 ROLL");
    expect(dialog.textContent).toContain("= 200 PCS");
  });

  it("settlement dialog states the outstanding quantity in ROLL with its PCS equivalent", () => {
    render(<IssueSettlementDialog open onOpenChange={vi.fn()} issue={itemIssue()} />, { wrapper: setupQueryClient().wrapper });

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("SHR-10")).toBeTruthy();
    expect(dialog.textContent).toContain("outstanding 0,4 ROLL");
    expect(dialog.textContent).toContain("= 200 PCS");
  });
});

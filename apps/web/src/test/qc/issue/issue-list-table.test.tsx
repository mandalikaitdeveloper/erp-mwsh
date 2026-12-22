/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: ReactNode }) => <a>{children}</a> }));

import { ResponseQCIssueSchema } from "@erp/shared/qc/issue/issue.schema";
import { IssueListTable } from "@/features/qc/issue/components/issue-list-table";
import { wireIssue } from "../qc.fixtures";

// The table measures its container; jsdom has no ResizeObserver.
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const row = (fields: Record<string, unknown> = {}) => ResponseQCIssueSchema.parse({ ...wireIssue, items: undefined, ...fields });
// special-test AC31: the destructive "Uji Bocor" of lot L1 posted 13 Pcs as one CONSUMPTION Goods Issue of purpose SAMPLING.
const special = row({
  slug: "iss-13", issue_number: "QCG-202612-00013", type: "CONSUMPTION", purpose: "SAMPLING", due_date: null,
  summary: { issued_qty: 13, returned_qty: 0, settled_qty: 0, outstanding_qty: 0, item_count: 1 }, lot_code: "L1", special_test: { name: "Uji Bocor" },
});
const loan = row({ lot_code: null, special_test: null, purpose_detail: "Uji khusus untuk lab" });

const view = () => render(<IssueListTable rows={[special, loan]} total={2} page={1} take={25} today="2026-12-21" onPage={vi.fn()} onTake={vi.fn()} />);
const bodyRow = (number: string) => screen.getByText(number).closest("tr") as HTMLTableRowElement;
const cellOf = (tableRow: HTMLTableRowElement, header: string) => {
  const index = screen.getAllByRole("columnheader").findIndex((cell) => cell.textContent === header);
  return tableRow.querySelectorAll("td")[index]!;
};

describe("IssueListTable special test row (special-test AC31, list part)", () => {
  it("AC31 the row of the destructive test shows the lot code, the mark Uji khusus, and 13 in Keluar", () => {
    view();
    const shown = bodyRow("QCG-202612-00013");
    expect(within(shown).getByText("L1")).toBeTruthy();
    expect(within(shown).getByText("Uji khusus")).toBeTruthy();
    expect(cellOf(shown, "Keluar").textContent).toBe("13");
    expect(cellOf(shown, "Lot").textContent).toBe("L1");
  });

  it("the mark comes from special_test, not from the purpose detail, and a Goods Issue of several lots shows a dash", () => {
    view();
    const other = bodyRow("QCG-2026-0001");
    expect(within(other).queryByText("Uji khusus")).toBeNull();
    expect(cellOf(other, "Lot").textContent).toBe("—");
  });

  it("keeps the issue number as the first data column (DS-G02)", () => {
    view();
    expect(screen.getAllByRole("columnheader")[0]!.textContent).toBe("Nomor");
  });
});

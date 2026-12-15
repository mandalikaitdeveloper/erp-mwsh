/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiClientError } from "@/lib/api";
import { loanIssueWithReturn } from "./issue-release.fixtures";

const { releaseMock } = vi.hoisted(() => ({ releaseMock: vi.fn() }));

vi.mock("@/features/qc/issue/use.issue", () => ({
  useActionReleaseIssue: () => ({ mutateAsync: releaseMock, isPending: false }),
}));

import { IssueReleaseDialog } from "@/features/qc/issue/components/issue-release-dialog";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const open = (issue = loanIssueWithReturn({ releases: [{ qty: 0.2 }] })) =>
  render(<IssueReleaseDialog open onOpenChange={vi.fn()} issue={issue} itemSlug="iss-item-1" />);
const typeQty = (value: string) => fireEvent.change(screen.getByLabelText("Jumlah"), { target: { value } });
const typeReason = (value: string) => fireEvent.change(screen.getByLabelText("Alasan"), { target: { value } });
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Lepas ke Good" }));

describe("IssueReleaseDialog (BR48, AC62)", () => {
  it("shows the lot, SKU, name with chip, returned, released, and the maximum", () => {
    open();

    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("SHR-10");
    expect(dialog.textContent).toContain("Shrink 10");
    expect(dialog.textContent).toContain("RM");
    expect(dialog.textContent).toContain("LOT-0001");
    expect(dialog.textContent).toContain("Kembali 0,6 ROLL");
    expect(dialog.textContent).toContain("sudah dilepas 0,2 ROLL");
    expect(dialog.textContent).toContain("maksimum 0,4 ROLL");
    expect(screen.getByLabelText("Alasan")).toBeTruthy();
  });

  it("states the typed quantity in the item unit", () => {
    open();

    typeQty("0.4");

    expect(screen.getByText("= 200 PCS")).toBeTruthy();
  });

  it("refuses a blank reason and sends nothing", async () => {
    open();

    typeQty("0.4");
    submit();

    expect(await screen.findByText("Alasan wajib diisi")).toBeTruthy();
    expect(releaseMock).not.toHaveBeenCalled();
  });

  it("refuses a quantity above the maximum and sends nothing", async () => {
    open();

    typeQty("0.5");
    typeReason("Hasil uji lolos");
    submit();

    expect(await screen.findByText(/melebihi sisa yang dapat dilepas \(0,4 ROLL\)/)).toBeTruthy();
    expect(releaseMock).not.toHaveBeenCalled();
  });

  it("sends the line, quantity, reason, and the issue version", async () => {
    releaseMock.mockResolvedValue(undefined);
    open();

    typeQty("0.4");
    typeReason("Hasil uji lolos");
    submit();

    await waitFor(() => expect(releaseMock).toHaveBeenCalledTimes(1));
    expect(releaseMock).toHaveBeenCalledWith({ expected_version: 4, issue_item_slug: "iss-item-1", qty: 0.4, reason: "Hasil uji lolos" });
  });

  it("puts a 422 QC_RELEASE_QTY_INVALID on the quantity field (AC62)", async () => {
    releaseMock.mockRejectedValue(new ApiClientError(422, "Jumlah rilis melebihi sisa kembali", { success: false, code: "QC_RELEASE_QTY_INVALID", message: "Jumlah rilis melebihi sisa kembali" }));
    open();

    typeQty("0.4");
    typeReason("Hasil uji lolos");
    submit();

    const message = await screen.findByText("Jumlah rilis melebihi sisa kembali");
    // The message sits in the wrapper of the quantity input, not in the dialog root.
    expect(message.parentElement?.querySelector("#qty")).not.toBeNull();
  });
});

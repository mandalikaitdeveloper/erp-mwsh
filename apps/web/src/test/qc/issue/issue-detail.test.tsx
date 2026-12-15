/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { getDefaultStore } from "jotai";
import type { ReactNode } from "react";
import type { ResponseQCIssueDTO } from "@erp/shared/qc/issue/issue.schema";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { wireIssue } from "@/test/qc/qc.fixtures";
import { setupQueryClient } from "@/test/qc/qc.render";
import { loanIssueWithReturn } from "./issue-release.fixtures";

const { issueDetailMock, hasMock, reverseReleaseMock } = vi.hoisted(() => ({
  issueDetailMock: vi.fn(),
  hasMock: vi.fn((_key: string) => false),
  reverseReleaseMock: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("@/features/auth/use.permissions", () => ({
  usePermissions: () => ({ has: hasMock, hasAny: () => false, hasAll: () => false, isSuperAdmin: false, perms: [] }),
}));
vi.mock("@/features/qc/issue/use.issue", () => ({
  useIssueDetail: issueDetailMock,
  useIssueReturn: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useIssueSettle: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useIssueReverse: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useIssueReverseReturn: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useIssueReverseSettlement: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useActionReleaseIssue: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useActionReverseIssueRelease: () => ({ mutateAsync: reverseReleaseMock, isPending: false }),
}));
vi.mock("@/features/qc/attachment/components", () => ({
  AttachmentList: () => null,
  AttachmentUploadDialog: () => null,
}));

import { IssueDetailPage } from "@/features/qc/issue/components/issue-detail";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  hasMock.mockImplementation(() => false);
  getDefaultStore().set(errorAtom, { message: "", details: [] });
});

const show = (issue: ResponseQCIssueDTO, allowed: string[]) => {
  hasMock.mockImplementation((key) => allowed.includes(key));
  issueDetailMock.mockReturnValue({ data: issue, isLoading: false, isError: false, error: null, refetch: vi.fn() });
  const { wrapper } = setupQueryClient();
  render(<IssueDetailPage slug="iss-1" />, { wrapper });
};
const lepas = () => screen.queryByRole("button", { name: /Lepas ke Good/ });

describe("IssueDetailPage release action (BR48, AC62)", () => {
  it("shows Lepas ke Good on a LOAN line with returned minus released above 0 and the release key", () => {
    show(loanIssueWithReturn(), ["qc:issue:release"]);

    expect(lepas()).not.toBeNull();
  });

  it("hides Lepas ke Good without qc:issue:release", () => {
    show(loanIssueWithReturn(), ["qc:issue:read"]);

    expect(lepas()).toBeNull();
  });

  it("hides Lepas ke Good when the whole returned quantity is released", () => {
    show(loanIssueWithReturn({ releases: [{ qty: 0.6 }] }), ["qc:issue:release"]);

    expect(lepas()).toBeNull();
  });

  it("hides Lepas ke Good on a CONSUMPTION issue and on a reversed issue", () => {
    show(loanIssueWithReturn({ type: "CONSUMPTION" }), ["qc:issue:release"]);
    expect(lepas()).toBeNull();
    cleanup();

    show(loanIssueWithReturn({ status: "REVERSED" }), ["qc:issue:release"]);
    expect(lepas()).toBeNull();
  });

  it("opens the release dialog for the line", () => {
    show(loanIssueWithReturn(), ["qc:issue:release"]);

    fireEvent.click(lepas()!);

    expect(screen.getByRole("dialog").textContent).toContain("maksimum 0,6 ROLL");
  });
});

describe("IssueDetailPage section Rilis ke Good (BR48, AC62)", () => {
  const released = () => loanIssueWithReturn({
    releases: [
      { slug: "rel-1", qty: 0.2, reason: "Hasil uji lolos" },
      { slug: "rel-2", qty: 0.1, reason: "Salah catat", created_by: "ops@example.com", reversed_by: "spv@example.com", reversed_at: "2026-12-19T03:00:00.000Z", reverse_reason: "Keliru lot" },
    ],
  });

  it("lists quantity, reason, creator, time, and the reversal state of each release", () => {
    show(released(), ["qc:issue:read"]);

    const section = screen.getByText("Rilis ke Good").closest("div[class*='rounded-md']")!;
    expect(section.textContent).toContain("0,2 ROLL");
    expect(section.textContent).toContain("Hasil uji lolos");
    expect(section.textContent).toContain("qc@example.com");
    expect(section.textContent).toContain("WIB");
    expect(section.textContent).toContain("0,1 ROLL");
    expect(section.textContent).toContain("(dibalik oleh spv@example.com");
    expect(section.textContent).toContain("spv@example.com");
    expect(section.textContent).toContain("Keliru lot");
  });

  it("is absent when the issue has no release", () => {
    show(loanIssueWithReturn(), ["qc:issue:read"]);

    expect(screen.queryByText("Rilis ke Good")).toBeNull();
  });

  it("shows Balik only on a release not reversed yet and only with qc:issue:reverse", () => {
    show(released(), ["qc:issue:reverse"]);
    expect(screen.getAllByRole("button", { name: /Balik rilis/ })).toHaveLength(1);
    cleanup();

    show(released(), ["qc:issue:read"]);
    expect(screen.queryByRole("button", { name: /Balik rilis/ })).toBeNull();
  });

  it("asks a reason in a confirm dialog and reverses the release", async () => {
    reverseReleaseMock.mockResolvedValue(undefined);
    show(released(), ["qc:issue:reverse"]);

    fireEvent.click(screen.getByRole("button", { name: /Balik rilis/ }));
    const confirm = screen.getByRole("dialog");
    const confirmButton = within(confirm).getByRole("button", { name: "Balik Rilis" });
    expect((confirmButton as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(confirm).getByLabelText("Alasan"), { target: { value: "Salah lot" } });
    fireEvent.click(confirmButton);

    await waitFor(() => expect(reverseReleaseMock).toHaveBeenCalledTimes(1));
    expect(reverseReleaseMock).toHaveBeenCalledWith({ expected_version: 4, reason: "Salah lot", event_slug: "rel-1" });
  });

  it("shows an error toast and closes the dialog on 409 QC_RELEASE_ALREADY_REVERSED (AC62)", async () => {
    reverseReleaseMock.mockRejectedValue(new ApiClientError(409, "Rilis sudah dibalik", { success: false, code: "QC_RELEASE_ALREADY_REVERSED", message: "Rilis sudah dibalik" }));
    show(released(), ["qc:issue:reverse"]);

    fireEvent.click(screen.getByRole("button", { name: /Balik rilis/ }));
    const confirm = screen.getByRole("dialog");
    fireEvent.change(within(confirm).getByLabelText("Alasan"), { target: { value: "Salah lot" } });
    fireEvent.click(within(confirm).getByRole("button", { name: "Balik Rilis" }));

    await waitFor(() => expect(getDefaultStore().get(errorAtom).message).toBe("Rilis sudah dibalik"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("IssueDetailPage correction history", () => {
  it("labels issue corrections in Indonesian", () => {
    issueDetailMock.mockReturnValue({
      data: {
        ...wireIssue,
        created_at: new Date("2026-10-17T10:00:00.000Z"),
        updated_at: new Date("2026-10-17T10:00:00.000Z"),
        corrections: (["ISSUE", "RETURN", "SETTLEMENT"] as const).map((kind) => ({
          slug: `correction-${kind}`,
          kind,
          source_event_slug: null,
          reason: "Perbaikan data",
          occurred_on: "2026-10-17",
          created_by: "qc@example.com",
          created_at: new Date("2026-10-17T10:00:00.000Z"),
        })),
        timeline: [],
        attachments: [],
      } as unknown as ResponseQCIssueDTO,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });
    const { wrapper } = setupQueryClient();

    render(<IssueDetailPage slug="iss-1" />, { wrapper });

    const history = screen.getAllByText((_, node) => node?.textContent?.includes("Perbaikan data") ?? false).map((entry) => entry.textContent).join(" ");
    expect(history).toContain("Koreksi pengeluaran");
    expect(history).toContain("Koreksi pengembalian");
    expect(history).toContain("Koreksi penyelesaian");
    expect(history).not.toContain("Koreksi ISSUE");
    expect(history).not.toContain("Koreksi RETURN");
    expect(history).not.toContain("Koreksi SETTLEMENT");
  });
});

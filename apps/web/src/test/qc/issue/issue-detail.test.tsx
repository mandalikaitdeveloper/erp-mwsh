/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { ResponseQCIssueSchema, type ResponseQCIssueDTO } from "@erp/shared/qc/issue/issue.schema";
import { wireIssue } from "@/test/qc/qc.fixtures";
import { setupQueryClient } from "@/test/qc/qc.render";

const { issueDetailMock } = vi.hoisted(() => ({ issueDetailMock: vi.fn() }));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("@/features/auth/use.permissions", () => ({
  usePermissions: () => ({ has: () => false, hasAny: () => false, hasAll: () => false, isSuperAdmin: false, perms: [] }),
}));
vi.mock("@/features/qc/issue/use.issue", () => ({
  useIssueDetail: issueDetailMock,
  useIssueReturn: () => ({ uncertain: false, saved: null, pending: false, check: vi.fn(), command: { attempt: null, isSaving: false, firstSendFailure: null, postReplayRejection: null } }),
  useIssueSettle: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useIssueReverse: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useIssueReverseReturn: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useIssueReverseSettlement: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/features/qc/attachment/components", () => ({
  AttachmentList: () => null,
  AttachmentUploadDialog: () => null,
}));

import { IssueDetailPage } from "@/features/qc/issue/components/issue-detail";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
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

describe("IssueDetailPage purpose and condition", () => {
  it("shows Prodev, and Belum diputuskan for an undecided source (lot-inspection AC64, BR50)", () => {
    issueDetailMock.mockReturnValue({
      data: ResponseQCIssueSchema.parse({
        ...wireIssue, purpose: "PRODEV", items: wireIssue.items.map((item) => ({ ...item, source_condition: "HOLD" })), corrections: [], timeline: [], attachments: [],
      }),
      isLoading: false, isError: false, error: null, refetch: vi.fn(),
    });
    const { wrapper } = setupQueryClient();
    render(<IssueDetailPage slug="iss-1" />, { wrapper });

    expect(screen.getByText("Pinjaman · Prodev")).toBeTruthy();
    expect(screen.getByRole("cell", { name: "Belum diputuskan" })).toBeTruthy();
    expect(screen.queryByText(/HOLD/)).toBeNull();
  });
});

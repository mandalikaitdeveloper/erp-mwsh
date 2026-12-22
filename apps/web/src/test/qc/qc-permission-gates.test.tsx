/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { Provider } from "jotai";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ResponseQCIncomingSchema, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { ResponseQCIssueSchema, type ResponseQCIssueDTO } from "@erp/shared/qc/issue/issue.schema";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { qcCategoryRead } from "@/features/qc/qc-category-permissions";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import * as issueService from "@/features/qc/issue/issue.service";
import { IncomingDetailPage } from "@/features/qc/incoming/components/incoming-detail";
import { IssueDetailPage, IssueListPage } from "@/features/qc/issue/components";
import { QueryQCIssueSchema } from "@erp/shared/qc/issue/issue.schema";
import { signInWith } from "../purchase/tracking/render-with-store";
import { wireIncoming, wireIncomingItem, wireIssue } from "./qc.fixtures";

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
  useNavigate: () => vi.fn(),
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("@/components/ui/form/date-picker", () => import("@/test/purchase/tracking/date-picker.stub"));

// ui.md → Permission matrix, negative gates. The real permission store decides: each case signs in a user that holds
// every key of the gate except one, and proves the control is gone. A positive control (all keys) proves the control exists.
const clients: QueryClient[] = [];
const mount = (ui: ReactNode, permissions: string[]) => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  clients.push(client);
  return render(<Provider store={signInWith(permissions)}><QueryClientProvider client={client}>{ui}</QueryClientProvider></Provider>);
};

afterEach(() => {
  cleanup();
  clients.splice(0).forEach((client) => client.clear());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const without = (keys: string[], dropped: string): string[] => keys.filter((key) => key !== dropped);

describe("Terima Fisik gate (qc:incoming:receive + category receive)", () => {
  const keys = ["qc:incoming:read", "qc:incoming:receive", qcCategoryRead("LOCAL"), poPermission("LOCAL", "receive")];
  const awaiting = (): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse({
    ...wireIncoming, status: "AWAITING_RECEIPT", received_on: null, receipt: null, items: [wireIncomingItem({ lots: [] })], timeline: [], attachments: [],
  });
  const open = (permissions: string[]) => {
    vi.spyOn(incomingService, "detail").mockResolvedValue(awaiting());
    mount(<IncomingDetailPage slug="inc-1" />, permissions);
  };

  it("shows the button with every key", async () => {
    open(keys);
    expect(await screen.findByRole("button", { name: "Terima Fisik" })).toBeTruthy();
  });

  it("hides the button without qc:incoming:receive and says who receives", async () => {
    open(without(keys, "qc:incoming:receive"));
    expect(await screen.findByText(/Menunggu petugas penerimaan/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Terima Fisik" })).toBeNull();
  });

  it("hides the button without the PO category receive key", async () => {
    open(without(keys, poPermission("LOCAL", "receive")));
    expect(await screen.findByText(/Menunggu petugas penerimaan/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Terima Fisik" })).toBeNull();
  });
});

describe("Goods Issue gates", () => {
  const issueWrite = "qc:issue:write";

  it("incoming detail: Keluarkan Barang needs qc:issue:write", async () => {
    const counted = ResponseQCIncomingSchema.parse({ ...wireIncoming, items: [wireIncomingItem()], timeline: [], attachments: [] });
    vi.spyOn(incomingService, "detail").mockResolvedValue(counted);
    const view = mount(<IncomingDetailPage slug="inc-1" />, ["qc:incoming:read", issueWrite]);
    expect(await screen.findByRole("button", { name: "Keluarkan Barang" })).toBeTruthy();
    view.unmount();

    mount(<IncomingDetailPage slug="inc-1" />, ["qc:incoming:read"]);
    await screen.findByText("QCI-2026-0001");
    expect(screen.queryByRole("button", { name: "Keluarkan Barang" })).toBeNull();
  });

  it("issue list: Catat Pengeluaran needs qc:issue:write", async () => {
    vi.spyOn(issueService, "list").mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
    const search = QueryQCIssueSchema.parse({});
    const view = mount(<IssueListPage search={search} onPatch={vi.fn()} />, ["qc:issue:read", issueWrite]);
    expect(await screen.findByRole("button", { name: /Catat Pengeluaran/ })).toBeTruthy();
    view.unmount();

    mount(<IssueListPage search={search} onPatch={vi.fn()} />, ["qc:issue:read"]);
    await screen.findByText("Belum ada Goods Issue");
    expect(screen.queryByRole("button", { name: /Catat Pengeluaran/ })).toBeNull();
  });
});

describe("Issue detail gates (open LOAN)", () => {
  const all = ["qc:issue:read", "qc:issue:return", "qc:issue:settle", "qc:issue:reverse"];
  const loan = (): ResponseQCIssueDTO => ResponseQCIssueSchema.parse({ ...wireIssue, timeline: [], attachments: [] });
  const open = async (permissions: string[]) => {
    vi.spyOn(issueService, "detail").mockResolvedValue(loan());
    mount(<IssueDetailPage slug="iss-1" />, permissions);
    await screen.findByText("QCG-2026-0001");
  };

  it("shows return, settlement, and reverse with every key", async () => {
    await open(all);
    expect(screen.getByRole("button", { name: /Catat Pengembalian/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Selesaikan Pinjaman/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Balik Pengeluaran/ })).toBeTruthy();
  });

  it("hides Catat Pengembalian without qc:issue:return and keeps the others", async () => {
    await open(without(all, "qc:issue:return"));
    expect(screen.queryByRole("button", { name: /Catat Pengembalian/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Selesaikan Pinjaman/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Balik Pengeluaran/ })).toBeTruthy();
  });

  it("hides Selesaikan Pinjaman without qc:issue:settle and keeps the others", async () => {
    await open(without(all, "qc:issue:settle"));
    expect(screen.queryByRole("button", { name: /Selesaikan Pinjaman/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Catat Pengembalian/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Balik Pengeluaran/ })).toBeTruthy();
  });

  it("hides Balik Pengeluaran without qc:issue:reverse and keeps the others", async () => {
    await open(without(all, "qc:issue:reverse"));
    expect(screen.queryByRole("button", { name: /Balik Pengeluaran/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Catat Pengembalian/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Selesaikan Pinjaman/ })).toBeTruthy();
  });
});

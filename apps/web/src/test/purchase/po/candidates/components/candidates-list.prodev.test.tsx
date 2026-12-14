/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { getDefaultStore } from "jotai";
import { apiFetch } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { fullDraftPoFixture } from "../../fixtures";
import * as candidatesService from "@/features/purchase/po/candidates/candidates.service";
import { RmCandidatesList } from "@/features/purchase/po/candidates/components/candidates-list";
import { PERMISSIONS } from "@/shared/permissions";
import type { PermissionKey } from "@/shared/permissions";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { itemFields, itemIdOf } from "../item-fixtures";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

// Only the service below the real hooks is mocked (FQ03). A DRAFT Work Order opens the panel without a supplier read.
vi.mock("@/features/purchase/po/candidates/candidates.service");
const permissionMock = vi.hoisted(() => ({ has: vi.fn<(perm: PermissionKey) => boolean>(() => true) }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: permissionMock.has, hasAny: (keys: PermissionKey[]) => keys.some(permissionMock.has), hasAll: (keys: PermissionKey[]) => keys.every(permissionMock.has) }),
}));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));
const approveMock = vi.mocked(candidatesService.approveCandidateWorkOrder);
const apiFetchMock = vi.mocked(apiFetch);

function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>{children}</QueryClientProvider>;
}

type Source = NonNullable<ResponsePurchaseRmCandidateBucketDTO["work_order_source"]>;
const PROJECTION_ID = "0b9e4a52-1f0c-4a6e-8b7e-2f5d3c1a9e10";
const GENERAL: Source = { kind: "GENERAL" };
const PRODEV: Source = { kind: "PRODEV", projection_id: PROJECTION_ID, name: "Grup Aurora", fg_names: ["AURORA 100", "AURORA 2"], finished: false };
const PRODEV_FINISHED: Source = { kind: "PRODEV", projection_id: PROJECTION_ID, name: "Grup Zenith", fg_names: ["ZENITH 100"], finished: true };

const DISCONTINUE: Source = { kind: "DISCONTINUE" };

const GENERAL_LABEL = "General";
const DISCONTINUE_LABEL = "Discontinue";
const PRODEV_LABEL = "Prodev · Grup Aurora · AURORA 100, AURORA 2";

const bucket = (patch: Partial<ResponsePurchaseRmCandidateBucketDTO>): ResponsePurchaseRmCandidateBucketDTO => ({
    ...itemFields("rm-a", "RM A", "RM-A"),
    month: 8, year: 2026, approved_qty: 100,
    work_order_id: 11, work_order_version: 2,
    work_order_released: true, work_order_status: "DRAFT", work_order_quantity: 100, correction: null,
    supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL",
    unit_price: 1000, currency: "IDR", min_buy: null, locked_rate: null,
    ...patch,
});

// One RM, one month: a General Work Order (11) and a Prodev Work Order (22). A Prodev bucket has no correction (BR21).
const generalRow = (patch: Partial<ResponsePurchaseRmCandidateBucketDTO> = {}) => bucket({ work_order_id: 11, work_order_version: 2, work_order_source: GENERAL, ...patch });
const prodevRow = (patch: Partial<ResponsePurchaseRmCandidateBucketDTO> = {}) => bucket({ work_order_id: 22, work_order_version: 3, work_order_quantity: 40, work_order_source: PRODEV, correction: null, ...patch });

// A Discontinue Work Order (33) beside the General one: no General correction either (BR11).
const discontinueRow = (patch: Partial<ResponsePurchaseRmCandidateBucketDTO> = {}) => bucket({ work_order_id: 33, work_order_version: 5, work_order_quantity: 60, work_order_source: DISCONTINUE, correction: null, ...patch });

function Screen({ rows }: { rows: ResponsePurchaseRmCandidateBucketDTO[] }) {
    return <RmCandidatesList scope="LOCAL" viewKey="2026-8" title="RM Local" subtitle="Daftar" data={rows} isLoading={false} isError={false} refetch={() => undefined}
        readPerm={PERMISSIONS.purchase.localRead} createPerm={PERMISSIONS.purchase.localWrite} />;
}

const rowOf = (label: string) => screen.getByText(label).closest("tr") as HTMLElement;
const detailOf = (label: string) => within(rowOf(label)).getByRole("button", { name: /^Detail RM A/ });

beforeEach(() => {
    vi.clearAllMocks();
    permissionMock.has.mockReset();
    permissionMock.has.mockReturnValue(true);
    getDefaultStore().set(errorAtom, { message: "" });
    approveMock.mockResolvedValue({ id: 22, version: 4, status: "APPROVED", quantity: 40, approved_by: "Mika", approved_at: new Date("2026-08-02T00:00:00Z") });
});

describe("PO Candidate bucket source", () => {
    test("labels a General, a Prodev, and a finished Prodev bucket, under a Sumber column", () => {
        render(<Screen rows={[generalRow(), prodevRow(), prodevRow({ work_order_id: 33, ...itemFields("rm-b", "RM B", "RM-B"), work_order_source: PRODEV_FINISHED })]} />, { wrapper: Wrapper });

        expect(screen.getByRole("columnheader", { name: "Sumber" })).toBeDefined();
        expect(screen.getByText(GENERAL_LABEL)).toBeDefined();
        expect(screen.getByText(PRODEV_LABEL)).toBeDefined();
        expect(screen.getByText("Prodev (selesai) · Grup Zenith")).toBeDefined();
    });

    test("labels both buckets of an RM that has a Prodev bucket, and no other RM", () => {
        render(<Screen rows={[generalRow(), prodevRow(), generalRow({ work_order_id: 12, ...itemFields("rm-c", "RM C", "RM-C") })]} />, { wrapper: Wrapper });

        expect(screen.getAllByText(GENERAL_LABEL)).toHaveLength(1);
        expect(within(rowOf(GENERAL_LABEL)).getByText("RM A")).toBeDefined();
    });

    test("shows nothing extra without a Prodev bucket, also when the server sent no source", () => {
        render(<Screen rows={[generalRow(), bucket({ work_order_id: 12, ...itemFields("rm-c", "RM C", "RM-C"), work_order_source: undefined })]} />, { wrapper: Wrapper });

        expect(screen.queryByRole("columnheader", { name: "Sumber" })).toBeNull();
        expect(screen.queryByText(GENERAL_LABEL)).toBeNull();
        expect(screen.getByRole("button", { name: "Detail RM A" })).toBeDefined();
    });
});

describe("PO Candidate rows keyed by Work Order", () => {
    test("ticking the Prodev row does not tick the General row of the same RM", () => {
        render(<Screen rows={[generalRow(), prodevRow()]} />, { wrapper: Wrapper });
        const prodevBox = () => within(rowOf(PRODEV_LABEL)).getByRole("checkbox", { name: "Select row" });
        const generalBox = () => within(rowOf(GENERAL_LABEL)).getByRole("checkbox", { name: "Select row" });

        fireEvent.click(prodevBox());

        expect(within(screen.getByRole("group", { name: "Aksi kandidat terpilih" })).getByRole("button", { name: "Setujui 1 WO" })).toBeDefined();
        expect(prodevBox().getAttribute("aria-checked")).toBe("true");
        expect(generalBox().getAttribute("aria-checked")).toBe("false");
    });

    test("Detail of the Prodev row opens that Work Order, not the General one of the same RM", () => {
        render(<Screen rows={[generalRow(), prodevRow()]} />, { wrapper: Wrapper });

        fireEvent.click(detailOf(PRODEV_LABEL));

        const panel = within(screen.getByRole("region", { name: "Work Order kandidat" }));
        expect(panel.getByText("40 KG")).toBeDefined();
        expect(panel.getByText("v3")).toBeDefined();
        expect(panel.getByText(PRODEV_LABEL)).toBeDefined();
    });

    test("Detail of the General row opens the General Work Order", () => {
        render(<Screen rows={[prodevRow(), generalRow()]} />, { wrapper: Wrapper });

        fireEvent.click(detailOf(GENERAL_LABEL));

        const panel = within(screen.getByRole("region", { name: "Work Order kandidat" }));
        expect(panel.getByText("100 KG")).toBeDefined();
        expect(panel.getByText("v2")).toBeDefined();
    });

    test("approve acts on the opened Work Order, and follows it after a refetch that changes the order and the version", async () => {
        const view = render(<Screen rows={[generalRow(), prodevRow()]} />, { wrapper: Wrapper });
        fireEvent.click(detailOf(PRODEV_LABEL));

        // A refetch: the order flips and the Prodev Work Order has a new version.
        view.rerender(<Screen rows={[prodevRow({ work_order_version: 4 }), generalRow({ work_order_version: 5 })]} />);
        fireEvent.click(await screen.findByRole("button", { name: "Setujui WO" }));

        await waitFor(() => expect(approveMock.mock.calls).toEqual([["LOCAL", itemIdOf("rm-a"), { work_order_id: 22, expected_version: 4, month: 8, year: 2026 }]]));
    });

    test("approve on the General row sends the General Work Order", async () => {
        render(<Screen rows={[generalRow(), prodevRow()]} />, { wrapper: Wrapper });

        fireEvent.click(detailOf(GENERAL_LABEL));
        fireEvent.click(await screen.findByRole("button", { name: "Setujui WO" }));

        await waitFor(() => expect(approveMock.mock.calls).toEqual([["LOCAL", itemIdOf("rm-a"), { work_order_id: 11, expected_version: 2, month: 8, year: 2026 }]]));
    });
});

describe("PO Candidate add-to-draft", () => {
    test("adds the opened Work Order of an RM that has a General and a Prodev one, also after a refetch", async () => {
        apiFetchMock.mockResolvedValue({ id: "9b0f6c2e-1f6a-4c3e-9f0e-2b5f4a7d8c11", base: "IDR", rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 }, fetched_at: "2026-08-31T00:00:00.000Z", stale: false });
        vi.mocked(candidatesService.listCandidateSuppliers).mockResolvedValue({
            ...itemFields("rm-a", "RM A", "RM-A"),
            suppliers: [{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: null, lead_time: 3, is_preferred: true, merge_draft: null }],
        });
        vi.mocked(candidatesService.addCandidateToDraft).mockResolvedValue(fullDraftPoFixture as never);
        const approved = { work_order_status: "APPROVED" as const };
        const view = render(<Screen rows={[generalRow(approved), prodevRow(approved)]} />, { wrapper: Wrapper });
        fireEvent.click(detailOf(PRODEV_LABEL));

        view.rerender(<Screen rows={[prodevRow({ ...approved, work_order_version: 6 }), generalRow(approved)]} />);
        fireEvent.click(await screen.findByRole("button", { name: "Tambah ke PO Supplier A" }));

        await waitFor(() => expect(candidatesService.addCandidateToDraft).toHaveBeenCalledTimes(1));
        const [scope, itemId, body] = vi.mocked(candidatesService.addCandidateToDraft).mock.calls[0]!;
        expect([scope, itemId]).toEqual(["LOCAL", itemIdOf("rm-a")]);
        expect(body).toMatchObject({ work_order_id: 22, expected_work_order_version: 6, qty: 40, supplier_slug: "sup-a", month: 8, year: 2026 });
    });
});

describe("PO Candidate correction control (BR21)", () => {
    test("a Prodev bucket has no correction control", () => {
        render(<Screen rows={[generalRow(), prodevRow()]} />, { wrapper: Wrapper });

        fireEvent.click(detailOf(PRODEV_LABEL));

        expect(screen.getByText("Work Order")).toBeDefined();
        expect(screen.queryByText("Usulan Koreksi")).toBeNull();
        expect(screen.queryByLabelText("Kuantitas koreksi")).toBeNull();
        expect(screen.queryByRole("button", { name: "Simpan koreksi" })).toBeNull();
    });

    test("a General bucket keeps its correction control", () => {
        render(<Screen rows={[generalRow(), prodevRow()]} />, { wrapper: Wrapper });

        fireEvent.click(detailOf(GENERAL_LABEL));

        expect(screen.getByText("Usulan Koreksi")).toBeDefined();
        expect(screen.getByLabelText("Kuantitas koreksi")).toBeDefined();
    });

    test("a list without a Prodev bucket keeps the correction control", () => {
        render(<Screen rows={[bucket({ work_order_source: undefined })]} />, { wrapper: Wrapper });

        fireEvent.click(screen.getByRole("button", { name: "Detail RM A" }));

        expect(screen.getByLabelText("Kuantitas koreksi")).toBeDefined();
    });

    test("a Discontinue bucket has no correction control", () => {
        render(<Screen rows={[generalRow(), discontinueRow()]} />, { wrapper: Wrapper });

        fireEvent.click(detailOf(DISCONTINUE_LABEL));

        expect(screen.getByText("Work Order")).toBeDefined();
        expect(screen.queryByText("Usulan Koreksi")).toBeNull();
        expect(screen.queryByLabelText("Kuantitas koreksi")).toBeNull();
        expect(screen.queryByRole("button", { name: "Simpan koreksi" })).toBeNull();
    });

    test("the General bucket of an RM that also has a Discontinue one keeps its correction control", () => {
        render(<Screen rows={[generalRow(), discontinueRow()]} />, { wrapper: Wrapper });

        fireEvent.click(detailOf(GENERAL_LABEL));

        expect(screen.getByText("Usulan Koreksi")).toBeDefined();
        expect(screen.getByLabelText("Kuantitas koreksi")).toBeDefined();
    });
});

describe("PO Candidate Discontinue bucket", () => {
    test("labels a Discontinue-only RM under the Sumber column", () => {
        render(<Screen rows={[discontinueRow()]} />, { wrapper: Wrapper });

        expect(screen.getByRole("columnheader", { name: "Sumber" })).toBeDefined();
        expect(screen.getByText(DISCONTINUE_LABEL)).toBeDefined();
    });

    test("labels both buckets of an RM that has a General and a Discontinue one, and no other RM", () => {
        render(<Screen rows={[generalRow(), discontinueRow(), generalRow({ work_order_id: 12, ...itemFields("rm-c", "RM C", "RM-C") })]} />, { wrapper: Wrapper });

        expect(screen.getAllByText(GENERAL_LABEL)).toHaveLength(1);
        expect(screen.getByText(DISCONTINUE_LABEL)).toBeDefined();
        expect(within(rowOf(DISCONTINUE_LABEL)).getByText("RM A")).toBeDefined();
    });

    test("Detail of the Discontinue row opens that Work Order and shows its label", () => {
        render(<Screen rows={[generalRow(), discontinueRow()]} />, { wrapper: Wrapper });

        fireEvent.click(detailOf(DISCONTINUE_LABEL));

        const panel = within(screen.getByRole("region", { name: "Work Order kandidat" }));
        expect(panel.getByText("60 KG")).toBeDefined();
        expect(panel.getByText("v5")).toBeDefined();
        expect(panel.getByText(DISCONTINUE_LABEL)).toBeDefined();
    });
});

// @vitest-environment jsdom
// CODE review r3, the simplified recovery of Hapus Draf (user decision 2026-12-25): the dialog owns its attempt with the standard
// outcome layer. The slug, the version, and the reason are captured once at the confirmation and are the only source of a send
// and a resend (P1-R3-F1, P2-R3-F2). A route-level 404 never ends the unknown state (P2-R3-F1). "Kirim Ulang" checks the access
// right before the send (P1-R3-F2). The dialog never touches the options of the shared detail query (P1-R3-F3).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";

globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

const deleteDraftMock = vi.fn();
const detailMock = vi.fn();
vi.mock("@/features/purchase/po/po.service", () => ({
    deleteDraft: (...args: unknown[]) => deleteDraftMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
}));
let denied = new Set<string>();
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: (key: string) => !denied.has(key) }) }));

import { PoDeleteDraftDialog } from "@/features/purchase/po/components/po-delete-draft-dialog";
import { poQueries } from "@/features/purchase/po/po.queries";
import { buildPurchaseOrder } from "../fixtures";

const draft = (overrides: Partial<ResponsePurchaseOrderDTO> = {}): ResponsePurchaseOrderDTO => ({ ...buildPurchaseOrder({ status: "DRAFT" }), slug: "po-a", version: 3, category: "LOCAL", ...overrides });
const lost = () => new ApiOutcomeUnknownError("network", new Error("offline"));
const domain404 = () => new ApiClientError(404, "Purchase Order tidak ditemukan", { success: false, error: "NotFoundError", code: "NOT_FOUND", message: "Purchase Order tidak ditemukan" });
const route404 = () => new ApiClientError(404, "The requested resource does not exist", { success: false, error: "Not Found", code: "NOT_FOUND", path: "/api/app/purchase/po/po-a", method: "DELETE" });
const sent = () => deleteDraftMock.mock.calls.map(([slug, body]) => [slug, body]);
const onDeleted = vi.fn();
const onOpenChange = vi.fn();
let client: QueryClient;

function renderDialog(po: ResponsePurchaseOrderDTO) {
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const element = (current: ResponsePurchaseOrderDTO) => <PoDeleteDraftDialog po={current} open onOpenChange={onOpenChange} onDeleted={onDeleted} />;
    const view = render(element(po), { wrapper });
    return { ...view, update: (next: ResponsePurchaseOrderDTO) => view.rerender(element(next)) };
}
const confirm = () => screen.getByRole("button", { name: "Hapus Draf" });
const loseFirst = async (po = draft({ has_recommendation_lines: true })) => {
    deleteDraftMock.mockRejectedValueOnce(lost());
    const view = renderDialog(po);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Salah supplier" } });
    fireEvent.click(confirm());
    await screen.findByText("Status penyimpanan belum pasti");
    return view;
};

beforeEach(() => {
    deleteDraftMock.mockReset();
    detailMock.mockReset();
    onDeleted.mockReset();
    onOpenChange.mockReset();
    denied = new Set();
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
});
afterEach(() => {
    cleanup();
    onlineManager.setOnline(true);
});

describe("the confirmation is the only source of a send (P1-R3-F1)", () => {
    test("the route moves to another PO right after the click: the DELETE still goes to the PO that was confirmed", async () => {
        deleteDraftMock.mockResolvedValue({ deleted_slug: "po-a", matched_version: 3 });
        const view = renderDialog(draft({ slug: "po-a", version: 3 }));
        fireEvent.click(confirm());
        view.update(draft({ slug: "po-b", version: 9 }));

        await waitFor(() => expect(deleteDraftMock).toHaveBeenCalledTimes(1));
        expect(sent()).toEqual([["po-a", { expected_version: 3 }]]);
    });

    test("a resend after the route moved to another PO sends the first slug and body, or nothing", async () => {
        const view = await loseFirst();
        view.update(draft({ slug: "po-b", version: 9 }));
        deleteDraftMock.mockResolvedValueOnce({ deleted_slug: "po-a", matched_version: 3 });
        const resend = screen.queryByRole("button", { name: "Kirim Ulang" });
        if (resend) fireEvent.click(resend);
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
        for (const [slug] of sent().slice(1)) expect(slug).toBe("po-a");
    });
});

describe("only a domain answer ends the unknown state (P2-R3-F1)", () => {
    test("a 404 of the route layer on the resend does not read as 'Draft sudah dihapus'", async () => {
        await loseFirst();
        deleteDraftMock.mockRejectedValueOnce(route404());
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(deleteDraftMock).toHaveBeenCalledTimes(2));
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
        expect(screen.queryByText("Draft sudah dihapus")).toBeNull();
        expect(screen.getByText("Status penyimpanan belum pasti")).toBeDefined();
        expect(onDeleted).not.toHaveBeenCalled();
    });

    test("a 404 of the PO domain on the resend proves the first request: 'Draft sudah dihapus'", async () => {
        await loseFirst();
        deleteDraftMock.mockRejectedValueOnce(domain404());
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        expect(await screen.findByText("Draft sudah dihapus")).toBeDefined();
    });

    test("a 409 without a body keeps the unknown state", async () => {
        await loseFirst();
        deleteDraftMock.mockRejectedValueOnce(new ApiClientError(409, "Conflict"));
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(deleteDraftMock).toHaveBeenCalledTimes(2));
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
        expect(screen.getByText("Status penyimpanan belum pasti")).toBeDefined();
    });
});

describe("the dialog keeps what it showed at the open (P2-R3-F2)", () => {
    test("a refetch that the screen rendered before the first click still asks, then the next click sends the new version", async () => {
        const view = renderDialog(draft({ version: 3 }));
        view.update(draft({ version: 5 }));
        fireEvent.click(confirm());
        expect(await screen.findByText(/Draf berubah/)).toBeDefined();
        expect(deleteDraftMock).not.toHaveBeenCalled();

        deleteDraftMock.mockResolvedValueOnce({ deleted_slug: "po-a", matched_version: 5 });
        fireEvent.click(confirm());
        await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
        expect(sent()).toEqual([["po-a", { expected_version: 5 }]]);
    });
});

describe("'Kirim Ulang' checks the access right before the send (P1-R3-F2)", () => {
    test("the delete key lost before the click: no DELETE, the access reason shows, and the attempt stays", async () => {
        const view = await loseFirst();
        denied = new Set(["purchase:po:local:delete"]);
        view.update(draft({ has_recommendation_lines: true }));
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
        expect(deleteDraftMock).toHaveBeenCalledTimes(1);
        expect(screen.getByText("Perlu akses hapus PO Lokal")).toBeDefined();
        expect(screen.getByText("Status penyimpanan belum pasti")).toBeDefined();
    });

    test("the delete key lost while the resend waits for the network: the request never leaves", async () => {
        await loseFirst();
        onlineManager.setOnline(false);
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        denied = new Set(["purchase:po:local:delete"]);
        onlineManager.setOnline(true);
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
        expect(deleteDraftMock).toHaveBeenCalledTimes(1);
    });
});

describe("the dialog does not change the options of the shared detail query (P1-R3-F3)", () => {
    test("with the page observer mounted first, an invalidation still reads the detail", async () => {
        detailMock.mockResolvedValue(draft());
        const pageObserver = new QueryObserver(client, poQueries.detail("po-a"));
        const stop = pageObserver.subscribe(() => undefined);
        await waitFor(() => expect(detailMock).toHaveBeenCalledTimes(1));
        renderDialog(draft());

        await act(async () => { await client.invalidateQueries({ queryKey: poQueries.detail("po-a").queryKey }); });

        expect(detailMock).toHaveBeenCalledTimes(2);
        expect(client.getQueryState(poQueries.detail("po-a").queryKey)?.status).toBe("success");
        stop();
    });
});

const settle = (ms = 30) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const validation400 = () => new ApiClientError(400, "Validasi gagal", { success: false, error: "ValidationError", code: "VALIDATION_ERROR", message: "Validasi gagal" });

describe("a dialog that is gone sends nothing and navigates nowhere (P1-R4-F1, P2-R4-F4)", () => {
    test("a DELETE that waits for the network never leaves after the dialog is gone, and nothing navigates", async () => {
        // The provider of the real app outlives the dialog and resumes the paused mutations: mount a second subscription here.
        client.mount();
        onlineManager.setOnline(false);
        const view = renderDialog(draft());
        fireEvent.click(confirm());
        await settle();
        view.unmount();
        onlineManager.setOnline(true);
        await settle(60);
        client.unmount();

        expect(deleteDraftMock).not.toHaveBeenCalled();
        expect(onDeleted).not.toHaveBeenCalled();
    });

    test("a success that arrives after the dialog is gone does not navigate", async () => {
        let finish: (value: unknown) => void = () => undefined;
        deleteDraftMock.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
        const view = renderDialog(draft());
        fireEvent.click(confirm());
        await waitFor(() => expect(deleteDraftMock).toHaveBeenCalledTimes(1));
        view.unmount();
        await act(async () => { finish({ deleted_slug: "po-a", matched_version: 3 }); await new Promise((resolve) => setTimeout(resolve, 30)); });

        expect(onDeleted).not.toHaveBeenCalled();
    });

    test("a success that arrives after the dialog is gone evicts the cached detail of the confirmed PO", async () => {
        client.setQueryData(poQueries.detail("po-a").queryKey, draft());
        let finish: (value: unknown) => void = () => undefined;
        deleteDraftMock.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
        const view = renderDialog(draft());
        fireEvent.click(confirm());
        await waitFor(() => expect(deleteDraftMock).toHaveBeenCalledTimes(1));
        view.unmount();
        await act(async () => { finish({ deleted_slug: "po-a", matched_version: 3 }); await new Promise((resolve) => setTimeout(resolve, 30)); });

        expect(client.getQueryData(poQueries.detail("po-a").queryKey)).toBeUndefined();
    });
});

describe("an access refusal before the first DELETE leaves is a clean refusal (R6-F1)", () => {
    test("the delete key is lost while the first DELETE waits: no unknown state, the reason shows, and the next delete sends", async () => {
        const view = renderDialog(draft());
        onlineManager.setOnline(false);
        fireEvent.click(confirm());
        await settle();
        denied = new Set(["purchase:po:local:delete"]);
        onlineManager.setOnline(true);
        await settle(60);

        expect(deleteDraftMock).not.toHaveBeenCalled();
        expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull();
        expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
        expect(screen.getByText("Perlu akses hapus PO Lokal")).toBeDefined();

        denied = new Set();
        view.update(draft());
        deleteDraftMock.mockResolvedValueOnce({ deleted_slug: "po-a", matched_version: 3 });
        fireEvent.click(screen.getByRole("button", { name: "Hapus Draf" }));
        await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
    });
});

describe("one invalidation per proving answer (R6-F3)", () => {
    test("a 404 of the PO domain on the resend, dialog mounted: the lists are invalidated once", async () => {
        await loseFirst();
        const invalidate = vi.spyOn(client, "invalidateQueries");
        deleteDraftMock.mockRejectedValueOnce(domain404());
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        expect(await screen.findByText("Draft sudah dihapus")).toBeDefined();
        await settle();

        const poRoot = invalidate.mock.calls.filter(([filters]) => JSON.stringify(filters?.queryKey) === JSON.stringify(["purchase-po"]));
        expect(poRoot).toHaveLength(1);
    });
});

describe("a proving answer after the dialog is gone still cleans the lists and the cache (R5-F3)", () => {
    test("the resend is answered with a 404 of the PO domain after the user moved on: lists are invalidated, the detail leaves the cache", async () => {
        const view = await loseFirst();
        client.setQueryData(poQueries.detail("po-a").queryKey, draft());
        const invalidate = vi.spyOn(client, "invalidateQueries");
        let fail: (error: unknown) => void = () => undefined;
        deleteDraftMock.mockReturnValueOnce(new Promise((_resolve, reject) => { fail = reject; }));
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(deleteDraftMock).toHaveBeenCalledTimes(2));
        view.unmount();
        await act(async () => { fail(domain404()); await new Promise((resolve) => setTimeout(resolve, 30)); });

        expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ["purchase-po"] }));
        expect(client.getQueryData(poQueries.detail("po-a").queryKey)).toBeUndefined();
        expect(onDeleted).not.toHaveBeenCalled();
    });
});

describe("a generic validation answer does not end the unknown state (P1-R4-F3, P2-R4-F1)", () => {
    test("the route validator answers VALIDATION_ERROR on the resend: the attempt stays and 'Kirim Ulang' still works", async () => {
        await loseFirst();
        deleteDraftMock.mockRejectedValueOnce(validation400());
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(deleteDraftMock).toHaveBeenCalledTimes(2));
        await settle();

        expect(screen.getByText("Status penyimpanan belum pasti")).toBeDefined();
        expect((screen.getByRole("button", { name: "Kirim Ulang" }) as HTMLButtonElement).disabled).toBe(false);
        deleteDraftMock.mockResolvedValueOnce({ deleted_slug: "po-a", matched_version: 3 });
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
        expect(sent()[2]).toEqual(sent()[0]);
    });
});

describe("a 404 of the route layer keeps the resend open (P1-R4-F5)", () => {
    test("'Kirim Ulang' stays enabled and sends the same slug, version, and reason again", async () => {
        await loseFirst();
        deleteDraftMock.mockRejectedValueOnce(route404());
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(deleteDraftMock).toHaveBeenCalledTimes(2));
        await settle();
        expect(screen.getByText("Status penyimpanan belum pasti")).toBeDefined();
        expect((screen.getByRole("button", { name: "Kirim Ulang" }) as HTMLButtonElement).disabled).toBe(false);

        deleteDraftMock.mockResolvedValueOnce({ deleted_slug: "po-a", matched_version: 3 });
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
        expect(sent()[2]).toEqual(sent()[0]);
        expect(sent()[0]).toEqual(["po-a", { expected_version: 3, reason: "Salah supplier" }]);
    });
});

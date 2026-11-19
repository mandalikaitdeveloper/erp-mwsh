// @vitest-environment jsdom
// Arrival hand-off: the Purchase side shows a clear save success after Catat Kedatangan.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getDefaultStore } from "jotai";
import { isValidElement, type ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { notificationAtom } from "@/shared/store";
import { buildPurchaseOrder } from "../fixtures";

const held = new Set<string>();
let dialogProps: { open: boolean; onCreated?: (incoming: { slug: string; incoming_number: string; sj_number: string }) => void };

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to }: { children: ReactNode; to?: string }) => <a data-to={to}>{children}</a>,
    useNavigate: () => vi.fn(),
}));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({
    has: (key: string) => held.has(key), hasAny: (keys: string[]) => keys.some((key) => held.has(key)), hasAll: (keys: string[]) => keys.every((key) => held.has(key)),
}) }));
vi.mock("@/features/purchase/po/po.service", () => ({ detail: vi.fn(), list: vi.fn(), getPurchaseSettings: vi.fn() }));
vi.mock("@/features/qc/incoming/components", () => ({
    IncomingCreateDialog: (props: typeof dialogProps) => { dialogProps = props; return props.open ? <div role="dialog" aria-label="Catat Kedatangan" /> : null; },
    PurchaseOrderQCCoverage: () => null,
}));

import { PurchaseOrderDetail } from "@/features/purchase/po/components/po-detail";

const ordered = () => {
    const base = buildPurchaseOrder({ status: "ORDERED", items: [{ rmSlug: "rm-a", qty: 10, price: 5 }] });
    return { ...base, slug: "po-a", items: base.items?.map((item) => ({ ...item, open_qty: 10, qc: undefined })) } as ResponsePurchaseOrderDTO;
};
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;

beforeEach(() => {
    held.clear();
    for (const key of ["purchase:po:local:read", "purchase:po:local:receive", "qc:incoming:create"]) held.add(key);
    getDefaultStore().set(notificationAtom, { title: "", message: "" });
});
afterEach(cleanup);

describe("Catat Kedatangan success on the PO detail", () => {
    test("a saved arrival shows a success notice with its numbers", () => {
        render(<PurchaseOrderDetail po={ordered()} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Catat Kedatangan" }));
        dialogProps.onCreated?.({ slug: "inc-9", incoming_number: "INC-0009", sj_number: "SJ-77" });
        const notice = getDefaultStore().get(notificationAtom);
        expect(notice.title).toBe("Kedatangan dicatat");
        expect(String(typeof notice.message === "string" ? notice.message : "")).toContain("INC-0009");
    });

    test("a reader of QC Incoming gets a link to the saved arrival", () => {
        held.add("qc:incoming:read");
        render(<PurchaseOrderDetail po={ordered()} />, { wrapper });
        dialogProps.onCreated?.({ slug: "inc-9", incoming_number: "INC-0009", sj_number: "SJ-77" });
        const { message } = getDefaultStore().get(notificationAtom);
        expect(isValidElement(message)).toBe(true);
        expect(message).toMatchObject({ props: { to: "/qc/incoming/$slug", params: { slug: "inc-9" } } });
    });
});

// @vitest-environment jsdom
// PU3 T49: the section "Progres Persetujuan" (BR7, AC10). The group "Recommendation Approval" per source unit, then the PO steps.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ResponsePurchaseOrderApprovalProgressDTO } from "@erp/shared/purchase/approval/approval.schema";

const refetch = vi.fn();
type Query = { isPending: boolean; isError: boolean; data?: ResponsePurchaseOrderApprovalProgressDTO; refetch: () => void };
let query: Query;
const useApprovalProgress = vi.fn((..._args: unknown[]) => query);
vi.mock("@/features/purchase/po/signed-document/use.signed-document", () => ({
    useApprovalProgress: (...args: unknown[]) => useApprovalProgress(...args),
}));

import { ApprovalProgressSection } from "@/features/purchase/po/signed-document/components/approval-progress-section";

type Step = ResponsePurchaseOrderApprovalProgressDTO["steps"][number];
const step = (over: Partial<Step>): Step => ({ key: "SUBMIT", group: null, label: "x", status: "DONE", actor_name: null, at: null, detail: null, ...over });
const at = new Date("2026-12-29T08:02:00.000Z");

// AC10: a Recommendation PO in PENDING_APPROVAL, two source units.
const RECOMMENDATION_STEPS: Step[] = [
    step({ key: "PPIC_SIGNATURE", group: "RECOMMENDATION_APPROVAL", status: "DONE", actor_name: "Rani", at, detail: "Unit A" }),
    step({ key: "MANAGER_SC_SIGNATURE", group: "RECOMMENDATION_APPROVAL", status: "DONE", actor_name: "Sari", at, detail: "Unit A" }),
    step({ key: "PPIC_SIGNATURE", group: "RECOMMENDATION_APPROVAL", status: "DONE", actor_name: "Rani", at, detail: "Unit B" }),
    step({ key: "MANAGER_SC_SIGNATURE", group: "RECOMMENDATION_APPROVAL", status: "DONE", actor_name: "Sari", at, detail: "Unit B" }),
    step({ key: "SUBMIT", status: "DONE", actor_name: "Budi", at }),
    step({ key: "PO_APPROVAL_DOCUMENT", status: "WAITING" }),
    step({ key: "ORDERED", status: "PENDING" }),
];

const renderSection = () => render(<ApprovalProgressSection slug="po-a" />);
const sectionText = () => screen.getByRole("heading", { name: "Progres Persetujuan" }).closest("[data-slot='card']")!.textContent ?? "";

beforeEach(() => {
    refetch.mockReset();
    useApprovalProgress.mockClear();
    query = { isPending: false, isError: false, data: { steps: RECOMMENDATION_STEPS }, refetch };
});

describe("ApprovalProgressSection", () => {
    test("reads the steps of the PO in the section", () => {
        renderSection();
        expect(useApprovalProgress.mock.calls.at(-1)).toEqual(["po-a"]);
    });

    test("AC10: the group 'Recommendation Approval' holds both signature steps per unit, with actor and time", () => {
        renderSection();
        const groups = screen.getAllByRole("group", { name: /Recommendation Approval/ });
        expect(groups).toHaveLength(2);
        expect(groups[0]!.textContent).toContain("Unit A");
        expect(groups[1]!.textContent).toContain("Unit B");
        for (const group of groups) {
            expect(within(group).getAllByRole("listitem")).toHaveLength(2);
            expect(group.textContent).toContain("Tanda tangan PPIC");
            expect(group.textContent).toContain("Rani");
            expect(group.textContent).toContain("Tanda tangan Manager SC");
            expect(group.textContent).toContain("Sari");
            expect(group.textContent).toContain("29 Des 2026");
            expect(group.textContent).toContain("Selesai");
        }
    });

    test("AC10: Submit is done with actor and time, PO approval waits, Ordered is pending", () => {
        renderSection();
        const text = sectionText();
        const submit = screen.getByText("Pengajuan PO").closest("li")!;
        expect(submit.textContent).toContain("Selesai");
        expect(submit.textContent).toContain("Budi");
        expect(submit.textContent).toContain("29 Des 2026");
        expect(screen.getByText("Persetujuan dan dokumen").closest("li")!.textContent).toContain("Menunggu");
        expect(screen.getByText("Penerbitan PO").closest("li")!.textContent).toContain("Belum");
        expect(text.indexOf("Recommendation Approval")).toBeLessThan(text.indexOf("Pengajuan PO"));
        expect(text.indexOf("Pengajuan PO")).toBeLessThan(text.indexOf("Persetujuan dan dokumen"));
        expect(text.indexOf("Persetujuan dan dokumen")).toBeLessThan(text.indexOf("Penerbitan PO"));
    });

    test("SKIPPED reads 'Tidak ada' and the document name shows as detail", () => {
        query = {
            ...query,
            data: { steps: [
                step({ key: "SUBMIT", status: "DONE", actor_name: "Budi", at }),
                step({ key: "PO_APPROVAL_DOCUMENT", status: "SKIPPED" }),
                step({ key: "ORDERED", status: "DONE", actor_name: "Sari", at }),
            ] },
        };
        renderSection();
        expect(screen.getByText("Persetujuan dan dokumen").closest("li")!.textContent).toContain("Tidak ada");
    });

    test("a done approval shows the document name", () => {
        query = { ...query, data: { steps: [step({ key: "PO_APPROVAL_DOCUMENT", status: "DONE", actor_name: "Sari", at, detail: "po-signed.pdf" })] } };
        renderSection();
        expect(screen.getByText("Persetujuan dan dokumen").closest("li")!.textContent).toContain("po-signed.pdf");
    });

    test("a manual PO shows no Recommendation group", () => {
        query = { ...query, data: { steps: RECOMMENDATION_STEPS.filter((item) => item.group === null) } };
        renderSection();
        expect(screen.queryByText(/Recommendation Approval/)).toBeNull();
        expect(screen.queryByRole("group")).toBeNull();
        expect(screen.getByText("Pengajuan PO")).toBeTruthy();
    });

    test("loading shows Skeleton steps", () => {
        query = { isPending: true, isError: false, refetch };
        renderSection();
        expect(document.querySelectorAll("[data-slot='skeleton']").length).toBeGreaterThan(0);
        expect(screen.queryByText("Pengajuan PO")).toBeNull();
    });

    test("an error shows an Alert with 'Coba Lagi'", () => {
        query = { isPending: false, isError: true, refetch };
        renderSection();
        expect(screen.getByRole("alert").textContent).toContain("Progres persetujuan tidak dapat dimuat");
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        expect(refetch).toHaveBeenCalledTimes(1);
    });
});

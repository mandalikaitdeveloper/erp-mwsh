// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import {
    RECOMMENDATION_UNIT_CAUSE,
    ResponseRecommendationConfirmEmptySchema,
    ResponseRecommendationRejectSchema,
    type ResponseRecommendationConfirmEmptyDTO,
    type ResponseRecommendationRejectDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import {
    ResponseRecommendationApproveSchema,
    type ResponseRecommendationApproveDTO,
} from "@erp/shared/forecast/recommendation/recommendation-approval.schema";

const permission = vi.hoisted(() => ({ keys: new Set<string>() }));
vi.mock("@/features/auth/use.permissions", () => {
    const has = (key: string) => permission.keys.has(key);
    return { usePermissions: () => ({ has, hasAny: (keys: string[]) => keys.some(has), hasAll: (keys: string[]) => keys.every(has) }) };
});
vi.mock("@tanstack/react-router", () => ({
    Link: ({ to, params, children, ...rest }: { to: string; params?: Record<string, string>; children: ReactNode }) => {
        const path = Object.entries(params ?? {}).reduce((acc, [key, value]) => acc.replace(`$${key}`, value), to);
        return <a href={path} {...rest}>{children}</a>;
    },
}));

import { RecommendationResult, RecommendationUncertain } from "@/features/forecast/recommendation/components/recommendation-result";
import { RESULT_CAUSE_TEXT, recommendationResultToast, shouldOpenRecommendationResult } from "@/features/forecast/recommendation/components/recommendation-result-text";
import { ITEM_A, RM_UNIT } from "./unit-panel.fixtures";

const resultRow = (overrides: Record<string, unknown> = {}) => ({ unit: RM_UNIT, label: "FFO Januari 2027", result: "APPROVED", cause: null, ...overrides });
const approveRow = (overrides: Record<string, unknown> = {}) => ({ ...resultRow(), draft_pos: [], ...overrides });

const approve = (rows: Array<Record<string, unknown>>, counts: Record<string, unknown> = {}): ResponseRecommendationApproveDTO =>
    ResponseRecommendationApproveSchema.parse({
        results: rows, approved_count: 0, already_approved_count: 0, confirmed_empty_count: 0, draft_po_count: 0, skipped_count: 0, replayed: false, ...counts,
    });
const reject = (rows: Array<Record<string, unknown>>, counts: Record<string, unknown> = {}): ResponseRecommendationRejectDTO =>
    ResponseRecommendationRejectSchema.parse({ results: rows, rejected_count: 0, skipped_count: 0, replayed: false, ...counts });
const confirmEmpty = (rows: Array<Record<string, unknown>>, counts: Record<string, unknown> = {}): ResponseRecommendationConfirmEmptyDTO =>
    ResponseRecommendationConfirmEmptySchema.parse({ results: rows, confirmed_empty_count: 0, skipped_count: 0, replayed: false, ...counts });

/** The number next to a count label of the "Hasil" body. */
const countOf = (label: string) => screen.getByText(label, { selector: "dt" }).nextElementSibling?.textContent;
const countLabels = () => screen.getAllByText(/./, { selector: "dt" }).map((node) => node.textContent);

beforeEach(() => {
    permission.keys = new Set();
});

describe("counts of the action (AC9, AC16c, AC64, ui.md → Hasil dialog)", () => {
    test("Setujui shows the five counts that its response holds", () => {
        render(<RecommendationResult action="approve" response={approve([approveRow()], { approved_count: 3, already_approved_count: 1, confirmed_empty_count: 2, draft_po_count: 2, skipped_count: 4 })} />);
        expect(countLabels()).toEqual(["Disetujui", "Sudah disetujui", "Kosong dikonfirmasi", "Draft PO dibuat", "Dilewati"]);
        expect([countOf("Disetujui"), countOf("Sudah disetujui"), countOf("Kosong dikonfirmasi"), countOf("Draft PO dibuat"), countOf("Dilewati")]).toEqual(["3", "1", "2", "2", "4"]);
    });

    // transaction-control BR16 (AC22): the drafts that the approve adjusted show as one count, only when there is one.
    test("Setujui shows '<n> Draft PO disesuaikan' for the adjusted drafts of the units, and no label without any", () => {
        const draft = (slug: string) => ({ po_slug: slug, po_category: "LOCAL", supplier_name: `PT ${slug}` });
        const { unmount } = render(<RecommendationResult action="approve" response={approve([
            approveRow({ adjusted_draft_pos: [draft("a"), draft("b")] }), approveRow({ unit: { ...RM_UNIT, month: 2 }, adjusted_draft_pos: [draft("c")] }),
        ], { approved_count: 2 })} />);
        expect(screen.getByText("Draft PO disesuaikan", { selector: "dt" }).nextElementSibling?.textContent).toBe("3");
        unmount();
        render(<RecommendationResult action="approve" response={approve([approveRow()], { approved_count: 1 })} />);
        expect(screen.queryByText("Draft PO disesuaikan", { selector: "dt" })).toBeNull();
    });

    test("a skipped unit with DRAFT_ADJUSTMENT_NOT_EXACT shows the cause, the owner PPIC, and the action (AC25)", () => {
        render(<RecommendationResult action="approve" response={approve([approveRow({ result: "SKIPPED", cause: "DRAFT_ADJUSTMENT_NOT_EXACT" })], { skipped_count: 1 })} />);
        const row = screen.getByText("FFO Januari 2027").closest("tr") as HTMLElement;
        expect(row.textContent).toContain("Penyesuaian Draft PO tidak bulat pada satuan baris. Ubah qty WO.");
        expect(row.textContent).toContain("Pemilik: PPIC");
    });

    test("Tolak shows only rejected_count and skipped_count (AC64: 2 rejected, 1 skipped)", () => {
        render(<RecommendationResult action="reject" response={reject([resultRow({ result: "REJECTED" }), resultRow({ result: "SKIPPED", cause: "WRONG_STAGE", current_stage: "APPROVED" })], { rejected_count: 2, skipped_count: 1 })} />);
        expect(countLabels()).toEqual(["Ditolak", "Dilewati"]);
        expect(countOf("Ditolak")).toBe("2");
        expect(countOf("Dilewati")).toBe("1");
    });

    test("Konfirmasi Kosong shows only confirmed_empty_count and skipped_count", () => {
        render(<RecommendationResult action="confirm-empty" response={confirmEmpty([resultRow({ result: "CONFIRMED_EMPTY" })], { confirmed_empty_count: 199, skipped_count: 1 })} />);
        expect(countLabels()).toEqual(["Kosong dikonfirmasi", "Dilewati"]);
        expect(countOf("Kosong dikonfirmasi")).toBe("199");
    });

    test("a replay says that the counts are those of the first run (ui.md:35)", () => {
        const { rerender } = render(<RecommendationResult action="approve" response={approve([approveRow()], { approved_count: 1, replayed: true })} />);
        expect(screen.getByRole("status").textContent).toContain("Permintaan ini sudah tersimpan sebelumnya. Hasil di bawah adalah hasil pertama.");
        rerender(<RecommendationResult action="approve" response={approve([approveRow()], { approved_count: 1 })} />);
        expect(screen.queryByRole("status")).toBeNull();
    });
});

describe("rows per unit: result and cause with owner and action (R37, BR24)", () => {
    test.each([
        ["APPROVED", "Disetujui"],
        ["ALREADY_APPROVED", "Sudah disetujui"],
        ["CONFIRMED_EMPTY", "Kosong dikonfirmasi"],
        ["SKIPPED", "Dilewati"],
        ["REJECTED", "Ditolak"],
    ])("a row with the result %s reads %s", (result, label) => {
        render(<RecommendationResult action="approve" response={approve([approveRow({ result, cause: result === "SKIPPED" ? "OPEN_PO" : null })])} />);
        const row = screen.getByText("FFO Januari 2027").closest("tr") as HTMLElement;
        expect(within(row).getByText(label)).toBeTruthy();
    });

    test("a skipped row names its cause, its owner, and its action from the blocking table", () => {
        render(<RecommendationResult action="approve" response={approve([approveRow({ result: "SKIPPED", cause: "SIGN_OFF_STALE" })], { skipped_count: 1 })} />);
        const row = screen.getByText("FFO Januari 2027").closest("tr") as HTMLElement;
        expect(row.textContent).toContain("Isi berubah setelah diajukan");
        expect(row.textContent).toContain("Pemilik: Manager SC");
        expect(row.textContent).toContain("Aksi: Tolak, lalu PPIC mengajukan ulang");
    });

    test("WRONG_STAGE adds the current stage of the unit", () => {
        render(<RecommendationResult action="reject" response={reject([resultRow({ result: "SKIPPED", cause: "WRONG_STAGE", current_stage: "APPROVED" })], { skipped_count: 1 })} />);
        expect(screen.getByText("FFO Januari 2027").closest("tr")?.textContent).toContain("Tahap unit tidak cocok: Disetujui");
    });

    test.each(["SUPPLIER_MISSING", "RATE_MISSING"] as const)("%s lists each item row (sku, name)", (cause) => {
        render(
            <RecommendationResult
                action="approve"
                response={approve([approveRow({ result: "SKIPPED", cause, rows: [{ item_id: ITEM_A, sku: "RM-005", name: "Botol 30ml", cause: cause === "RATE_MISSING" ? "RATE_MISSING" : "NO_PREFERRED_SUPPLIER" }] })], { skipped_count: 1 })}
            />,
        );
        const row = screen.getByText("FFO Januari 2027").closest("tr") as HTMLElement;
        expect(row.textContent).toContain("RM-005");
        expect(row.textContent).toContain("Botol 30ml");
    });

    test.each(RECOMMENDATION_UNIT_CAUSE)("the unit cause %s has a text, an owner, and an action", (cause) => {
        const entry = RESULT_CAUSE_TEXT[cause];
        expect(entry.text.length).toBeGreaterThan(0);
        expect(entry.owners.length).toBeGreaterThan(0);
        expect(entry.action.length).toBeGreaterThan(0);
    });

    test("the texts of the cause rows of ui.md → Blocking indicators", () => {
        expect(RESULT_CAUSE_TEXT.NOT_EMPTY.text).toBe("Unit tidak kosong lagi");
        expect(RESULT_CAUSE_TEXT.ALREADY_APPROVED.text).toBe("Unit sudah disetujui");
        expect(RESULT_CAUSE_TEXT.ALREADY_APPROVED.action).toBe("Lihat Draft PO");
        expect(RESULT_CAUSE_TEXT.SUPPLIER_CHANGED.text).toBe("Supplier berubah saat diproses — coba lagi");
        expect(RESULT_CAUSE_TEXT.LEGACY.owners).toEqual(["PPIC", "MANAGER_SC"]);
        expect(RESULT_CAUSE_TEXT.EMPTY.text).toBe("Perlu konfirmasi kosong — Manager SC");
        expect(RESULT_CAUSE_TEXT.OPEN_PO.action).toBe("Batalkan qty PO atau hapus draft");
    });

    test("a row of the reject or confirm-empty result has no Draft PO column", () => {
        render(<RecommendationResult action="reject" response={reject([resultRow({ result: "REJECTED" })], { rejected_count: 1 })} />);
        expect(screen.queryByText("Draft PO")).toBeNull();
    });
});

describe("Draft PO links (AC16, AC16c, AC60, PK5)", () => {
    const drafts = [
        { po_slug: "po-local", po_category: "LOCAL", supplier_name: "CV Lokal" },
        { po_slug: "po-import", po_category: "IMPORT", supplier_name: "Co Impor" },
    ];
    const withDrafts = (result = "APPROVED") => approve([approveRow({ result, draft_pos: drafts })], { approved_count: 1, draft_po_count: 2 });

    test("a link shows only with the read key of the category of the PO", () => {
        permission.keys = new Set(["purchase:po:local:read"]);
        render(<RecommendationResult action="approve" response={withDrafts()} />);
        expect(screen.getByRole("link", { name: "CV Lokal" }).getAttribute("href")).toBe("/purchase/po/po-local");
        expect(screen.queryByRole("link", { name: "Co Impor" })).toBeNull();
        expect(screen.getByText("Co Impor")).toBeTruthy();
    });

    test("a token with only the import key links only the import PO", () => {
        permission.keys = new Set(["purchase:po:import:read"]);
        render(<RecommendationResult action="approve" response={withDrafts()} />);
        expect(screen.getByRole("link", { name: "Co Impor" }).getAttribute("href")).toBe("/purchase/po/po-import");
        expect(screen.queryByRole("link", { name: "CV Lokal" })).toBeNull();
    });

    test("AC60: the row Sudah disetujui keeps the links of the Draft POs that exist now", () => {
        permission.keys = new Set(["purchase:po:local:read"]);
        render(<RecommendationResult action="approve" response={approve([approveRow({ result: "ALREADY_APPROVED", draft_pos: drafts })], { already_approved_count: 1 })} />);
        const row = screen.getByText("FFO Januari 2027").closest("tr") as HTMLElement;
        expect(within(row).getByText("Sudah disetujui")).toBeTruthy();
        expect(within(row).getByRole("link", { name: "CV Lokal" })).toBeTruthy();
    });
});

describe("toast: only when the count is above 0 (AC60, AC63, AC64, R37, G5)", () => {
    test("approve: the toast of ui.md for the three kinds of run", () => {
        expect(recommendationResultToast({ action: "approve", response: approve([], { approved_count: 3, draft_po_count: 2 }) })).toBe("3 unit disetujui, 2 Draft PO dibuat");
        expect(recommendationResultToast({ action: "approve", response: approve([], { approved_count: 3, draft_po_count: 2, confirmed_empty_count: 1 }) }))
            .toBe("3 unit disetujui, 2 Draft PO dibuat. 1 unit kosong dikonfirmasi");
        // AC63: a run that confirmed only empty units never says "0 unit disetujui".
        expect(recommendationResultToast({ action: "approve", response: approve([], { confirmed_empty_count: 200 }) })).toBe("200 unit kosong dikonfirmasi");
    });

    test("approve: no toast when no unit was approved or confirmed (AC60, AC63)", () => {
        expect(recommendationResultToast({ action: "approve", response: approve([], { already_approved_count: 1 }) })).toBeNull();
        expect(recommendationResultToast({ action: "approve", response: approve([], { skipped_count: 3 }) })).toBeNull();
    });

    test("reject: the count toast, and none for a run where every unit is skipped (AC64)", () => {
        expect(recommendationResultToast({ action: "reject", response: reject([], { rejected_count: 2, skipped_count: 1 }) })).toBe("2 unit ditolak");
        expect(recommendationResultToast({ action: "reject", response: reject([], { rejected_count: 3 }) })).toBe("3 unit ditolak");
        expect(recommendationResultToast({ action: "reject", response: reject([], { skipped_count: 3 }) })).toBeNull();
    });

    test("confirm empty: the count toast, and none for a run where every unit is skipped (AC63)", () => {
        expect(recommendationResultToast({ action: "confirm-empty", response: confirmEmpty([], { confirmed_empty_count: 199, skipped_count: 1 }) })).toBe("199 unit kosong dikonfirmasi");
        expect(recommendationResultToast({ action: "confirm-empty", response: confirmEmpty([], { skipped_count: 3 }) })).toBeNull();
    });
});

describe("when the Hasil dialog opens (AC60, AC63, AC64, G5)", () => {
    test("approve: by skipped_count, a failed row, or already_approved_count; never by approved_count alone", () => {
        const open = (response: ResponseRecommendationApproveDTO) => shouldOpenRecommendationResult({ action: "approve", response });
        expect(open(approve([approveRow()], { approved_count: 3, draft_po_count: 2 }))).toBe(false);
        expect(open(approve([], { confirmed_empty_count: 200 }))).toBe(false);
        expect(open(approve([], { confirmed_empty_count: 199, skipped_count: 1 }))).toBe(true);
        expect(open(approve([], { skipped_count: 3 }))).toBe(true);
        expect(open(approve([], { already_approved_count: 1 }))).toBe(true);
        expect(open(approve([approveRow({ result: "SKIPPED", cause: "OPEN_PO" })], { approved_count: 1 }))).toBe(true);
    });

    test("reject: only by skipped_count (AC64)", () => {
        const open = (response: ResponseRecommendationRejectDTO) => shouldOpenRecommendationResult({ action: "reject", response });
        expect(open(reject([], { rejected_count: 3 }))).toBe(false);
        expect(open(reject([], { rejected_count: 2, skipped_count: 1 }))).toBe(true);
        expect(open(reject([], { skipped_count: 3 }))).toBe(true);
    });

    test("confirm empty: only by skipped_count (AC63)", () => {
        const open = (response: ResponseRecommendationConfirmEmptyDTO) => shouldOpenRecommendationResult({ action: "confirm-empty", response });
        expect(open(confirmEmpty([], { confirmed_empty_count: 200 }))).toBe(false);
        expect(open(confirmEmpty([], { confirmed_empty_count: 199, skipped_count: 1 }))).toBe(true);
    });
});

describe("uncertain state (DS-M07, FS12)", () => {
    test("says that the outcome is not known and that a resend keeps the same request", () => {
        render(<RecommendationUncertain />);
        // DS-M07 (T61 r1, R2-R1-F12): the title and the body of the standard, with the guarantee of no double save.
        expect(screen.getByText("Status penyimpanan belum pasti")).toBeTruthy();
        expect(screen.getByRole("alert").textContent).toContain("Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali.");
    });

    test("shows the text that the dialog passes, for example the reload error", () => {
        render(<RecommendationUncertain description="Data terbaru gagal dimuat. Coba lagi." />);
        expect(screen.getByRole("alert").textContent).toContain("Data terbaru gagal dimuat. Coba lagi.");
    });
});

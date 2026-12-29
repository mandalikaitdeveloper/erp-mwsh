// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PermissionKey } from "@/shared/permissions";

const held = vi.hoisted(() => ({ keys: new Set<string>() }));

// FQ03 (CODE branch w8 F1): a component test mocks the feature hook module, not the service below it. The key
// lifecycle (FS10, AC18) and the 422 gate (BR5) run the real hooks in submit-dialog.integration.test.tsx.
type HookSettings = { poApprovalEnabled: boolean; revision: string; isReady: boolean; isLoading: boolean; isError: boolean; isFetching: boolean; refetch: () => unknown };
const hookState = vi.hoisted(() => ({
    settings: { poApprovalEnabled: true, revision: "persisted:3", isReady: true, isLoading: false, isError: false, isFetching: false, refetch: () => undefined } as HookSettings,
    mutate: (..._args: unknown[]): unknown => undefined,
    keyFor: (payload: string): string => `key:${payload}`,
}));
vi.mock("@/features/purchase/po/use.po", () => ({
    useActionPurchaseOrder: () => ({
        submit: { mutate: (...args: unknown[]) => hookState.mutate(...args), isPending: false },
        refreshAfterConflict: () => Promise.resolve(undefined),
    }),
    usePurchaseApprovalPolicy: () => {
        const state = hookState.settings;
        return {
            policy: state.isReady ? { po_approval_enabled: state.poApprovalEnabled, revision: state.revision } : undefined,
            isReady: state.isReady, isLoading: state.isLoading, isError: state.isError, isFetching: state.isFetching, refetch: state.refetch,
        };
    },
    useDecisionIdempotencyKey: () => ({ keyFor: (payload: string) => hookState.keyFor(payload), reset: () => undefined }),
}));
vi.mock("@/features/purchase/po/use.po-command", () => ({
    useActionPurchaseOrderCommand: () => ({
        status: "idle", resending: false, isSaving: false, canResend: false, error: null, reloadError: null,
        postReplayRejection: null, firstSendFailure: null, acknowledge: () => true, discard: () => true, checkData: vi.fn(), resend: vi.fn(),
        submit: (command: unknown) => { hookState.mutate(command); return Promise.resolve({ sent: false }); },
    }),
}));
vi.mock("@/features/auth/use.permissions", () => {
    const has = (key: PermissionKey) => held.keys.has(key);
    return { usePermissions: () => ({ has, hasAny: (keys: PermissionKey[]) => keys.some(has), hasAll: (keys: PermissionKey[]) => keys.every(has) }) };
});
vi.mock("jotai", async () => {
    const actual = await vi.importActual<typeof import("jotai")>("jotai");
    return { ...actual, useSetAtom: () => vi.fn() };
});

import { SubmitDialog } from "@/features/purchase/po/components/actions/submit-dialog";
import { buildPurchaseOrder } from "../fixtures";
import { attachFile, signedPdf, stubObjectUrls } from "./signed-document-file";

const draft = (patch: Record<string, unknown> = {}) => ({
    ...buildPurchaseOrder({ items: [{ rmSlug: "rm-a", qty: 10, price: 5 }] }),
    destination_warehouse: { slug: "wh-rm", name: "Gudang RM" },
    completeness_missing: [],
    ...patch,
});

const settings = (patch: Partial<HookSettings> = {}): HookSettings =>
    ({ poApprovalEnabled: false, revision: "persisted:3", isReady: true, isLoading: false, isError: false, isFetching: false, refetch: () => undefined, ...patch });

function renderDialog(po = draft()) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<QueryClientProvider client={client}><SubmitDialog open onOpenChange={vi.fn()} po={po} /></QueryClientProvider>);
}

beforeEach(() => {
    held.keys = new Set(["purchase:po:local:order", "purchase:po:local:publish"]);
    hookState.settings = settings();
    hookState.mutate = () => undefined;
    hookState.keyFor = (payload) => `key:${payload}`;
    stubObjectUrls();
});

describe("SubmitDialog checklist (AC10)", () => {
    test("shows each base row and disables 'Terbitkan PO' while an item is missing", () => {
        renderDialog(draft({ completeness_missing: ["expected_delivery_date", "vat"] }));
        expect(screen.getByRole("button", { name: "Terbitkan PO" }).hasAttribute("disabled")).toBe(true);
        for (const label of ["Supplier dan item", "Tanggal kirim", "PPN"]) {
            expect(screen.getByText(label)).toBeDefined();
        }
        // Hotfix 2026-11-04: an optional row is hidden while the server does not list its key.
        expect(screen.queryByText("Termin pembayaran")).toBeNull();
        expect(screen.queryByText("Biaya tambahan")).toBeNull();
        expect(screen.getByTestId("checklist-Tanggal kirim").getAttribute("data-done")).toBe("false");
        expect(screen.getByTestId("checklist-PPN").getAttribute("data-done")).toBe("false");
        expect(screen.queryByTestId("checklist-Gudang tujuan")).toBeNull();
    });

    test("a complete PO enables the button once the signed document is attached", () => {
        renderDialog();
        attachFile(signedPdf());
        expect(screen.getByRole("button", { name: "Terbitkan PO" }).hasAttribute("disabled")).toBe(false);
    });

    test("the checklist is UX only: a null completeness_missing leaves the server gate to decide", () => {
        renderDialog(draft({ completeness_missing: null }));
        attachFile(signedPdf());
        expect(screen.getByRole("button", { name: "Terbitkan PO" }).hasAttribute("disabled")).toBe(false);
    });
});

describe("SubmitDialog flag and publish gating (AC22)", () => {
    test("flag on: 'Ajukan Approval', and the publish key is not needed", () => {
        hookState.settings = settings({ poApprovalEnabled: true });
        held.keys = new Set(["purchase:po:local:order"]);
        renderDialog();
        expect(screen.getByRole("button", { name: "Ajukan approval" })).toBeDefined();
        expect(screen.queryByText("Anda tidak punya akses menerbitkan PO")).toBeNull();
    });

    test("AC16: the Ajukan text names no role", () => {
        hookState.settings = settings({ poApprovalEnabled: true });
        held.keys = new Set(["purchase:po:local:order"]);
        renderDialog();
        expect(screen.getByText("Ajukan draft PO ini untuk persetujuan. Nomor PO terbit setelah PO disetujui.")).toBeDefined();
        expect(screen.queryByText(/Kepala Purchasing/)).toBeNull();
    });

    test("flag off with the publish key: 'Terbitkan PO' and the note about 'Ubah PO'", () => {
        renderDialog();
        expect(screen.getByRole("button", { name: "Terbitkan PO" })).toBeDefined();
        expect(screen.getByText(/hanya dapat diubah oleh pengguna dengan akses "Ubah PO"/)).toBeDefined();
    });

    test("flag off without the publish key: the button is hidden and a note says why", () => {
        held.keys = new Set(["purchase:po:local:order"]);
        renderDialog();
        expect(screen.getByText("Anda tidak punya akses menerbitkan PO")).toBeDefined();
        expect(screen.queryByRole("button", { name: "Terbitkan PO" })).toBeNull();
    });

    test("publishing calls the submit action with the slug, the version, and the key of the hook", () => {
        const mutate = vi.fn();
        hookState.mutate = mutate;
        renderDialog();
        const file = attachFile(signedPdf());
        fireEvent.click(screen.getByRole("button", { name: "Terbitkan PO" }));
        expect(mutate).toHaveBeenCalledTimes(1);
        expect(mutate.mock.calls[0]?.[0]).toEqual({ kind: "submit", body: { expected_version: 1, expected_policy_revision: "persisted:3", document: file } });
    });
});

describe("SubmitDialog signed document (AC9)", () => {
    test("the publishing branch holds the upload and stays disabled without a file", () => {
        renderDialog();
        expect(screen.getByText("Dokumen PO TTD CSCO")).toBeDefined();
        expect(screen.getByText("Lampirkan Dokumen PO TTD CSCO")).toBeDefined();
        expect(screen.getByRole("button", { name: "Terbitkan PO" }).hasAttribute("disabled")).toBe(true);
    });

    test("a valid file enables the button and the command carries it", () => {
        const mutate = vi.fn();
        hookState.mutate = mutate;
        renderDialog();
        const file = attachFile(signedPdf());
        expect(screen.getByRole("button", { name: "Terbitkan PO" }).hasAttribute("disabled")).toBe(false);
        fireEvent.click(screen.getByRole("button", { name: "Terbitkan PO" }));
        expect(mutate.mock.calls[0]?.[0]).toEqual({ kind: "submit", body: { expected_version: 1, expected_policy_revision: "persisted:3", document: file } });
    });

    test("the setting-on branch has no upload and sends no file", () => {
        const mutate = vi.fn();
        hookState.mutate = mutate;
        hookState.settings = settings({ poApprovalEnabled: true });
        renderDialog();
        expect(document.querySelector('input[type="file"]')).toBeNull();
        expect(screen.queryByText("Dokumen PO TTD CSCO")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Ajukan approval" }));
        expect(mutate.mock.calls[0]?.[0]).toEqual({ kind: "submit", body: { expected_version: 1, expected_policy_revision: "persisted:3" } });
    });
});

describe("SubmitDialog needs the server mode (s2-F4)", () => {
    test("while the settings load the fallback shows but submit is blocked", () => {
        const mutate = vi.fn();
        hookState.mutate = mutate;
        hookState.settings = settings({ isReady: false, isLoading: true });
        renderDialog();
        const button = screen.getByRole("button", { name: "Memuat pengaturan..." });
        expect(button.hasAttribute("disabled")).toBe(true);
        expect(mutate).not.toHaveBeenCalled();
    });

    test("a settings error blocks submit, shows a message, and retry reads the mode", () => {
        const refetch = vi.fn();
        hookState.settings = settings({ isReady: false, isError: true, refetch });
        renderDialog();
        expect(screen.getByRole("alert").textContent).toContain("Pengaturan PO gagal dimuat");
        expect(screen.queryByRole("button", { name: "Ajukan approval" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Terbitkan PO" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(refetch).toHaveBeenCalledTimes(1);
    });
});

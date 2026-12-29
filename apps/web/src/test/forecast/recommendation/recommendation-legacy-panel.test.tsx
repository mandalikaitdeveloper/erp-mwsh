// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";

// BR12, BR14, D13, D15: the real legacy path of a finished legacy unit (unit panel host + RmSignOff + SignaturePanel).
// Only `apiFetch` and the permission hook are replaced. No panel component and no shadcn primitive is mocked.
const api = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: api.apiFetch }));

// A holder of every key, or a system account: `has`, `hasAny`, and `hasAll` answer true for every key.
vi.mock("@/features/auth/use.permissions", () => {
    const every = () => true;
    return { usePermissions: () => ({ perms: [], isSuperAdmin: true, has: every, hasAny: every, hasAll: every, hasScoped: every }) };
});

vi.mock("@tanstack/react-router", () => ({
    Link: ({ to, children, ...rest }: { to: string; children: ReactNode }) => <a href={to} {...rest}>{children}</a>,
}));

import { RecommendationUnitPanel } from "@/features/forecast/recommendation/components/recommendation-unit-panel";
import { RmSignOff } from "@/features/forecast/rm/components/rm-sign-off";
import { WIRE_WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";
import { blocker, legacyUnit, RM_UNIT } from "./unit-panel.fixtures";

const FINGERPRINT = "9".repeat(64);
const signOffWire = {
    ...WIRE_WORKFLOW_FIELDS, stage: "DIRILIS", status: "VALID", fingerprint: FINGERPRINT, signer_name: "Nama A", signer_email: "a@x.id",
    signature_url: null, signed_at: "2026-11-23T03:15:00.000Z", approvers: [], all_approved: true,
    approver_sign_off: { signer_name: "Nama E", signature_url: null, signed_at: "2026-11-25T03:00:00.000Z" },
};

const REMOVED_CONTROLS = [
    /approve/i, /setuju/i, /koreksi/i, /correction/i, /tanda tangan$/i, /^tanda tangani/i, /^tanda tangan unit/i, /^tandatangani/i, /^ttd/i,
    /sign/i, /cabut/i, /revoke/i, /batalkan tanda tangan/i, /^ketahui/i, /diketahui$/i,
];

function renderFinishedLegacyPanel() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
        <JotaiProvider store={createStore()}>
            <QueryClientProvider client={client}>
                <RecommendationUnitPanel
                    unit={RM_UNIT}
                    renderLegacy={() => <RmSignOff group="FFO" month={RM_UNIT.month} year={RM_UNIT.year} />}
                />
            </QueryClientProvider>
        </JotaiProvider>,
    );
}

beforeEach(() => {
    api.apiFetch.mockReset();
    api.apiFetch.mockImplementation(async (path: string) => {
        if (path === "/forecast/recommendation/unit") {
            return legacyUnit(true, { blockers: [blocker({ cause: "LEGACY_FINISHED", owners: ["PURCHASE", "PPIC"], action: "NO_ACTION" })] });
        }
        if (path === "/forecast/rm/sign-off") return signOffWire;
        return {};
    });
});
afterEach(cleanup);

describe("finished legacy unit, real legacy panel (BR12, BR14, D13, D15)", () => {
    test("a holder of every key and a system account see the label, the read-only boxes, and no removed control", async () => {
        renderFinishedLegacyPanel();

        expect(await screen.findByText("Alur lama")).toBeTruthy();
        expect(await screen.findByText("Nama A")).toBeTruthy();
        expect(screen.getByText("Nama E")).toBeTruthy();
        expect(screen.getByRole("region", { name: "Tanda tangan" })).toBeTruthy();
        expect(screen.getByRole("alert").textContent).toContain("Unit lama sudah selesai. Tidak ada aksi lagi.");

        // The read-only view has no button, no link to the candidates page, and no dialog at all.
        for (const name of REMOVED_CONTROLS) {
            expect(screen.queryByRole("button", { name }), `button ${String(name)}`).toBeNull();
            expect(screen.queryByRole("menuitem", { name }), `menuitem ${String(name)}`).toBeNull();
            expect(screen.queryByRole("link", { name }), `link ${String(name)}`).toBeNull();
        }
        expect(screen.queryAllByRole("button")).toHaveLength(0);
        expect(screen.queryByRole("dialog")).toBeNull();
    });
});

/** @vitest-environment jsdom */
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));
vi.mock("@/features/inventory/rm/import/use.import", () => ({
    useRMImportActions: () => ({ preview: {}, execute: {}, invalidateRM: vi.fn() }),
    useRMImportPreview: () => ({}),
    useRMImportStatus: () => ({}),
}));
import { RMImportWizard } from "@/features/inventory/rm/import/components";
it("shows CSV rules before file selection", () => {
    render(<RMImportWizard />);
    expect(getComputedStyle(screen.getByText("Aturan file CSV")).visibility).toBe("visible");
});

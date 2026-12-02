/** @vitest-environment jsdom */
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));
vi.mock("@/features/suppliers/import/use.import", () => ({
    useSupplierImportActions: () => ({ preview: {}, execute: {}, invalidateSuppliers: vi.fn() }),
    useSupplierImportPreview: () => ({}),
    useSupplierImportStatus: () => ({}),
}));
import { SupplierImportWizard } from "@/features/suppliers/import/components";
it("shows CSV rules before file selection", () => {
    render(<SupplierImportWizard />);
    expect(getComputedStyle(screen.getByText("Aturan file CSV")).visibility).toBe("visible");
});

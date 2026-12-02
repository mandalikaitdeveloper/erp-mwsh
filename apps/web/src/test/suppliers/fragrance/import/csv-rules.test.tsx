/** @vitest-environment jsdom */
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));
vi.mock("@/features/suppliers/fragrance/import/use.import", () => ({
    useFragranceImportActions: () => ({ preview: {}, execute: {}, invalidateFragrance: vi.fn() }),
    useFragranceImportPreview: () => ({}),
    useFragranceImportStatus: () => ({}),
}));
import { FragranceImportWizard } from "@/features/suppliers/fragrance/import/components";
it("shows CSV rules before file selection", () => {
    render(<FragranceImportWizard />);
    expect(getComputedStyle(screen.getByText("Aturan file CSV")).visibility).toBe("visible");
});

/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { apiFetch } from "@/lib/api";
import { RmCandidatesList } from "@/features/purchase/po/candidates/components/candidates-list";
import { useFragranceRmCandidates } from "@/features/purchase/po/candidates/use.candidates";
import { PERMISSIONS } from "@/shared/permissions";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));
const apiFetchMock = vi.mocked(apiFetch);
function Wrapper({ children }: { children: ReactNode }) { return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>; }
function Panel() { const query = useFragranceRmCandidates(8, 2026); return <RmCandidatesList title="RM Fragrance Perlu Diorder" subtitle="RM fragrance dengan Work Order disetujui periode berjalan." data={query.data} isLoading={query.isLoading} isError={query.isError} refetch={() => { void query.refetch(); }} readPerm={PERMISSIONS.purchase.candidatesFragranceRead} createPerm={PERMISSIONS.purchase.candidatesFragranceCreate} />; }
beforeEach(() => apiFetchMock.mockReset());
describe("RmCandidatesList", () => {
    test("renders bucket rows and supplier", async () => { apiFetchMock.mockResolvedValueOnce([{ rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG", month: 8, year: 2026, approved_qty: 120, supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL" }]); render(<Panel />, { wrapper: Wrapper }); expect(await screen.findByText("RM A")).toBeDefined(); expect(screen.getByText(/Supplier A/)).toBeDefined(); });
    test("calls fragrance endpoint", async () => { apiFetchMock.mockResolvedValueOnce([]); render(<Panel />, { wrapper: Wrapper }); await screen.findByText(/tidak ada rm/i); expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/fragrance", { searchParams: { month: 8, year: 2026 } }); });
    test("renders error retry", async () => { apiFetchMock.mockRejectedValueOnce(new Error("network")); render(<Panel />, { wrapper: Wrapper }); expect(await screen.findByRole("button", { name: /coba lagi/i })).toBeDefined(); });
    test("renders title, subtitle, and explicit empty state", async () => { apiFetchMock.mockResolvedValueOnce([]); render(<Panel />, { wrapper: Wrapper }); expect(screen.getByRole("heading", { name: "RM Fragrance Perlu Diorder" })).toBeDefined(); expect(screen.getByText("RM fragrance dengan Work Order disetujui periode berjalan.")).toBeDefined(); expect(await screen.findByText(/tidak ada rm/i)).toBeDefined(); });
    test("labels each row detail action", async () => { apiFetchMock.mockResolvedValueOnce([{ rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG", month: 8, year: 2026, approved_qty: 120, supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL" }]); render(<Panel />, { wrapper: Wrapper }); expect(await screen.findByRole("button", { name: "Detail RM A" })).toBeDefined(); });
    test("retry action refetches the query", async () => { apiFetchMock.mockRejectedValueOnce(new Error("network")); render(<Panel />, { wrapper: Wrapper }); const retry = await screen.findByRole("button", { name: /coba lagi/i }); fireEvent.click(retry); expect(apiFetchMock).toHaveBeenCalledTimes(2); });
});

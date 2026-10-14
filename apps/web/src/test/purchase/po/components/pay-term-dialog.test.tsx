// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { PayTermDialog } from "@/features/purchase/po/components/term-documents/pay-term-dialog";

const grants = new Set<string>();
vi.mock("@/features/auth/use.permissions", () => ({
  usePermissions: () => ({ has: (key: string) => grants.has(key), hasAny: () => false, hasAll: () => false }),
}));
vi.mock("@/features/purchase/po/use.po", () => ({
  useActionPurchaseOrderPayTerm: () => ({ payTerm: { mutate: vi.fn(), isPending: false } }),
  useActionPurchaseOrderTermDocument: () => ({ upload: { mutate: vi.fn(), isPending: false } }),
}));

const term = {
  slug: "term-a", percent_of_total: 100, amount: 1000, amount_idr: 1000,
  due_date: new Date("2026-09-01T00:00:00.000Z"), status: "UNPAID" as const, paid_at: null,
};
const renderDialog = () => render(
  <PayTermDialog open onOpenChange={vi.fn()} poSlug="po-a" version={3} term={term} index={0} currency="IDR" documentPermission="purchase:po:local:document" />,
);

describe("PayTermDialog document section", () => {
  test("hides the optional document step from a user who can pay but cannot manage documents", () => {
    grants.clear();
    grants.add("purchase:po:local:pay");
    renderDialog();
    expect(screen.queryByText("Dokumen (opsional)")).toBeNull();
    expect(screen.queryByRole("button", { name: "Pilih file" })).toBeNull();
    expect(screen.getByRole("button", { name: "Tandai Lunas" })).toBeDefined();
  });

  test("shows the optional document step when the user also holds the document permission", () => {
    grants.clear();
    grants.add("purchase:po:local:pay");
    grants.add("purchase:po:local:document");
    renderDialog();
    expect(screen.getByText("Dokumen (opsional)")).toBeDefined();
    expect(screen.getByRole("button", { name: "Pilih file" })).toBeDefined();
  });
});

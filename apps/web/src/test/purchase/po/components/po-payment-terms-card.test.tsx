// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { POPaymentTermsCard } from "@/features/purchase/po/components/po-payment-terms-card";

vi.mock("@/features/auth/use.permissions", () => ({
  usePermissions: () => ({ has: () => true, hasAny: () => true, hasAll: () => true }),
}));

const term = {
  slug: "term-a",
  percent_of_total: 100,
  amount: 1000,
  amount_idr: 1000,
  due_date: new Date("2026-09-01T00:00:00.000Z"),
  status: "UNPAID" as const,
  paid_at: null,
};

describe("POPaymentTermsCard", () => {
  test("does not expose payment actions when the PO status is not mutable", () => {
    render(
      <POPaymentTermsCard
        terms={[term]}
        currency="IDR"
        paymentActionsEnabled={false}
        paymentPermission="purchase:po:local:pay"
        documentActionsEnabled={false}
        documentPermission="purchase:po:local:document"
        poSlug="po-a"
        onPay={vi.fn()}
        onUnpay={vi.fn()}
        onAddDocument={vi.fn()}
        isPaying={false}
        isUnpaying={false}
      />,
    );
    expect(screen.queryByRole("button", { name: "Bayar" })).toBeNull();
  });

  test("exposes payment actions when the PO status is mutable and permission is present", () => {
    render(
      <POPaymentTermsCard
        terms={[term]}
        currency="IDR"
        paymentActionsEnabled
        paymentPermission="purchase:po:local:pay"
        documentActionsEnabled={false}
        documentPermission="purchase:po:local:document"
        poSlug="po-a"
        onPay={vi.fn()}
        onUnpay={vi.fn()}
        onAddDocument={vi.fn()}
        isPaying={false}
        isUnpaying={false}
      />,
    );
    expect(screen.getByRole("button", { name: "Bayar" })).toBeDefined();
  });
});

// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IssuanceShell } from "@/features/inventory/issuance/components/issuance-shell";

vi.mock("@/features/auth/use.permissions", () => ({
  usePermissions: () => ({ has: () => true, hasAny: () => true, hasAll: () => true }),
}));

describe("IssuanceShell", () => {
  afterEach(cleanup);

  it("renders child content inside the shared workspace", () => {
    render(<IssuanceShell><div>Domain content</div></IssuanceShell>);
    expect(screen.getByText("Domain content")).toBeTruthy();
  });

  it("has an accessible content section", () => {
    render(<IssuanceShell><div>hello</div></IssuanceShell>);
    expect(screen.getByRole("region", { name: "Issuance content" })).toBeTruthy();
  });
});

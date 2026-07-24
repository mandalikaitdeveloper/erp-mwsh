// @vitest-environment jsdom
import type { AnchorHTMLAttributes, ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IssuanceShell } from "@/features/inventory/issuance/components/issuance-shell";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";

let pathname = "/inventory/issuance/fg";
let permissions: PermissionKey[] = [];

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { children: ReactNode; to: string }) => (
    <a href={to} {...props}>{children}</a>
  ),
  useRouterState: ({ select }: { select: (state: { location: { pathname: string } }) => string }) =>
    select({ location: { pathname } }),
}));

vi.mock("@/features/auth/use.permissions", () => ({
  usePermissions: () => ({
    perms: permissions,
    isSuperAdmin: false,
    has: (key: PermissionKey) => permissions.includes(key),
    hasAny: (keys: PermissionKey[]) => keys.some((key) => permissions.includes(key)),
    hasAll: (keys: PermissionKey[]) => keys.every((key) => permissions.includes(key)),
  }),
}));

describe("IssuanceShell", () => {
  beforeEach(() => {
    pathname = "/inventory/issuance/fg";
    permissions = [];
  });

  afterEach(cleanup);

  it("shows only the Finished Good tab for an FG reader", () => {
    permissions = [PERMISSIONS.inventory.fgIssuanceRead];

    render(<IssuanceShell><div>FG workspace</div></IssuanceShell>);

    expect(screen.getByRole("link", { name: "Finished Good" }).getAttribute("href")).toBe("/inventory/issuance/fg");
    expect(screen.queryByRole("link", { name: "Raw Material" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Channel" })).toBeNull();
  });

  it("shows RM only to an RM reader and marks it active from the pathname", () => {
    pathname = "/inventory/issuance/rm";
    permissions = [PERMISSIONS.inventory.rmIssuanceRead];

    render(<IssuanceShell><div>RM workspace</div></IssuanceShell>);

    const rmTab = screen.getByRole("link", { name: "Raw Material" });
    expect(rmTab.getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("link", { name: "Finished Good" })).toBeNull();
  });

  it("shows Channel only with the neutral channel-manage permission", () => {
    pathname = "/inventory/issuance/channels";
    permissions = [PERMISSIONS.inventory.issuanceChannelManage];

    render(<IssuanceShell><div>Channel workspace</div></IssuanceShell>);

    const channelTab = screen.getByRole("link", { name: "Channel" });
    expect(channelTab.getAttribute("href")).toBe("/inventory/issuance/channels");
    expect(channelTab.getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("link", { name: "Finished Good" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Raw Material" })).toBeNull();
  });

  it("renders child content inside the shared workspace", () => {
    permissions = [PERMISSIONS.inventory.fgIssuanceRead];

    render(<IssuanceShell><div>Domain content</div></IssuanceShell>);

    expect(screen.getByText("Domain content")).toBeTruthy();
  });
});

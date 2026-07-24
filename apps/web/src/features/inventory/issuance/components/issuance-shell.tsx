import type { ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Boxes, RadioTower, Recycle } from "lucide-react";
import { usePermissions } from "@/features/auth/use.permissions";
import { cn } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";

interface IssuanceShellProps {
  children: ReactNode;
}

const tabClassName =
  "inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-md border border-transparent px-3 py-2 text-xs font-bold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:px-4 sm:text-sm";

export function IssuanceShell({ children }: IssuanceShellProps) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { has } = usePermissions();
  const tabs = [
    {
      label: "Finished Good",
      to: "/inventory/issuance/fg",
      icon: Boxes,
      visible: has(PERMISSIONS.inventory.fgIssuanceRead),
    },
    {
      label: "Raw Material",
      to: "/inventory/issuance/rm",
      icon: Recycle,
      visible: has(PERMISSIONS.inventory.rmIssuanceRead),
    },
    {
      label: "Channel",
      to: "/inventory/issuance/channels",
      icon: RadioTower,
      visible: has(PERMISSIONS.inventory.issuanceChannelManage),
    },
  ] as const;

  return (
    <div className="flex w-full flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="bg-linear-to-r from-primary to-primary/60 bg-clip-text text-2xl font-bold tracking-tight text-transparent md:text-[28px]">
          Issuance
        </h1>
        <p className="text-sm text-muted-foreground">
          Kelola pengeluaran finished good dan raw material dalam satu workspace.
        </p>
      </header>

      <nav
        aria-label="Issuance workspace"
        className="flex w-full gap-1 overflow-x-auto rounded-md border border-border bg-background p-1"
      >
        {tabs.filter((tab) => tab.visible).map((tab) => {
          const active = pathname === tab.to || pathname.startsWith(`${tab.to}/`);
          const Icon = tab.icon;
          return (
            <Link
              key={tab.to}
              to={tab.to}
              aria-current={active ? "page" : undefined}
              className={cn(
                tabClassName,
                active && "border-primary/20 bg-primary/10 text-foreground",
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {tab.label}
            </Link>
          );
        })}
      </nav>

      <section className="min-w-0" aria-label="Issuance content">
        {children}
      </section>
    </div>
  );
}

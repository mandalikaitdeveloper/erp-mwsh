import type { ReactNode } from "react";

interface IssuanceShellProps {
  children: ReactNode;
}

export function IssuanceShell({ children }: IssuanceShellProps) {
  return (
    <div className="flex w-full flex-col gap-5">
      <section className="min-w-0" aria-label="Issuance content">
        {children}
      </section>
    </div>
  );
}

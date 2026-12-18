import type { ReactNode } from "react";

interface IssuanceShellProps {
  children: ReactNode;
}

export function IssuanceShell({ children }: IssuanceShellProps) {
  return (
    <div className="flex w-full flex-col gap-5">
      {/* <header className="flex flex-col gap-1">
        <h1 className="bg-linear-to-r from-primary to-primary/60 bg-clip-text text-2xl font-bold tracking-tight text-transparent md:text-[28px]">
          Issuance
        </h1>
        <p className="text-sm text-muted-foreground">
          Kelola pengeluaran finished good dan raw material dalam satu workspace.
        </p>
      </header> */}

      <section className="min-w-0" aria-label="Issuance content">
        {children}
      </section>
    </div>
  );
}

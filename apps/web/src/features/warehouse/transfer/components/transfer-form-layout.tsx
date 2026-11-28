import type { ReactNode } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

interface PageProps {
  /** A `Link` to the screen the user came from. The caller owns the typed route. */
  backLink: ReactNode;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}

/** Object page in edit mode (floorplans.md): back link, one `h1`, then form groups. */
export function TransferFormPage({ backLink, title, description, children }: PageProps) {
  return (
    <div className="flex w-full min-w-0 flex-col gap-5">
      <header className="flex flex-col gap-1">
        <span className="w-fit">{backLink}</span>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </header>
      {children}
    </div>
  );
}

interface SectionProps {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}

/** One form group: a titled card with an optional action at the right of the title. */
export function TransferFormSection({ title, action, children }: SectionProps) {
  return (
    <Card className="gap-0 rounded-md border-border py-0 shadow-none">
      <CardHeader className="border-b border-border p-4">
        <div className="flex min-h-8 items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          {action}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 p-4">{children}</CardContent>
    </Card>
  );
}

import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";

type PoFormSectionProps = { id: string; title: string; count?: number; action?: ReactNode; children: ReactNode };

export function PoFormSection({ id, title, count, action, children }: PoFormSectionProps) {
    return (
        <Card id={id} role="region" aria-labelledby={`${id}-title`} tabIndex={-1}
            style={{ scrollMarginTop: "calc(var(--object-page-header-h, 9rem) + 1rem)" }}
            className="min-w-0 gap-0 py-0 shadow-none">
            <div className="flex min-h-14 flex-wrap items-center gap-2 border-b border-muted px-4 py-1.5 md:px-5">
                <h2 id={`${id}-title`} className="text-base font-semibold md:text-lg">{title}</h2>
                {count !== undefined && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-primary">{count}</span>}
                {action && <div className="ml-auto">{action}</div>}
            </div>
            <CardContent className="flex min-w-0 flex-col gap-4 p-4 md:px-5">
                {children}
            </CardContent>
        </Card>
    );
}

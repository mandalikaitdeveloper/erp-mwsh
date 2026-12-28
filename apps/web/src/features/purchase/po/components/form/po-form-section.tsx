import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";

type PoFormSectionProps = { id: string; title: string; children: ReactNode };

/** One section of the object page (BR7, DS-F03): a heading and its fields. The sections stack on one page and never nest a dialog. */
export function PoFormSection({ id, title, children }: PoFormSectionProps) {
    return (
        <Card id={id} role="region" aria-labelledby={`${id}-title`} className="rounded-md border-border shadow-none">
            <CardContent className="flex flex-col gap-4 p-4 md:p-6">
                <h2 id={`${id}-title`} className="text-base font-bold text-foreground">{title}</h2>
                {children}
            </CardContent>
        </Card>
    );
}

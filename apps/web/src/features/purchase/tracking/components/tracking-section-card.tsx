import type { ReactNode } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

type Props = {
    label: ReactNode;
    action?: ReactNode;
    children: ReactNode;
    contentClassName?: string;
    compact?: boolean;
};

/** PO Delivery retains the original spacing of its shared item and change sections. */
export function TrackingSectionCard({ label, action, children, contentClassName, compact = true }: Props) {
    return (
        <Card className={compact ? "min-w-0 gap-0 py-0 shadow-none" : "rounded-md border-border shadow-none"}>
            <CardHeader className={compact ? "flex min-h-14 flex-row flex-wrap items-center justify-between gap-2 border-b px-3 py-1 sm:px-5 [.border-b]:pb-1" : undefined}>
                <h2 className={compact ? "text-base font-semibold md:text-lg" : "text-sm font-bold text-foreground"}>{label}</h2>
                {action}
            </CardHeader>
            <CardContent className={contentClassName}>{children}</CardContent>
        </Card>
    );
}

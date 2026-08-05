import type { LucideIcon } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface PanelLoadingProps {
    icon: LucideIcon;
    title: string;
    description: string;
}

/**
 * Panel-level skeleton for the initial panel load (design §12.6). Background
 * refetches never render this state — the query only reports `isLoading` when
 * no data exists yet, so mounted content is never replaced.
 */
export function PanelLoading({ icon: Icon, title, description }: PanelLoadingProps) {
    return (
        <Card className="rounded-md border-border shadow-none">
            <CardHeader className="flex flex-row items-center gap-3 p-6">
                <div className="rounded-md bg-primary/10 p-2.5">
                    <Icon className="size-5 text-primary" />
                </div>
                <div>
                    <div className="text-base font-bold text-foreground">{title}</div>
                    <p className="text-[11px] text-muted-foreground">{description}</p>
                </div>
            </CardHeader>
            <CardContent className="border-t border-border p-6">
                <div className="flex flex-col gap-3">
                    <Skeleton className="h-9 w-full" />
                    <Skeleton className="h-9 w-full" />
                    <Skeleton className="h-9 w-2/3" />
                </div>
            </CardContent>
        </Card>
    );
}

interface PanelErrorProps {
    icon: LucideIcon;
    title: string;
    description: string;
    message: string;
}

export function PanelError({ icon: Icon, title, description, message }: PanelErrorProps) {
    return (
        <Card className="rounded-md border-border shadow-none">
            <CardHeader className="flex flex-row items-center gap-3 p-6">
                <div className="rounded-md bg-primary/10 p-2.5">
                    <Icon className="size-5 text-primary" />
                </div>
                <div>
                    <div className="text-base font-bold text-foreground">{title}</div>
                    <p className="text-[11px] text-muted-foreground">{description}</p>
                </div>
            </CardHeader>
            <CardContent className="border-t border-border p-6">
                <p className="text-sm text-destructive">{message}</p>
            </CardContent>
        </Card>
    );
}

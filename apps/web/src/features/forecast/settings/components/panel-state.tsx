import { RotateCcw, type LucideIcon } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
    onRetry: () => void;
    isRetrying: boolean;
}

/**
 * Panel-level query error with an explicit retry action (design §12.6). The
 * panel chrome (icon/title) stays mounted so the selected workspace section is
 * preserved while the user retries the failed query.
 */
export function PanelError({ icon: Icon, title, description, message, onRetry, isRetrying }: PanelErrorProps) {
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
                <div className="flex flex-col items-start gap-3">
                    <p className="text-sm text-destructive">{message}</p>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={onRetry}
                        disabled={isRetrying}
                        className="h-8 text-xs"
                    >
                        <RotateCcw className="mr-1 size-3.5" />
                        {isRetrying ? "Memuat ulang..." : "Coba Lagi"}
                    </Button>
                </div>
            </CardContent>
        </Card>
    );
}

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

interface Props {
    isLoading: boolean;
    isError: boolean;
    onRetry: () => void;
    children: ReactNode;
}

/** Loading and error states of a detail tab (FU04). The empty state belongs to each tab. */
export function TabState({ isLoading, isError, onRetry, children }: Props) {
    if (isError) {
        return (
            <div role="alert" className="flex flex-col items-center gap-3 py-10 text-center">
                <p className="text-sm font-bold text-foreground">Data gagal dimuat</p>
                <Button size="sm" variant="outline" onClick={onRetry}>
                    Coba lagi
                </Button>
            </div>
        );
    }
    if (isLoading) {
        return (
            <div className="flex flex-col gap-3" aria-busy="true">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-32 w-full" />
            </div>
        );
    }
    return <>{children}</>;
}

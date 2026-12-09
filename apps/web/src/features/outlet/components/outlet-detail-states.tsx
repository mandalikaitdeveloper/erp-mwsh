import { Link } from "@tanstack/react-router";
import { AlertTriangle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api";

export function OutletDetailPending() {
    return (
        <div className="flex flex-col gap-5">
            <div className="h-4 w-32 bg-muted rounded animate-pulse" />
            <Card className="rounded-md border-border shadow-none">
                <CardContent className="p-6">
                    <div className="h-6 w-1/3 bg-muted rounded animate-pulse" />
                </CardContent>
            </Card>
        </div>
    );
}

export function OutletDetailError({ error }: { error: unknown }) {
    const notFound = error instanceof ApiClientError && error.status === 404;
    return (
        <div className="flex flex-col items-center justify-center gap-3 py-24">
            <AlertTriangle className="h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-bold text-foreground">
                {notFound ? "Outlet tidak ditemukan" : "Gagal memuat data outlet"}
            </p>
            <Button asChild variant="outline" size="sm">
                <Link to="/outlet">Kembali ke Daftar</Link>
            </Button>
        </div>
    );
}

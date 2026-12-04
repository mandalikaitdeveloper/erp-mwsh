import { Link } from "@tanstack/react-router";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function StockOpnameDetailLoading() {
    return (
        <div className="flex w-full flex-col gap-5">
            <Skeleton className="h-4 w-36" />
            <Card className="rounded-md border-border shadow-none">
                <CardContent className="flex flex-col gap-3 p-6">
                    <Skeleton className="h-7 w-64" />
                    <Skeleton className="h-4 w-48" />
                </CardContent>
            </Card>
        </div>
    );
}

export function StockOpnameDetailNotFound() {
    return (
        <div className="flex w-full flex-col gap-4">
            <Link
                to="/warehouse/stock-opname"
                className="inline-flex w-fit items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground"
            >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Kembali ke Daftar
            </Link>
            <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                <AlertTitle>Stock opname tidak ditemukan</AlertTitle>
                <AlertDescription>
                    Dokumen tidak tersedia atau berada di luar cakupan gudang Anda.
                </AlertDescription>
            </Alert>
        </div>
    );
}

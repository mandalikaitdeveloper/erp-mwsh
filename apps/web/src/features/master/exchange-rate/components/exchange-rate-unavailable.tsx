import { AlertTriangle, RefreshCw } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { useActionRefreshExchangeRates } from "../use.exchange-rate";

/** Page status when no rate is stored yet (GET answers 503). Only a refresh holder can fetch now. */
export function ExchangeRateUnavailable() {
    const refresh = useActionRefreshExchangeRates();

    return (
        <Alert>
            <AlertTriangle />
            <AlertTitle>Data kurs belum tersedia</AlertTitle>
            <AlertDescription>
                <p>Kurs Bank Indonesia diambil otomatis pukul 08:15 WIB pada hari kerja.</p>
                <Can perm={PERMISSIONS.master.exchangeRateRefresh}>
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="mt-2"
                        disabled={refresh.isPending}
                        onClick={() => refresh.mutate()}
                    >
                        <RefreshCw className={refresh.isPending ? "animate-spin" : undefined} />
                        Perbarui kurs
                    </Button>
                </Can>
            </AlertDescription>
        </Alert>
    );
}

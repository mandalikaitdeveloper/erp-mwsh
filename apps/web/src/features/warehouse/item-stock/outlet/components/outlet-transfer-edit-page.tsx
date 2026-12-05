import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useTransferDetail } from "@/features/warehouse/transfer/use.transfer";
import { transferDirection } from "../outlet-transfer-view";
import { OutletTransferForm } from "./outlet-transfer-form";

/** "Ubah Retur": loads the transfer, then shows the form. Only a Retur draft changes (BR78); the server checks it again. */
export function OutletTransferEditPage({ slug }: { slug: string }) {
    const query = useTransferDetail(slug);
    if (query.isPending) return <Skeleton aria-label="Memuat transfer" className="h-96 w-full" />;
    if (query.isError || !query.data) {
        return (
            <Alert variant="destructive">
                <AlertDescription>Data transfer gagal dimuat. Periksa koneksi, lalu coba lagi.</AlertDescription>
                <Button type="button" variant="outline" onClick={() => void query.refetch()}>Coba Lagi</Button>
            </Alert>
        );
    }
    if (transferDirection(query.data) !== "RETURN" || query.data.status !== "DRAFT") {
        return <Alert><AlertDescription>Hanya draft retur yang bisa diubah.</AlertDescription></Alert>;
    }
    return <OutletTransferForm transfer={query.data} />;
}

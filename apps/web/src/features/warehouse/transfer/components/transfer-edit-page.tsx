import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useTransferDetail } from "../use.transfer";
import { usePageTitle } from "@/components/providers/page-title";
import { TransferForm } from "./transfer-form";

interface Props { slug: string }

export function TransferEditPage({ slug }: Props) {
  const transfer = useTransferDetail(slug);
  usePageTitle(transfer.data ? `Ubah Transfer Stok: ${transfer.data.document_number}` : "Ubah Transfer Stok");
  if (transfer.isPending) return <Skeleton className="h-96 w-full" />;
  if (transfer.isError || !transfer.data) return <Alert variant="destructive"><AlertDescription>Data transfer stok gagal dimuat. Periksa koneksi, lalu coba lagi.</AlertDescription><Button type="button" variant="outline" onClick={() => void transfer.refetch()}>Coba Lagi</Button></Alert>;
  return <TransferForm transfer={transfer.data} />;
}

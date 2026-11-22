import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useTransferDetail } from "../use.transfer";
import { TransferForm } from "./transfer-form";

interface Props { slug: string }

export function TransferEditPage({ slug }: Props) {
  const transfer = useTransferDetail(slug);
  if (transfer.isPending) return <Skeleton className="h-96 w-full" />;
  if (transfer.isError || !transfer.data) return <Alert variant="destructive"><AlertDescription>Gagal memuat transfer. Coba lagi.</AlertDescription><Button type="button" variant="outline" onClick={() => void transfer.refetch()}>Coba lagi</Button></Alert>;
  return <TransferForm transfer={transfer.data} />;
}

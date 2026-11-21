import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useTransferDetail, useTransferPrepare, useTransferRequestSend } from "../use.transfer";

export function TransferPrepare({ slug }: { slug: string }) {
  const navigate = useNavigate();
  const detail = useTransferDetail(slug);
  const transfer = detail.data;
  const prepare = useTransferPrepare(slug);
  const requestSend = useTransferRequestSend(slug);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const items = transfer?.items ?? [];
  const prepared = items.map((item) => ({ line_id: item.id, prepared_qty: quantities[item.id] ?? item.prepared_qty }));
  const submit = async (action: "save" | "request") => {
    const result = action === "save"
      ? await prepare.mutateAsync({ items: prepared, expected_version: transfer?.version })
      : await requestSend.mutateAsync({ items: prepared, expected_version: transfer?.version });
    await navigate({ to: "/warehouse/transfer/$slug", params: { slug: result.slug } });
  };
  if (!transfer) return <p>Memuat persiapan...</p>;
  const rejected = transfer.timeline?.find((event) => event.action.includes("REJECT"));
  return <Card><CardHeader><h1 className="text-xl font-bold">Siapkan Barang: {transfer.document_number}</h1><p>{transfer.source_warehouse.name} → {transfer.destination_warehouse.name}</p></CardHeader><CardContent>
    {rejected?.reason && <Alert><AlertDescription>Persetujuan ditolak: {rejected.reason}</AlertDescription></Alert>}
    <div className="my-4 grid grid-cols-4 gap-3 text-xs font-bold"><span>Barang</span><span>Kondisi</span><span>Jumlah packing list</span><span>Jumlah disiapkan</span></div>
    {items.map((item) => <div key={item.id} className="grid grid-cols-4 items-center gap-3 border-t border-border py-3 text-sm"><span>{item.item.name}</span><span>{item.stock_condition === "GOOD" ? "Baik" : "Reject"}</span><span>{item.requested_qty}</span><Input aria-label={`Jumlah disiapkan ${item.item.name}`} type="number" min="0" max={item.requested_qty} step={transfer.entity_type === "FG" ? 1 : 0.01} value={quantities[item.id] ?? item.prepared_qty} onChange={(event) => setQuantities((current) => ({ ...current, [item.id]: Number(event.target.value) }))} /></div>)}
    <div className="mt-6 flex justify-end gap-2"><Button variant="outline" onClick={() => navigate({ to: "/warehouse/transfer/$slug", params: { slug } })}>Batal</Button><Can perm={PERMISSIONS.warehouse.transferPrepare}><Button variant="outline" disabled={prepare.isPending || requestSend.isPending} onClick={() => void submit("save")}>Simpan Persiapan</Button><Button disabled={prepare.isPending || requestSend.isPending} onClick={() => void submit("request")}>Simpan dan Ajukan</Button></Can></div>
  </CardContent></Card>;
}

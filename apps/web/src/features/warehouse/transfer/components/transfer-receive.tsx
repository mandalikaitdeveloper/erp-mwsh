import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useTransferDetail, useTransferReceive } from "../use.transfer";

export function TransferReceive({ slug }: { slug: string }) {
  const navigate = useNavigate();
  const detail = useTransferDetail(slug);
  const transfer = detail.data;
  const receive = useTransferReceive(slug);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [reason, setReason] = useState("");
  if (!transfer) return <p>Memuat penerimaan...</p>;
  const save = async () => {
    const result = await receive.mutateAsync({ items: (transfer.items ?? []).map((item) => ({ line_id: item.id, qty: quantities[item.id] ?? 0 })), expected_version: transfer.version });
    await navigate({ to: "/warehouse/transfer/$slug", params: { slug: result.slug } });
  };
  return <Card><CardHeader><h1 className="text-xl font-bold">Catat Penerimaan: {transfer.document_number}</h1><p>{transfer.source_warehouse.name} → {transfer.destination_warehouse.name}</p></CardHeader><CardContent>
    <div className="my-4 grid grid-cols-5 gap-3 text-xs font-bold"><span>Barang</span><span>Kondisi</span><span>Dikirim</span><span>Sisa</span><span>Jumlah diterima</span></div>
    {(transfer.items ?? []).map((item) => <div key={item.id} className="grid grid-cols-5 items-center gap-3 border-t border-border py-3 text-sm"><span>{item.item.name}</span><span>{item.stock_condition === "GOOD" ? "Baik" : "Reject"}</span><span>{item.sent_qty}</span><span>{item.free_qty}</span><Input aria-label={`Jumlah diterima ${item.item.name}`} type="number" min="0" max={item.free_qty} step={transfer.entity_type === "FG" ? 1 : 0.01} value={quantities[item.id] ?? 0} onChange={(event) => setQuantities((current) => ({ ...current, [item.id]: Number(event.target.value) }))} /></div>)}
    <label className="my-4 block text-xs font-bold">Catatan pemeriksaan<Textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} /></label>
    <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => navigate({ to: "/warehouse/transfer/$slug", params: { slug } })}>Batal</Button><Can perm={PERMISSIONS.warehouse.transferReceive}><Button disabled={receive.isPending} onClick={() => void save()}>Simpan Penerimaan</Button></Can></div>
  </CardContent></Card>;
}

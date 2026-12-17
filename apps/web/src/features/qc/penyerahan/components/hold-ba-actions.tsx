import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Download, Eye, Upload } from "lucide-react";
import type { ResponseQCPenyerahanLotDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useBaUpload } from "@/features/qc/incoming/components/ba-upload-provider";
import { baHoldOfRow } from "../penyerahan-hold";
import { useActionBaPrint } from "../use.penyerahan";
import { BaFilesDialog } from "./ba-files-dialog";
import { LotReportsMenu } from "./lot-reports-menu";

const action = "max-sm:h-11";

type HoldBaActionsProps = { row: ResponseQCPenyerahanLotDTO };

/** The actions of a lot on HOLD: its reports, its Berita Acara, and the way to its follow-up (BR14). */
export function HoldBaActions({ row }: HoldBaActionsProps) {
  const { has } = usePermissions();
  const { printBa, isPending } = useActionBaPrint();
  const upload = useBaUpload();
  const [files, setFiles] = useState(false);
  const hold = row.hold;
  if (!hold || !has(PERMISSIONS.qc.incomingRead)) return null;
  const uploaded = hold.ba_file_count > 0;
  const target = baHoldOfRow(row);
  return (
    <div className="flex flex-col items-start gap-1 sm:w-60">
      <div className="flex flex-wrap gap-2">
        <LotReportsMenu row={row} />
        <Button type="button" variant="outline" size="sm" className={action} disabled={isPending} aria-label={`Unduh BA ${row.lot_code}`} onClick={() => void printBa(row)}>
          <Download className="size-3.5" aria-hidden /> Unduh BA
        </Button>
        {uploaded && (
          <Button type="button" variant="outline" size="sm" className={action} aria-label={`Lihat BA ${row.lot_code}`} onClick={() => setFiles(true)}>
            <Eye className="size-3.5" aria-hidden /> Lihat BA
          </Button>
        )}
        {!uploaded && target && has(PERMISSIONS.qc.incomingDecide) && (
          <Button type="button" variant="outline" size="sm" className={action} aria-label={`Unggah BA ${row.lot_code}`} onClick={() => upload.open(target)}>
            <Upload className="size-3.5" aria-hidden /> Unggah BA
          </Button>
        )}
      </div>
      <p className="whitespace-normal text-xs text-muted-foreground">
        {uploaded && "BA sudah diunggah. "}<Link to="/qc/incoming/$slug" params={{ slug: row.incoming.slug }} className="text-info hover:underline">Buka Tindak Lanjut Hold</Link>
      </p>
      {files && <BaFilesDialog row={row} hold={hold} onClose={() => setFiles(false)} />}
    </div>
  );
}

import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Download, Eye, Upload } from "lucide-react";
import type { ResponseQCPenyerahanLotDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { DecisionBaUploadDialog } from "../../incoming/components/decision-ba-upload-dialog";
import { baHoldOfRow } from "../penyerahan-hold";
import { useActionBaPrint } from "../use.penyerahan";
import { BaFilesDialog } from "./ba-files-dialog";

const action = "max-sm:h-11";

/** The actions of a lot on HOLD: only its Berita Acara (BR14). */
export function HoldBaActions({ row }: { row: ResponseQCPenyerahanLotDTO }) {
  const { has } = usePermissions();
  const { printBa, isPending } = useActionBaPrint();
  const [open, setOpen] = useState<"upload" | "files" | null>(null);
  // The upload keeps its HOLD through a refresh that ends it, so the answer still shows.
  const [target, setTarget] = useState<ReturnType<typeof baHoldOfRow>>(null);
  const hold = row.hold;
  if (!hold || !has(PERMISSIONS.qc.incomingRead)) return null;
  const uploaded = hold.ba_file_count > 0;
  const close = () => setOpen(null);
  return (
    <div className="flex flex-col items-start gap-1">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" className={action} disabled={isPending} aria-label={`Unduh BA ${row.lot_code}`} onClick={() => void printBa(row)}>
          <Download className="size-3.5" aria-hidden /> Unduh BA
        </Button>
        {uploaded && (
          <Button type="button" variant="outline" size="sm" className={action} aria-label={`Lihat BA ${row.lot_code}`} onClick={() => setOpen("files")}>
            <Eye className="size-3.5" aria-hidden /> Lihat BA
          </Button>
        )}
        {!uploaded && has(PERMISSIONS.qc.incomingDecide) && (
          <Button type="button" variant="outline" size="sm" className={action} aria-label={`Unggah BA ${row.lot_code}`} onClick={() => { setTarget(baHoldOfRow(row)); setOpen("upload"); }}>
            <Upload className="size-3.5" aria-hidden /> Unggah BA
          </Button>
        )}
      </div>
      {uploaded && (
        <p className="whitespace-normal text-xs text-muted-foreground">
          BA sudah diunggah. <Link to="/qc/incoming/$slug" params={{ slug: row.incoming.slug }} className="text-info hover:underline">Lanjutkan di Keputusan Kualitas.</Link>
        </p>
      )}
      {open === "upload" && target && <DecisionBaUploadDialog hold={target} onClose={close} />}
      {open === "files" && <BaFilesDialog row={row} hold={hold} onClose={close} />}
    </div>
  );
}

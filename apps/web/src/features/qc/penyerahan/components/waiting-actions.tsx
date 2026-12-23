import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Download, Eye, Gavel, Upload } from "lucide-react";
import type { ResponseQCPenyerahanLotDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useBaUpload } from "@/features/qc/incoming/components/ba-upload-provider";
import { useActionBaPrint } from "@/features/qc/incoming/use.ba-hold-print";
import type { IncomingWorkSearch } from "@/features/qc/incoming/incoming-work-search";
import { baHoldOfRow, HOLD_CHECK, type RowHold } from "../penyerahan-hold";
import { BaFilesDialog } from "./ba-files-dialog";
import { LotReportsMenu } from "./lot-reports-menu";

const action = "max-sm:h-11";
const STEP = { COUNT: "count", DECISION: "quality" } as const satisfies Record<RowHold["owner"], IncomingWorkSearch["step"]>;
const UPLOAD_KEY = { COUNT: PERMISSIONS.qc.incomingCount, DECISION: PERMISSIONS.qc.incomingDecide } as const;

/**
 * The actions of a lot that waits for the release decision: "Putuskan" for Kepala QC, its reports, and the Berita Acara of each HOLD
 * (BR14, final-decision BR36).
 */
export function WaitingActions({ row }: { row: ResponseQCPenyerahanLotDTO }) {
  const { has } = usePermissions();
  if (!has(PERMISSIONS.qc.incomingRead)) return null;
  const canRelease = has(PERMISSIONS.qc.incomingRelease);
  // A HOLD of one check comes before the final decision, which waits for both checks.
  const steps = row.holds.length > 0 ? row.holds.map(({ owner }) => ({ step: STEP[owner], name: HOLD_CHECK[owner] })) : [{ step: "final" as const, name: "" }];
  return (
    <div className="flex flex-col items-start gap-1 sm:w-72">
      <div className="flex flex-wrap gap-2">
        {canRelease && steps.map(({ step, name }) => (
          <Button key={step} asChild size="sm" className={action}>
            <Link to="/qc/incoming/$slug" params={{ slug: row.incoming.slug }} search={{ lot: row.slug, step }} aria-label={`Putuskan ${name} ${row.lot_code}`.replace("  ", " ")}>
              <Gavel className="size-3.5" aria-hidden /> Putuskan{steps.length > 1 && ` ${name}`}
            </Link>
          </Button>
        ))}
        <LotReportsMenu row={row} />
        {row.holds.map((hold) => <HoldBaActions key={hold.slug} row={row} hold={hold} named={row.holds.length > 1} />)}
      </div>
      {!canRelease && (
        <p className="whitespace-normal text-xs text-muted-foreground">
          Menunggu Kepala QC. {row.holds.length > 0 && (
            <Link to="/qc/incoming/$slug" params={{ slug: row.incoming.slug }} className="text-info hover:underline">Cek lagi di Incoming</Link>
          )}
        </p>
      )}
    </div>
  );
}

/** The Berita Acara of one HOLD. `named`: both checks hold the lot, so each button names its check. */
function HoldBaActions({ row, hold, named }: { row: ResponseQCPenyerahanLotDTO; hold: RowHold; named: boolean }) {
  const { has } = usePermissions();
  const { printBa, isPending } = useActionBaPrint();
  const upload = useBaUpload();
  const [files, setFiles] = useState(false);
  const uploaded = hold.ba_file_count > 0;
  const ba = named ? `BA ${HOLD_CHECK[hold.owner]}` : "BA";
  return (
    <>
      <Button type="button" variant="outline" size="sm" className={action} disabled={isPending} aria-label={`Unduh ${ba} ${row.lot_code}`} onClick={() => void printBa(row.incoming.slug, row.slug, hold.slug)}>
        <Download className="size-3.5" aria-hidden /> Unduh {ba}
      </Button>
      {uploaded && (
        <Button type="button" variant="outline" size="sm" className={action} aria-label={`Lihat ${ba} ${row.lot_code}`} onClick={() => setFiles(true)}>
          <Eye className="size-3.5" aria-hidden /> Lihat {ba}
        </Button>
      )}
      {!uploaded && has(UPLOAD_KEY[hold.owner]) && (
        <Button type="button" variant="outline" size="sm" className={action} disabled={upload.awaitsRead(baHoldOfRow(row, hold))} aria-label={`Unggah ${ba} ${row.lot_code}`} onClick={() => upload.open(baHoldOfRow(row, hold))}>
          <Upload className="size-3.5" aria-hidden /> Unggah {ba}
        </Button>
      )}
      {files && <BaFilesDialog row={row} hold={hold} onClose={() => setFiles(false)} />}
    </>
  );
}

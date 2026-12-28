import { useState } from "react";
import type { ResponsePurchaseTrackingDetailDTO, ResponsePurchaseTrackingEtaDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { usePermissions } from "@/features/auth/use.permissions";
import { TRACKING_WRITE } from "../tracking-access";
import { formatTrackingNumericDate } from "../tracking-format";
import { trackingInitialDelayLabel } from "../tracking.labels";
import { TrackingEtaHistory } from "./tracking-eta-history";
import { TrackingEtaSheet } from "./tracking-eta-sheet";

const OPEN_STATUSES: readonly ResponsePurchaseTrackingDetailDTO["status"][] = ["ORDERED", "PARTIALLY_RECEIVED"];

export type TrackingEtaSectionProps = {
    poSlug: string;
    poNumber: string;
    status: ResponsePurchaseTrackingDetailDTO["status"];
    eta: ResponsePurchaseTrackingEtaDTO;
    /** Refetches the detail and returns its ETA block. Rejects when the refetch fails. */
    onReload: () => Promise<ResponsePurchaseTrackingEtaDTO | null>;
};

function Fact({ label, children }: { label: string; children: string }) {
    return (
        <div className="flex flex-col gap-0.5">
            <dt className="text-[10px] font-extrabold uppercase text-muted-foreground">{label}</dt>
            <dd className="text-sm font-semibold text-foreground">{children}</dd>
        </div>
    );
}

/** Section `ETA` of the PO Tracking object page (PU4 BR7, BR8, BR22): key facts, `Ubah ETA`, and `Riwayat ETA`. */
export function TrackingEtaSection({ poSlug, poNumber, status, eta, onReload }: TrackingEtaSectionProps) {
    const [open, setOpen] = useState(false);
    const { has } = usePermissions();
    // BR22: for a writer on an open PO the only reason for `can_revise` false is "Belum dikirim" 0. A cancelled or
    // received PO says nothing. The API also reports false to a read-only actor, so that actor sees no message.
    const allShipped = !eta.can_revise && OPEN_STATUSES.includes(status) && has(TRACKING_WRITE);
    return (
        <Card className="rounded-md border-border shadow-none">
            <CardHeader className="flex flex-row items-center justify-between gap-3">
                <h2 className="text-sm font-bold text-foreground">ETA</h2>
                {eta.can_revise && <Can perm={TRACKING_WRITE}><Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>Ubah ETA</Button></Can>}
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
                <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <Fact label="ETA Awal">{formatTrackingNumericDate(eta.initial_eta_date)}</Fact>
                    <Fact label="ETA PO">{formatTrackingNumericDate(eta.po_eta_date)}</Fact>
                    <Fact label="ETA Terbaru">{formatTrackingNumericDate(eta.latest_eta_date)}</Fact>
                    <Fact label="Selisih dari ETA Awal">{trackingInitialDelayLabel(eta.initial_delay_days)}</Fact>
                </dl>
                {allShipped && <p className="text-xs text-muted-foreground">ETA PO tidak dapat diubah: semua kuantitas sudah dikirim.</p>}
                <TrackingEtaHistory poSlug={poSlug} />
            </CardContent>
            {open && <TrackingEtaSheet open onOpenChange={setOpen} poSlug={poSlug} poNumber={poNumber} eta={eta} onReload={onReload} />}
        </Card>
    );
}

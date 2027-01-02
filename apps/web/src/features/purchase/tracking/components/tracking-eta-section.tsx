import { Pencil } from "lucide-react";
import { useRef, useState } from "react";
import type { ResponsePurchaseTrackingDetailDTO, ResponsePurchaseTrackingEtaDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { TrackingSectionCard } from "./tracking-section-card";
import { usePermissions } from "@/features/auth/use.permissions";
import { TRACKING_WRITE } from "../tracking-access";
import { formatTrackingDate } from "../tracking-format";
import { trackingInitialDelayLabel } from "../tracking.labels";
import { TrackingEtaHistory } from "./tracking-eta-history";
import { TrackingEtaSheet } from "./tracking-eta-sheet";

const OPEN_STATUSES: readonly ResponsePurchaseTrackingDetailDTO["status"][] = ["ORDERED", "PARTIALLY_RECEIVED"];

export type TrackingEtaSectionProps = {
    poSlug: string;
    poNumber: string;
    poDate: Date;
    status: ResponsePurchaseTrackingDetailDTO["status"];
    eta: ResponsePurchaseTrackingEtaDTO;
    /** Refetches the detail and returns its ETA block. Rejects when the refetch fails. */
    onReload: () => Promise<ResponsePurchaseTrackingEtaDTO | null>;
};

function Fact({ label, value, fallback, primary }: { label: string; value: string | null; fallback: string; primary?: boolean }) {
    return (
        <div className="flex flex-col gap-1 px-3 even:border-l sm:px-5 @[48rem]:[&:not(:first-child)]:border-l">
            <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
            <dd className={value === null ? "text-xs text-muted-foreground sm:text-sm" : primary ? "text-base font-semibold sm:text-xl" : "text-sm font-medium"}>{value ?? fallback}</dd>
        </div>
    );
}

/** Section `ETA` of the PO Tracking object page (PU4 BR7, BR8, BR22): key facts, `Ubah ETA`, and `Riwayat ETA`. */
export function TrackingEtaSection({ poSlug, poNumber, poDate, status, eta, onReload }: TrackingEtaSectionProps) {
    const [open, setOpen] = useState(false);
    const opener = useRef<HTMLButtonElement>(null);
    const facts = useRef<HTMLDListElement>(null);
    const { has } = usePermissions();
    // BR22: for a writer on an open PO the only reason for `can_revise` false is "Belum dikirim" 0. A cancelled or
    // received PO says nothing. The API also reports false to a read-only actor, so that actor sees no message.
    const allShipped = !eta.can_revise && OPEN_STATUSES.includes(status) && has(TRACKING_WRITE);
    return (
        <TrackingSectionCard label="Estimasi tiba (ETA)" contentClassName="@container px-0"
            action={eta.can_revise && (
                <Can perm={TRACKING_WRITE}>
                    <Button
                        ref={opener} type="button" variant="outline" size="sm"
                        className="h-11 px-2 text-primary focus-visible:ring-2 focus-visible:ring-primary sm:px-3 xl:h-9"
                        onClick={() => setOpen(true)}
                    >
                        <Pencil aria-hidden="true" />Ubah ETA
                    </Button>
                </Can>
            )}
        >
            <dl ref={facts} tabIndex={-1} className="grid grid-cols-2 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset items-center gap-y-4 py-4 @[48rem]:grid-cols-4">
                <Fact label="ETA terbaru" value={eta.latest_eta_date && formatTrackingDate(eta.latest_eta_date)} fallback="Belum tersedia" primary />
                <Fact label="ETA awal" value={eta.initial_eta_date && formatTrackingDate(eta.initial_eta_date)} fallback="Belum tersedia" />
                <Fact label="ETA PO" value={eta.po_eta_date && formatTrackingDate(eta.po_eta_date)} fallback="Belum ditetapkan" />
                <Fact label="Selisih dari ETA awal" value={eta.initial_delay_days === null ? null : trackingInitialDelayLabel(eta.initial_delay_days)} fallback="Belum bisa dihitung" />
            </dl>
            {allShipped && <p className="px-3 pb-4 sm:px-5 text-xs text-muted-foreground">ETA PO tidak dapat diubah: semua kuantitas sudah dikirim.</p>}
            <TrackingEtaHistory poSlug={poSlug} />
            {open && (
                <TrackingEtaSheet
                    open
                    onOpenChange={setOpen}
                    poSlug={poSlug}
                    poNumber={poNumber}
                    poDate={poDate}
                    eta={eta}
                    onReload={onReload}
                    restoreFocus={() => (opener.current ?? facts.current)?.focus()}
                />
            )}
        </TrackingSectionCard>
    );
}

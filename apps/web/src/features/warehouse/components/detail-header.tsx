import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { History, Trash2 } from "lucide-react";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { ObjectPageBackLink, ObjectPageHeader } from "@/components/layout/object-page";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { StatusPill } from "@/components/ui/status-pill";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { formatQuantity } from "@/lib/utils";
import { WAREHOUSE_STOCK_ROLE_LABELS, WAREHOUSE_TYPE_LABELS } from "../warehouse.constants";
import { WarehouseMainBadge } from "./warehouse-main-badge";
import { WarehouseMainDialog } from "./warehouse-main-dialog";

interface Props {
    warehouse: ResponseWarehouseDTO;
    isRemoving: boolean;
    isRestoring: boolean;
    onRemove: () => Promise<void>;
    onRestore: () => void;
}

/** Object page header: title, status, and "Hapus" or "Pulihkan" only (BR3). Edits live in the Informasi tab. */
export function WarehouseDetailHeader({ warehouse, isRemoving, isRestoring, onRemove, onRestore }: Props) {
    const isTrashed = warehouse.deleted_at != null;
    const [mainOpen, setMainOpen] = useState(false);
    // Supply ui.md → main mark: only a live STANDARD Warehouse without a mark can take it (BR9).
    const canSetMain = warehouse.stock_role === "STANDARD" && warehouse.main_kind == null;
    return (
        <>
        <ObjectPageHeader
            backLink={<Link to="/warehouse"><ObjectPageBackLink>Kembali ke Daftar Gudang</ObjectPageBackLink></Link>}
            title={warehouse.name}
            statuses={
                <>
                    <StatusPill className={isTrashed ? "border-destructive/25 bg-destructive/10 text-destructive" : "border-success/25 bg-success/10 text-success"}>
                        {isTrashed ? "Di Sampah" : "Aktif"}
                    </StatusPill>
                    <WarehouseMainBadge mainKind={warehouse.main_kind} />
                </>
            }
            subtitle={<span className="font-mono">{warehouse.slug}</span>}
            note={<WarehouseKeyFacts warehouse={warehouse} />}
            actions={
                <div className="flex shrink-0 items-center gap-2">
                    {isTrashed ? (
                        <Can allOf={[PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.restore]}>
                            {/* Restoring loses no data, so it needs no confirmation (DS-M02). */}
                            <Button variant="outline" size="sm" disabled={isRestoring} onClick={onRestore}>
                                <History aria-hidden="true" /> {isRestoring ? "Memulihkan..." : "Pulihkan"}
                            </Button>
                        </Can>
                    ) : (
                        <>
                        {canSetMain && (
                            <Can allOf={[PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.update]}>
                                <Button variant="outline" size="sm" onClick={() => setMainOpen(true)}>
                                    Jadikan Gudang Utama
                                </Button>
                            </Can>
                        )}
                        <Can allOf={[PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.delete]}>
                            <ConfirmDialog
                                trigger={
                                    <Button variant="outline" size="sm" disabled={isRemoving} className="text-destructive hover:bg-destructive/10 hover:text-destructive">
                                        <Trash2 aria-hidden="true" /> Hapus
                                    </Button>
                                }
                                title={`Hapus gudang ${warehouse.name}?`}
                                description="Gudang pindah ke Sampah. Anda masih bisa memulihkannya dari tampilan Sampah di Daftar Gudang."
                                confirmLabel="Hapus"
                                variant="destructive"
                                onConfirm={onRemove}
                            />
                        </Can>
                        </>
                    )}
                </div>
            }
            navigationLabel="Bagian Gudang"
        />
        {mainOpen && <WarehouseMainDialog open warehouse={warehouse} onOpenChange={setMainOpen} />}
        {warehouse.active_opname && <Alert><AlertDescription><p>Gudang ini sedang stock opname {warehouse.active_opname.document_number}. Posting stok ditolak sampai opname diposting atau dibatalkan.</p><Link className="text-primary underline" to="/warehouse/stock-opname/$slug" params={{ slug: warehouse.active_opname.slug }}>Lihat opname</Link></AlertDescription></Alert>}
        </>
    );
}

/** The facts a user checks first: what the Warehouse holds, its stock role, and its opname tolerance (text only, BR3). */
function WarehouseKeyFacts({ warehouse }: { warehouse: ResponseWarehouseDTO }) {
    const isStandard = warehouse.stock_role === "STANDARD";
    return (
        <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-2 sm:flex sm:flex-wrap">
            <KeyFact label="Tipe">{warehouse.type.map((type) => WAREHOUSE_TYPE_LABELS[type]).join(", ")}</KeyFact>
            <KeyFact label="Peran Stok">{WAREHOUSE_STOCK_ROLE_LABELS[warehouse.stock_role] ?? warehouse.stock_role}</KeyFact>
            {isStandard && (
                <KeyFact label="Toleransi SO">
                    <span className="tabular-nums">{formatQuantity(warehouse.opname_tolerance_pct, 2)} %</span>
                </KeyFact>
            )}
        </dl>
    );
}

function KeyFact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="min-w-0">
            <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</dt>
            <dd className="text-sm font-semibold text-foreground">{children}</dd>
        </div>
    );
}

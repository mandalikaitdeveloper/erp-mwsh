import { useState } from "react";
import { Link2, Loader2, PackagePlus } from "lucide-react";
import { RM_BARCODE_TAKEN, RMBarcodeTakenDetailsSchema } from "@erp/shared/inventory/fg/fg.schema";
import type { ResponseRMDTO } from "@erp/shared/inventory/rm/rm.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { usePermissions } from "@/features/auth/use.permissions";
import { RmPicker } from "@/features/inventory/rm/components/rm-picker";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponseFGDTO } from "@/features/inventory/fg/fg.schema";
import { useActionFGPairRm, useFGPairedRmProposal } from "@/features/inventory/fg/use.fg";

// FG paired RM link (docs/modules/inventory/fg/ui.md → RM pasangan section). The section has its own
// action and request; the FG save button does not send the pair.

const RM_BARCODE_MAX_LENGTH = 50;
const RECIPE_NOTE = "RM akan ditambahkan ke resep dengan jumlah 1 jika belum ada di resep.";

type Pending = { mode: "EXISTING"; rm: { slug: string; name: string } } | { mode: "NEW" };

/** Why a proposed RM cannot be linked (P2), or null when it can. */
export function proposalBlockReason(rm: ResponseRMDTO, fgUnit: string | null): string | null {
    if (rm.is_paired) return rm.paired_fg ? `sudah berpasangan dengan ${rm.paired_fg.code}` : "sudah berpasangan dengan FG di Trash";
    if (rm.deleted_at) return "di Trash";
    if (rm.is_others) return "Others";
    if (rm.unit === null || rm.unit !== fgUnit) return "unitnya berbeda";
    return null;
}

function pairErrorMessage(error: unknown): string {
    if (!(error instanceof ApiClientError)) return "RM pasangan gagal dihubungkan. Coba lagi.";
    if (apiErrorCode(error) === RM_BARCODE_TAKEN) {
        const body = error.body;
        const details = typeof body === "object" && body !== null && "details" in body
            ? RMBarcodeTakenDetailsSchema.safeParse(body.details)
            : undefined;
        if (details?.success) {
            return `Kode produk sudah dipakai RM "${details.data.rm_name}"${details.data.is_deleted ? " (di Trash)" : ""}. Hubungkan RM itu.`;
        }
    }
    return error.message;
}

export function PairedRmSection({ fg }: { fg: ResponseFGDTO }) {
    const { hasAll } = usePermissions();
    const canPair = hasAll([PERMISSIONS.inventory.fgWrite, PERMISSIONS.inventory.rmWrite, PERMISSIONS.forecastRecipe.write]);
    const canReadRm = hasAll([PERMISSIONS.inventory.rmRead]);
    const canLink = canPair && canReadRm;
    const proposal = useFGPairedRmProposal(fg.code, canLink && !fg.paired_rm);
    const pairRm = useActionFGPairRm();
    const [picked, setPicked] = useState<{ slug: string; name: string } | null>(null);
    const [pending, setPending] = useState<Pending | null>(null);
    const [error, setError] = useState<string | null>(null);

    const confirm = async () => {
        if (!pending) return;
        setError(null);
        try {
            await pairRm.mutateAsync({
                slug: fg.slug,
                body: pending.mode === "EXISTING" ? { mode: "EXISTING", rm_slug: pending.rm.slug } : { mode: "NEW" },
            });
            setPicked(null);
        } catch (err) {
            setError(pairErrorMessage(err));
        }
    };

    if (fg.paired_rm) {
        return (
            <SectionFrame>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold text-foreground">{fg.paired_rm.name}</span>
                    <span className="text-muted-foreground">({fg.paired_rm.barcode ?? "-"})</span>
                    {fg.paired_rm.is_deleted && <Badge variant="destructive">Di Trash</Badge>}
                </div>
            </SectionFrame>
        );
    }

    const proposed = proposal.data?.items[0];
    const blockReason = proposed ? proposalBlockReason(proposed, fg.unit) : null;
    const codeTooLong = fg.code.length > RM_BARCODE_MAX_LENGTH;
    // Create only when no RM has the FG code as barcode (P5), or when the user cannot read RM (the server answers then).
    const showCreate = canPair && (!canReadRm || (proposal.isSuccess && proposed === undefined) || codeTooLong);
    const createHint = fg.unit === null
        ? "Isi unit FG dulu"
        : codeTooLong ? "Kode FG lebih dari 50 karakter; hubungkan RM yang ada" : null;

    return (
        <SectionFrame>
            <p className="text-xs text-muted-foreground">Belum ada RM pasangan.</p>
            {canLink && proposal.isLoading && (
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Mencari RM dengan barcode {fg.code}...
                </p>
            )}
            {canLink && proposal.isError && (
                <p className="text-xs text-destructive">Gagal mencari RM dengan barcode {fg.code}. Pilih RM lain di bawah.</p>
            )}
            {canLink && proposed && blockReason === null && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span>RM dengan barcode {fg.code} ditemukan: <span className="font-semibold">{proposed.name}</span></span>
                    <Button type="button" size="sm" variant="outline" onClick={() => setPending({ mode: "EXISTING", rm: proposed })}>
                        <Link2 className="h-3.5 w-3.5" /> Hubungkan
                    </Button>
                </div>
            )}
            {canLink && proposed && blockReason !== null && (
                <p className="text-xs text-muted-foreground">
                    RM <span className="font-semibold">{proposed.name}</span> ({proposed.barcode ?? "-"}) ditemukan, tetapi {blockReason}.
                </p>
            )}
            {canLink && (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                        <RmPicker
                            value={picked?.slug ?? ""}
                            onChange={(slug, rm) => setPicked(slug ? { slug, name: rm?.name ?? slug } : null)}
                            paired={false} showUnit placeholder="Atau pilih RM lain"
                        />
                    </div>
                    <Button
                        type="button" size="sm" variant="outline" disabled={!picked}
                        onClick={() => { if (picked) setPending({ mode: "EXISTING", rm: picked }); }}
                    >
                        <Link2 className="h-3.5 w-3.5" /> Hubungkan
                    </Button>
                </div>
            )}
            {showCreate && (
                <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" size="sm" variant="outline" disabled={createHint !== null} onClick={() => setPending({ mode: "NEW" })}>
                        <PackagePlus className="h-3.5 w-3.5" /> Buat RM dari FG
                    </Button>
                    {createHint && <span className="text-xs text-muted-foreground">{createHint}</span>}
                </div>
            )}
            {error && (
                <Alert variant="destructive">
                    <AlertDescription>{error}</AlertDescription>
                </Alert>
            )}
            <ConfirmDialog
                open={pending !== null}
                onOpenChange={(open) => { if (!open) setPending(null); }}
                title={pending?.mode === "NEW" ? `Buat RM dari ${fg.code}?` : `Hubungkan RM ${pending?.mode === "EXISTING" ? pending.rm.name : ""}?`}
                description={pending?.mode === "NEW"
                    ? `RM baru "${fg.name}" dengan barcode ${fg.code} dan unit ${fg.unit ?? "-"} dipasangkan ke produk ini. ${RECIPE_NOTE}`
                    : `RM ini dipasangkan ke ${fg.code} dan tidak bisa dilepas lagi dari layar ini. ${RECIPE_NOTE}`}
                confirmLabel={pending?.mode === "NEW" ? "Buat RM" : "Hubungkan"}
                isPending={pairRm.isPending}
                onConfirm={confirm}
            />
        </SectionFrame>
    );
}

function SectionFrame({ children }: { children: React.ReactNode }) {
    return (
        <section aria-labelledby="paired-rm-title" className="space-y-3 rounded-md border border-border p-4">
            <h3 id="paired-rm-title" className="text-sm font-bold text-foreground">RM Pasangan</h3>
            {children}
        </section>
    );
}

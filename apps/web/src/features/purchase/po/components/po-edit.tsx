import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { usePurchaseOrderDetail } from "../use.po";
import { PurchaseOrderEditor } from "./form/po-editor";
import { usePermissions } from "@/features/auth/use.permissions";
import { purchaseOrderDraftRoute, purchaseOrderLifecycleRoute } from "../po-permissions";
import { PurchaseOrderCapabilityGuard } from "../po-capability-guard";
import { purchaseCapabilityPermissions } from "@erp/shared/rbac/purchase-capabilities";

export function PurchaseOrderEditPage() {
    const { slug } = useParams({ from: "/(application)/purchase/po/$slug/edit" });
    const navigate = useNavigate();
    const { data, isLoading, isError } = usePurchaseOrderDetail(slug);
    const { hasAll } = usePermissions();

    if (isLoading) return <p className="text-sm text-muted-foreground">Memuat PO...</p>;
    if (isError || !data) return <p className="text-sm text-destructive">Gagal memuat PO.</p>;

    return (
        <div className="flex w-full flex-col gap-5">
            <Link to={data.status === "DRAFT" ? purchaseOrderDraftRoute[data.category] : purchaseOrderLifecycleRoute[data.category]}>
                Kembali ke Daftar
            </Link>
            <h1 className="text-2xl font-bold tracking-tight uppercase">Edit Purchase Order</h1>
            {data.status === "DRAFT" && hasAll(purchaseCapabilityPermissions(data.category, "draft")) ? (
                <PurchaseOrderCapabilityGuard category={data.category} capability="draft">
                    <PurchaseOrderEditor
                        initial={data}
                        category={data.category}
                        onSaved={() => navigate({ to: "/purchase/po/$slug", params: { slug } })}
                    />
                </PurchaseOrderCapabilityGuard>
            ) : data.status !== "DRAFT" ? (
                <div className="rounded-md border border-info/25 bg-info/10 p-4 text-sm text-info">
                    <p>Purchase Order ini tidak dapat diedit karena hanya draft yang dapat diedit.</p>
                    <Link
                        to="/purchase/po/$slug"
                        params={{ slug }}
                        className="mt-3 inline-flex font-semibold underline underline-offset-4"
                    >
                        Lihat Detail PO
                    </Link>
                </div>
            ) : (
                <div className="rounded-md border border-destructive/25 bg-destructive/10 p-4 text-sm text-destructive">
                    <p>Anda tidak memiliki izin untuk mengedit Purchase Order kategori ini.</p>
                    <Link
                        to="/purchase/po/$slug"
                        params={{ slug }}
                        className="mt-3 inline-flex font-semibold underline underline-offset-4"
                    >
                        Lihat Detail PO
                    </Link>
                </div>
            )}
        </div>
    );
}
